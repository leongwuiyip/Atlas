'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type {
  SubjectPaperSelection,
  SubjectStageResult,
} from '@/types/database'
import type {
  SubjectRouteConfigInput,
  A2TransitionInput,
  SaveManualA2PreviewAsResultInput,
  DeleteManualA2PreviewAsResultInput,
} from '@/types'

const PaperSelectionSchema = z.object({
  component_name: z.string().min(1),
  paper_number: z.number().int().min(1).max(9).nullable().optional(),
  stage: z.enum(['as', 'a2']),
})

const ConfigureRouteSchema = z.object({
  userSubjectId: z.string().uuid(),
  route: z.enum(['as_only', 'staged', 'full_level']),
  paperSelections: z.array(PaperSelectionSchema).optional().default([]),
})

const TransitionA2Schema = z.object({
  userSubjectId: z.string().uuid(),
  unlockMethod: z.enum(['normal_transition', 'manual']),
  resultType: z.enum(['expected', 'forecast', 'actual']).optional(),
  scoreObtained: z.number().int().min(0).optional(),
  scoreMaximum: z.number().int().min(1).optional(),
  examSeries: z.enum(['feb_mar', 'may_jun', 'oct_nov']).optional(),
  examYear: z.number().int().min(1990).max(2100).optional(),
  carryForward: z.boolean().optional().default(false),
  paperSelections: z.array(PaperSelectionSchema).optional(),
})

const SaveManualA2PreviewAsResultSchema = z
  .object({
    userSubjectId: z.string().uuid(),
    resultId: z.string().uuid().nullable().optional(),
    scoreObtained: z.number().int().min(0).max(32767),
    scoreMaximum: z.number().int().min(1).max(32767),
    examSeries: z.enum(['feb_mar', 'may_jun', 'oct_nov']),
    examYear: z.number().int().min(1990).max(2100),
    carryForward: z.boolean().optional().default(false),
  })
  .refine((data) => data.scoreObtained <= data.scoreMaximum, {
    message: 'Obtained score cannot exceed maximum score.',
    path: ['scoreObtained'],
  })

const ExitManualA2PreviewSchema = z.object({
  userSubjectId: z.string().uuid(),
})

const DeleteManualA2PreviewAsResultSchema = z.object({
  userSubjectId: z.string().uuid(),
  resultId: z.string().uuid(),
})

function revalidateSubjectPaths() {
  revalidatePath('/dashboard')
  revalidatePath('/subjects')
  revalidatePath('/subjects/[subjectId]', 'page')
  revalidatePath('/past-papers')
  revalidatePath('/logs')
  revalidatePath('/stats')
}

/**
 * Atomic study route and paper selections configuration for an enrolled subject.
 * Calls configure_subject_route RPC.
 */
export async function configureSubjectRoute(
  input: SubjectRouteConfigInput
): Promise<{ success?: boolean; error?: string }> {
  const parsed = ConfigureRouteSchema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid route configuration input' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { error } = await supabase.rpc('configure_subject_route', {
    p_user_id: user.id,
    p_user_subject_id: parsed.data.userSubjectId,
    p_route: parsed.data.route,
    p_paper_selections: parsed.data.paperSelections,
  })

  if (error) {
    console.error('configureSubjectRoute error:', error)
    return { error: error.message }
  }

  revalidateSubjectPaths()
  return { success: true }
}

/**
 * Atomic transition to A2 for a staged student.
 * Calls transition_to_a2 RPC.
 */
export async function transitionToA2(
  input: A2TransitionInput
): Promise<{ success?: boolean; error?: string }> {
  const parsed = TransitionA2Schema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid transition input' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { error } = await supabase.rpc('transition_to_a2', {
    p_user_id: user.id,
    p_user_subject_id: parsed.data.userSubjectId,
    p_unlock_method: parsed.data.unlockMethod,
    p_result_type: parsed.data.resultType ?? null,
    p_score_obtained: parsed.data.scoreObtained ?? null,
    p_score_maximum: parsed.data.scoreMaximum ?? null,
    p_exam_series: parsed.data.examSeries ?? null,
    p_exam_year: parsed.data.examYear ?? null,
    p_carry_forward: parsed.data.carryForward ?? false,
    p_paper_selections: parsed.data.paperSelections ?? null,
  })

  if (error) {
    console.error('transitionToA2 error:', error)
    if (error.message.includes('ssr_carry_forward_actual') || error.message.includes('carry_forward')) {
      return { error: 'Carry-forward marks can only be set for actual AS examination results.' }
    }
    if (error.message.includes('ssr_score_bounds') || error.message.includes('score_obtained')) {
      return { error: 'Obtained score cannot exceed maximum score.' }
    }
    if (error.message.includes('normal_transition requires')) {
      return { error: 'Standard A2 transition requires a staged AS enrollment with full AS result details.' }
    }
    if (error.message.includes('manual unlock requires')) {
      return { error: 'Manual A2 unlock is only available for AS stage subjects.' }
    }
    if (error.message.includes('Already in A2')) {
      return { error: 'This subject has already unlocked A2 content.' }
    }
    if (error.message.includes('archived')) {
      return { error: 'Cannot unlock A2 for an archived subject enrollment.' }
    }
    if (error.message.includes('approved staged route')) {
      return { error: 'Carry-forward requires paper selections that match an approved staged route.' }
    }
    if (error.message.includes('no published carry-forward evidence exists for your staged route')) {
      return { error: 'Carry-forward is unavailable because no published carry-forward evidence exists for this staged route.' }
    }
    if (error.message.includes('No published carry-forward evidence exists for')) {
      return { error: 'No published carry-forward evidence exists for the selected exam series and year on this route.' }
    }
    if (error.message.includes('does not match the official carry-forward maximum mark')) {
      return { error: error.message }
    }
    if (error.message.includes('exam_year')) {
      return { error: 'Exam year must be between 1990 and 2100.' }
    }
    return { error: error.message || 'Failed to save AS result and unlock A2. Please try again.' }
  }

  revalidateSubjectPaths()
  return { success: true }
}

/**
 * Record or edit an actual AS result for an active staged A2 enrollment
 * unlocked manually, without performing another A2 transition.
 * Calls owner-scoped save_manual_a2_preview_as_result RPC.
 */
export async function saveManualA2PreviewAsResult(
  input: SaveManualA2PreviewAsResultInput
): Promise<{ success?: boolean; result?: SubjectStageResult; error?: string }> {
  const parsed = SaveManualA2PreviewAsResultSchema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid AS result input.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { data, error } = await supabase.rpc('save_manual_a2_preview_as_result', {
    p_user_subject_id: parsed.data.userSubjectId,
    p_score_obtained: parsed.data.scoreObtained,
    p_score_maximum: parsed.data.scoreMaximum,
    p_exam_series: parsed.data.examSeries,
    p_exam_year: parsed.data.examYear,
    p_carry_forward: parsed.data.carryForward,
    p_result_id: parsed.data.resultId ?? null,
  })

  if (error) {
    console.error('saveManualA2PreviewAsResult error:', error)
    const msg = error.message ?? ''
    if (error.code === '23505' || msg.includes('ssr_unique')) {
      return {
        error: 'An actual AS result for this exam series and year already exists. Edit that sitting directly instead.',
      }
    }
    if (msg.includes('approved staged route')) {
      return { error: 'Carry-forward requires paper selections that match an approved staged route.' }
    }
    if (msg.includes('no published carry-forward evidence exists for your staged route')) {
      return { error: 'Carry-forward is unavailable because no published carry-forward evidence exists for this staged route.' }
    }
    if (msg.includes('No published carry-forward evidence exists for')) {
      return { error: 'No published carry-forward evidence exists for the selected exam series and year on this route.' }
    }
    if (msg.includes('does not match the official carry-forward maximum mark')) {
      return { error: msg }
    }
    if (msg.includes('score_obtained') || msg.includes('ssr_score_valid')) {
      return { error: 'Obtained score must be between 0 and the maximum score.' }
    }
    if (msg.includes('exam_year')) {
      return { error: 'Exam year must be between 1990 and 2100.' }
    }
    if (msg.includes('archived')) {
      return { error: 'Cannot record an AS result for an archived subject enrollment.' }
    }
    if (msg.includes('unlocked manually')) {
      return { error: 'This action is only available while in manual A2 preview for a staged subject.' }
    }
    if (msg.includes('Stage result not found') || msg.includes('Only actual AS results')) {
      return { error: 'The selected actual AS result could not be edited.' }
    }
    if (msg.includes('Not authenticated') || msg.includes('Enrollment not found')) {
      return { error: 'Subject enrollment could not be verified for your account.' }
    }
    return { error: 'Failed to save actual AS result. Please check your entries and try again.' }
  }

  revalidateSubjectPaths()
  return { success: true, result: (data ?? undefined) as SubjectStageResult | undefined }
}

/**
 * Exit manual A2 preview back to AS stage while preserving all A2 work
 * and historical data. Only allowed when no actual AS result exists.
 * Calls owner-scoped exit_manual_a2_preview RPC.
 */
export async function exitManualA2Preview(
  userSubjectId: string
): Promise<{ success?: boolean; error?: string }> {
  const parsed = ExitManualA2PreviewSchema.safeParse({ userSubjectId })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid enrollment ID.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { error } = await supabase.rpc('exit_manual_a2_preview', {
    p_user_subject_id: parsed.data.userSubjectId,
  })

  if (error) {
    console.error('exitManualA2Preview error:', error)
    const msg = error.message ?? ''
    if (msg.includes('actual AS result')) {
      return { error: 'Cannot exit A2 preview after an actual AS result has been recorded.' }
    }
    if (msg.includes('archived')) {
      return { error: 'Cannot exit A2 preview for an archived subject enrollment.' }
    }
    if (msg.includes('unlocked manually')) {
      return { error: 'Exit A2 preview is only available for staged subjects in manual A2 preview.' }
    }
    if (msg.includes('Not authenticated') || msg.includes('Enrollment not found')) {
      return { error: 'Subject enrollment could not be verified for your account.' }
    }
    return { error: 'Failed to exit A2 preview. Please try again.' }
  }

  revalidateSubjectPaths()
  return { success: true }
}

/**
 * Delete a user-recorded actual AS result while in manual A2 preview.
 * Calls owner-scoped delete_manual_a2_preview_as_result RPC.
 */
export async function deleteManualA2PreviewAsResult(
  input: DeleteManualA2PreviewAsResultInput
): Promise<{ success?: boolean; deletedId?: string; error?: string }> {
  const parsed = DeleteManualA2PreviewAsResultSchema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid AS result deletion input.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { data, error } = await supabase.rpc('delete_manual_a2_preview_as_result', {
    p_user_subject_id: parsed.data.userSubjectId,
    p_result_id: parsed.data.resultId,
  })

  if (error) {
    console.error('deleteManualA2PreviewAsResult error:', error)
    const msg = error.message ?? ''
    if (msg.includes('archived')) {
      return { error: 'Cannot delete an AS result for an archived subject enrollment.' }
    }
    if (msg.includes('unlocked manually')) {
      return { error: 'Deleting an actual AS result is only available while in manual A2 preview.' }
    }
    if (msg.includes('Stage result not found') || msg.includes('Only actual AS results')) {
      return { error: 'The selected actual AS result could not be deleted.' }
    }
    if (msg.includes('Not authenticated') || msg.includes('Enrollment not found')) {
      return { error: 'Subject enrollment could not be verified for your account.' }
    }
    return { error: 'Failed to delete actual AS result. Please try again.' }
  }

  revalidateSubjectPaths()
  return { success: true, deletedId: (data ?? parsed.data.resultId) as string }
}

/**
 * Fetch paper selections for a given user subject enrollment.
 */
export async function getSubjectPaperSelections(
  userSubjectId: string
): Promise<SubjectPaperSelection[]> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  const { data, error } = await supabase
    .from('subject_paper_selections')
    .select('*')
    .eq('user_subject_id', userSubjectId)

  if (error) {
    console.error('getSubjectPaperSelections error:', error)
    return []
  }

  return (data ?? []) as SubjectPaperSelection[]
}

/**
 * Fetch stage results for a given user subject enrollment.
 */
export async function getSubjectStageResults(
  userSubjectId: string
): Promise<SubjectStageResult[]> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  const { data, error } = await supabase
    .from('subject_stage_results')
    .select('*')
    .eq('user_subject_id', userSubjectId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('getSubjectStageResults error:', error)
    return []
  }

  return (data ?? []) as SubjectStageResult[]
}

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { revalidatePath } from 'next/cache'
import {
  configureSubjectRoute,
  transitionToA2,
  saveManualA2PreviewAsResult,
  exitManualA2Preview,
} from '../lib/actions/route'

const mockRpc = vi.fn()
const mockGetUser = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    rpc: mockRpc,
    from: vi.fn(),
  })),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

describe('Server Actions: Route & A2 Transition', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({
      data: { user: { id: '00000000-0000-4000-a000-000000000001' } },
    })
  })

  describe('configureSubjectRoute', () => {
    it('validates payload and calls configure_subject_route RPC', async () => {
      mockRpc.mockResolvedValue({ error: null })

      const res = await configureSubjectRoute({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        route: 'staged',
        paperSelections: [
          { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
          { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
          { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
          { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
        ],
      })

      expect(res.success).toBe(true)
      expect(mockRpc).toHaveBeenCalledWith('configure_subject_route', {
        p_user_id: '00000000-0000-4000-a000-000000000001',
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
        p_route: 'staged',
        p_paper_selections: [
          { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
          { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
          { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
          { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
        ],
      })
    })

    it('rejects invalid UUID or invalid route', async () => {
      const res = await configureSubjectRoute({
        userSubjectId: 'invalid-uuid',
        route: 'staged',
      })

      expect(res.error).toBeDefined()
      expect(mockRpc).not.toHaveBeenCalled()
    })
  })

  describe('transitionToA2', () => {
    it('calls transition_to_a2 with p_paper_selections when provided', async () => {
      mockRpc.mockResolvedValue({ error: null })

      const res = await transitionToA2({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        unlockMethod: 'manual',
        paperSelections: [
          { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
          { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
          { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
          { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
        ],
      })

      expect(res.success).toBe(true)
      expect(mockRpc).toHaveBeenCalledWith('transition_to_a2', {
        p_user_id: '00000000-0000-4000-a000-000000000001',
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
        p_unlock_method: 'manual',
        p_result_type: null,
        p_score_obtained: null,
        p_score_maximum: null,
        p_exam_series: null,
        p_exam_year: null,
        p_carry_forward: false,
        p_paper_selections: [
          { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
          { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
          { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
          { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
        ],
      })
    })

    it('calls transition_to_a2 with null p_paper_selections when omitted', async () => {
      mockRpc.mockResolvedValue({ error: null })

      const res = await transitionToA2({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        unlockMethod: 'normal_transition',
        resultType: 'actual',
        scoreObtained: 85,
        scoreMaximum: 100,
        examSeries: 'may_jun',
        examYear: 2025,
        carryForward: true,
      })

      expect(res.success).toBe(true)
      expect(mockRpc).toHaveBeenCalledWith('transition_to_a2', {
        p_user_id: '00000000-0000-4000-a000-000000000001',
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
        p_unlock_method: 'normal_transition',
        p_result_type: 'actual',
        p_score_obtained: 85,
        p_score_maximum: 100,
        p_exam_series: 'may_jun',
        p_exam_year: 2025,
        p_carry_forward: true,
        p_paper_selections: null,
      })
    })

    it('surfaces custom RPC errors like p1_p2 selection requirement', async () => {
      mockRpc.mockResolvedValue({
        error: { message: 'Mathematics p1_p2 must select a valid staged paper combination before transitioning to A2' },
      })

      const res = await transitionToA2({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        unlockMethod: 'manual',
      })

      expect(res.error).toBe(
        'Mathematics p1_p2 must select a valid staged paper combination before transitioning to A2'
      )
    })
  })

  describe('saveManualA2PreviewAsResult', () => {
    it('calls owner-scoped save_manual_a2_preview_as_result without p_user_id and revalidates all paths', async () => {
      const savedRow = {
        id: '00000000-0000-4000-a000-000000000099',
        user_subject_id: '00000000-0000-4000-a000-000000000002',
        stage: 'as',
        result_type: 'actual',
        score_obtained: 96,
        score_maximum: 125,
        exam_series: 'may_jun',
        exam_year: 2025,
        carry_forward: true,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      }
      mockRpc.mockResolvedValue({ data: savedRow, error: null })

      const res = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        scoreObtained: 96,
        scoreMaximum: 125,
        examSeries: 'may_jun',
        examYear: 2025,
        carryForward: true,
      })

      expect(res.success).toBe(true)
      expect(res.result).toEqual(savedRow)
      expect(mockRpc).toHaveBeenCalledWith('save_manual_a2_preview_as_result', {
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
        p_score_obtained: 96,
        p_score_maximum: 125,
        p_exam_series: 'may_jun',
        p_exam_year: 2025,
        p_carry_forward: true,
        p_result_id: null,
      })
      expect(revalidatePath).toHaveBeenCalledWith('/dashboard')
      expect(revalidatePath).toHaveBeenCalledWith('/subjects')
      expect(revalidatePath).toHaveBeenCalledWith('/subjects/[subjectId]', 'page')
      expect(revalidatePath).toHaveBeenCalledWith('/past-papers')
      expect(revalidatePath).toHaveBeenCalledWith('/logs')
      expect(revalidatePath).toHaveBeenCalledWith('/stats')
    })

    it('passes p_result_id when editing an existing actual AS result', async () => {
      mockRpc.mockResolvedValue({ data: null, error: null })

      const res = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        resultId: '00000000-0000-4000-a000-000000000055',
        scoreObtained: 102,
        scoreMaximum: 125,
        examSeries: 'oct_nov',
        examYear: 2025,
        carryForward: false,
      })

      expect(res.success).toBe(true)
      expect(mockRpc).toHaveBeenCalledWith('save_manual_a2_preview_as_result', {
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
        p_score_obtained: 102,
        p_score_maximum: 125,
        p_exam_series: 'oct_nov',
        p_exam_year: 2025,
        p_carry_forward: false,
        p_result_id: '00000000-0000-4000-a000-000000000055',
      })
    })

    it('rejects unauthenticated callers and invalid inputs without calling RPC', async () => {
      const badScore = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        scoreObtained: 130,
        scoreMaximum: 125,
        examSeries: 'may_jun',
        examYear: 2025,
      })
      expect(badScore.error).toContain('Obtained score cannot exceed maximum score')
      expect(mockRpc).not.toHaveBeenCalled()

      mockGetUser.mockResolvedValueOnce({ data: { user: null } })
      const unauth = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        scoreObtained: 80,
        scoreMaximum: 100,
        examSeries: 'may_jun',
        examYear: 2025,
      })
      expect(unauth.error).toBe('Not authenticated')
      expect(mockRpc).not.toHaveBeenCalled()
    })

    it('maps unique collision DB error to safe actionable message without revalidating', async () => {
      mockRpc.mockResolvedValue({
        error: { code: '23505', message: 'duplicate key value violates unique constraint "ssr_unique"' },
      })

      const res = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        resultId: '00000000-0000-4000-a000-000000000055',
        scoreObtained: 95,
        scoreMaximum: 125,
        examSeries: 'may_jun',
        examYear: 2025,
      })

      expect(res.error).toContain('already exists')
      expect(revalidatePath).not.toHaveBeenCalled()
    })

    it('maps carry-forward eligibility DB errors to safe actionable messages', async () => {
      mockRpc.mockResolvedValueOnce({
        error: { message: 'Carry-forward is unavailable because no published carry-forward evidence exists for your staged route' },
      })
      const noEvidence = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        scoreObtained: 95,
        scoreMaximum: 125,
        examSeries: 'may_jun',
        examYear: 2025,
        carryForward: true,
      })
      expect(noEvidence.error).toContain('no published carry-forward evidence exists')

      mockRpc.mockResolvedValueOnce({
        error: { message: 'score_maximum (100) does not match the official carry-forward maximum mark (125) for june 2025' },
      })
      const badMax = await saveManualA2PreviewAsResult({
        userSubjectId: '00000000-0000-4000-a000-000000000002',
        scoreObtained: 95,
        scoreMaximum: 100,
        examSeries: 'may_jun',
        examYear: 2025,
        carryForward: true,
      })
      expect(badMax.error).toContain('official carry-forward maximum mark (125)')
    })
  })

  describe('exitManualA2Preview', () => {
    it('calls owner-scoped exit_manual_a2_preview without p_user_id and revalidates all paths', async () => {
      mockRpc.mockResolvedValue({ error: null })

      const res = await exitManualA2Preview('00000000-0000-4000-a000-000000000002')

      expect(res.success).toBe(true)
      expect(mockRpc).toHaveBeenCalledWith('exit_manual_a2_preview', {
        p_user_subject_id: '00000000-0000-4000-a000-000000000002',
      })
      expect(revalidatePath).toHaveBeenCalledWith('/dashboard')
      expect(revalidatePath).toHaveBeenCalledWith('/subjects')
      expect(revalidatePath).toHaveBeenCalledWith('/subjects/[subjectId]', 'page')
      expect(revalidatePath).toHaveBeenCalledWith('/past-papers')
      expect(revalidatePath).toHaveBeenCalledWith('/logs')
      expect(revalidatePath).toHaveBeenCalledWith('/stats')
    })

    it('rejects invalid UUID and unauthenticated callers', async () => {
      const badId = await exitManualA2Preview('not-a-uuid')
      expect(badId.error).toBeDefined()
      expect(mockRpc).not.toHaveBeenCalled()

      mockGetUser.mockResolvedValueOnce({ data: { user: null } })
      const unauth = await exitManualA2Preview('00000000-0000-4000-a000-000000000002')
      expect(unauth.error).toBe('Not authenticated')
      expect(mockRpc).not.toHaveBeenCalled()
    })

    it('maps actual-AS-result conflict to safe message without revalidating', async () => {
      mockRpc.mockResolvedValue({
        error: { message: 'Cannot exit A2 preview after an actual AS result has been recorded' },
      })

      const res = await exitManualA2Preview('00000000-0000-4000-a000-000000000002')
      expect(res.error).toBe('Cannot exit A2 preview after an actual AS result has been recorded.')
      expect(revalidatePath).not.toHaveBeenCalled()
    })
  })
})

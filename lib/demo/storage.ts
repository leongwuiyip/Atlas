import { z } from 'zod'
import { computeLevel, computeLevelTitle } from '@/lib/xp'
import { createDemoSeedState } from './seed'
import { DEMO_SCHEMA_VERSION, type DemoState, type DemoStorageStatus } from './types'

export const DEMO_STORAGE_KEY = 'atlas_demo_state_v1'
export const MAX_SAVED_STATE_BYTES = 512_000
const MAX_JSON_DEPTH = 32
const MAX_VISITED_NODES = 25_000

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isUnsafeOrDeeplyNested(root: unknown): boolean {
  const stack: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }]
  let visited = 0

  while (stack.length > 0) {
    const current = stack.pop()!
    const { value, depth } = current

    if (!value || typeof value !== 'object') continue
    if (depth > MAX_JSON_DEPTH) return true

    visited += 1
    if (visited > MAX_VISITED_NODES) return true

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        stack.push({ value: value[i], depth: depth + 1 })
      }
      continue
    }

    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) return true
      stack.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 })
    }
  }

  return false
}

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const nonEmptyShortStr = z.string().min(1).max(200)

const MissionSchema = z.object({
  id: nonEmptyShortStr,
  user_id: nonEmptyShortStr,
  mission_date: isoDateSchema,
  type: z.enum(['complete_notes', 'review_chapter', 'attempt_paper', 'revisit_weak_topic', 'confidence_check']),
  target_entity_type: z.enum(['chapter', 'subject', 'paper', 'user']),
  target_entity_id: z.string().max(200).nullable(),
  subject_paper_id: z.string().max(200).nullable().optional(),
  title: z.string().min(1).max(240),
  description: z.string().max(500).nullable(),
  xp_reward: z.number().int().min(0).max(1000),
  status: z.enum(['pending', 'completed', 'skipped']),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  estimated_minutes: z.number().int().min(1).max(600),
  skip_reason: z.string().max(200).nullable().optional(),
  skipped_at: z.string().max(100).nullable().optional(),
  completed_at: z.string().max(100).nullable(),
  generated_at: z.string().min(1).max(100),
})

const PaperSchema = z.object({
  id: nonEmptyShortStr,
  user_id: nonEmptyShortStr,
  subject_id: nonEmptyShortStr,
  subject_paper_id: z.string().max(200).nullable(),
  paper_code: z.string().min(1).max(80),
  year: z.number().int().min(1990).max(2100),
  session: z.enum(['feb_mar', 'may_jun', 'oct_nov']),
  paper_number: z.number().int().min(1).max(99).nullable(),
  attempted_at: isoDateSchema,
  score_raw: z.number().finite().min(0).max(500),
  score_max: z.number().finite().gt(0).max(500),
  accuracy_pct: z.number().finite().min(0).max(100),
  time_taken_mins: z.number().int().min(1).max(600).nullable(),
  notes: z.string().max(1000).nullable(),
  stage: z.enum(['as', 'a2']).nullable(),
  created_at: z.string().min(1).max(100),
  subjects: z.object({
    name: nonEmptyShortStr,
    color_hex: z.string().min(1).max(32),
    code: z.string().min(1).max(20),
  }),
}).refine((p) => p.score_raw <= p.score_max, {
  message: 'score_raw must not exceed score_max',
})

const PaperQuestionSchema = z.object({
  id: nonEmptyShortStr,
  paper_id: nonEmptyShortStr,
  subject_id: nonEmptyShortStr,
  question_number: z.string().max(40).nullable().optional(),
  chapter_id: z.string().max(200).nullable(),
  chapter_ids: z.array(nonEmptyShortStr).max(20),
  marks_available: z.number().finite().gt(0).max(500),
  marks_obtained: z.number().finite().min(0).max(500),
}).refine((q) => q.marks_obtained <= q.marks_available, {
  message: 'marks_obtained must not exceed marks_available',
})

const PracticeItemSchema = z.object({
  id: nonEmptyShortStr,
  session_id: nonEmptyShortStr,
  item_order: z.number().int().min(1).max(200),
  question_label: z.string().max(200).nullable(),
  marks_obtained: z.number().finite().min(0).max(1000),
  marks_available: z.number().finite().gt(0).max(1000),
  notes: z.string().max(1000).nullable(),
  subject_paper_id: z.string().max(200).nullable(),
  paper_number: z.number().int().min(1).max(99).nullable(),
  exam_year: z.number().int().min(1990).max(2100).nullable(),
  exam_series: z.enum(['feb_mar', 'may_jun', 'oct_nov']).nullable(),
  exam_variant: z.number().int().min(1).max(9).nullable(),
  source_label: z.string().max(200).nullable(),
  provenance_mode: z.enum(['inherit', 'override', 'none']),
  created_at: z.string().min(1).max(100),
  chapter_ids: z.array(nonEmptyShortStr).max(200),
  eligible_for_readiness: z.boolean(),
  eligibility_reason: z.enum(['eligible', 'inactive_route_or_stage', 'off_route_paper', 'inaccessible_chapter']),
}).refine((item) => item.marks_obtained <= item.marks_available, {
  message: 'marks_obtained must not exceed marks_available',
})

const PracticeSessionSchema = z.object({
  id: nonEmptyShortStr,
  user_id: nonEmptyShortStr,
  subject_id: nonEmptyShortStr,
  stage: z.enum(['as', 'a2']),
  session_date: isoDateSchema,
  title: z.string().max(200).nullable(),
  duration_mins: z.number().int().min(1).max(1440).nullable(),
  notes: z.string().max(2000).nullable(),
  total_score_raw: z.number().finite().min(0).max(10000),
  total_score_max: z.number().finite().gt(0).max(10000),
  accuracy_pct: z.number().finite().min(0).max(100),
  subject_paper_id: z.string().max(200).nullable(),
  paper_number: z.number().int().min(1).max(99).nullable(),
  exam_year: z.number().int().min(1990).max(2100).nullable(),
  exam_series: z.enum(['feb_mar', 'may_jun', 'oct_nov']).nullable(),
  exam_variant: z.number().int().min(1).max(9).nullable(),
  source_label: z.string().max(200).nullable(),
  created_at: z.string().min(1).max(100),
  updated_at: z.string().min(1).max(100),
  items: z.array(PracticeItemSchema).min(1).max(200),
  eligible_score_raw: z.number().finite().min(0).max(10000),
  eligible_score_max: z.number().finite().min(0).max(10000),
  eligible_for_readiness: z.boolean(),
  route_status: z.enum(['current', 'historical']),
})

const DemoStateSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(DEMO_SCHEMA_VERSION)]),
  seedDate: isoDateSchema,
  profile: z.object({
    username: nonEmptyShortStr,
    full_name: nonEmptyShortStr,
    avatar_url: z.null(),
    total_xp: z.number().int().min(0).max(1_000_000),
    current_level: z.number().int().min(1).max(15),
    level_title: nonEmptyShortStr,
    timezone: nonEmptyShortStr,
  }),
  streak: z.object({
    current: z.number().int().min(0).max(3650),
    longest: z.number().int().min(0).max(3650),
    last_date: isoDateSchema.nullable(),
    active_today: z.boolean(),
  }),
  missions: z.array(MissionSchema).max(20),
  replacementPool: z.array(MissionSchema).max(20),
  chapterProgress: z.record(
    nonEmptyShortStr,
    z.object({
      notes_status: z.enum(['none', 'in_progress', 'complete']),
      confidence: z.number().int().min(1).max(5).nullable(),
      updated_at: z.string().min(1).max(100),
    })
  ),
  papers: z.array(PaperSchema).max(100),
  paperQuestions: z.array(PaperQuestionSchema).max(500),
  practiceSessions: z.array(PracticeSessionSchema).max(100),
  targetGrades: z.record(nonEmptyShortStr, z.enum(['A*', 'A', 'B', 'C', 'D', 'E'])).optional(),
  tourDismissed: z.boolean(),
  tourStep: z.number().int().min(0).max(2),
})

export function parseDemoState(raw: string): DemoState | null {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_SAVED_STATE_BYTES) return null

  try {
    const parsed: unknown = JSON.parse(raw)

    if (isUnsafeOrDeeplyNested(parsed)) {
      return null
    }

    const result = DemoStateSchema.safeParse(parsed)
    if (!result.success) {
      return null
    }

    const data = result.data
    const normalizedLevel = computeLevel(data.profile.total_xp)
    const defaultTargetGrades = {
      'demo-subj-9709': 'A*' as const,
      'demo-subj-9702': 'A' as const,
      'demo-subj-9701': 'A' as const,
    }
    return {
      ...data,
      schemaVersion: DEMO_SCHEMA_VERSION,
      targetGrades: data.targetGrades
        ? { ...defaultTargetGrades, ...data.targetGrades }
        : defaultTargetGrades,
      profile: {
        ...data.profile,
        current_level: normalizedLevel,
        level_title: computeLevelTitle(normalizedLevel),
      },
    }
  } catch {
    return null
  }
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    const storage = window.sessionStorage
    if (!storage) return null
    const probeKey = `${DEMO_STORAGE_KEY}__probe`
    storage.setItem(probeKey, '1')
    storage.removeItem(probeKey)
    return storage
  } catch {
    return null
  }
}

export function loadDemoState(): { state: DemoState; status: DemoStorageStatus } {
  const storage = getSessionStorage()
  if (!storage) {
    return { state: createDemoSeedState(), status: 'memory_fallback' }
  }

  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY)
    if (raw === null) {
      const fresh = createDemoSeedState()
      storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh))
      return { state: fresh, status: 'persisted' }
    }

    const parsed = parseDemoState(raw)
    if (!parsed) {
      const fresh = createDemoSeedState()
      storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh))
      return { state: fresh, status: 'recovered_from_corrupt' }
    }

    return { state: parsed, status: 'persisted' }
  } catch {
    return { state: createDemoSeedState(), status: 'memory_fallback' }
  }
}

export function validateDemoStateForPersistence(
  state: DemoState
): { ok: true; serialized: string } | { ok: false; error: string } {
  try {
    const serialized = JSON.stringify(state)
    if (serialized.length > MAX_SAVED_STATE_BYTES) {
      return {
        ok: false,
        error: 'Demo session storage limit reached. Delete an older item or reset the demo.',
      }
    }
    const reparsed = parseDemoState(serialized)
    if (!reparsed) {
      return {
        ok: false,
        error: 'This entry exceeds demo storage limits and could not be saved.',
      }
    }
    return { ok: true, serialized }
  } catch {
    return {
      ok: false,
      error: 'Demo state could not be serialized.',
    }
  }
}

export function saveDemoState(state: DemoState, preSerialized?: string): DemoStorageStatus {
  const storage = getSessionStorage()
  if (!storage) return 'memory_fallback'

  try {
    storage.setItem(DEMO_STORAGE_KEY, preSerialized ?? JSON.stringify(state))
    return 'persisted'
  } catch {
    return 'memory_fallback'
  }
}

export function resetDemoStorage(): { state: DemoState; status: DemoStorageStatus } {
  const fresh = createDemoSeedState()
  const storage = getSessionStorage()
  if (!storage) {
    return { state: fresh, status: 'memory_fallback' }
  }

  try {
    storage.removeItem(DEMO_STORAGE_KEY)
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh))
    return { state: fresh, status: 'persisted' }
  } catch {
    return { state: fresh, status: 'memory_fallback' }
  }
}

import { z } from 'zod'
import { matchSavedCombination } from '@/components/subjects/paper-selection-panel'
import { computeLevel, computeLevelTitle } from '@/lib/xp'
import { buildDefaultDemoSubjectEnrollments, buildDemoCatalogue, createDemoSeedState } from './seed'
import { DEMO_SCHEMA_VERSION, type DemoState, type DemoStorageStatus, type DemoSubjectEnrollmentState } from './types'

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
  completion_attempt: z.number().int().min(0).max(1000).optional(),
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

const SubjectEnrollmentSchema = z.object({
  is_archived: z.boolean(),
  study_route: z.enum(['as_only', 'staged', 'full_level']),
  current_stage: z.enum(['as', 'a2', 'full']),
  a2_unlocked_at: z.string().max(100).nullable(),
  a2_unlock_method: z.enum(['normal_transition', 'manual']).nullable(),
  exam_date: isoDateSchema.nullable(),
  priority: z.number().int().min(1).max(5).optional(),
  paper_selections: z
    .array(
      z.object({
        component_name: nonEmptyShortStr,
        paper_number: z.number().int().min(1).max(9).nullable().optional(),
        stage: z.enum(['as', 'a2']),
      })
    )
    .max(10),
})

const StageResultSchema = z
  .object({
    id: nonEmptyShortStr,
    user_subject_id: nonEmptyShortStr,
    stage: z.enum(['as', 'a2']),
    result_type: z.enum(['expected', 'forecast', 'actual']),
    score_obtained: z.number().int().min(0).max(10000),
    score_maximum: z.number().int().min(1).max(10000),
    exam_series: z.enum(['feb_mar', 'may_jun', 'oct_nov']),
    exam_year: z.number().int().min(1990).max(2100),
    carry_forward: z.boolean(),
    created_at: z.string().min(1).max(100),
    updated_at: z.string().min(1).max(100),
  })
  .refine((r) => r.score_obtained <= r.score_maximum && (!r.carry_forward || r.result_type === 'actual'), {
    message: 'Invalid stage result bounds or carry-forward configuration',
  })

const XpEventSchema = z.object({
  id: nonEmptyShortStr,
  event_type: z.enum([
    'mission_complete',
    'mission_undo',
    'achievement_unlock',
    'streak_bonus_7',
    'streak_bonus_30',
    'streak_bonus_100',
    'notes_complete',
    'notes_in_progress',
    'confidence_update',
    'paper_attempt',
  ]),
  xp_amount: z.number().int().min(-10000).max(10000),
  reference_id: z.string().max(200).nullable(),
  completion_attempt: z.number().int().min(0).max(1000).nullable().optional(),
  bonus: z.string().max(100).nullable().optional(),
  achievement_key: z.string().max(100).nullable().optional(),
  created_at: z.string().min(1).max(100),
})

const UnlockedAchievementSchema = z.object({
  key: nonEmptyShortStr,
  unlocked_at: z.string().min(1).max(100),
})

const DemoStateSchema = z.object({
  schemaVersion: z.literal(DEMO_SCHEMA_VERSION),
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
  missions: z.array(MissionSchema).max(200),
  replacementPool: z.array(MissionSchema).max(20),
  chapterProgress: z.record(
    nonEmptyShortStr,
    z.object({
      notes_status: z.enum(['none', 'in_progress', 'complete']),
      confidence: z.number().int().min(1).max(5).nullable(),
      updated_at: z.string().min(1).max(100),
      last_reviewed_at: z.string().max(100).nullable().optional(),
      revision_count: z.number().int().min(0).max(1000).optional(),
    })
  ),
  papers: z.array(PaperSchema).max(100),
  paperQuestions: z.array(PaperQuestionSchema).max(500),
  practiceSessions: z.array(PracticeSessionSchema).max(100),
  targetGrades: z.record(nonEmptyShortStr, z.enum(['A*', 'A', 'B', 'C', 'D', 'E'])).optional(),
  subjectEnrollments: z.record(nonEmptyShortStr, SubjectEnrollmentSchema).optional(),
  stageResults: z.array(StageResultSchema).max(50).optional(),
  xpEvents: z.array(XpEventSchema).max(2000),
  unlockedAchievements: z.array(UnlockedAchievementSchema).max(50),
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
    const subjectEnrollments =
      data.subjectEnrollments ?? buildDefaultDemoSubjectEnrollments(data.seedDate)
    const targetGrades = data.targetGrades
      ? { ...defaultTargetGrades, ...data.targetGrades }
      : defaultTargetGrades
    const stageResults = data.stageResults ?? []
    const seenAchKeys = new Set<string>()
    for (const ua of data.unlockedAchievements) {
      if (seenAchKeys.has(ua.key)) return null
      seenAchKeys.add(ua.key)
    }

    const canonicalBundles = buildDemoCatalogue(data.seedDate, undefined, {
      includeArchived: true,
      includeUnenrolled: true,
    })
    const bundleBySubjectId = new Map(canonicalBundles.map((b) => [b.subject.id, b]))
    const subjectIdByEnrollmentId = new Map(canonicalBundles.map((b) => [b.enrollment.id, b.subject.id]))
    const paperIdsBySubjectId = new Map(
      canonicalBundles.map((b) => [b.subject.id, new Set(b.subjectPapers.map((p) => p.id))])
    )
    const paperNumsBySubjectId = new Map(
      canonicalBundles.map((b) => [b.subject.id, new Set(b.subjectPapers.map((p) => p.paper_number))])
    )
    const chapterIdsBySubjectId = new Map(
      canonicalBundles.map((b) => [b.subject.id, new Set(b.chapters.map((c) => c.id))])
    )
    const allValidChapterIds = new Set(canonicalBundles.flatMap((b) => b.chapters.map((c) => c.id)))

    // 1. Validate subjectEnrollments keys, route/stage/unlock coherence, and paper combinations
    let activeCount = 0
    for (const [subjectId, enr] of Object.entries(subjectEnrollments) as Array<[string, DemoSubjectEnrollmentState]>) {
      const bundle = bundleBySubjectId.get(subjectId)
      if (!bundle) return null
      if (!enr.is_archived) activeCount += 1

      if (enr.study_route === 'as_only') {
        if (enr.current_stage !== 'as' || enr.a2_unlocked_at !== null || enr.a2_unlock_method !== null) {
          return null
        }
        if (enr.paper_selections.some((s) => s.stage === 'a2')) return null
      } else if (enr.study_route === 'full_level') {
        if (enr.current_stage !== 'full') return null
      } else {
        if (enr.current_stage !== 'as' && enr.current_stage !== 'a2') return null
        if (enr.current_stage === 'as' && (enr.a2_unlocked_at !== null || enr.a2_unlock_method !== null)) {
          return null
        }
        if (enr.current_stage === 'a2' && (!enr.a2_unlocked_at || !enr.a2_unlock_method)) {
          return null
        }
      }

      const validPaperNums = paperNumsBySubjectId.get(subjectId)!
      if (enr.paper_selections.some((s) => s.paper_number != null && !validPaperNums.has(s.paper_number))) {
        return null
      }
      if (!matchSavedCombination(bundle.subject.code, enr.study_route, enr.paper_selections)) {
        return null
      }
    }
    if (activeCount < 1 || activeCount > 5) {
      return null
    }

    // 2. Validate targetGrades & chapterProgress keys
    for (const subjectId of Object.keys(targetGrades)) {
      if (!bundleBySubjectId.has(subjectId)) return null
    }
    for (const chapterId of Object.keys(data.chapterProgress)) {
      if (!allValidChapterIds.has(chapterId)) return null
    }

    // 3. Validate stageResults ownership & stage coherence
    for (const sr of stageResults) {
      const subjectId = subjectIdByEnrollmentId.get(sr.user_subject_id)
      if (!subjectId || !subjectEnrollments[subjectId]) return null
      if (sr.stage === 'a2' && subjectEnrollments[subjectId].current_stage === 'as') return null
    }

    // 4. Validate papers, paperQuestions, and practiceSessions subject/paper/chapter references
    const paperById = new Map<string, (typeof data.papers)[number]>()
    for (const p of data.papers) {
      if (!bundleBySubjectId.has(p.subject_id)) return null
      if (p.subject_paper_id && !paperIdsBySubjectId.get(p.subject_id)!.has(p.subject_paper_id)) {
        return null
      }
      paperById.set(p.id, p)
    }

    for (const q of data.paperQuestions) {
      const parent = paperById.get(q.paper_id)
      if (!parent || parent.subject_id !== q.subject_id) return null
      const validCh = chapterIdsBySubjectId.get(q.subject_id)!
      if (q.chapter_id !== null && !validCh.has(q.chapter_id)) return null
      if (q.chapter_ids.some((cid) => !validCh.has(cid))) return null
    }

    for (const s of data.practiceSessions) {
      if (!bundleBySubjectId.has(s.subject_id)) return null
      const validPapers = paperIdsBySubjectId.get(s.subject_id)!
      const validCh = chapterIdsBySubjectId.get(s.subject_id)!
      if (s.subject_paper_id && !validPapers.has(s.subject_paper_id)) return null
      for (const item of s.items) {
        if (item.session_id !== s.id) return null
        if (item.subject_paper_id && !validPapers.has(item.subject_paper_id)) return null
        if (item.chapter_ids.some((cid) => !validCh.has(cid))) return null
      }
    }

    return {
      ...data,
      schemaVersion: DEMO_SCHEMA_VERSION,
      targetGrades,
      subjectEnrollments,
      stageResults,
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

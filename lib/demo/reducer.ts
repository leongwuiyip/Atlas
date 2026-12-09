import type { CompleteMissionResult, DailyMission } from '@/lib/actions/dashboard'
import {
  applyMissionCompletion,
  applyMissionReplace,
  applyMissionUndo,
} from '@/lib/dashboard-state'
import { isMissionUndoAvailable } from '@/lib/mission-undo'
import { withPracticeEligibility } from '@/lib/practice-analytics'
import { computeLevel, computeLevelTitle } from '@/lib/xp'
import type { PaperWithSubject } from '@/types'
import type { NotesStatus, PaperSession, PaperStage, ReplaceMissionResult, UndoMissionResult } from '@/types/database'
import type { PracticeCreateInput, PracticeSessionRead } from '@/types/practice-sessions'
import { buildDemoCatalogue, DEMO_USER_ID } from './seed'
import type { DemoPaperQuestion, DemoState } from './types'

export interface DemoFullPaperInput {
  subjectId: string
  stage: PaperStage
  subjectPaperId: string | null
  paperNumber: number | null
  paperCode: string
  year: number
  session: PaperSession
  attemptedAt: string
  scoreRaw: number
  scoreMax: number
  timeTakenMins: number | null
  notes: string | null
  questions: {
    questionNumber: string
    chapterId: string | null
    marksObtained: number
    marksAvailable: number
  }[]
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function demoCompleteMission(
  state: DemoState,
  missionId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; result?: CompleteMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }
  if (mission.status === 'completed') return { nextState: state, error: 'Mission is already completed.' }

  const pendingCount = state.missions.filter((m) => m.status === 'pending').length
  const dailyBonus = pendingCount === 1 ? 25 : 0
  const missionXp = mission.xp_reward
  const totalAwarded = missionXp + dailyBonus
  const newTotalXp = state.profile.total_xp + totalAwarded
  const oldLevel = state.profile.current_level
  const newLevel = computeLevel(newTotalXp)
  const levelTitle = computeLevelTitle(newLevel)

  const result: CompleteMissionResult = {
    xp_awarded: totalAwarded,
    mission_xp: missionXp,
    daily_bonus_xp: dailyBonus,
    achievement_xp: 0,
    streak_bonus_xp: 0,
    total_xp_awarded: totalAwarded,
    new_total_xp: newTotalXp,
    new_level: newLevel,
    level_title: levelTitle,
    levelled_up: newLevel > oldLevel,
    streak_days: state.streak.current,
    achievements_unlocked: [],
  }

  const applied = applyMissionCompletion(
    {
      profile: state.profile,
      streak: state.streak,
      missions: state.missions,
    },
    missionId,
    result,
    nowIso
  )

  return {
    nextState: {
      ...state,
      profile: {
        ...state.profile,
        total_xp: applied.profile.total_xp,
        current_level: applied.profile.current_level,
        level_title: applied.profile.level_title,
      },
      streak: applied.streak,
      missions: applied.missions,
    },
    result,
  }
}

export function demoUndoMission(
  state: DemoState,
  missionId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; result?: UndoMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }
  if (mission.status !== 'completed') return { nextState: state, error: 'Mission is not completed.' }
  if (!isMissionUndoAvailable(mission.completed_at)) {
    return { nextState: state, error: 'Undo window expired.' }
  }

  // Reverse mission XP (plus daily bonus if all missions were completed)
  const allCompleted = state.missions.every((m) => m.status === 'completed')
  const dailyBonusReversed = allCompleted ? 25 : 0
  const xpReversed = Math.min(state.profile.total_xp, mission.xp_reward + dailyBonusReversed)
  const newTotalXp = Math.max(0, state.profile.total_xp - xpReversed)
  const newLevel = computeLevel(newTotalXp)
  const levelTitle = computeLevelTitle(newLevel)

  const result: UndoMissionResult = {
    mission_status: 'pending',
    xp_reversed: xpReversed,
    mission_xp_reversed: mission.xp_reward,
    daily_bonus_xp_reversed: dailyBonusReversed,
    achievement_xp_reversed: 0,
    streak_bonus_xp_reversed: 0,
    new_total_xp: newTotalXp,
    new_level: newLevel,
    level_title: levelTitle,
    streak_days: state.streak.current,
  }

  const applied = applyMissionUndo(
    {
      profile: state.profile,
      streak: state.streak,
      missions: state.missions,
    },
    missionId,
    result,
    nowIso
  )

  return {
    nextState: {
      ...state,
      profile: {
        ...state.profile,
        total_xp: applied.profile.total_xp,
        current_level: applied.profile.current_level,
        level_title: applied.profile.level_title,
      },
      streak: applied.streak,
      missions: applied.missions,
    },
    result,
  }
}

export function demoReplaceMission(
  state: DemoState,
  missionId: string
): { nextState: DemoState; result?: ReplaceMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }
  if (mission.status === 'completed') {
    return { nextState: state, error: 'Completed missions cannot be replaced.' }
  }

  const [nextReplacement, ...restPool] = state.replacementPool
  if (!nextReplacement) {
    return { nextState: state, error: 'No more replacement missions in this demo set.' }
  }

  const recycledOld: DailyMission = {
    ...mission,
    status: 'pending',
    completed_at: null,
  }

  const replacementMission: DailyMission = {
    ...nextReplacement,
    mission_date: mission.mission_date,
    status: 'pending',
    completed_at: null,
  }

  const result: ReplaceMissionResult = {
    success: true,
    replaced_mission_id: mission.id,
    new_mission: replacementMission as unknown as ReplaceMissionResult['new_mission'],
  }

  const applied = applyMissionReplace(
    {
      profile: state.profile,
      streak: state.streak,
      missions: state.missions,
    },
    missionId,
    result
  )

  return {
    nextState: {
      ...state,
      missions: applied.missions,
      replacementPool: [...restPool, recycledOld],
    },
    result,
  }
}

export function demoUpdateChapterNotes(
  state: DemoState,
  chapterId: string,
  notesStatus: NotesStatus,
  nowIso = new Date().toISOString()
): DemoState {
  const existing = state.chapterProgress[chapterId] ?? {
    notes_status: 'none' as const,
    confidence: null,
    updated_at: nowIso,
  }

  return {
    ...state,
    chapterProgress: {
      ...state.chapterProgress,
      [chapterId]: {
        ...existing,
        notes_status: notesStatus,
        updated_at: nowIso,
      },
    },
  }
}

export function demoUpdateChapterConfidence(
  state: DemoState,
  chapterId: string,
  confidence: number | null,
  nowIso = new Date().toISOString()
): DemoState {
  const existing = state.chapterProgress[chapterId] ?? {
    notes_status: 'none' as const,
    confidence: null,
    updated_at: nowIso,
  }

  return {
    ...state,
    chapterProgress: {
      ...state.chapterProgress,
      [chapterId]: {
        ...existing,
        confidence,
        updated_at: nowIso,
      },
    },
  }
}

export function demoLogFullPaper(
  state: DemoState,
  input: DemoFullPaperInput,
  nowIso = new Date().toISOString()
): { nextState: DemoState; paperId?: string; error?: string } {
  const bundles = buildDemoCatalogue(state.seedDate)
  const bundle = bundles.find((b) => b.subject.id === input.subjectId)
  if (!bundle) return { nextState: state, error: 'Selected subject is not in this demo.' }

  if (!Number.isFinite(input.scoreMax) || input.scoreMax <= 0) {
    return { nextState: state, error: 'Maximum marks must be greater than 0.' }
  }
  if (!Number.isFinite(input.scoreRaw) || input.scoreRaw < 0 || input.scoreRaw > input.scoreMax) {
    return { nextState: state, error: 'Obtained marks must be between 0 and maximum marks.' }
  }

  const paperId = makeId('demo-paper')
  const accuracyPct = Math.round((input.scoreRaw / input.scoreMax) * 1000) / 10

  const newPaper: PaperWithSubject = {
    id: paperId,
    user_id: DEMO_USER_ID,
    subject_id: input.subjectId,
    subject_paper_id: input.subjectPaperId,
    paper_code: input.paperCode.trim(),
    year: input.year,
    session: input.session,
    paper_number: input.paperNumber,
    attempted_at: input.attemptedAt,
    score_raw: input.scoreRaw,
    score_max: input.scoreMax,
    accuracy_pct: accuracyPct,
    time_taken_mins: input.timeTakenMins,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    stage: input.stage,
    created_at: nowIso,
    subjects: {
      name: bundle.subject.name,
      color_hex: bundle.subject.color_hex,
      code: bundle.subject.code ?? '',
    },
  }

  const newQuestions: DemoPaperQuestion[] = input.questions
    .filter((q) => q.marksAvailable > 0 && q.marksObtained >= 0 && q.marksObtained <= q.marksAvailable)
    .map((q) => ({
      id: makeId('demo-pq'),
      paper_id: paperId,
      subject_id: input.subjectId,
      chapter_id: q.chapterId,
      chapter_ids: q.chapterId ? [q.chapterId] : [],
      marks_obtained: q.marksObtained,
      marks_available: q.marksAvailable,
    }))

  const newXp = state.profile.total_xp + 25
  const newLevel = computeLevel(newXp)

  return {
    nextState: {
      ...state,
      profile: {
        ...state.profile,
        total_xp: newXp,
        current_level: newLevel,
        level_title: computeLevelTitle(newLevel),
      },
      papers: [newPaper, ...state.papers],
      paperQuestions: [...state.paperQuestions, ...newQuestions],
    },
    paperId,
  }
}

export function demoLogQuestionPractice(
  state: DemoState,
  input: PracticeCreateInput,
  nowIso = new Date().toISOString()
): { nextState: DemoState; sessionId?: string; error?: string } {
  const bundles = buildDemoCatalogue(state.seedDate)
  const bundle = bundles.find((b) => b.subject.id === input.subjectId)
  if (!bundle) return { nextState: state, error: 'Selected subject is not in this demo.' }
  if (!input.items.length) return { nextState: state, error: 'Add at least one question item.' }

  let totalRaw = 0
  let totalMax = 0
  const sessionId = makeId('demo-ps')

  const parentProv = input.provenance
  const parentPaper = parentProv?.subjectPaperId
    ? bundle.subjectPapers.find((sp) => sp.id === parentProv.subjectPaperId)
    : undefined

  const items: PracticeSessionRead['items'] = input.items.map((item, idx) => {
    totalRaw += item.marksObtained
    totalMax += item.marksAvailable

    const itemProv =
      item.provenanceMode === 'inherit'
        ? parentProv
        : item.provenanceMode === 'override'
          ? item.provenance
          : undefined

    const itemPaperId =
      item.provenanceMode === 'none'
        ? null
        : (itemProv?.subjectPaperId ?? null)
    const itemPaper = itemPaperId
      ? bundle.subjectPapers.find((sp) => sp.id === itemPaperId)
      : undefined

    const itemSourceLabel =
      item.provenanceMode === 'none'
        ? (item.provenance?.sourceLabel ?? null)
        : (itemProv?.sourceLabel ?? null)

    return {
      id: makeId(`demo-psi-${idx + 1}`),
      session_id: sessionId,
      item_order: item.itemOrder ?? idx + 1,
      question_label: item.questionLabel ?? null,
      marks_obtained: item.marksObtained,
      marks_available: item.marksAvailable,
      notes: item.notes ?? null,
      subject_paper_id: itemPaperId,
      paper_number: itemPaper?.paper_number ?? (item.provenanceMode !== 'none' ? (itemProv?.paperNumber ?? null) : null),
      exam_year: item.provenanceMode !== 'none' ? (itemProv?.examYear ?? null) : null,
      exam_series: item.provenanceMode !== 'none' ? (itemProv?.examSeries ?? null) : null,
      exam_variant: item.provenanceMode !== 'none' ? (itemProv?.examVariant ?? null) : null,
      source_label: itemSourceLabel,
      provenance_mode: item.provenanceMode,
      created_at: nowIso,
      chapter_ids: item.chapterIds,
      eligible_for_readiness: true,
      eligibility_reason: 'eligible',
    }
  })

  if (totalMax <= 0) {
    return { nextState: state, error: 'Total available marks must be greater than 0.' }
  }

  const rawSession: Omit<PracticeSessionRead, 'eligible_score_raw' | 'eligible_score_max' | 'eligible_for_readiness' | 'route_status'> = {
    id: sessionId,
    user_id: DEMO_USER_ID,
    subject_id: input.subjectId,
    stage: input.stage,
    session_date: input.sessionDate,
    title: input.title ?? null,
    duration_mins: input.durationMins ?? null,
    notes: input.notes ?? null,
    total_score_raw: totalRaw,
    total_score_max: totalMax,
    accuracy_pct: Math.round((totalRaw / totalMax) * 1000) / 10,
    subject_paper_id: parentProv?.subjectPaperId ?? null,
    paper_number: parentPaper?.paper_number ?? parentProv?.paperNumber ?? null,
    exam_year: parentProv?.examYear ?? null,
    exam_series: parentProv?.examSeries ?? null,
    exam_variant: parentProv?.examVariant ?? null,
    source_label: parentProv?.sourceLabel ?? null,
    created_at: nowIso,
    updated_at: nowIso,
    items,
  }

  const normalized = withPracticeEligibility(rawSession, bundle.routeContext)
  const newXp = state.profile.total_xp + 15
  const newLevel = computeLevel(newXp)

  return {
    nextState: {
      ...state,
      profile: {
        ...state.profile,
        total_xp: newXp,
        current_level: newLevel,
        level_title: computeLevelTitle(newLevel),
      },
      practiceSessions: [normalized, ...state.practiceSessions],
    },
    sessionId,
  }
}

export function demoDeletePaper(state: DemoState, paperId: string): DemoState {
  return {
    ...state,
    papers: state.papers.filter((p) => p.id !== paperId),
    paperQuestions: state.paperQuestions.filter((q) => q.paper_id !== paperId),
  }
}

export function demoDeletePracticeSession(state: DemoState, sessionId: string): DemoState {
  return {
    ...state,
    practiceSessions: state.practiceSessions.filter((s) => s.id !== sessionId),
  }
}

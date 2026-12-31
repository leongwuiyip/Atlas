import { dateInTimeZone } from '@/lib/date'
import { z } from 'zod'
import type { CompleteMissionResult, DailyMission } from '@/lib/actions/dashboard'
import {
  applyMissionCompletion,
  applyMissionReplace,
  applyMissionUndo,
} from '@/lib/dashboard-state'
import { evaluateDemoAchievements } from './achievements'
import { isMissionUndoAvailable } from '@/lib/mission-undo'
import { eligiblePracticeChapterIds, withPracticeEligibility } from '@/lib/practice-analytics'
import { canAddSubject, canRemoveSubject } from '@/lib/subject-management'
import { computeLevel, computeLevelTitle } from '@/lib/xp'
import {
  getFixedSubjectCombinations,
  getSubjectCombinations,
  isElectiveSubject,
  matchSavedCombination,
} from '@/components/subjects/paper-selection-panel'
import type {
  A2TransitionInput,
  PaperSelectionInput,
  PaperWithSubject,
  SaveManualA2PreviewAsResultInput,
  StudyRoute,
  SubjectStage,
  SubjectStageResult,
  TargetGrade,
} from '@/types'
import type { NotesStatus, PaperSession, PaperStage, ReplaceMissionResult, UndoMissionResult } from '@/types/database'
import type { PracticeCreateInput, PracticeSessionRead, PracticeUpdateInput } from '@/types/practice-sessions'
import { generateDemoDailyMissionsForDate, selectDemoReplacementMission } from './missions'
import { buildDemoCatalogue, DEMO_USER_ID } from './seed'
import {
  DEMO_PAPER_VARIANTS,
  getDemoEligiblePapersForStage,
  getDemoOpenStages,
  resolveDemoPaperBreakdownEligibility,
  validateDemoPaperCode,
  type DemoPaperVariant,
} from './selectors'
import { validateDemoStateForPersistence } from './storage'
import type {
  DemoPaperQuestion,
  DemoState,
  DemoStreak,
  DemoSubjectBundle,
  DemoSubjectEnrollmentState,
  DemoXpEvent,
} from './types'

export interface DemoFullPaperInput {
  subjectId: string
  stage: PaperStage
  subjectPaperId: string | null
  paperNumber: number | null
  variant?: number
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

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  if (!Number.isFinite(ms)) return isoDate
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10)
}

export function updateDemoStreak(
  streak: DemoStreak,
  localToday: string,
  missionId: string | null,
  attempt: number | null,
  nowIso: string
): { nextStreak: DemoStreak; milestoneEvent: DemoXpEvent | null } {
  if (streak.last_date === localToday) {
    return {
      nextStreak: { ...streak, active_today: true },
      milestoneEvent: null,
    }
  }

  const localYesterday = shiftIsoDate(localToday, -1)
  if (streak.last_date === localYesterday) {
    const nextCurrent = streak.current + 1
    const nextLongest = Math.max(streak.longest, nextCurrent)
    let milestoneEvent: DemoXpEvent | null = null
    if (nextCurrent === 7) {
      milestoneEvent = {
        id: makeId('demo-xp'),
        event_type: 'streak_bonus_7',
        xp_amount: 150,
        reference_id: missionId,
        completion_attempt: attempt,
        bonus: null,
        achievement_key: null,
        created_at: nowIso,
      }
    } else if (nextCurrent === 30) {
      milestoneEvent = {
        id: makeId('demo-xp'),
        event_type: 'streak_bonus_30',
        xp_amount: 500,
        reference_id: missionId,
        completion_attempt: attempt,
        bonus: null,
        achievement_key: null,
        created_at: nowIso,
      }
    } else if (nextCurrent === 100) {
      milestoneEvent = {
        id: makeId('demo-xp'),
        event_type: 'streak_bonus_100',
        xp_amount: 2000,
        reference_id: missionId,
        completion_attempt: attempt,
        bonus: null,
        achievement_key: null,
        created_at: nowIso,
      }
    }

    return {
      nextStreak: {
        current: nextCurrent,
        longest: nextLongest,
        last_date: localToday,
        active_today: true,
      },
      milestoneEvent,
    }
  }

  return {
    nextStreak: {
      current: 1,
      longest: Math.max(streak.longest, 1),
      last_date: localToday,
      active_today: true,
    },
    milestoneEvent: null,
  }
}

export function recalculateDemoStreak(state: DemoState, localToday: string): DemoStreak {
  const activeDates = new Set<string>()
  for (const m of state.missions) {
    if (m.status === 'completed') activeDates.add(m.mission_date)
  }
  for (const p of state.papers) {
    activeDates.add(p.attempted_at)
  }

  const sorted = Array.from(activeDates).sort()
  let longestRun = 0
  let run = 0
  let prev: string | null = null
  for (const d of sorted) {
    if (prev && shiftIsoDate(prev, 1) === d) {
      run += 1
    } else {
      run = 1
    }
    if (run > longestRun) longestRun = run
    prev = d
  }

  const localYesterday = shiftIsoDate(localToday, -1)
  const hasToday = activeDates.has(localToday)
  const hasYesterday = activeDates.has(localYesterday)
  let current = 0
  let lastDate: string | null = sorted.length > 0 ? sorted[sorted.length - 1] : null

  if (hasToday) {
    lastDate = localToday
    let cursor = localToday
    while (activeDates.has(cursor)) {
      current += 1
      cursor = shiftIsoDate(cursor, -1)
    }
  } else if (hasYesterday) {
    lastDate = localYesterday
    let cursor = localYesterday
    while (activeDates.has(cursor)) {
      current += 1
      cursor = shiftIsoDate(cursor, -1)
    }
  }

  return {
    current,
    longest: Math.max(state.streak.longest, longestRun),
    last_date: lastDate,
    active_today: hasToday,
  }
}

export function demoCompleteMission(
  state: DemoState,
  missionId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; result?: CompleteMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }
  if (mission.status === 'completed') return { nextState: state, error: 'Mission is already completed.' }
  if (mission.status !== 'pending') return { nextState: state, error: 'Only pending missions can be completed.' }

  const localToday = dateInTimeZone(new Date(nowIso), state.profile.timezone)
  if (mission.mission_date !== localToday) {
    return { nextState: state, error: 'Missions can only be completed on their scheduled local calendar day.' }
  }

  // Inaccessible chapter guard mirroring SQL complete_mission
  if (mission.target_entity_type === 'chapter' && mission.target_entity_id) {
    const activeBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
    const accessible = activeBundles.some((b) =>
      b.routeContext.chapters.some(
        (ch) =>
          ch.id === mission.target_entity_id &&
          ch.isActive &&
          (ch.stage === 'as' ||
            ch.stage === 'shared' ||
            (ch.stage === 'a2' && (b.enrollment.current_stage === 'a2' || b.enrollment.current_stage === 'full')) ||
            (ch.stage === 'route_dependent' &&
              b.paperSelections.some(
                (sel) =>
                  (sel.stage === 'as' ||
                    (sel.stage === 'a2' &&
                      (b.enrollment.current_stage === 'a2' || b.enrollment.current_stage === 'full'))) &&
                  ((sel.subject_paper_id !== null && ch.paperIds.includes(sel.subject_paper_id)) ||
                    sel.component_name === ch.component)
              )))
      )
    )
    if (!accessible) {
      return { nextState: state, error: 'Mission target chapter is no longer accessible.' }
    }
  }

  const attempt = ((mission as DailyMission & { completion_attempt?: number }).completion_attempt ?? 0) + 1
  const newEvents: DemoXpEvent[] = []
  const missionXp = mission.xp_reward
  newEvents.push({
    id: makeId('demo-xp'),
    event_type: 'mission_complete',
    xp_amount: missionXp,
    reference_id: missionId,
    completion_attempt: attempt,
    bonus: null,
    achievement_key: null,
    created_at: nowIso,
  })

  // Daily bonus (+25) when no OTHER pending mission remains for this local calendar day
  const otherPendingToday = state.missions.some(
    (m) => m.id !== missionId && m.mission_date === localToday && m.status === 'pending'
  )
  const dailyBonus = otherPendingToday ? 0 : 25
  if (dailyBonus > 0) {
    newEvents.push({
      id: makeId('demo-xp'),
      event_type: 'mission_complete',
      xp_amount: dailyBonus,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: 'all_missions_complete',
      achievement_key: null,
      created_at: nowIso,
    })
  }

  const { nextStreak, milestoneEvent } = updateDemoStreak(
    state.streak,
    localToday,
    missionId,
    attempt,
    nowIso
  )
  const streakBonusXp = milestoneEvent ? milestoneEvent.xp_amount : 0
  if (milestoneEvent) newEvents.push(milestoneEvent)

  // Touch last_reviewed_at on target chapter (not reversed on undo, matching SQL)
  const nextChapterProgress = { ...state.chapterProgress }
  if (mission.target_entity_type === 'chapter' && mission.target_entity_id) {
    const existingProg = nextChapterProgress[mission.target_entity_id] ?? {
      notes_status: 'none' as const,
      confidence: null,
      updated_at: nowIso,
      revision_count: 0,
    }
    nextChapterProgress[mission.target_entity_id] = {
      ...existingProg,
      last_reviewed_at: nowIso,
    }
  }

  const updatedMissions = state.missions.map((m) =>
    m.id === missionId
      ? { ...m, status: 'completed' as const, completed_at: nowIso, completion_attempt: attempt }
      : m
  )

  const preAchXp = state.profile.total_xp + missionXp + dailyBonus + streakBonusXp
  const preAchLevel = computeLevel(preAchXp)
  const preliminaryState: DemoState = {
    ...state,
    profile: {
      ...state.profile,
      total_xp: preAchXp,
      current_level: preAchLevel,
      level_title: computeLevelTitle(preAchLevel),
    },
    streak: nextStreak,
    missions: updatedMissions,
    chapterProgress: nextChapterProgress,
    xpEvents: [...state.xpEvents, ...newEvents],
  }

  const unlockedList = evaluateDemoAchievements(preliminaryState, nowIso)
  let achievementXp = 0
  const nextUnlocked = [...state.unlockedAchievements]
  for (const ach of unlockedList) {
    achievementXp += ach.xp
    nextUnlocked.push({ key: ach.key, unlocked_at: nowIso })
    newEvents.push({
      id: makeId('demo-xp'),
      event_type: 'achievement_unlock',
      xp_amount: ach.xp,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: null,
      achievement_key: ach.key,
      created_at: nowIso,
    })
  }

  const totalAwarded = missionXp + dailyBonus + streakBonusXp + achievementXp
  const newTotalXp = state.profile.total_xp + totalAwarded
  const oldLevel = state.profile.current_level
  const newLevel = computeLevel(newTotalXp)
  const levelTitle = computeLevelTitle(newLevel)

  const result: CompleteMissionResult = {
    xp_awarded: totalAwarded,
    mission_xp: missionXp,
    daily_bonus_xp: dailyBonus,
    achievement_xp: achievementXp,
    streak_bonus_xp: streakBonusXp,
    total_xp_awarded: totalAwarded,
    new_total_xp: newTotalXp,
    new_level: newLevel,
    level_title: levelTitle,
    levelled_up: newLevel > oldLevel,
    streak_days: nextStreak.current,
    achievements_unlocked: unlockedList,
  }

  const applied = applyMissionCompletion(
    {
      profile: state.profile,
      streak: nextStreak,
      missions: updatedMissions,
    },
    missionId,
    result,
    nowIso
  )

  const nextState: DemoState = {
    ...state,
    profile: {
      ...state.profile,
      total_xp: applied.profile.total_xp,
      current_level: applied.profile.current_level,
      level_title: applied.profile.level_title,
    },
    streak: {
      ...applied.streak,
      current: nextStreak.current,
      longest: nextStreak.longest,
      last_date: nextStreak.last_date,
      active_today: nextStreak.active_today,
    },
    missions: applied.missions,
    chapterProgress: nextChapterProgress,
    xpEvents: [...state.xpEvents, ...newEvents],
    unlockedAchievements: nextUnlocked,
  }
  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, result }
}

export function demoUndoMission(
  state: DemoState,
  missionId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; result?: UndoMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }

  const attempt = (mission as DailyMission & { completion_attempt?: number }).completion_attempt ?? 1
  if (
    state.xpEvents.some(
      (ev) =>
        ev.event_type === 'mission_undo' &&
        ev.reference_id === missionId &&
        ev.completion_attempt === attempt
    )
  ) {
    return { nextState: state, error: 'This mission has already been undone.' }
  }

  if (mission.status !== 'completed') return { nextState: state, error: 'Mission is not completed.' }

  const localToday = dateInTimeZone(new Date(nowIso), state.profile.timezone)
  if (mission.mission_date !== localToday) {
    return { nextState: state, error: 'Undo is only allowed on the same local calendar day.' }
  }

  const nowMs = Date.parse(nowIso)
  if (!isMissionUndoAvailable(mission.completed_at, Number.isFinite(nowMs) ? nowMs : Date.now())) {
    return { nextState: state, error: 'Undo window expired.' }
  }

  const attemptEvents = state.xpEvents.filter(
    (ev) => ev.reference_id === missionId && ev.completion_attempt === attempt
  )

  const missionXpReversed = attemptEvents
    .filter((ev) => ev.event_type === 'mission_complete' && !ev.bonus)
    .reduce((s, ev) => s + ev.xp_amount, 0)
  const dailyBonusReversed = attemptEvents
    .filter((ev) => ev.event_type === 'mission_complete' && ev.bonus === 'all_missions_complete')
    .reduce((s, ev) => s + ev.xp_amount, 0)

  const achEvents = attemptEvents.filter((ev) => ev.event_type === 'achievement_unlock')
  const achReversed = achEvents.reduce((s, ev) => s + ev.xp_amount, 0)
  const reversedAchKeys = new Set(
    achEvents.map((ev) => ev.achievement_key).filter((k): k is string => Boolean(k))
  )

  const streakBonusEvents = attemptEvents.filter(
    (ev) =>
      ev.event_type === 'streak_bonus_7' ||
      ev.event_type === 'streak_bonus_30' ||
      ev.event_type === 'streak_bonus_100'
  )
  const streakBonusReversed = streakBonusEvents.reduce((s, ev) => s + ev.xp_amount, 0)

  const undoEvents: DemoXpEvent[] = []
  if (missionXpReversed > 0) {
    undoEvents.push({
      id: makeId('demo-xp-undo'),
      event_type: 'mission_undo',
      xp_amount: -missionXpReversed,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: null,
      achievement_key: null,
      created_at: nowIso,
    })
  }
  if (dailyBonusReversed > 0) {
    undoEvents.push({
      id: makeId('demo-xp-undo'),
      event_type: 'mission_undo',
      xp_amount: -dailyBonusReversed,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: 'all_missions_complete',
      achievement_key: null,
      created_at: nowIso,
    })
  }
  for (const ae of achEvents) {
    undoEvents.push({
      id: makeId('demo-xp-undo'),
      event_type: 'mission_undo',
      xp_amount: -ae.xp_amount,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: null,
      achievement_key: ae.achievement_key ?? null,
      created_at: nowIso,
    })
  }
  for (const se of streakBonusEvents) {
    undoEvents.push({
      id: makeId('demo-xp-undo'),
      event_type: 'mission_undo',
      xp_amount: -se.xp_amount,
      reference_id: missionId,
      completion_attempt: attempt,
      bonus: se.event_type,
      achievement_key: null,
      created_at: nowIso,
    })
  }

  const totalReversed =
    missionXpReversed + dailyBonusReversed + achReversed + streakBonusReversed
  const newTotalXp = Math.max(0, state.profile.total_xp - totalReversed)
  const newLevel = computeLevel(newTotalXp)
  const levelTitle = computeLevelTitle(newLevel)

  const restoredMissions = state.missions.map((m) =>
    m.id === missionId ? { ...m, status: 'pending' as const, completed_at: null } : m
  )
  const nextStreak = recalculateDemoStreak(
    { ...state, missions: restoredMissions },
    localToday
  )

  const result: UndoMissionResult = {
    mission_status: 'pending',
    xp_reversed: totalReversed,
    mission_xp_reversed: missionXpReversed,
    daily_bonus_xp_reversed: dailyBonusReversed,
    achievement_xp_reversed: achReversed,
    streak_bonus_xp_reversed: streakBonusReversed,
    new_total_xp: newTotalXp,
    new_level: newLevel,
    level_title: levelTitle,
    streak_days: nextStreak.current,
  }

  const applied = applyMissionUndo(
    {
      profile: state.profile,
      streak: nextStreak,
      missions: state.missions,
    },
    missionId,
    result,
    nowIso
  )

  const nextState: DemoState = {
    ...state,
    profile: {
      ...state.profile,
      total_xp: applied.profile.total_xp,
      current_level: applied.profile.current_level,
      level_title: applied.profile.level_title,
    },
    streak: nextStreak,
    missions: applied.missions.map((m) =>
      m.id === missionId ? { ...m, completion_attempt: attempt } : m
    ),
    xpEvents: [...state.xpEvents, ...undoEvents],
    unlockedAchievements: state.unlockedAchievements.filter(
      (ua) => !reversedAchKeys.has(ua.key)
    ),
  }
  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, result }
}

export function demoReplaceMission(
  state: DemoState,
  missionId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; result?: ReplaceMissionResult; error?: string } {
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return { nextState: state, error: 'Mission not found.' }
  if (mission.status === 'completed') {
    return { nextState: state, error: 'Completed missions cannot be replaced.' }
  }
  if (mission.status !== 'pending') {
    return { nextState: state, error: 'Only pending missions can be replaced.' }
  }

  const activeBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const activeSubjectIds = new Set(
    activeBundles
      .filter(
        (b) =>
          !b.enrollment.is_archived &&
          b.enrollment.study_route !== 'unconfirmed' &&
          Boolean(b.enrollment.exam_date && b.enrollment.exam_date > mission.mission_date)
      )
      .map((b) => b.subject.id)
  )
  const activePaperIds = new Set(
    activeBundles
      .filter((b) => activeSubjectIds.has(b.subject.id))
      .flatMap((b) => b.subjectPapers.map((sp) => sp.id))
  )
  const activeChapterIds = new Set(
    activeBundles
      .filter((b) => activeSubjectIds.has(b.subject.id))
      .flatMap((b) =>
        b.routeContext.chapters
          .filter((ch) => {
            if (!ch.isActive || !ch.stage) return false
            if (ch.stage === 'as' || ch.stage === 'shared') return true
            if (ch.stage === 'a2') {
              return (
                b.enrollment.current_stage === 'a2' ||
                b.enrollment.current_stage === 'full'
              )
            }
            return b.paperSelections.some(
              (sel) =>
                (sel.stage === 'as' ||
                  (sel.stage === 'a2' &&
                    (b.enrollment.current_stage === 'a2' ||
                      b.enrollment.current_stage === 'full'))) &&
                ((sel.subject_paper_id !== null && ch.paperIds.includes(sel.subject_paper_id)) ||
                  sel.component_name === ch.component)
            )
          })
          .map((ch) => ch.id)
      )
  )

  const allToday = state.missions.filter((m) => m.mission_date === mission.mission_date)
  const otherMissions = allToday.filter((m) => m.id !== mission.id && m.status !== 'skipped')
  const otherMinutes = otherMissions.reduce((acc, m) => acc + m.estimated_minutes, 0)
  const usedPairs = new Set(
    allToday.map((m) => `${m.type}:${m.target_entity_id ?? ''}`)
  )
  const activeTargets = new Set(
    otherMissions.map((m) => m.target_entity_id).filter((id): id is string => Boolean(id))
  )

  const replacementIdx = state.replacementPool.findIndex((candidate) => {
    if (candidate.status === 'skipped') return false
    if (usedPairs.has(`${candidate.type}:${candidate.target_entity_id ?? ''}`)) return false
    if (candidate.target_entity_id && activeTargets.has(candidate.target_entity_id)) return false
    if (otherMinutes + candidate.estimated_minutes > 120) return false
    if (
      candidate.type === 'attempt_paper' &&
      otherMissions.some((m) => m.type === 'attempt_paper')
    ) {
      return false
    }
    if (otherMissions.filter((m) => m.type === candidate.type).length >= 2) return false
    if (candidate.target_entity_type === 'subject' && candidate.target_entity_id) {
      return activeSubjectIds.has(candidate.target_entity_id)
    }
    if (candidate.subject_paper_id && !activePaperIds.has(candidate.subject_paper_id)) return false
    if (candidate.target_entity_type === 'chapter' && candidate.target_entity_id) {
      return activeChapterIds.has(candidate.target_entity_id)
    }
    return true
  })

  let nextReplacement: DailyMission | null = null
  let restPool = state.replacementPool
  if (replacementIdx !== -1) {
    nextReplacement = state.replacementPool[replacementIdx]
    restPool = state.replacementPool.filter((_, idx) => idx !== replacementIdx)
  } else {
    nextReplacement = selectDemoReplacementMission(state, mission, makeId, nowIso)
  }

  if (!nextReplacement) {
    return { nextState: state, error: 'No suitable replacement available for your active subjects.' }
  }

  const skippedOld: DailyMission = {
    ...mission,
    status: 'skipped',
    skipped_at: nowIso,
    skip_reason: 'replaced',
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

  let nextState: DemoState = {
    ...state,
    missions: [...applied.missions, skippedOld],
    replacementPool: restPool,
  }
  let check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    if (check.error.includes('storage limit')) {
      // At the exact MAX_SAVED_STATE_BYTES boundary, fall back to size-preserving pool swap
      nextState = {
        ...state,
        missions: applied.missions,
        replacementPool: [
          ...restPool,
          {
            ...mission,
            status: 'pending',
            completed_at: null,
          },
        ],
      }
      check = validateDemoStateForPersistence(nextState)
    }
    if (!check.ok) {
      return { nextState: state, error: check.error }
    }
  }

  return {
    nextState,
    result,
  }
}

export function demoRolloverDailyMissions(
  state: DemoState,
  localToday: string,
  nowIso = new Date().toISOString()
): DemoState {
  const hasTodayMissions = state.missions.some((m) => m.mission_date === localToday)
  if (hasTodayMissions) return state

  const generated = generateDemoDailyMissionsForDate(state, localToday, makeId, nowIso, 3)
  if (generated.length === 0) return state

  const yesterdayMs = Date.parse(`${localToday}T00:00:00Z`) - 86_400_000
  const localYesterday = Number.isFinite(yesterdayMs)
    ? new Date(yesterdayMs).toISOString().slice(0, 10)
    : null
  const streakKept =
    state.streak.last_date === localToday ||
    (localYesterday !== null && state.streak.last_date === localYesterday)

  const nextState: DemoState = {
    ...state,
    missions: [
      ...generated,
      ...state.missions.filter((m) => m.mission_date === localToday || m.status === 'completed'),
    ],
    streak: {
      ...state.streak,
      current: streakKept ? state.streak.current : 0,
      active_today: false,
    },
  }
  const check = validateDemoStateForPersistence(nextState)
  return check.ok ? nextState : state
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
    last_reviewed_at: null,
    revision_count: 0,
  }

  const localToday = dateInTimeZone(new Date(nowIso), state.profile.timezone)
  const newEvents: DemoXpEvent[] = []
  let nextStreak = state.streak
  let nextRevisionCount = existing.revision_count ?? 0
  // updateChapterStatus (`lib/actions/chapters.ts:27`) writes last_reviewed_at on every save.
  const nextLastReviewedAt = nowIso
  let xpDelta = 0

  if (notesStatus === 'complete' && existing.notes_status !== 'complete') {
    xpDelta = 50
    nextRevisionCount += 1
    newEvents.push({
      id: makeId('demo-xp'),
      event_type: 'notes_complete',
      xp_amount: 50,
      reference_id: chapterId,
      completion_attempt: null,
      bonus: null,
      achievement_key: null,
      created_at: nowIso,
    })
    const streakRes = updateDemoStreak(state.streak, localToday, null, null, nowIso)
    nextStreak = streakRes.nextStreak
    if (streakRes.milestoneEvent) {
      xpDelta += streakRes.milestoneEvent.xp_amount
      newEvents.push(streakRes.milestoneEvent)
    }
  } else if (notesStatus === 'in_progress' && existing.notes_status === 'none') {
    xpDelta = 10
    newEvents.push({
      id: makeId('demo-xp'),
      event_type: 'notes_in_progress',
      xp_amount: 10,
      reference_id: chapterId,
      completion_attempt: null,
      bonus: null,
      achievement_key: null,
      created_at: nowIso,
    })
  }

  const nextTotalXp = state.profile.total_xp + xpDelta
  const nextLevel = computeLevel(nextTotalXp)

  return {
    ...state,
    profile:
      xpDelta > 0
        ? {
            ...state.profile,
            total_xp: nextTotalXp,
            current_level: nextLevel,
            level_title: computeLevelTitle(nextLevel),
          }
        : state.profile,
    streak: nextStreak,
    xpEvents: newEvents.length > 0 ? [...state.xpEvents, ...newEvents] : state.xpEvents,
    chapterProgress: {
      ...state.chapterProgress,
      [chapterId]: {
        ...existing,
        notes_status: notesStatus,
        updated_at: nowIso,
        last_reviewed_at: nextLastReviewedAt,
        revision_count: nextRevisionCount,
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
    last_reviewed_at: null,
    revision_count: 0,
  }

  const changedWithValue = confidence !== existing.confidence && confidence !== null
  const xpDelta = changedWithValue ? 5 : 0
  const nextTotalXp = state.profile.total_xp + xpDelta
  const nextLevel = computeLevel(nextTotalXp)

  return {
    ...state,
    profile:
      xpDelta > 0
        ? {
            ...state.profile,
            total_xp: nextTotalXp,
            current_level: nextLevel,
            level_title: computeLevelTitle(nextLevel),
          }
        : state.profile,
    xpEvents: changedWithValue
      ? [
          ...state.xpEvents,
          {
            id: makeId('demo-xp'),
            event_type: 'confidence_update',
            xp_amount: 5,
            reference_id: chapterId,
            completion_attempt: null,
            bonus: null,
            achievement_key: null,
            created_at: nowIso,
          },
        ]
      : state.xpEvents,
    chapterProgress: {
      ...state.chapterProgress,
      [chapterId]: {
        ...existing,
        confidence,
        updated_at: nowIso,
        last_reviewed_at: changedWithValue ? nowIso : existing.last_reviewed_at ?? null,
      },
    },
  }
}

function validateDemoFullPaperInput(
  bundle: DemoSubjectBundle,
  input: DemoFullPaperInput
): { error?: string; resolvedPaper?: DemoSubjectBundle['subjectPapers'][number] } {
  if (!Number.isFinite(input.scoreMax) || input.scoreMax <= 0) {
    return { error: 'Maximum marks must be greater than 0.' }
  }
  if (!Number.isFinite(input.scoreRaw) || input.scoreRaw < 0 || input.scoreRaw > input.scoreMax) {
    return { error: 'Obtained marks must be between 0 and maximum marks.' }
  }

  const openStages = getDemoOpenStages(bundle)
  if (!openStages.includes(input.stage)) {
    return {
      error: `${input.stage.toUpperCase()} stage is not unlocked for ${bundle.subject.name} in this demo.`,
    }
  }

  const eligiblePapers = getDemoEligiblePapersForStage(bundle, input.stage)
  const resolvedPaper = input.subjectPaperId
    ? eligiblePapers.find((p) => p.id === input.subjectPaperId)
    : undefined
  if (!resolvedPaper) {
    return {
      error: `Selected paper is not valid for ${bundle.subject.name} (${input.stage.toUpperCase()}) on the demo route.`,
    }
  }

  if (!Number.isInteger(input.year) || input.year < 1990 || input.year > 2100) {
    return { error: 'Year must be between 1990 and 2100.' }
  }

  if (
    input.variant !== undefined &&
    (!Number.isInteger(input.variant) || !DEMO_PAPER_VARIANTS.includes(input.variant as DemoPaperVariant))
  ) {
    return { error: 'Paper variant must be an integer from 1 to 9.' }
  }

  const codeValidation = validateDemoPaperCode({
    paperCode: input.paperCode,
    subjectCode: bundle.subject.code,
    paperNumber: resolvedPaper.paper_number,
    variant: input.variant,
    year: input.year,
    session: input.session,
  })
  if (!codeValidation.ok) {
    return { error: codeValidation.error }
  }

  const expectedEncodedNumber = resolvedPaper.paper_number * 10 + codeValidation.variant
  if (
    input.paperNumber !== null &&
    input.paperNumber !== resolvedPaper.paper_number &&
    input.paperNumber !== expectedEncodedNumber
  ) {
    return {
      error: `Paper number does not match ${resolvedPaper.name} (Paper ${resolvedPaper.paper_number}, Variant ${codeValidation.variant}).`,
    }
  }

  if (input.questions.length > 0) {
    const eligibleIds = new Set(
      eligiblePracticeChapterIds(bundle.routeContext, input.stage, resolvedPaper.id)
    )
    let sumObtained = 0
    let sumAvailable = 0

    for (let i = 0; i < input.questions.length; i += 1) {
      const q = input.questions[i]
      if (!q.questionNumber || !q.questionNumber.trim()) {
        return { error: `Q${i + 1}: question number is required.` }
      }
      if (q.questionNumber.trim().length > 40) {
        return { error: `Q${i + 1}: question number must be 40 characters or fewer.` }
      }
      if (!Number.isFinite(q.marksAvailable) || q.marksAvailable <= 0) {
        return { error: `Q${i + 1}: max marks must be greater than 0.` }
      }
      if (!Number.isFinite(q.marksObtained) || q.marksObtained < 0 || q.marksObtained > q.marksAvailable) {
        return { error: `Q${i + 1}: marks obtained must be between 0 and max marks.` }
      }
      if (q.chapterId !== null && !eligibleIds.has(q.chapterId)) {
        return {
          error: 'Selected chapter is not eligible for this paper and stage.',
        }
      }
      sumObtained += q.marksObtained
      sumAvailable += q.marksAvailable
    }

    if (sumAvailable > input.scoreMax) {
      return {
        error: `Question available marks (${sumAvailable}) cannot exceed paper maximum (${input.scoreMax}).`,
      }
    }
    if (sumObtained > input.scoreRaw) {
      return {
        error: `Question obtained marks (${sumObtained}) cannot exceed paper score (${input.scoreRaw}).`,
      }
    }
    const remainingAvailable = input.scoreMax - sumAvailable
    const remainingObtained = input.scoreRaw - sumObtained
    if (remainingObtained > remainingAvailable) {
      return {
        error: `Remaining untagged marks (${remainingObtained}/${remainingAvailable}) cannot exceed remaining available marks.`,
      }
    }
  }

  return { resolvedPaper }
}

export function demoLogFullPaper(
  state: DemoState,
  input: DemoFullPaperInput,
  nowIso = new Date().toISOString()
): { nextState: DemoState; paperId?: string; error?: string } {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === input.subjectId)
  if (!bundle) return { nextState: state, error: 'Selected subject is not in this demo.' }

  const validation = validateDemoFullPaperInput(bundle, input)
  if (validation.error || !validation.resolvedPaper) {
    return { nextState: state, error: validation.error }
  }
  const resolvedPaper = validation.resolvedPaper

  const paperId = makeId('demo-paper')
  const accuracyPct = Math.round((input.scoreRaw / input.scoreMax) * 1000) / 10

  const newPaper: PaperWithSubject = {
    id: paperId,
    user_id: DEMO_USER_ID,
    subject_id: input.subjectId,
    subject_paper_id: resolvedPaper.id,
    paper_code: input.paperCode.trim(),
    year: input.year,
    session: input.session,
    paper_number: resolvedPaper.paper_number,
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
      question_number: q.questionNumber.trim(),
      chapter_id: q.chapterId,
      chapter_ids: q.chapterId ? [q.chapterId] : [],
      marks_obtained: q.marksObtained,
      marks_available: q.marksAvailable,
    }))

  const localToday = dateInTimeZone(new Date(nowIso), state.profile.timezone)
  const paperEvent: DemoXpEvent = {
    id: makeId('demo-xp'),
    event_type: 'paper_attempt',
    xp_amount: 75,
    reference_id: paperId,
    completion_attempt: null,
    bonus: null,
    achievement_key: null,
    created_at: nowIso,
  }
  const streakRes = updateDemoStreak(state.streak, localToday, null, null, nowIso)
  const addedEvents = streakRes.milestoneEvent ? [paperEvent, streakRes.milestoneEvent] : [paperEvent]
  const newXp =
    state.profile.total_xp + 75 + (streakRes.milestoneEvent ? streakRes.milestoneEvent.xp_amount : 0)
  const newLevel = computeLevel(newXp)

  const nextState: DemoState = {
    ...state,
    profile: {
      ...state.profile,
      total_xp: newXp,
      current_level: newLevel,
      level_title: computeLevelTitle(newLevel),
    },
    streak: streakRes.nextStreak,
    xpEvents: [...state.xpEvents, ...addedEvents],
    papers: [newPaper, ...state.papers],
    paperQuestions: [...state.paperQuestions, ...newQuestions],
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, paperId }
}

export function demoLogQuestionPractice(
  state: DemoState,
  input: PracticeCreateInput,
  nowIso = new Date().toISOString()
): { nextState: DemoState; sessionId?: string; error?: string } {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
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

  const nextState: DemoState = {
    ...state,
    practiceSessions: [normalized, ...state.practiceSessions],
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, sessionId }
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

const VALID_TARGET_GRADES = new Set<TargetGrade>(['A*', 'A', 'B', 'C', 'D', 'E'])

export function demoUpdateTargetGrade(
  state: DemoState,
  subjectId: string,
  grade: TargetGrade
): { nextState: DemoState; error?: string } {
  if (!VALID_TARGET_GRADES.has(grade)) {
    return { nextState: state, error: 'Invalid target grade.' }
  }
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  if (!bundles.some((b) => b.subject.id === subjectId)) {
    return { nextState: state, error: 'Selected subject is not in this demo.' }
  }
  return {
    nextState: {
      ...state,
      targetGrades: {
        ...state.targetGrades,
        [subjectId]: grade,
      },
    },
  }
}

export function demoUpdateQuestionPractice(
  state: DemoState,
  input: PracticeUpdateInput,
  nowIso = new Date().toISOString()
): { nextState: DemoState; error?: string } {
  const existing = state.practiceSessions.find((s) => s.id === input.sessionId)
  if (!existing) return { nextState: state, error: 'Practice session not found.' }
  if (!input.items.length) return { nextState: state, error: 'Add at least one question item.' }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === existing.subject_id)
  if (!bundle) return { nextState: state, error: 'Subject is not in this demo.' }

  let totalRaw = 0
  let totalMax = 0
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
      session_id: existing.id,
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
      created_at: existing.created_at,
      chapter_ids: item.chapterIds,
      eligible_for_readiness: true,
      eligibility_reason: 'eligible',
    }
  })

  if (totalMax <= 0) {
    return { nextState: state, error: 'Total available marks must be greater than 0.' }
  }

  const updatedRaw: Omit<PracticeSessionRead, 'eligible_score_raw' | 'eligible_score_max' | 'eligible_for_readiness' | 'route_status'> = {
    ...existing,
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
    updated_at: nowIso,
    items,
  }

  const normalized = withPracticeEligibility(updatedRaw, bundle.routeContext)

  const nextState: DemoState = {
    ...state,
    practiceSessions: state.practiceSessions.map((s) =>
      s.id === existing.id ? normalized : s
    ),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

function recomputeSubjectPracticeEligibility(
  state: DemoState,
  subjectId: string,
  nextEnrollments: Record<string, DemoSubjectEnrollmentState>
): PracticeSessionRead[] {
  const bundles = buildDemoCatalogue(state.seedDate, nextEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) return state.practiceSessions
  return state.practiceSessions.map((s) =>
    s.subject_id === subjectId ? withPracticeEligibility(s, bundle.routeContext) : s
  )
}

export function demoUpdateFullPaper(
  state: DemoState,
  paperId: string,
  input: DemoFullPaperInput
): { nextState: DemoState; error?: string } {
  const existing = state.papers.find((p) => p.id === paperId)
  if (!existing) return { nextState: state, error: 'Paper not found in demo.' }
  if (existing.paper_number === null) {
    return { nextState: state, error: 'Legacy papers without paper identity cannot be edited in demo mode.' }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === input.subjectId)
  if (!bundle) return { nextState: state, error: 'Selected subject is not active in this demo.' }

  const validation = validateDemoFullPaperInput(bundle, input)
  if (validation.error || !validation.resolvedPaper) {
    return { nextState: state, error: validation.error }
  }
  const resolvedPaper = validation.resolvedPaper

  const accuracyPct = Math.round((input.scoreRaw / input.scoreMax) * 1000) / 10
  const updatedPaper: PaperWithSubject = {
    ...existing,
    subject_id: input.subjectId,
    subject_paper_id: resolvedPaper.id,
    paper_code: input.paperCode.trim(),
    year: input.year,
    session: input.session,
    paper_number: resolvedPaper.paper_number,
    attempted_at: input.attemptedAt,
    score_raw: input.scoreRaw,
    score_max: input.scoreMax,
    accuracy_pct: accuracyPct,
    time_taken_mins: input.timeTakenMins,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    stage: input.stage,
    subjects: {
      name: bundle.subject.name,
      color_hex: bundle.subject.color_hex,
      code: bundle.subject.code ?? '',
    },
  }

  const nextQuestions: DemoPaperQuestion[] = input.questions.map((q) => ({
    id: makeId('demo-pq'),
    paper_id: paperId,
    subject_id: input.subjectId,
    question_number: q.questionNumber.trim(),
    chapter_id: q.chapterId,
    chapter_ids: q.chapterId ? [q.chapterId] : [],
    marks_obtained: q.marksObtained,
    marks_available: q.marksAvailable,
  }))

  const nextState: DemoState = {
    ...state,
    papers: state.papers.map((p) => (p.id === paperId ? updatedPaper : p)),
    paperQuestions: [
      ...state.paperQuestions.filter((q) => q.paper_id !== paperId),
      ...nextQuestions,
    ],
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoAddSubject(
  state: DemoState,
  subjectId: string
): { nextState: DemoState; enrollmentId?: string; error?: string } {
  const allCatalogue = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const targetBundle = allCatalogue.find((b) => b.subject.id === subjectId)
  if (!targetBundle) {
    return { nextState: state, error: 'Selected subject is not supported in this demo.' }
  }

  const existing = state.subjectEnrollments[subjectId]
  if (existing && !existing.is_archived) {
    return { nextState: state, error: `${targetBundle.subject.name} is already in your active study plan.` }
  }

  const activeCount = Object.values(state.subjectEnrollments).filter((e) => !e.is_archived).length
  if (!canAddSubject(activeCount)) {
    return { nextState: state, error: 'You can have up to 5 active subjects at a time.' }
  }

  const defaultCombos = getSubjectCombinations(targetBundle.subject.code, 'staged')
  const defaultSelections: PaperSelectionInput[] = defaultCombos[0]?.selections ?? []

  const nextEnrollment: DemoSubjectEnrollmentState = existing
    ? { ...existing, is_archived: false }
    : {
        is_archived: false,
        study_route: 'staged',
        current_stage: 'as',
        a2_unlocked_at: null,
        a2_unlock_method: null,
        exam_date: null,
        paper_selections: defaultSelections,
      }

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: nextEnrollment,
  }

  const nextState: DemoState = {
    ...state,
    subjectEnrollments: nextEnrollments,
    targetGrades: {
      ...state.targetGrades,
      [subjectId]: state.targetGrades[subjectId] ?? 'A',
    },
    practiceSessions: recomputeSubjectPracticeEligibility(state, subjectId, nextEnrollments),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, enrollmentId: targetBundle.enrollment.id }
}

export function demoArchiveSubject(
  state: DemoState,
  enrollmentOrSubjectId: string,
  nowIso = new Date().toISOString()
): { nextState: DemoState; error?: string } {
  const allCatalogue = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const targetBundle = allCatalogue.find(
    (b) => b.enrollment.id === enrollmentOrSubjectId || b.subject.id === enrollmentOrSubjectId
  )
  if (!targetBundle) {
    return { nextState: state, error: 'Subject enrollment not found in demo.' }
  }
  const subjectId = targetBundle.subject.id
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: `${targetBundle.subject.name} is already archived.` }
  }

  const activeCount = Object.values(state.subjectEnrollments).filter((e) => !e.is_archived).length
  if (!canRemoveSubject(activeCount)) {
    return { nextState: state, error: 'Keep at least 1 active subject in your study plan.' }
  }

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: {
      ...existing,
      is_archived: true,
    },
  }

  const subjectChapterIds = new Set(targetBundle.chapters.map((c) => c.id))
  const subjectPaperIds = new Set(targetBundle.subjectPapers.map((p) => p.id))
  const nextMissions = state.missions.map((m) => {
    if (m.status !== 'pending') return m
    const matchesSubject =
      (m.target_entity_type === 'subject' && m.target_entity_id === subjectId) ||
      (m.target_entity_type === 'chapter' &&
        m.target_entity_id !== null &&
        subjectChapterIds.has(m.target_entity_id)) ||
      (m.subject_paper_id !== null &&
        m.subject_paper_id !== undefined &&
        subjectPaperIds.has(m.subject_paper_id))
    if (!matchesSubject) return m
    return {
      ...m,
      status: 'skipped' as const,
      skip_reason: 'subject_archived',
      skipped_at: nowIso,
    }
  })

  const nextState: DemoState = {
    ...state,
    missions: nextMissions,
    subjectEnrollments: nextEnrollments,
    practiceSessions: recomputeSubjectPracticeEligibility(state, subjectId, nextEnrollments),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoConfigureSubjectRoute(
  state: DemoState,
  subjectId: string,
  route: StudyRoute,
  paperSelections: PaperSelectionInput[]
): { nextState: DemoState; error?: string } {
  if (route === 'unconfirmed') {
    return { nextState: state, error: 'Please choose a valid study route.' }
  }

  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  const code = bundle.subject.code
  let validatedSelections: PaperSelectionInput[]
  if (isElectiveSubject(code)) {
    const matched = matchSavedCombination(code, route, paperSelections)
    if (!matched) {
      return {
        nextState: state,
        error: 'Please select a valid paper combination for the chosen route.',
      }
    }
    validatedSelections = matched.selections
  } else {
    const fixedCombos = code ? getFixedSubjectCombinations(code, route) : []
    if (fixedCombos.length === 0) {
      return { nextState: state, error: `No valid combinations found for ${bundle.subject.name}.` }
    }
    if (paperSelections.length > 0) {
      const matched = matchSavedCombination(code, route, paperSelections)
      if (!matched) {
        return {
          nextState: state,
          error: 'Invalid paper selection combination for this subject and route.',
        }
      }
      validatedSelections = matched.selections
    } else {
      validatedSelections = fixedCombos[0].selections
    }
  }

  const preserveStagedA2 =
    route === 'staged' && existing.study_route === 'staged' && existing.current_stage === 'a2'
  const nextStage: SubjectStage = preserveStagedA2
    ? 'a2'
    : route === 'as_only'
      ? 'as'
      : route === 'staged'
        ? 'as'
        : 'full'

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: {
      ...existing,
      study_route: route,
      current_stage: nextStage,
      a2_unlocked_at: nextStage === 'a2' ? existing.a2_unlocked_at : null,
      a2_unlock_method: nextStage === 'a2' ? existing.a2_unlock_method : null,
      paper_selections: validatedSelections,
    },
  }

  const nextState: DemoState = {
    ...state,
    subjectEnrollments: nextEnrollments,
    practiceSessions: recomputeSubjectPracticeEligibility(state, subjectId, nextEnrollments),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoTransitionToA2(
  state: DemoState,
  subjectId: string,
  input: Omit<A2TransitionInput, 'userSubjectId'>,
  nowIso = new Date().toISOString()
): { nextState: DemoState; error?: string } {
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }
  if (existing.current_stage === 'a2' || existing.current_stage === 'full') {
    return { nextState: state, error: 'This subject has already unlocked A2 content.' }
  }
  if (existing.study_route !== 'staged' && existing.study_route !== 'as_only') {
    return { nextState: state, error: 'A2 transition is only available from AS or staged routes.' }
  }

  const resultFieldCount =
    (input.resultType !== undefined ? 1 : 0) +
    (input.scoreObtained !== undefined ? 1 : 0) +
    (input.scoreMaximum !== undefined ? 1 : 0) +
    (input.examSeries !== undefined ? 1 : 0) +
    (input.examYear !== undefined ? 1 : 0)

  if (resultFieldCount !== 0 && resultFieldCount !== 5) {
    return {
      nextState: state,
      error: 'All AS result fields (result type, obtained score, maximum score, exam series, and year) must be provided together.',
    }
  }

  const hasResult = resultFieldCount === 5

  if (input.unlockMethod === 'normal_transition' && !hasResult) {
    return {
      nextState: state,
      error: 'Standard A2 transition requires full AS result details.',
    }
  }

  if (hasResult) {
    if (
      !Number.isInteger(input.scoreObtained) ||
      !Number.isInteger(input.scoreMaximum) ||
      input.scoreObtained! < 0 ||
      input.scoreMaximum! <= 0 ||
      input.scoreObtained! > input.scoreMaximum!
    ) {
      return { nextState: state, error: 'Obtained score cannot exceed maximum score.' }
    }
    if (
      !Number.isInteger(input.examYear) ||
      input.examYear! < 1990 ||
      input.examYear! > 2100
    ) {
      return { nextState: state, error: 'Exam year must be between 1990 and 2100.' }
    }
    if (input.carryForward && input.resultType !== 'actual') {
      return {
        nextState: state,
        error: 'Carry-forward marks can only be set for actual AS examination results.',
      }
    }
  } else if (input.carryForward) {
    return {
      nextState: state,
      error: 'Carry-forward marks can only be set for actual AS examination results.',
    }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) return { nextState: state, error: 'Selected subject is not active in this demo.' }

  if (
    existing.study_route !== 'as_only' &&
    input.paperSelections &&
    input.paperSelections.length > 0
  ) {
    return {
      nextState: state,
      error: 'Cannot specify paper selections during A2 transition for this route; use Route & papers instead.',
    }
  }

  let nextSelections = existing.paper_selections
  if (existing.study_route === 'as_only') {
    const requested = input.paperSelections ?? []
    const matched = matchSavedCombination(bundle.subject.code, 'staged', requested)
    if (!matched) {
      return {
        nextState: state,
        error: 'Please select a valid staged paper combination before transitioning to A2.',
      }
    }
    nextSelections = matched.selections
  }

  let nextStageResults = state.stageResults
  if (hasResult) {
    const existingIdx = state.stageResults.findIndex(
      (r) =>
        r.user_subject_id === bundle.enrollment.id &&
        r.stage === 'as' &&
        r.result_type === input.resultType &&
        r.exam_series === input.examSeries &&
        r.exam_year === input.examYear
    )
    const nextRecord: SubjectStageResult = {
      id: existingIdx >= 0 ? state.stageResults[existingIdx].id : makeId('demo-ssr'),
      user_subject_id: bundle.enrollment.id,
      stage: 'as',
      result_type: input.resultType!,
      score_obtained: input.scoreObtained!,
      score_maximum: input.scoreMaximum!,
      exam_series: input.examSeries!,
      exam_year: input.examYear!,
      carry_forward: Boolean(input.carryForward),
      created_at: existingIdx >= 0 ? state.stageResults[existingIdx].created_at : nowIso,
      updated_at: nowIso,
    }
    nextStageResults =
      existingIdx >= 0
        ? state.stageResults.map((r, i) => (i === existingIdx ? nextRecord : r))
        : [nextRecord, ...state.stageResults]
  }

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: {
      ...existing,
      study_route: 'staged',
      current_stage: 'a2',
      a2_unlocked_at: nowIso,
      a2_unlock_method: input.unlockMethod,
      paper_selections: nextSelections,
    },
  }

  const nextState: DemoState = {
    ...state,
    subjectEnrollments: nextEnrollments,
    stageResults: nextStageResults,
    practiceSessions: recomputeSubjectPracticeEligibility(state, subjectId, nextEnrollments),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoSaveManualA2PreviewAsResult(
  state: DemoState,
  subjectId: string,
  input: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'>
): { nextState: DemoState; result?: SubjectStageResult; error?: string } {
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }
  if (
    existing.study_route !== 'staged' ||
    existing.current_stage !== 'a2' ||
    existing.a2_unlock_method !== 'manual'
  ) {
    return {
      nextState: state,
      error: 'Actual AS results can only be saved while in manual A2 preview.',
    }
  }
  if (
    !Number.isInteger(input.scoreObtained) ||
    !Number.isInteger(input.scoreMaximum) ||
    input.scoreObtained < 0 ||
    input.scoreMaximum <= 0 ||
    input.scoreMaximum > 32767 ||
    input.scoreObtained > input.scoreMaximum
  ) {
    return {
      nextState: state,
      error: 'Enter whole-number marks where obtained is between 0 and maximum.',
    }
  }
  if (
    !Number.isInteger(input.examYear) ||
    input.examYear < 1990 ||
    input.examYear > 2100
  ) {
    return { nextState: state, error: 'Exam year must be between 1990 and 2100.' }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  const nowIso = `${state.seedDate}T12:00:00.000Z`
  const carryForward = Boolean(input.carryForward)
  let nextRecord: SubjectStageResult
  let nextStageResults: SubjectStageResult[]

  if (input.resultId) {
    const targetIdx = state.stageResults.findIndex(
      (r) =>
        r.id === input.resultId &&
        r.user_subject_id === bundle.enrollment.id &&
        r.stage === 'as' &&
        r.result_type === 'actual'
    )
    if (targetIdx < 0) {
      return { nextState: state, error: 'Recorded actual AS result not found.' }
    }
    const duplicate = state.stageResults.some(
      (r) =>
        r.id !== input.resultId &&
        r.user_subject_id === bundle.enrollment.id &&
        r.stage === 'as' &&
        r.result_type === 'actual' &&
        r.exam_series === input.examSeries &&
        r.exam_year === input.examYear
    )
    if (duplicate) {
      return {
        nextState: state,
        error: 'An actual AS result for that sitting already exists.',
      }
    }
    nextRecord = {
      ...state.stageResults[targetIdx],
      score_obtained: input.scoreObtained,
      score_maximum: input.scoreMaximum,
      exam_series: input.examSeries,
      exam_year: input.examYear,
      carry_forward: carryForward,
      updated_at: nowIso,
    }
    nextStageResults = state.stageResults.map((r, i) => (i === targetIdx ? nextRecord : r))
  } else {
    const existingIdx = state.stageResults.findIndex(
      (r) =>
        r.user_subject_id === bundle.enrollment.id &&
        r.stage === 'as' &&
        r.result_type === 'actual' &&
        r.exam_series === input.examSeries &&
        r.exam_year === input.examYear
    )
    nextRecord = {
      id: existingIdx >= 0 ? state.stageResults[existingIdx].id : makeId('demo-ssr'),
      user_subject_id: bundle.enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: input.scoreObtained,
      score_maximum: input.scoreMaximum,
      exam_series: input.examSeries,
      exam_year: input.examYear,
      carry_forward: carryForward,
      created_at: existingIdx >= 0 ? state.stageResults[existingIdx].created_at : nowIso,
      updated_at: nowIso,
    }
    nextStageResults =
      existingIdx >= 0
        ? state.stageResults.map((r, i) => (i === existingIdx ? nextRecord : r))
        : [nextRecord, ...state.stageResults]
  }

  const nextState: DemoState = {
    ...state,
    stageResults: nextStageResults,
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, result: nextRecord }
}

export function demoDeleteManualA2PreviewAsResult(
  state: DemoState,
  subjectId: string,
  resultId: string
): { nextState: DemoState; deletedId?: string; error?: string } {
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }
  if (
    existing.study_route !== 'staged' ||
    existing.current_stage !== 'a2' ||
    existing.a2_unlock_method !== 'manual'
  ) {
    return {
      nextState: state,
      error: 'Actual AS results can only be deleted while in manual A2 preview.',
    }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  const targetExists = state.stageResults.some(
    (r) =>
      r.id === resultId &&
      r.user_subject_id === bundle.enrollment.id &&
      r.stage === 'as' &&
      r.result_type === 'actual'
  )
  if (!targetExists) {
    return { nextState: state, error: 'Recorded actual AS result not found.' }
  }

  const nextState: DemoState = {
    ...state,
    stageResults: state.stageResults.filter((r) => r.id !== resultId),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState, deletedId: resultId }
}

export function demoExitManualA2Preview(
  state: DemoState,
  subjectId: string
): { nextState: DemoState; error?: string } {
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }
  if (
    existing.study_route !== 'staged' ||
    existing.current_stage !== 'a2' ||
    existing.a2_unlock_method !== 'manual'
  ) {
    return {
      nextState: state,
      error: 'Only manual A2 preview can be exited.',
    }
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  const hasActualResult = state.stageResults.some(
    (r) =>
      r.user_subject_id === bundle.enrollment.id &&
      r.stage === 'as' &&
      r.result_type === 'actual'
  )
  if (hasActualResult) {
    return {
      nextState: state,
      error: 'Delete recorded actual AS results before exiting A2 preview.',
    }
  }

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: {
      ...existing,
      current_stage: 'as',
      a2_unlocked_at: null,
      a2_unlock_method: null,
    },
  }

  const nextState: DemoState = {
    ...state,
    subjectEnrollments: nextEnrollments,
    practiceSessions: recomputeSubjectPracticeEligibility(state, subjectId, nextEnrollments),
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

const DemoExamDateSchema = z.string().date('Enter a valid exam date')

export function demoUpdateExamDate(
  state: DemoState,
  subjectId: string,
  examDate: string | null
): { nextState: DemoState; error?: string } {
  const existing = state.subjectEnrollments[subjectId]
  if (!existing || existing.is_archived) {
    return { nextState: state, error: 'Selected subject is not active in this demo.' }
  }

  if (examDate !== null) {
    const parsed = DemoExamDateSchema.safeParse(examDate)
    if (!parsed.success) {
      return { nextState: state, error: parsed.error.issues[0]?.message ?? 'Enter a valid exam date.' }
    }
  }

  const nextEnrollments: Record<string, DemoSubjectEnrollmentState> = {
    ...state.subjectEnrollments,
    [subjectId]: {
      ...existing,
      exam_date: examDate,
    },
  }

  const nextState: DemoState = {
    ...state,
    subjectEnrollments: nextEnrollments,
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoUpdatePaperQuestions(
  state: DemoState,
  paperId: string,
  questions: {
    questionNumber?: string | null
    chapterId: string
    marksObtained: number
    marksAvailable: number
  }[]
): { nextState: DemoState; error?: string } {
  const paper = state.papers.find((p) => p.id === paperId)
  if (!paper) return { nextState: state, error: 'Paper not found in demo.' }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const bundle = bundles.find((b) => b.subject.id === paper.subject_id)
  if (!bundle) return { nextState: state, error: 'Subject not found in demo.' }

  const eligibility = resolveDemoPaperBreakdownEligibility(bundle, paper)
  if (!eligibility.editable) {
    return {
      nextState: state,
      error: eligibility.reason ?? 'This paper’s question breakdown cannot be edited.',
    }
  }

  const validChapterIds = new Set(eligibility.eligibleChapterIds)

  let sumObtained = 0
  let sumAvailable = 0

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i]
    if (q.questionNumber && q.questionNumber.trim().length > 40) {
      return { nextState: state, error: `Question ${i + 1}: question number must be 40 characters or fewer.` }
    }
    if (!q.chapterId || !validChapterIds.has(q.chapterId)) {
      return {
        nextState: state,
        error: `Question ${i + 1}: select an eligible chapter mapped to this paper and stage.`,
      }
    }
    if (!Number.isFinite(q.marksAvailable) || q.marksAvailable <= 0) {
      return { nextState: state, error: `Question ${i + 1}: available marks must be greater than 0.` }
    }
    if (!Number.isFinite(q.marksObtained) || q.marksObtained < 0 || q.marksObtained > q.marksAvailable) {
      return { nextState: state, error: `Question ${i + 1}: obtained marks must be between 0 and available marks.` }
    }
    sumObtained += q.marksObtained
    sumAvailable += q.marksAvailable
  }

  if (sumAvailable > paper.score_max) {
    return {
      nextState: state,
      error: `Breakdown available marks (${sumAvailable}) cannot exceed paper max (${paper.score_max}).`,
    }
  }
  if (sumObtained > paper.score_raw) {
    return {
      nextState: state,
      error: `Breakdown obtained marks (${sumObtained}) cannot exceed paper score (${paper.score_raw}).`,
    }
  }
  const remainingAvailable = paper.score_max - sumAvailable
  const remainingObtained = paper.score_raw - sumObtained
  if (remainingObtained > remainingAvailable) {
    return {
      nextState: state,
      error:
        sumAvailable === paper.score_max
          ? `Complete breakdown obtained marks (${sumObtained}) must equal paper score (${paper.score_raw}).`
          : `Partial breakdown leaves an impossible remainder (${remainingObtained} obtained in ${remainingAvailable} remaining available marks).`,
    }
  }

  const nextQuestions: DemoPaperQuestion[] = questions.map((q) => ({
    id: makeId('demo-pq'),
    paper_id: paper.id,
    subject_id: paper.subject_id,
    question_number: q.questionNumber?.trim() ? q.questionNumber.trim() : null,
    chapter_id: q.chapterId,
    chapter_ids: [q.chapterId],
    marks_obtained: q.marksObtained,
    marks_available: q.marksAvailable,
  }))

  const nextState: DemoState = {
    ...state,
    paperQuestions: [
      ...state.paperQuestions.filter((q) => q.paper_id !== paper.id),
      ...nextQuestions,
    ],
  }

  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }

  return { nextState }
}

export function demoTagPaperStage(
  state: DemoState,
  paperId: string,
  stage: 'as' | 'a2'
): { nextState: DemoState; error?: string } {
  const existing = state.papers.find((p) => p.id === paperId)
  if (!existing) {
    return { nextState: state, error: 'Paper not found.' }
  }
  const nextState: DemoState = {
    ...state,
    papers: state.papers.map((p) => (p.id === paperId ? { ...p, stage } : p)),
  }
  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }
  return { nextState }
}

export function demoUpdateTimezone(
  state: DemoState,
  timezone: string
): { nextState: DemoState; error?: string } {
  const trimmed = timezone.trim()
  if (!trimmed || trimmed.length > 200) {
    return { nextState: state, error: 'Invalid timezone.' }
  }
  if (state.profile.timezone === trimmed) {
    return { nextState: state }
  }
  const nextState: DemoState = {
    ...state,
    profile: {
      ...state.profile,
      timezone: trimmed,
    },
  }
  const check = validateDemoStateForPersistence(nextState)
  if (!check.ok) {
    return { nextState: state, error: check.error }
  }
  return { nextState }
}

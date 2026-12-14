import type { DailyMission } from '@/lib/actions/dashboard'
import type { DemoState, DemoSubjectBundle } from './types'
import { buildDemoCatalogue, DEMO_USER_ID } from './seed'

export interface DemoMissionCandidate {
  target_entity_id: string
  target_entity_type: 'chapter' | 'subject'
  subject_id: string
  type: DailyMission['type']
  title: string
  description: string
  xp_reward: number
  difficulty: 'easy' | 'medium' | 'hard'
  estimated_minutes: number
  score: number
  subject_paper_id: string | null
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`)
  const toMs = Date.parse(`${toIso}T00:00:00Z`)
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0
  return Math.round((toMs - fromMs) / 86_400_000)
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  if (!Number.isFinite(ms)) return isoDate
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10)
}

function isChapterAccessibleForMissions(
  bundle: DemoSubjectBundle,
  ch: DemoSubjectBundle['routeContext']['chapters'][number]
): boolean {
  if (!ch.isActive || !ch.stage) return false
  if (ch.stage === 'as' || ch.stage === 'shared') return true
  if (ch.stage === 'a2') {
    return bundle.enrollment.current_stage === 'a2' || bundle.enrollment.current_stage === 'full'
  }
  if (ch.stage === 'route_dependent') {
    return bundle.paperSelections.some((sel) => {
      const stageAccessible =
        sel.stage === 'as' ||
        (sel.stage === 'a2' &&
          (bundle.enrollment.current_stage === 'a2' ||
            bundle.enrollment.current_stage === 'full'))
      if (!stageAccessible) return false
      return (
        (sel.subject_paper_id !== null && ch.paperIds.includes(sel.subject_paper_id)) ||
        sel.component_name === ch.component
      )
    })
  }
  return false
}

function resolveMissionSubjectId(
  mission: DailyMission,
  chapterSubjectMap: Map<string, string>
): string | null {
  if (mission.target_entity_type === 'subject') {
    return mission.target_entity_id
  }
  if (mission.target_entity_type === 'chapter' && mission.target_entity_id) {
    return chapterSubjectMap.get(mission.target_entity_id) ?? null
  }
  return null
}

/**
 * Builds candidate missions matching PostgreSQL `generate_daily_missions` / `replace_mission`
 * rules in `20260826000024_mvp_syllabus_content.sql`.
 */
export function buildDemoMissionCandidates(
  state: DemoState,
  missionDate: string,
  nowIso = `${missionDate}T12:00:00.000Z`
): DemoMissionCandidate[] {
  const activeBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const chapterAccuracyAccum = new Map<string, { sumRatio: number; count: number }>()

  for (const pq of state.paperQuestions) {
    if (!pq.chapter_id || pq.marks_available <= 0) continue
    const ratio = pq.marks_obtained / pq.marks_available
    const prev = chapterAccuracyAccum.get(pq.chapter_id) ?? { sumRatio: 0, count: 0 }
    prev.sumRatio += ratio
    prev.count += 1
    chapterAccuracyAccum.set(pq.chapter_id, prev)
  }

  const candidates: DemoMissionCandidate[] = []
  const nowMs = Date.parse(nowIso)

  for (const bundle of activeBundles) {
    const { enrollment, subject } = bundle
    if (enrollment.is_archived) continue
    if (enrollment.study_route === 'unconfirmed') continue
    if (!enrollment.exam_date || enrollment.exam_date <= missionDate) continue

    const priorityFactor = (enrollment.priority ?? 3) / 3.0
    const daysUntilExam = Math.max(daysBetweenIso(missionDate, enrollment.exam_date), 1)
    const urgency = Math.max(1.0 / daysUntilExam, 0.01)

    for (const ch of bundle.routeContext.chapters) {
      if (!isChapterAccessibleForMissions(bundle, ch)) continue

      const prog = state.chapterProgress[ch.id]
      const notesStatus = prog?.notes_status ?? 'not_started'
      const confidence = prog?.confidence ?? null
      const notesGap = notesStatus !== 'complete' ? 1.0 : 0.0
      const confidenceGap = (5.0 - (confidence ?? 3)) / 4.0
      let daysSinceReviewed = 14
      if (prog?.last_reviewed_at && Number.isFinite(nowMs)) {
        const reviewedMs = Date.parse(prog.last_reviewed_at)
        if (Number.isFinite(reviewedMs)) {
          daysSinceReviewed = Math.min(Math.max(0, Math.floor((nowMs - reviewedMs) / 86_400_000)), 14)
        }
      }
      const revisionCount = prog?.revision_count ?? 0
      const recencyPenalty =
        (daysSinceReviewed / 14.0) * (1.0 / Math.max(revisionCount * 0.2 + 1.0, 1.0))

      // 1. complete_notes (30 min, 50 XP, medium)
      if (notesStatus !== 'complete') {
        candidates.push({
          target_entity_id: ch.id,
          target_entity_type: 'chapter',
          subject_id: subject.id,
          type: 'complete_notes',
          title: `Work on notes for ${ch.title}`,
          description: `${subject.name} · Chapter ${ch.number} · Spend ~30 min drafting or updating chapter summary notes`,
          xp_reward: 50,
          difficulty: 'medium',
          estimated_minutes: 30,
          score:
            (notesGap * 0.5 + confidenceGap * 0.2 + recencyPenalty * 0.3) *
              urgency *
              priorityFactor +
            10.0,
          subject_paper_id: null,
        })
      }

      // 2. revisit_weak_topic (30 min, 40 XP, hard)
      const accStat = chapterAccuracyAccum.get(ch.id)
      const realAccuracy = accStat && accStat.count > 0 ? accStat.sumRatio / accStat.count : null
      if (realAccuracy !== null && realAccuracy < 0.7) {
        candidates.push({
          target_entity_id: ch.id,
          target_entity_type: 'chapter',
          subject_id: subject.id,
          type: 'revisit_weak_topic',
          title: `Practise weak questions from ${ch.title}`,
          description: `${subject.name} · Chapter ${ch.number} · Spend ~30 min tackling challenging questions and correcting mistakes`,
          xp_reward: 40,
          difficulty: 'hard',
          estimated_minutes: 30,
          score:
            ((1.0 - realAccuracy) * 0.5 + confidenceGap * 0.3 + recencyPenalty * 0.2) *
              urgency *
              priorityFactor +
            10.0,
          subject_paper_id: null,
        })
      }

      // 3. review_chapter (20 min, 30 XP, easy)
      candidates.push({
        target_entity_id: ch.id,
        target_entity_type: 'chapter',
        subject_id: subject.id,
        type: 'review_chapter',
        title: `Review ${ch.title}`,
        description: `${subject.name} · Chapter ${ch.number} · Spend ~20 min reviewing core concepts and key formulas`,
        xp_reward: 30,
        difficulty: 'easy',
        estimated_minutes: 20,
        score:
          (recencyPenalty * 0.6 + (1.0 - confidenceGap) * 0.4) * urgency * priorityFactor + 5.0,
        subject_paper_id: null,
      })

      // 4. confidence_check (10 min, 20 XP, easy)
      candidates.push({
        target_entity_id: ch.id,
        target_entity_type: 'chapter',
        subject_id: subject.id,
        type: 'confidence_check',
        title: `Rate your confidence after reviewing ${ch.title}`,
        description: `${subject.name} · Chapter ${ch.number} · Spend ~10 min assessing topic mastery and updating confidence`,
        xp_reward: 20,
        difficulty: 'easy',
        estimated_minutes: 10,
        score:
          (confidenceGap * 0.5 + recencyPenalty * 0.5) * urgency * priorityFactor +
          (confidence === null ? 8.0 : 2.0),
        subject_paper_id: null,
      })
    }

    // 5. attempt_paper (60 min, 75 XP, hard) — requires accessible selected paper
    const accessibleSelection = bundle.paperSelections.find((sel) => {
      if (!sel.subject_paper_id) return false
      return (
        sel.stage === 'as' ||
        (sel.stage === 'a2' &&
          (enrollment.current_stage === 'a2' || enrollment.current_stage === 'full'))
      )
    })
    if (accessibleSelection && accessibleSelection.subject_paper_id) {
      const sp = bundle.subjectPapers.find((p) => p.id === accessibleSelection.subject_paper_id)
      const spName = sp?.name ?? accessibleSelection.component_name ?? 'Past Paper'
      const recentStart = shiftIsoDate(missionDate, -6)
      const hasRecentPaper = state.papers.some(
        (p) =>
          p.subject_id === subject.id &&
          p.attempted_at >= recentStart &&
          p.attempted_at <= missionDate
      )
      candidates.push({
        target_entity_id: subject.id,
        target_entity_type: 'subject',
        subject_id: subject.id,
        type: 'attempt_paper',
        title: `Attempt a timed ${subject.name} (${spName}) past-paper section`,
        description: `${subject.name} · ${spName} · Spend ~45–60 min completing a timed past-paper question section`,
        xp_reward: 75,
        difficulty: 'hard',
        estimated_minutes: 60,
        score: urgency * priorityFactor * 12.0 + (hasRecentPaper ? 0.0 : 15.0),
        subject_paper_id: sp?.id ?? accessibleSelection.subject_paper_id,
      })
    }
  }

  return candidates.sort(
    (a, b) =>
      b.score - a.score ||
      a.target_entity_id.localeCompare(b.target_entity_id) ||
      a.type.localeCompare(b.type)
  )
}

function passesVarietyAndWorkload(
  candidate: DemoMissionCandidate,
  activeMissionsToday: DailyMission[],
  allMissionsToday: DailyMission[],
  accumulatedMinutes: number,
  chapterSubjectMap: Map<string, string>
): boolean {
  if (
    activeMissionsToday.some(
      (m) => m.target_entity_id !== null && m.target_entity_id === candidate.target_entity_id
    )
  ) {
    return false
  }
  if (
    allMissionsToday.some(
      (m) => m.type === candidate.type && m.target_entity_id === candidate.target_entity_id
    )
  ) {
    return false
  }
  const subjectActiveCount = activeMissionsToday.filter(
    (m) => resolveMissionSubjectId(m, chapterSubjectMap) === candidate.subject_id
  ).length
  if (subjectActiveCount >= 2) return false

  if (
    candidate.type === 'attempt_paper' &&
    activeMissionsToday.some((m) => m.type === 'attempt_paper')
  ) {
    return false
  }
  const typeActiveCount = activeMissionsToday.filter((m) => m.type === candidate.type).length
  if (typeActiveCount >= 2) return false

  if (accumulatedMinutes + candidate.estimated_minutes > 120) return false

  return true
}

export function selectDemoReplacementMission(
  state: DemoState,
  oldMission: DailyMission,
  makeMissionId: (prefix: string) => string,
  nowIso: string
): DailyMission | null {
  const missionDate = oldMission.mission_date
  const allBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const chapterSubjectMap = new Map<string, string>(
    allBundles.flatMap((b) => b.chapters.map((ch) => [ch.id, b.subject.id] as const))
  )

  const allMissionsToday = state.missions.filter((m) => m.mission_date === missionDate)
  const otherActiveToday = allMissionsToday.filter(
    (m) => m.id !== oldMission.id && m.status !== 'skipped'
  )
  const otherMinutes = otherActiveToday.reduce((acc, m) => acc + m.estimated_minutes, 0)

  const candidates = buildDemoMissionCandidates(state, missionDate, nowIso)
  let best: { candidate: DemoMissionCandidate; replacementScore: number } | null = null

  for (const candidate of candidates) {
    if (
      !passesVarietyAndWorkload(
        candidate,
        otherActiveToday,
        allMissionsToday,
        otherMinutes,
        chapterSubjectMap
      )
    ) {
      continue
    }

    const totalWithCandidate = otherMinutes + candidate.estimated_minutes
    const replacementScore =
      candidate.score +
      (candidate.target_entity_id !== oldMission.target_entity_id ? 100.0 : 0.0) +
      (candidate.type !== oldMission.type ? 50.0 : 0.0) +
      (totalWithCandidate >= 60 && totalWithCandidate <= 120 ? 500.0 : 0.0)

    if (!best || replacementScore > best.replacementScore) {
      best = { candidate, replacementScore }
    }
  }

  if (!best) return null

  const c = best.candidate
  return {
    id: makeMissionId('demo-mission-dyn'),
    user_id: oldMission.user_id || DEMO_USER_ID,
    mission_date: missionDate,
    type: c.type,
    target_entity_type: c.target_entity_type,
    target_entity_id: c.target_entity_id,
    subject_paper_id: c.subject_paper_id,
    title: c.title,
    description: c.description,
    xp_reward: c.xp_reward,
    status: 'pending',
    difficulty: c.difficulty,
    estimated_minutes: c.estimated_minutes,
    completed_at: null,
    generated_at: nowIso,
  }
}

export function generateDemoDailyMissionsForDate(
  state: DemoState,
  missionDate: string,
  makeMissionId: (prefix: string) => string,
  nowIso: string,
  maxMissions = 3
): DailyMission[] {
  const allBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const chapterSubjectMap = new Map<string, string>(
    allBundles.flatMap((b) => b.chapters.map((ch) => [ch.id, b.subject.id] as const))
  )

  const existingToday = state.missions.filter((m) => m.mission_date === missionDate)
  const activeToday = existingToday.filter((m) => m.status !== 'skipped')
  let budget = Math.min(maxMissions, 3) - activeToday.length
  if (budget <= 0) return []

  let accumulatedMinutes = activeToday.reduce((acc, m) => acc + m.estimated_minutes, 0)
  const candidates = buildDemoMissionCandidates(state, missionDate, nowIso)
  const created: DailyMission[] = []

  for (const candidate of candidates) {
    if (budget <= 0) break
    const currentActive = [...activeToday, ...created]
    const currentAll = [...existingToday, ...created]

    if (
      !passesVarietyAndWorkload(
        candidate,
        currentActive,
        currentAll,
        accumulatedMinutes,
        chapterSubjectMap
      )
    ) {
      continue
    }

    // Workload lower-bound guard mirroring SQL generate_daily_missions
    if (budget === 1 && accumulatedMinutes + candidate.estimated_minutes < 60) {
      const hasFullWorkloadOption = candidates.some(
        (alt) =>
          accumulatedMinutes + alt.estimated_minutes >= 60 &&
          accumulatedMinutes + alt.estimated_minutes <= 120 &&
          passesVarietyAndWorkload(
            alt,
            currentActive,
            currentAll,
            accumulatedMinutes,
            chapterSubjectMap
          )
      )
      if (hasFullWorkloadOption) continue
    }

    created.push({
      id: makeMissionId('demo-mission-gen'),
      user_id: DEMO_USER_ID,
      mission_date: missionDate,
      type: candidate.type,
      target_entity_type: candidate.target_entity_type,
      target_entity_id: candidate.target_entity_id,
      subject_paper_id: candidate.subject_paper_id,
      title: candidate.title,
      description: candidate.description,
      xp_reward: candidate.xp_reward,
      status: 'pending',
      difficulty: candidate.difficulty,
      estimated_minutes: candidate.estimated_minutes,
      completed_at: null,
      generated_at: nowIso,
    })

    budget -= 1
    accumulatedMinutes += candidate.estimated_minutes
  }

  return created
}

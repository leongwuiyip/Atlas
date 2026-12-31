import type { DashboardData, SubjectReadiness } from '@/lib/actions/dashboard'
import type { SubjectWithProgress } from '@/lib/actions/subjects'
import { dateInTimeZone } from '@/lib/date'
import {
  attemptTrend,
  bestFullPaper,
  combinedChapterEvidence,
  comparableComponentAnalytics,
  computePredictedExamMark,
  eligiblePracticeChapterIds,
  fullPaperCount,
  fullPaperHistory,
  markWeightedPaperAverage,
  paperEligible,
  rankComponentEvidence,
  withPracticeEligibility,
} from '@/lib/practice-analytics'
import { assembleComponentGroups, resolveChapterAccessibility } from '@/lib/subject-chapters'
import type { StatsOverviewData } from '@/lib/session-cache'
import type { IndicatorItem } from '@/components/papers/study-indicators'
import type { DemoPaperModalCatalogue } from '@/components/papers/log-paper-modal'
import type { ChapterAccuracy, PaperWithSubject, Subject, SubjectPaper, UserChapter } from '@/types'
import type { PaperSession, PaperStage } from '@/types/database'
import { buildDemoCatalogue, DEMO_USER_ID } from './seed'
import type { DemoPaperQuestion, DemoState, DemoSubjectBundle } from './types'

function daysBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number)
  const [y2, m2, d2] = toIso.split('-').map(Number)
  const t1 = Date.UTC(y1, m1 - 1, d1)
  const t2 = Date.UTC(y2, m2 - 1, d2)
  return Math.round((t2 - t1) / 86_400_000)
}

export function getDemoOpenStages(bundle: DemoSubjectBundle | undefined): PaperStage[] {
  if (!bundle) return []
  const { study_route, current_stage, is_archived } = bundle.enrollment
  if (is_archived || study_route === 'unconfirmed') return []
  if (study_route === 'as_only') return ['as']
  if (study_route === 'full_level' || current_stage === 'a2' || current_stage === 'full') {
    return ['as', 'a2']
  }
  return ['as']
}

export function getDemoEligiblePapersForStage(
  bundle: DemoSubjectBundle | undefined,
  stage: PaperStage
): SubjectPaper[] {
  if (!bundle) return []
  if (!getDemoOpenStages(bundle).includes(stage)) return []

  return bundle.subjectPapers.filter((sp) => {
    if (sp.stage_behavior === 'fixed_as' && stage !== 'as') return false
    if (sp.stage_behavior === 'fixed_a2' && stage !== 'a2') return false
    return bundle.paperSelections.some(
      (sel) =>
        sel.stage === stage &&
        (sel.subject_paper_id === sp.id ||
          (!sel.subject_paper_id && sel.paper_number === sp.paper_number))
    )
  })
}

export const DEMO_PAPER_VARIANTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
export type DemoPaperVariant = (typeof DEMO_PAPER_VARIANTS)[number]

export function buildDemoPaperCode(
  subjectCode: string | null | undefined,
  paperNumber: number | null | undefined,
  variant = 2,
  year = 2025,
  session: PaperSession = 'may_jun'
): string {
  const code = subjectCode || '9709'
  const num = paperNumber ?? 1
  const sessionCode = session === 'feb_mar' ? 'F/M' : session === 'oct_nov' ? 'O/N' : 'M/J'
  const yy = String(year).slice(-2).padStart(2, '0')
  return `${code}/${num}${variant}/${sessionCode}/${yy}`
}

export function validateDemoPaperCode(params: {
  paperCode: string
  subjectCode: string | null | undefined
  paperNumber: number
  variant?: number
  year: number
  session: PaperSession
}): { ok: true; variant: number } | { ok: false; error: string } {
  const trimmed = params.paperCode.trim()
  if (!trimmed) {
    return { ok: false, error: 'Paper code is required.' }
  }

  const match = /^(\d{4})\/(\d)(\d)\/(F\/M|M\/J|O\/N)\/(\d{2})$/.exec(trimmed)
  if (!match) {
    return {
      ok: false,
      error: 'Paper code must match the format CODE/PV/SESSION/YY (e.g. 9709/32/M/J/25).',
    }
  }

  const [, codePart, paperDigit, variantDigit, sessionPart, yearPart] = match
  const expectedCode = params.subjectCode || ''
  if (expectedCode && codePart !== expectedCode) {
    return {
      ok: false,
      error: `Paper code subject (${codePart}) does not match selected subject (${expectedCode}).`,
    }
  }
  if (Number(paperDigit) !== params.paperNumber) {
    return {
      ok: false,
      error: `Paper code component (${paperDigit}) does not match Paper ${params.paperNumber}.`,
    }
  }

  const parsedVariant = Number(variantDigit)
  if (!DEMO_PAPER_VARIANTS.includes(parsedVariant as DemoPaperVariant)) {
    return {
      ok: false,
      error: `Paper variant (${variantDigit}) must be an integer from 1 to 9.`,
    }
  }
  if (params.variant !== undefined && parsedVariant !== params.variant) {
    return {
      ok: false,
      error: `Paper code variant (${parsedVariant}) does not match selected variant (${params.variant}).`,
    }
  }

  const expectedSession =
    params.session === 'feb_mar' ? 'F/M' : params.session === 'oct_nov' ? 'O/N' : 'M/J'
  if (sessionPart !== expectedSession) {
    return {
      ok: false,
      error: `Paper code session (${sessionPart}) does not match selected session (${expectedSession}).`,
    }
  }

  const expectedYear = String(params.year).slice(-2).padStart(2, '0')
  if (yearPart !== expectedYear) {
    return {
      ok: false,
      error: `Paper code year (${yearPart}) does not match selected year (${params.year}).`,
    }
  }

  return { ok: true, variant: parsedVariant }
}

export interface DemoPaperBreakdownEligibility {
  editable: boolean
  reason: string | null
  eligibleChapterIds: string[]
}

export function resolveDemoPaperBreakdownEligibility(
  bundle: DemoSubjectBundle | undefined,
  paper: PaperWithSubject
): DemoPaperBreakdownEligibility {
  if (!bundle) {
    return {
      editable: false,
      reason: 'Subject not found in demo syllabus.',
      eligibleChapterIds: [],
    }
  }
  if (!paper.stage) {
    return {
      editable: false,
      reason: 'This paper has no stage assigned, so its question breakdown cannot be edited in demo mode.',
      eligibleChapterIds: [],
    }
  }
  if (!paper.subject_paper_id) {
    return {
      editable: false,
      reason: 'This legacy paper has no resolved paper mapping, so its question breakdown cannot be edited in demo mode.',
      eligibleChapterIds: [],
    }
  }
  const resolvedPaper = bundle.routeContext.papers.find(
    (candidate) => candidate.id === paper.subject_paper_id && candidate.subjectId === paper.subject_id
  )
  if (!resolvedPaper) {
    return {
      editable: false,
      reason: 'This paper’s mapping cannot be resolved in the demo syllabus, so its question breakdown cannot be edited.',
      eligibleChapterIds: [],
    }
  }
  const eligibleChapterIds = eligiblePracticeChapterIds(
    bundle.routeContext,
    paper.stage,
    paper.subject_paper_id
  )
  if (eligibleChapterIds.length === 0) {
    return {
      editable: false,
      reason: 'No chapters are eligible for this paper’s stage, route, and paper mapping.',
      eligibleChapterIds: [],
    }
  }
  return {
    editable: true,
    reason: null,
    eligibleChapterIds,
  }
}

/**
 * Browser-local readiness calculation for demo mode.
 *
 * Modeled on the 35% notes / 25% confidence / 40% practice weighting in
 * `public.compute_readiness_score(p_user_id, p_subject_id, p_stage)`, but executed
 * purely in TypeScript without PostgreSQL access. Direct SQL-vs-TS parity was not
 * verified against a local Postgres instance; demo UI surfaces disclose that this
 * is a browser-local estimate.
 */
export function computeDemoStageReadiness(
  bundle: DemoSubjectBundle,
  state: DemoState,
  stage: 'as' | 'a2'
): number | null {
  if (bundle.enrollment.study_route === 'unconfirmed') return null
  if (stage === 'a2') {
    if (bundle.enrollment.study_route === 'as_only') return null
    if (bundle.enrollment.study_route === 'staged' && bundle.enrollment.current_stage !== 'a2') {
      return null
    }
  }

  const chapterIds = bundle.routeContext.chapters
    .filter((ch) => {
      if (!ch.isActive) return false
      if (ch.stage === stage || ch.stage === 'shared') return true
      if (ch.stage === 'route_dependent') {
        return bundle.paperSelections.some(
          (sel) =>
            sel.stage === stage &&
            ((sel.subject_paper_id && ch.paperIds.includes(sel.subject_paper_id)) ||
              sel.component_name === ch.component)
        )
      }
      return false
    })
    .map((ch) => ch.id)

  const vChapters = chapterIds.length
  if (vChapters === 0) return 0

  let vNotes = 0
  let vConf = 0

  for (const id of chapterIds) {
    const progress = state.chapterProgress[id]
    if (progress?.notes_status === 'complete') vNotes += 1
    if (progress?.confidence !== null && progress?.confidence !== undefined) {
      vConf += progress.confidence / 5
    }
  }

  const predicted = computePredictedExamMark(
    bundle.subject.id,
    stage,
    state.papers,
    state.practiceSessions,
    bundle.routeContext
  )

  const practiceRatio =
    predicted.availableMarks > 0 ? predicted.obtainedMarks / predicted.availableMarks : 0

  const score =
    (0.35 * (vNotes / vChapters) + 0.25 * (vConf / vChapters) + 0.4 * practiceRatio) * 100

  return Math.round(score * 100) / 100
}

export function buildDemoDashboardData(state: DemoState): DashboardData {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const activeSubjectIds = new Set(bundles.map((b) => b.subject.id))
  const activePaperIds = new Set(bundles.flatMap((b) => b.subjectPapers.map((sp) => sp.id)))
  const activeChapterIds = new Set(bundles.flatMap((b) => b.chapters.map((ch) => ch.id)))
  const localToday = dateInTimeZone(new Date(), state.profile.timezone)

  const subject_readiness: SubjectReadiness[] = bundles.map((bundle) => {
    const asReadiness = computeDemoStageReadiness(bundle, state, 'as')
    const a2Readiness = computeDemoStageReadiness(bundle, state, 'a2')
    const combinedReadiness =
      bundle.enrollment.study_route === 'unconfirmed' ||
      bundle.enrollment.study_route === 'full_level'
        ? null
        : asReadiness

    const daysUntil = bundle.enrollment.exam_date
      ? daysBetween(localToday, bundle.enrollment.exam_date)
      : null

    return {
      user_subject_id: bundle.enrollment.id,
      subject_id: bundle.subject.id,
      subject_name: bundle.subject.name,
      color_hex: bundle.subject.color_hex,
      exam_date: bundle.enrollment.exam_date,
      days_until: daysUntil,
      study_route: bundle.enrollment.study_route,
      current_stage: bundle.enrollment.current_stage,
      as_readiness: asReadiness,
      a2_readiness: a2Readiness,
      readiness: combinedReadiness,
    }
  })

  return {
    profile: state.profile,
    streak: state.streak,
    today_missions: state.missions.filter((m) => {
      if (m.mission_date !== localToday) return false
      if (m.status === 'skipped') return false
      if (m.status === 'completed') return true
      if (m.target_entity_type === 'subject' && m.target_entity_id) {
        return activeSubjectIds.has(m.target_entity_id)
      }
      if (m.subject_paper_id) return activePaperIds.has(m.subject_paper_id)
      if (m.target_entity_type === 'chapter' && m.target_entity_id) {
        return activeChapterIds.has(m.target_entity_id)
      }
      return true
    }),
    subject_readiness,
    recent_xp_events: [],
    has_exam_dates: subject_readiness.some((s) => s.exam_date !== null),
    has_chapter_data: Object.keys(state.chapterProgress).length > 0,
    has_unconfirmed_routes: false,
  }
}

export function buildDemoSubjectsWithProgress(
  state: DemoState,
  options?: { includeArchived?: boolean }
): SubjectWithProgress[] {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, options)
  const localToday = dateInTimeZone(new Date(), state.profile.timezone)

  return bundles.map((bundle) => {
    const accessibleChapters = bundle.chapters.filter((ch) => {
      const linkedPaperIds = bundle.routeContext.chapters.find((c) => c.id === ch.id)?.paperIds ?? []
      return resolveChapterAccessibility({
        chapterStage: ch.stage,
        chapterComponent: ch.component,
        studyRoute: bundle.enrollment.study_route,
        currentStage: bundle.enrollment.current_stage,
        paperSelections: bundle.paperSelections,
        linkedPaperIds,
      })
    })

    let completed = 0
    let inProgress = 0
    let confSum = 0
    let confCount = 0

    for (const ch of accessibleChapters) {
      const p = state.chapterProgress[ch.id]
      if (p?.notes_status === 'complete') completed += 1
      else if (p?.notes_status === 'in_progress') inProgress += 1
      if (p?.confidence !== null && p?.confidence !== undefined) {
        confSum += p.confidence
        confCount += 1
      }
    }

    const asReadiness = computeDemoStageReadiness(bundle, state, 'as')
    const a2Readiness = computeDemoStageReadiness(bundle, state, 'a2')
    const readiness =
      bundle.enrollment.study_route === 'unconfirmed' ||
      bundle.enrollment.study_route === 'full_level'
        ? null
        : asReadiness

    const daysUntilExam = bundle.enrollment.exam_date
      ? daysBetween(localToday, bundle.enrollment.exam_date)
      : null

    const paperAccuracy = markWeightedPaperAverage(
      state.papers.filter((p) => p.subject_id === bundle.subject.id)
    )

    const enrollment = {
      ...bundle.enrollment,
      target_grade: state.targetGrades?.[bundle.subject.id] ?? bundle.enrollment.target_grade,
    }

    return {
      subject: bundle.subject,
      enrollment,
      paperSelections: bundle.paperSelections,
      stageResults: state.stageResults
        .filter((r) => r.user_subject_id === bundle.enrollment.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      totalChapters: accessibleChapters.length,
      completedChapters: completed,
      inProgressChapters: inProgress,
      avgConfidence: confCount > 0 ? Math.round((confSum / confCount) * 10) / 10 : null,
      paperAccuracy,
      readiness,
      as_readiness: asReadiness,
      a2_readiness: a2Readiness,
      daysUntilExam,
    }
  })
}

export function buildDemoSubjectsManagementData(state: DemoState): {
  activeSubjects: SubjectWithProgress[]
  archivedSubjects: SubjectWithProgress[]
  availableSubjects: Subject[]
} {
  const allWithProgress = buildDemoSubjectsWithProgress(state, { includeArchived: true })
  const activeSubjects = allWithProgress.filter((s) => !s.enrollment.is_archived)
  const archivedSubjects = allWithProgress.filter((s) => s.enrollment.is_archived)
  const allCatalogue = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  return {
    activeSubjects,
    archivedSubjects,
    availableSubjects: allCatalogue.map((b) => b.subject),
  }
}

function filterEligibleDemoPaperQuestions(
  bundle: DemoSubjectBundle,
  papers: readonly PaperWithSubject[],
  paperQuestions: readonly DemoPaperQuestion[]
): DemoPaperQuestion[] {
  const paperById = new Map(
    papers.filter((p) => p.subject_id === bundle.subject.id).map((p) => [p.id, p])
  )
  const chapterEligibilityCache = new Map<string, Set<string>>()

  const eligibleQuestions: DemoPaperQuestion[] = []
  for (const q of paperQuestions) {
    if (q.subject_id !== bundle.subject.id) continue
    const parent = paperById.get(q.paper_id)
    if (!parent || !parent.stage || !paperEligible(parent, bundle.routeContext)) continue

    const cacheKey = `${parent.stage}:${parent.subject_paper_id ?? 'none'}`
    let eligibleChapters = chapterEligibilityCache.get(cacheKey)
    if (!eligibleChapters) {
      eligibleChapters = new Set(
        eligiblePracticeChapterIds(bundle.routeContext, parent.stage, parent.subject_paper_id)
      )
      chapterEligibilityCache.set(cacheKey, eligibleChapters)
    }

    const rawIds = q.chapter_ids.length > 0 ? q.chapter_ids : q.chapter_id ? [q.chapter_id] : []
    const keptIds = rawIds.filter((id) => eligibleChapters!.has(id))
    if (keptIds.length === 0) continue

    eligibleQuestions.push({
      ...q,
      chapter_id: keptIds[0] ?? null,
      chapter_ids: keptIds,
    })
  }
  return eligibleQuestions
}

export function buildDemoSubjectDetail(state: DemoState, subjectId: string) {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
  })
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) return null

  const localToday = dateInTimeZone(new Date(), state.profile.timezone)
  const chapterPaperMap = new Map<string, string[]>(
    bundle.routeContext.chapters.map((ch) => [ch.id, ch.paperIds])
  )

  const userChapters: UserChapter[] = bundle.chapters.map((ch) => {
    const p = state.chapterProgress[ch.id]
    return {
      id: `demo-uc-${ch.id}`,
      user_id: DEMO_USER_ID,
      chapter_id: ch.id,
      notes_status: p?.notes_status ?? 'none',
      google_doc_url: null,
      google_doc_id: null,
      confidence_level: p?.confidence ?? null,
      last_reviewed_at: p?.updated_at ?? null,
      first_completed_at: p?.notes_status === 'complete' ? p.updated_at : null,
      revision_count: 1,
      personal_notes: null,
      created_at: p?.updated_at ?? `${state.seedDate}T08:00:00.000Z`,
      updated_at: p?.updated_at ?? `${state.seedDate}T08:00:00.000Z`,
    }
  })

  const eligibleQuestions = filterEligibleDemoPaperQuestions(bundle, state.papers, state.paperQuestions)
  const subjectSessions = state.practiceSessions
    .filter((s) => s.subject_id === subjectId)
    .map((s) => withPracticeEligibility(s, bundle.routeContext))
  const evidence = combinedChapterEvidence(eligibleQuestions, subjectSessions)
  const chapterAccuracyMap = new Map(
    evidence.map((row) => [row.chapterId, { obtained: row.raw, available: row.max }])
  )

  const groups = assembleComponentGroups({
    chapters: bundle.chapters,
    userChapters,
    chapterPaperMap,
    chapterAccuracyMap,
    enrollment: bundle.enrollment,
    paperSelections: bundle.paperSelections,
  })

  const accessibleChapters = groups.flatMap((g) => g.chapters).filter((c) => c.isAccessible !== false)
  const completedChapters = accessibleChapters.filter((c) => c.userChapter?.notes_status === 'complete').length
  const inProgressChapters = accessibleChapters.filter((c) => c.userChapter?.notes_status === 'in_progress').length
  const confRows = accessibleChapters.filter((c) => c.userChapter?.confidence_level != null)
  const avgConfidence =
    confRows.length > 0
      ? Math.round(
          (confRows.reduce((sum, c) => sum + (c.userChapter?.confidence_level ?? 0), 0) / confRows.length) * 10
        ) / 10
      : null

  const enrollment = {
    ...bundle.enrollment,
    target_grade: state.targetGrades?.[bundle.subject.id] ?? bundle.enrollment.target_grade,
  }

  return {
    subject: bundle.subject,
    enrollment,
    groups,
    paperSelections: bundle.paperSelections,
    stageResults: state.stageResults
      .filter((r) => r.user_subject_id === bundle.enrollment.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    totalChapters: accessibleChapters.length,
    completedChapters,
    inProgressChapters,
    avgConfidence,
    as_readiness: computeDemoStageReadiness(bundle, state, 'as'),
    a2_readiness: computeDemoStageReadiness(bundle, state, 'a2'),
    daysUntilExam: bundle.enrollment.exam_date
      ? daysBetween(localToday, bundle.enrollment.exam_date)
      : null,
  }
}

export function buildDemoStatsOverview(state: DemoState, subjectId: string | null): StatsOverviewData {
  const activeBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const allBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
  })
  const routeContextMap = new Map(allBundles.map((b) => [b.subject.id, b.routeContext]))

  const normalizedSessions = state.practiceSessions.map((s) => {
    const ctx = routeContextMap.get(s.subject_id)
    return ctx ? withPracticeEligibility(s, ctx) : s
  })

  const trend = attemptTrend(state.papers, normalizedSessions, routeContextMap)
  const filteredPapers = subjectId
    ? state.papers.filter((p) => p.subject_id === subjectId)
    : state.papers

  const paperCount = fullPaperCount(filteredPapers)
  const weightedAvg = markWeightedPaperAverage(filteredPapers)
  const bestPaper = bestFullPaper(filteredPapers)
  const bestStr = bestPaper ? `${bestPaper.accuracy_pct.toFixed(1)}%` : '—'

  const summaryStats = [
    { label: 'Papers logged', value: paperCount },
    { label: 'Full-paper average', value: weightedAvg !== null ? `${weightedAvg.toFixed(1)}%` : '—' },
    { label: 'Best full paper', value: bestStr },
  ]

  let componentStats: StatsOverviewData['componentStats'] = []
  if (subjectId) {
    const bundle = allBundles.find((b) => b.subject.id === subjectId)
    if (bundle) {
      const rawComponents = bundle.subjectPapers.map((sp) => {
        const stage = sp.stage_behavior === 'fixed_a2' ? 'a2' : sp.default_stage ?? 'as'
        const analytics = comparableComponentAnalytics(filteredPapers, {
          subject_id: subjectId,
          stage,
          subject_paper_id: sp.id,
          paper_number: sp.paper_number,
        })
        return {
          label: `Paper ${sp.paper_number} · ${sp.name}`,
          count: analytics.count,
          markWeightedAccuracyPct: analytics.markWeightedAccuracyPct,
          averageRaw: analytics.averageRaw,
          averageMax: analytics.averageMax,
        }
      }).filter((c) => c.count > 0)

      componentStats = rankComponentEvidence(rawComponents)
    }
  }

  const activeSubjectName = subjectId
    ? (allBundles.find((b) => b.subject.id === subjectId)?.subject.name ?? null)
    : null

  return {
    subjectId,
    trend,
    trendSubjects: activeBundles.map((b) => ({
      id: b.subject.id,
      name: b.subject.name,
      code: b.subject.code ?? undefined,
    })),
    summaryStats,
    componentStats,
    activeSubjectName,
    timestamp: Date.now(),
  }
}

export function buildDemoStatsChapterAccuracy(state: DemoState, subjectId: string | null): ChapterAccuracy[] {
  if (!subjectId) return []
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
  })
  const bundle = bundles.find((b) => b.subject.id === subjectId)
  if (!bundle) return []

  const eligibleQuestions = filterEligibleDemoPaperQuestions(bundle, state.papers, state.paperQuestions)
  const subjectSessions = state.practiceSessions
    .filter((s) => s.subject_id === subjectId)
    .map((s) => withPracticeEligibility(s, bundle.routeContext))
  const evidence = combinedChapterEvidence(eligibleQuestions, subjectSessions)
  const evidenceMap = new Map(evidence.map((e) => [e.chapterId, e]))

  const rows: ChapterAccuracy[] = []
  for (const ch of bundle.chapters) {
    const ev = evidenceMap.get(ch.id)
    if (!ev) continue
    rows.push({
      chapter_id: ch.id,
      title: `Ch ${ch.number}: ${ch.title}`,
      component: ch.component,
      total_obtained: ev.raw,
      total_available: ev.max,
      accuracy_pct: ev.accuracyPct,
      attempt_count: ev.attempts,
    })
  }
  return rows.sort((a, b) => a.accuracy_pct - b.accuracy_pct)
}

export function buildDemoStatsStudyIndicators(state: DemoState, subjectId: string | null): IndicatorItem[] {
  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const targetBundles = subjectId ? bundles.filter((b) => b.subject.id === subjectId) : bundles
  const items: IndicatorItem[] = []

  for (const bundle of targetBundles) {
    const stages: ('as' | 'a2')[] =
      bundle.enrollment.study_route === 'as_only' ? ['as'] : ['as', 'a2']

    for (const stage of stages) {
      const isLockedA2 = stage === 'a2' && bundle.enrollment.current_stage === 'as'
      const isCurrentStage =
        bundle.enrollment.current_stage === 'full' || bundle.enrollment.current_stage === stage
      const normalizedSessions = state.practiceSessions.map((s) =>
        s.subject_id === bundle.subject.id ? withPracticeEligibility(s, bundle.routeContext) : s
      )
      const predicted = computePredictedExamMark(
        bundle.subject.id,
        stage,
        state.papers,
        normalizedSessions,
        bundle.routeContext
      )
      const readinessScore = computeDemoStageReadiness(bundle, state, stage)

      items.push({
        subjectId: bundle.subject.id,
        subjectName: bundle.subject.name,
        subjectCode: bundle.subject.code ?? undefined,
        stage,
        isCurrentStage,
        isLockedA2,
        predicted,
        readinessScore,
        hasRecordedHistory: predicted.contributingAttemptCount > 0,
      })
    }
  }

  return items
}

export function buildDemoLogsData(state: DemoState, subjectId: string | null) {
  const activeBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const allBundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
  })
  const routeContextMap = new Map(allBundles.map((b) => [b.subject.id, b.routeContext]))
  const orderedPapers = fullPaperHistory(state.papers)
    .map((ev) => state.papers.find((p) => p.id === ev.id)!)
    .filter(Boolean)

  const filteredPapers = subjectId
    ? orderedPapers.filter((p) => p.subject_id === subjectId)
    : orderedPapers

  const filteredSessions = (subjectId
    ? state.practiceSessions.filter((s) => s.subject_id === subjectId)
    : state.practiceSessions
  )
    .map((s) => {
      const ctx = routeContextMap.get(s.subject_id)
      return ctx ? withPracticeEligibility(s, ctx) : s
    })
    .slice()
    .sort((a, b) => b.session_date.localeCompare(a.session_date) || b.created_at.localeCompare(a.created_at))

  return {
    papers: filteredPapers,
    paperQuestions: state.paperQuestions,
    untaggedPapers: filteredPapers.filter((p) => p.stage === null),
    sessions: filteredSessions,
    formSubjects: activeBundles.map((b) => b.formOption),
    userSubjects: activeBundles.map((b) => ({
      id: b.subject.id,
      name: b.subject.name,
      color_hex: b.subject.color_hex,
      code: b.subject.code,
    })),
    catalogue: activeBundles,
    allCatalogue: allBundles,
  }
}

export function buildDemoPaperModalCatalogue(
  bundles: DemoSubjectBundle[],
  paperQuestions?: readonly DemoPaperQuestion[]
): DemoPaperModalCatalogue {
  const subjects: DemoPaperModalCatalogue['subjects'] = []
  const enrollments: DemoPaperModalCatalogue['enrollments'] = []
  const chaptersBySubject: DemoPaperModalCatalogue['chaptersBySubject'] = {}
  const papersBySubject: DemoPaperModalCatalogue['papersBySubject'] = {}
  const chapterPapersBySubject: DemoPaperModalCatalogue['chapterPapersBySubject'] = {}
  const selectionsBySubject: DemoPaperModalCatalogue['selectionsBySubject'] = {}

  for (const b of bundles) {
    const subj = {
      id: b.subject.id,
      name: b.subject.name,
      code: b.subject.code,
      color_hex: b.subject.color_hex,
    }
    subjects.push(subj)
    enrollments.push({
      id: b.enrollment.id,
      user_id: b.enrollment.user_id,
      subject_id: b.enrollment.subject_id,
      current_stage: b.enrollment.current_stage,
      study_route: b.enrollment.study_route,
      subjects: subj,
    })
    chaptersBySubject[b.subject.id] = b.chapters
      .filter((ch) => ch.is_active)
      .map((ch) => ({
        id: ch.id,
        title: ch.title,
        component: ch.component,
        number: ch.number,
        stage: ch.stage,
      }))
    papersBySubject[b.subject.id] = b.subjectPapers.map((sp) => ({
      id: sp.id,
      name: sp.name,
      paper_number: sp.paper_number,
    }))
    chapterPapersBySubject[b.subject.id] = b.routeContext.chapters.flatMap((ch) =>
      ch.paperIds.map((spId) => ({
        chapter_id: ch.id,
        subject_paper_id: spId,
      }))
    )
    selectionsBySubject[b.subject.id] = b.paperSelections.map((sel) => {
      const sp = b.subjectPapers.find((p) => p.id === sel.subject_paper_id)
      return {
        subject_paper_id: sel.subject_paper_id ?? null,
        paper_number: sel.paper_number ?? sp?.paper_number ?? 1,
        stage: sel.stage,
        component_name: sel.component_name,
      }
    })
  }

  const existingQuestionsByPaperId: DemoPaperModalCatalogue['existingQuestionsByPaperId'] = {}
  if (paperQuestions) {
    for (const q of paperQuestions) {
      if (!existingQuestionsByPaperId[q.paper_id]) {
        existingQuestionsByPaperId[q.paper_id] = []
      }
      existingQuestionsByPaperId[q.paper_id].push({
        questionNumber: q.question_number ?? '',
        chapterId: q.chapter_id,
        marksObtained: q.marks_obtained,
        marksAvailable: q.marks_available,
      })
    }
  }

  return {
    subjects,
    enrollments,
    chaptersBySubject,
    papersBySubject,
    chapterPapersBySubject,
    selectionsBySubject,
    existingQuestionsByPaperId,
  }
}

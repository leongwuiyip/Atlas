'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Clock, Circle, Star } from 'lucide-react'
import ChapterGroups from './chapter-groups'
import StageReadinessPanel from './stage-readiness-panel'
import TargetGradePicker from './target-grade-picker'
import ExamDatePicker from './exam-date-picker'
import TargetGradePlanner from './target-grade-planner'
import SubjectViewTabs from './subject-view-tabs'
import { getTargetGradePlan } from '@/lib/actions/target-planner'
import { resolveChapterAccessibility, type ComponentGroup } from '@/lib/subject-chapters'
import type { PlannerResult } from '@/lib/planner'
import type {
  EligibleCarryForwardSitting,
  Subject,
  SubjectPaperSelection,
  SubjectStageResult,
  UserSubject,
} from '@/types'

interface Props {
  subject: Subject
  enrollment: UserSubject
  headerIcon: ReactNode
  paperSelections: SubjectPaperSelection[]
  stageResults: SubjectStageResult[]
  eligibleCarryForwardSittings?: readonly EligibleCarryForwardSitting[]
  eligibleCarryForwardSittingsByRoute?: Readonly<Record<string, readonly EligibleCarryForwardSitting[]>>
  initialTargetPlan: PlannerResult | null
  asReadiness: number | null
  a2Readiness: number | null
  groups: ComponentGroup[]
  totalChapters: number
  completedChapters: number
  inProgressChapters: number
  avgConfidence: number | null
  activeView: 'chapters' | 'planner'
  accountScope?: string
  examLabel: string | null
  examColor: string
}

function hasPlannerSummary(
  plan: PlannerResult
): plan is Extract<PlannerResult, { summary: unknown }> {
  return (
    plan.status === 'available' ||
    plan.status === 'missing-weighting' ||
    plan.status === 'impossible-target'
  )
}

function isPlanCompatibleWithClientState(
  plan: PlannerResult | null,
  enrollment: UserSubject,
  stageResults: SubjectStageResult[]
): boolean {
  if (!plan) return false

  if (hasPlannerSummary(plan)) {
    if (
      plan.summary.subjectId !== enrollment.subject_id ||
      plan.summary.studyRoute !== enrollment.study_route ||
      plan.summary.currentStage !== enrollment.current_stage ||
      plan.summary.targetGrade !== enrollment.target_grade
    ) {
      return false
    }

    if (
      enrollment.study_route === 'staged' &&
      enrollment.current_stage === 'a2' &&
      plan.summary.stagedBreakdown?.kind === 'verified_official'
    ) {
      const actualAsCount = stageResults.filter(
        (r) => r.stage === 'as' && r.result_type === 'actual'
      ).length
      if (actualAsCount === 0) {
        return false
      }
    }
    return true
  }

  if (plan.status === 'carry-forward-selection-required') {
    return enrollment.study_route === 'staged' && enrollment.current_stage === 'a2'
  }

  return true
}

export default function SubjectDetailClientShell({
  subject,
  enrollment,
  headerIcon,
  paperSelections,
  stageResults,
  eligibleCarryForwardSittings,
  eligibleCarryForwardSittingsByRoute,
  initialTargetPlan,
  asReadiness,
  a2Readiness,
  groups,
  totalChapters,
  completedChapters,
  inProgressChapters,
  avgConfidence,
  activeView,
  accountScope,
  examLabel,
  examColor,
}: Props) {
  const [syncedEnrollment, setSyncedEnrollment] = useState<UserSubject>(enrollment)
  const [prevEnrollment, setPrevEnrollment] = useState<UserSubject>(enrollment)
  const [syncedStageResults, setSyncedStageResults] = useState<SubjectStageResult[]>(stageResults)
  const [prevStageResults, setPrevStageResults] = useState<SubjectStageResult[]>(stageResults)
  const [syncedTargetPlan, setSyncedTargetPlan] = useState<PlannerResult | null>(initialTargetPlan)
  const [prevInitialTargetPlan, setPrevInitialTargetPlan] = useState<PlannerResult | null>(initialTargetPlan)
  const [isPlanReconciling, setIsPlanReconciling] = useState(false)
  const [planRefreshError, setPlanRefreshError] = useState<string | null>(null)

  const latestEnrollmentRef = useRef<UserSubject>(syncedEnrollment)
  const latestStageResultsRef = useRef<SubjectStageResult[]>(syncedStageResults)
  const planRefreshSeqRef = useRef(0)

  if (prevEnrollment !== enrollment) {
    setPrevEnrollment(enrollment)
    setSyncedEnrollment(enrollment)
  }
  if (prevStageResults !== stageResults) {
    setPrevStageResults(stageResults)
    setSyncedStageResults(stageResults)
  }
  if (prevInitialTargetPlan !== initialTargetPlan) {
    setPrevInitialTargetPlan(initialTargetPlan)
    setSyncedTargetPlan(initialTargetPlan)
    setIsPlanReconciling(false)
    setPlanRefreshError(null)
  }

  useEffect(() => {
    latestEnrollmentRef.current = syncedEnrollment
    latestStageResultsRef.current = syncedStageResults
  }, [syncedEnrollment, syncedStageResults])

  useEffect(() => {
    planRefreshSeqRef.current += 1
  }, [initialTargetPlan])

  const refreshTargetPlan = useCallback(
    () => {
      const seq = ++planRefreshSeqRef.current
      setIsPlanReconciling(true)
      setPlanRefreshError(null)
      // Immediately clear the previous plan so stale figures are never displayed as current
      // while stage or AS-result mutations are reconciling.
      setSyncedTargetPlan(null)

      void Promise.resolve(getTargetGradePlan(subject.id))
        .then((updated) => {
          if (seq !== planRefreshSeqRef.current) return
          if (!updated) {
            setSyncedTargetPlan(null)
            setPlanRefreshError('Unable to refresh Threshold Planner right now. Please try again.')
            setIsPlanReconciling(false)
            return
          }
          if (
            !isPlanCompatibleWithClientState(
              updated,
              latestEnrollmentRef.current,
              latestStageResultsRef.current
            )
          ) {
            setSyncedTargetPlan(null)
            setPlanRefreshError(
              'Threshold Planner returned an incompatible stage or result snapshot. Please retry.'
            )
            setIsPlanReconciling(false)
            return
          }
          setSyncedTargetPlan(updated)
          setPlanRefreshError(null)
          setIsPlanReconciling(false)
        })
        .catch(() => {
          if (seq !== planRefreshSeqRef.current) return
          setSyncedTargetPlan(null)
          setPlanRefreshError('Failed to refresh Threshold Planner. Please try again.')
          setIsPlanReconciling(false)
        })
    },
    [subject.id]
  )

  const handleEnrollmentReconciled = useCallback(
    (nextEnrollment: UserSubject, nextResults?: SubjectStageResult[]) => {
      setSyncedEnrollment(nextEnrollment)
      latestEnrollmentRef.current = nextEnrollment
      if (nextResults !== undefined) {
        setSyncedStageResults(nextResults)
        latestStageResultsRef.current = nextResults
      }
      refreshTargetPlan()
    },
    [refreshTargetPlan]
  )

  const handleStageResultsReconciled = useCallback(
    (nextResults: SubjectStageResult[]) => {
      setSyncedStageResults(nextResults)
      latestStageResultsRef.current = nextResults
      refreshTargetPlan()
    },
    [refreshTargetPlan]
  )

  const stageOrRouteChanged =
    syncedEnrollment.current_stage !== enrollment.current_stage ||
    syncedEnrollment.study_route !== enrollment.study_route

  const effectiveGroups = useMemo(() => {
    if (!stageOrRouteChanged) return groups
    return groups.map((group) => ({
      ...group,
      chapters: group.chapters.map((item) => ({
        ...item,
        isAccessible: resolveChapterAccessibility({
          chapterStage: item.chapter.stage,
          chapterComponent: item.chapter.component,
          studyRoute: syncedEnrollment.study_route,
          currentStage: syncedEnrollment.current_stage,
          paperSelections,
          linkedPaperIds: item.subjectPaperIds ?? group.subjectPaperIds ?? [],
        }),
      })),
    }))
  }, [
    stageOrRouteChanged,
    groups,
    syncedEnrollment.study_route,
    syncedEnrollment.current_stage,
    paperSelections,
  ])

  const effectiveStats = useMemo(() => {
    if (!stageOrRouteChanged) {
      return { totalChapters, completedChapters, inProgressChapters, avgConfidence }
    }
    const accessible = effectiveGroups.flatMap((g) => g.chapters).filter((c) => c.isAccessible !== false)
    const total = accessible.length
    const completed = accessible.filter((c) => c.userChapter?.notes_status === 'complete').length
    const inProgress = accessible.filter((c) => c.userChapter?.notes_status === 'in_progress').length
    const confValues = accessible
      .map((c) => c.userChapter?.confidence_level)
      .filter((v): v is number => typeof v === 'number')
    const avgConf =
      confValues.length > 0
        ? confValues.reduce((sum, v) => sum + v, 0) / confValues.length
        : null
    return {
      totalChapters: total,
      completedChapters: completed,
      inProgressChapters: inProgress,
      avgConfidence: avgConf,
    }
  }, [
    stageOrRouteChanged,
    effectiveGroups,
    totalChapters,
    completedChapters,
    inProgressChapters,
    avgConfidence,
  ])

  return (
    <>
      {/* Subject header card */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ height: 4, background: subject.color_hex }} />
        <div style={{ padding: '24px 28px' }}>
          {/* Title row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 'var(--radius-md)',
                background: `${subject.color_hex}18`,
                border: `1px solid ${subject.color_hex}30`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {headerIcon}
            </div>
            <div style={{ flex: 1 }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', margin: 0 }}>
                {subject.name}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
                {subject.code && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{subject.code}</span>}
                <TargetGradePicker
                  subjectId={subject.id}
                  currentGrade={syncedEnrollment.target_grade}
                  color={subject.color_hex}
                />
                <ExamDatePicker
                  subjectId={subject.id}
                  currentDate={syncedEnrollment.exam_date}
                  countdownLabel={examLabel}
                  countdownColor={examColor}
                />
              </div>
            </div>
          </div>

          {/* Stats row */}
          <div style={{ display: 'flex', gap: 24, marginBottom: 20, flexWrap: 'wrap' }}>
            {[
              { icon: <CheckCircle2 size={14} color="var(--success)" />, label: `${effectiveStats.completedChapters} complete`, color: 'var(--success)' },
              { icon: <Clock size={14} color="var(--warning)" />, label: `${effectiveStats.inProgressChapters} in progress`, color: 'var(--warning)' },
              { icon: <Circle size={14} color="var(--text-muted)" />, label: `${effectiveStats.totalChapters - effectiveStats.completedChapters - effectiveStats.inProgressChapters} not started`, color: 'var(--text-muted)' },
              ...(effectiveStats.avgConfidence !== null
                ? [{ icon: <Star size={14} fill="var(--warning)" color="var(--warning)" />, label: `${effectiveStats.avgConfidence.toFixed(1)}/5 confidence`, color: 'var(--text-secondary)' }]
                : []),
            ].map((s, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {s.icon}
                <span style={{ fontSize: '0.8rem', color: s.color, fontWeight: 500 }}>{s.label}</span>
              </div>
            ))}
          </div>

          {/* Stage readiness panel (AS / A2 separate bars & unlock actions) */}
          <StageReadinessPanel
            enrollment={syncedEnrollment}
            subject={subject}
            asReadiness={asReadiness}
            a2Readiness={a2Readiness}
            paperSelections={paperSelections}
            stageResults={syncedStageResults}
            eligibleCarryForwardSittings={eligibleCarryForwardSittings}
            eligibleCarryForwardSittingsByRoute={eligibleCarryForwardSittingsByRoute}
            plannerResult={syncedTargetPlan}
            onEnrollmentReconciled={handleEnrollmentReconciled}
            onStageResultsReconciled={handleStageResultsReconciled}
          />
        </div>
      </div>

      {/* Subject section navigation */}
      <SubjectViewTabs
        subjectId={subject.id}
        activeView={activeView}
        accentColor={subject.color_hex}
      />

      {activeView === 'planner' ? (
        <section aria-label="Threshold Planner">
          {syncedTargetPlan &&
          isPlanCompatibleWithClientState(
            syncedTargetPlan,
            syncedEnrollment,
            syncedStageResults
          ) ? (
            <TargetGradePlanner
              key={`${subject.id}-${syncedEnrollment.study_route ?? 'no-route'}-${syncedEnrollment.current_stage ?? 'no-stage'}-${syncedEnrollment.target_grade ?? 'no-grade'}-${syncedEnrollment.exam_date ?? 'no-date'}-${
                syncedTargetPlan.status === 'available' ||
                syncedTargetPlan.status === 'missing-weighting' ||
                syncedTargetPlan.status === 'impossible-target'
                  ? syncedTargetPlan.summary.provenance.publicationId
                  : syncedTargetPlan.status
              }`}
              subjectId={subject.id}
              subjectColor={subject.color_hex}
              accountScope={accountScope}
              initialResult={syncedTargetPlan}
            />
          ) : isPlanReconciling ? (
            <div
              role="status"
              aria-live="polite"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                padding: '24px 28px',
                color: 'var(--text-secondary)',
                fontSize: '0.9rem',
              }}
            >
              Updating Threshold Planner for{' '}
              {syncedEnrollment.study_route === 'staged'
                ? `Staged (${syncedEnrollment.current_stage?.toUpperCase()})`
                : 'current route'}
              …
            </div>
          ) : planRefreshError ? (
            <div
              role="alert"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: 'var(--radius-lg)',
                padding: '20px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ color: 'var(--danger)', fontSize: '0.9rem', fontWeight: 500 }}>
                {planRefreshError}
              </span>
              <button
                type="button"
                onClick={refreshTargetPlan}
                className="btn btn-secondary touch-target-btn"
                style={{ minHeight: 44, padding: '0 14px', fontSize: '0.85rem' }}
              >
                Retry planner refresh
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section aria-label="Chapters">
          <ChapterGroups
            hasElectiveComponents={subject.code === '9709' || subject.code === '9231'}
            groups={effectiveGroups}
            subjectColor={subject.color_hex}
            paperSelections={paperSelections}
          />
        </section>
      )}
    </>
  )
}

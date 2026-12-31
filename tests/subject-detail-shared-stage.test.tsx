import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import SubjectDetailClientShell from '@/components/subjects/subject-detail-client'
import type { ComponentGroup } from '@/lib/subject-chapters'
import type { PlannerResult } from '@/lib/planner'
import type { Subject, SubjectPaperSelection, SubjectStageResult, UserSubject } from '@/types'

const {
  routerRefresh,
  transitionToA2,
  exitManualA2Preview,
  saveManualA2PreviewAsResult,
  deleteManualA2PreviewAsResult,
  getTargetGradePlan,
  updateChapterStatus,
  updateChapterConfidence,
} = vi.hoisted(() => ({
  routerRefresh: vi.fn(),
  transitionToA2: vi.fn(),
  exitManualA2Preview: vi.fn(),
  saveManualA2PreviewAsResult: vi.fn(),
  deleteManualA2PreviewAsResult: vi.fn(),
  getTargetGradePlan: vi.fn(),
  updateChapterStatus: vi.fn(),
  updateChapterConfidence: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/route', () => ({
  configureSubjectRoute: vi.fn(),
  transitionToA2,
  deleteManualA2PreviewAsResult,
  saveManualA2PreviewAsResult,
  exitManualA2Preview,
}))

vi.mock('@/lib/actions/chapters', () => ({
  updateChapterStatus,
  updateChapterConfidence,
}))

vi.mock('@/lib/actions/subjects', () => ({
  updateTargetGrade: vi.fn(),
  updateExamDate: vi.fn(),
}))

vi.mock('@/lib/actions/target-planner', () => ({
  getTargetGradePlan,
}))

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.resetAllMocks()
})

const mathSubject: Subject = {
  id: '07aa2f25-f47d-53a8-bbf7-2a3484fd5896',
  name: 'Mathematics',
  code: '9709',
  icon: 'Calculator',
  color_hex: '#5B7FFF',
  is_global: true,
  is_available: true,
  created_by: null,
  created_at: '2026-01-01T00:00:00Z',
}

const physicsSubject: Subject = {
  id: 'ad6d8dab-a9cc-513e-a45f-383efdb930cb',
  name: 'Physics',
  code: '9702',
  icon: 'Zap',
  color_hex: '#10B981',
  is_global: true,
  is_available: true,
  created_by: null,
  created_at: '2026-01-01T00:00:00Z',
}

const manualA2Enrollment: UserSubject = {
  id: '488838ec-c6b7-4e7f-921d-f0e807dd9d5b',
  user_id: 'user-1',
  subject_id: mathSubject.id,
  study_route: 'staged',
  current_stage: 'a2',
  a2_unlock_method: 'manual',
  a2_unlocked_at: '2026-12-08T00:00:00Z',
  target_grade: 'A*',
  exam_date: '2026-06-15',
  is_archived: false,
  priority: 1,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
}

const paperSelections: SubjectPaperSelection[] = [
  {
    id: 'ps-p1',
    user_subject_id: manualA2Enrollment.id,
    subject_paper_id: 'sp-p1',
    component_name: 'Pure Mathematics 1',
    paper_number: 1,
    stage: 'as',
  } as SubjectPaperSelection,
  {
    id: 'ps-p3',
    user_subject_id: manualA2Enrollment.id,
    subject_paper_id: 'sp-p3',
    component_name: 'Pure Mathematics 3',
    paper_number: 3,
    stage: 'a2',
  } as SubjectPaperSelection,
]

function makeGroups(a2Accessible: boolean): ComponentGroup[] {
  return [
    {
      name: 'Pure Mathematics 1',
      subjectPaperIds: ['sp-p1'],
      chapters: [
        {
          chapter: {
            id: 'ch-as-1',
            subject_id: mathSubject.id,
            title: 'Quadratics (AS)',
            component: 'Pure Mathematics 1',
            stage: 'as',
            sort_order: 1,
          } as unknown as ComponentGroup['chapters'][number]['chapter'],
          userChapter: null,
          avgScore: null,
          isAccessible: true,
          subjectPaperIds: ['sp-p1'],
        },
      ],
    },
    {
      name: 'Pure Mathematics 3',
      subjectPaperIds: ['sp-p3'],
      chapters: [
        {
          chapter: {
            id: 'ch-a2-1',
            subject_id: mathSubject.id,
            title: 'Differential Equations (A2)',
            component: 'Pure Mathematics 3',
            stage: 'a2',
            sort_order: 2,
          } as unknown as ComponentGroup['chapters'][number]['chapter'],
          userChapter: null,
          avgScore: null,
          isAccessible: a2Accessible,
          subjectPaperIds: ['sp-p3'],
        },
      ],
    },
  ]
}

describe('SubjectDetailClientShell shared stage reconciliation', () => {
  it('immediately locks A2 chapters and updates stage/stats on Exit A2 preview without reload, and reconciles on fresh server props', async () => {
    exitManualA2Preview.mockResolvedValueOnce({ success: true })

    const { rerender } = render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    // Initially both AS and A2 chapters are accessible
    expect(screen.getByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.getByText('2 not started')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Notes status: Not Started/i })).toHaveLength(2)
    expect(screen.queryByText('Locked (A2 Stage)')).toBeNull()

    // Trigger Exit A2 preview -> Confirm exit without rerender or reload
    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unlock A2' })).toBeTruthy()
    expect(screen.getByText('Locked (A2 Stage)')).toBeTruthy()
    expect(screen.getByText('1 not started')).toBeTruthy()
    // Only AS chapter retains interactive notes status button; A2 chapter controls are inaccessible
    expect(screen.getAllByRole('button', { name: /Notes status: Not Started/i })).toHaveLength(1)
    expect(updateChapterStatus).not.toHaveBeenCalled()
    expect(updateChapterConfidence).not.toHaveBeenCalled()

    // Fresh authoritative server props arrive via router.refresh()
    rerender(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={{
          ...manualA2Enrollment,
          current_stage: 'as',
          a2_unlock_method: null,
          a2_unlocked_at: null,
        }}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={37.3}
        a2Readiness={null}
        groups={makeGroups(false)}
        totalChapters={1}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    expect(screen.getByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.getByText('Locked (A2 Stage)')).toBeTruthy()
    expect(screen.getByText('1 not started')).toBeTruthy()
  })

  it('keeps Staged A2 and A2 chapters accessible when Exit A2 preview fails', async () => {
    exitManualA2Preview.mockResolvedValueOnce({
      error: 'Cannot exit A2 preview after an actual AS result has been recorded',
    })

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Cannot exit A2 preview')
    expect(screen.getByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.queryByText('Locked (A2 Stage)')).toBeNull()
    expect(screen.getAllByRole('button', { name: /Notes status: Not Started/i })).toHaveLength(2)
  })

  it('does not leak optimistic AS state across subject switches', async () => {
    exitManualA2Preview.mockResolvedValueOnce({ success: true })

    const { rerender } = render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))
    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()

    // Switch to Physics (keyed by subject.id, matching app/(app)/subjects/[subjectId]/page.tsx)
    const physicsEnrollment: UserSubject = {
      ...manualA2Enrollment,
      id: 'enr-physics',
      subject_id: physicsSubject.id,
      current_stage: 'a2',
      a2_unlock_method: 'manual',
    }
    rerender(
      <SubjectDetailClientShell
        key={physicsSubject.id}
        subject={physicsSubject}
        enrollment={physicsEnrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={[]}
        stageResults={[]}
        eligibleCarryForwardSittings={[]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={20}
        a2Readiness={10}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    expect(screen.getByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.queryByText('Locked (A2 Stage)')).toBeNull()
    expect(screen.getAllByRole('button', { name: /Notes status: Not Started/i })).toHaveLength(2)
  })

  it('still reconciles result save immediately inside SubjectDetailClientShell', async () => {
    const savedResult: SubjectStageResult = {
      id: 'sr-saved-1',
      user_subject_id: manualA2Enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: savedResult })

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={null}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="chapters"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    expect(await screen.findByText(/90 \/ 125/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()
    await waitFor(() => expect(saveManualA2PreviewAsResult).toHaveBeenCalledTimes(1))
  })
})

function makePlannerSummaryResult(opts: {
  subjectId?: string
  subjectName?: string
  subjectCode?: string | null
  studyRoute?: 'staged' | 'full_level' | 'as_only'
  currentStage: 'as' | 'a2'
  targetGrade?: 'A*' | 'A'
  combinedTarget?: number
  carriedAsMark?: number | null
  impossible?: boolean
}): PlannerResult {
  const subjectId = opts.subjectId ?? mathSubject.id
  const currentStage = opts.currentStage
  const targetGrade = opts.targetGrade ?? 'A*'
  const combinedTarget = opts.combinedTarget ?? (currentStage === 'as' ? 98 : 226)
  const carriedAsMark = opts.carriedAsMark === undefined ? (currentStage === 'a2' ? 90 : null) : opts.carriedAsMark
  const isImpossible = opts.impossible ?? false
  const optionCode = currentStage === 'as' ? 'S1' : 'EC'

  const base = {
    summary: {
      subjectId,
      subjectName: opts.subjectName ?? mathSubject.name,
      subjectCode: opts.subjectCode ?? mathSubject.code,
      colorHex: '#5B7FFF',
      studyRoute: opts.studyRoute ?? 'staged',
      currentStage,
      targetGrade,
      officialCombinedTarget: combinedTarget,
      combinedMaximumMark: currentStage === 'as' ? 125 : 250,
      estimatedCombinedMark: null,
      marksStillNeeded: null,
      latestComparableGrade: null,
      rollingPredictedGrade: null,
      stagedBreakdown:
        currentStage === 'a2' && carriedAsMark !== null
          ? {
              kind: 'verified_official' as const,
              officialWeightedAsContribution: carriedAsMark,
              remainingA2Required: combinedTarget - carriedAsMark,
              a2MaximumWeightedMark: 125,
              isMathematicallyPossible: !isImpossible,
            }
          : null,
      selectedCarryForwardOption:
        currentStage === 'a2'
          ? {
              rawCarryForwardToken: '83',
              entryOptionCode: 'EC',
              carriedExamYear: 2025,
              carriedExamSeries: 'june' as const,
              label: 'May/Jun 2025 (Option EC)',
              carriedAsComponents: ['Pure 1', 'Stats 1'],
            }
          : null,
      availableCarryForwardOptions: [],
      provenance: {
        publicationId: `pub-${subjectId}-${currentStage}`,
        optionCode,
        examYear: 2026,
        examSeries: 'june' as const,
        officialIndexUrl: 'https://example.com/index',
        officialPdfUrl: 'https://example.com/pdf',
        officialPublishedOn: '2026-08-10',
        publishedAt: '2026-08-10T00:00:00Z',
        isFallback: false,
        intendedYear: 2026,
        intendedSeries: 'june' as const,
      },
      perPaperAllocationEligible: !isImpossible,
      safetyMargin: { type: 'none' as const },
      adjustedCombinedTarget: combinedTarget,
      resolvedOptionCode: optionCode,
      isOptionResolved: true,
    },
    paperPlans: [
      {
        subjectPaperId: currentStage === 'as' ? 'sp-p1' : 'sp-p3',
        componentPaperNumber: currentStage === 'as' ? 1 : 3,
        componentName: currentStage === 'as' ? 'Pure Mathematics 1' : 'Pure Mathematics 3',
        stage: currentStage,
        targetVariantChoice: 'unknown' as const,
        sourceKind: 'official_threshold' as const,
        rawMaximumMark: 75,
        benchmarkFloorMark: 55,
        requiredMark: isImpossible ? null : 66,
        requiredMarkWithSafetyMargin: isImpossible ? null : 66,
        isAllocationAvailable: !isImpossible,
        ...(isImpossible
          ? { allocationUnavailableReason: 'Target mark (136) exceeds the maximum possible score (125)' }
          : {}),
        officialWeightingFactor: 1,
        evidence: {
          attemptCount: 0,
          latestRawScore: null,
          latestRawMax: null,
          officialMax: 75,
          latestNormalizedScore: null,
          latestAttemptDate: null,
          latestHistoricalGrade: null,
          unweightedLifetimeAverage: null,
          recencyWeightedBaseline: null,
          variability: null,
          trend: 'stable' as const,
          trendDelta: 0,
          hasSufficientSample: false,
          rollingPredictedScore: null,
        },
        latestGap: null,
        lifetimeAverageGap: null,
        baselineGap: null,
        includedVariants: ['31', '32', '33'],
        availableVariants: [],
        hasApprovedAverage: true,
        isAStarEstimate: targetGrade === 'A*',
      },
    ],
  }

  if (isImpossible) {
    return {
      ...base,
      status: 'impossible-target',
      message: 'Target Mathematically Unavailable',
      reason: 'Target mark (136) exceeds the maximum possible score (125)',
    } as unknown as PlannerResult
  }

  return {
    ...base,
    status: 'available',
  } as unknown as PlannerResult
}

describe('SubjectDetailClientShell Planner Synchronization (activeView="planner")', () => {
  it('immediately switches both Readiness Panel and Threshold Planner from A2 to AS on Exit A2 preview without reload', async () => {
    const a2Plan = makePlannerSummaryResult({ currentStage: 'a2', carriedAsMark: null, combinedTarget: 226 })
    const asPlan = makePlannerSummaryResult({ currentStage: 'as', combinedTarget: 98 })

    exitManualA2Preview.mockResolvedValueOnce({ success: true })
    getTargetGradePlan.mockResolvedValueOnce(asPlan)

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={a2Plan}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    expect(screen.getByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.getByText(/Combined Target \(A\*\)/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unlock A2' })).toBeTruthy()
    expect(screen.queryByText(/Combined Target \(A\*\)/i)).toBeNull()
    expect(await screen.findByText(/Pure Mathematics 1/i)).toBeTruthy()
    expect(getTargetGradePlan).toHaveBeenCalledWith(mathSubject.id)
  })

  it('updates both Readiness Panel and Threshold Planner when saving and deleting the final AS result', async () => {
    const cfRequiredPlan: PlannerResult = {
      status: 'carry-forward-selection-required',
      message: 'Select a carried AS sitting to continue.',
      selectedCarryForwardToken: null,
      options: [
        {
          rawCarryForwardToken: '83',
          entryOptionCode: 'EC',
          carriedExamYear: 2025,
          carriedExamSeries: 'june',
          label: 'May/Jun 2025 (Option EC)',
          carriedAsComponents: ['Pure 1', 'Stats 1'],
        },
      ],
      provenance: {
        publicationId: 'pub-math-a2',
        examYear: 2026,
        examSeries: 'june',
        officialIndexUrl: 'https://example.com/index',
        officialPdfUrl: 'https://example.com/pdf',
        officialPublishedOn: '2026-08-10',
        publishedAt: '2026-08-10T00:00:00Z',
        isFallback: false,
        intendedYear: 2026,
        intendedSeries: 'june',
      },
    }
    const impossibleA2Plan = makePlannerSummaryResult({
      currentStage: 'a2',
      carriedAsMark: 90,
      combinedTarget: 226,
      impossible: true,
    })
    const savedResult: SubjectStageResult = {
      id: 'sr-planner-1',
      user_subject_id: manualA2Enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }

    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: savedResult })
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true })
    getTargetGradePlan
      .mockResolvedValueOnce(impossibleA2Plan)
      .mockResolvedValueOnce(cfRequiredPlan)
      .mockResolvedValueOnce(cfRequiredPlan)

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={cfRequiredPlan}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    // Save AS result
    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    expect(await screen.findByText(/90 \/ 125/)).toBeTruthy()
    expect(
      await screen.findByRole('heading', { name: 'Target Mathematically Unavailable' })
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()

    // Delete final AS result
    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))

    expect(await screen.findByRole('button', { name: 'Exit A2 preview' })).toBeTruthy()
    expect(screen.queryByText(/Target Mathematically Unavailable/i)).toBeNull()
    expect(await screen.findByText(/Select a carried AS sitting to continue\./i)).toBeTruthy()
  })

  it('retains prior valid planner state on failed exit/save/delete and discards stale async responses', async () => {
    const a2Plan = makePlannerSummaryResult({ currentStage: 'a2', carriedAsMark: 90, combinedTarget: 226, impossible: true })
    const savedResult: SubjectStageResult = {
      id: 'sr-planner-2',
      user_subject_id: manualA2Enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }

    // 1) Failed delete retains result and impossible A2 plan
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ error: 'Delete failed transiently' })

    const { rerender } = render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[savedResult]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={a2Plan}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))
    expect(await screen.findByText('Delete failed transiently')).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Target Mathematically Unavailable' })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // 2) Stale async A2 response cannot overwrite AS state after exit
    let resolveStalePlan!: (value: PlannerResult) => void
    const stalePromise = new Promise<PlannerResult>((resolve) => {
      resolveStalePlan = resolve
    })
    exitManualA2Preview.mockResolvedValueOnce({ success: true })
    getTargetGradePlan.mockReturnValueOnce(stalePromise)

    const unlockedEnrollment: UserSubject = { ...manualA2Enrollment }
    rerender(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={unlockedEnrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={makePlannerSummaryResult({ currentStage: 'a2', carriedAsMark: null, combinedTarget: 226 })}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.queryByText(/Combined Target \(A\*\)/i)).toBeNull()

    // Resolve stale A2 response — must be rejected because stage is now AS
    resolveStalePlan(a2Plan)
    await waitFor(() => {
      expect(screen.queryByText(/Combined Target \(A\*\)/i)).toBeNull()
    })

    // 3) Fresh authoritative AS server props reconcile cleanly
    const freshAsEnrollment: UserSubject = {
      ...manualA2Enrollment,
      current_stage: 'as',
      a2_unlock_method: null,
      a2_unlocked_at: null,
    }
    const freshAsPlan = makePlannerSummaryResult({ currentStage: 'as', combinedTarget: 98 })
    rerender(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={freshAsEnrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={freshAsPlan}
        asReadiness={37.3}
        a2Readiness={0}
        groups={makeGroups(false)}
        totalChapters={1}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )
    expect(screen.getByText(/Pure Mathematics 1/i)).toBeTruthy()

    // 4) Switching subjects (key={physicsSubject.id}) never leaks prior Mathematics planner state
    const physicsEnrollment: UserSubject = {
      ...manualA2Enrollment,
      id: 'phys-enr-1',
      subject_id: physicsSubject.id,
    }
    const physicsPlan = makePlannerSummaryResult({
      subjectId: physicsSubject.id,
      subjectName: physicsSubject.name,
      subjectCode: physicsSubject.code,
      currentStage: 'a2',
      carriedAsMark: null,
      combinedTarget: 210,
    })
    rerender(
      <SubjectDetailClientShell
        key={physicsSubject.id}
        subject={physicsSubject}
        enrollment={physicsEnrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={[]}
        stageResults={[]}
        eligibleCarryForwardSittings={[]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={physicsPlan}
        asReadiness={50}
        a2Readiness={40}
        groups={[]}
        totalChapters={0}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )
    expect(screen.getByText('Physics')).toBeTruthy()
    expect(screen.queryByText(/Pure Mathematics 1/i)).toBeNull()
    expect(screen.getByText(/Pure Mathematics 3/i)).toBeTruthy()
  })

  it('clears stale planner evidence immediately while save, edit, and final delete are pending, and discards out-of-order responses', async () => {
    const cfRequiredPlan: PlannerResult = {
      status: 'carry-forward-selection-required',
      message: 'Select a carried AS sitting to continue.',
      selectedCarryForwardToken: null,
      options: [
        {
          rawCarryForwardToken: '83',
          entryOptionCode: 'EC',
          carriedExamYear: 2025,
          carriedExamSeries: 'june',
          label: 'May/Jun 2025 (Option EC)',
          carriedAsComponents: ['Pure 1', 'Stats 1'],
        },
      ],
      provenance: {
        publicationId: 'pub-math-a2',
        examYear: 2026,
        examSeries: 'june',
        officialIndexUrl: 'https://example.com/index',
        officialPdfUrl: 'https://example.com/pdf',
        officialPublishedOn: '2026-08-10',
        publishedAt: '2026-08-10T00:00:00Z',
        isFallback: false,
        intendedYear: 2026,
        intendedSeries: 'june',
      },
    }
    const plan90 = makePlannerSummaryResult({
      currentStage: 'a2',
      carriedAsMark: 90,
      combinedTarget: 226,
      impossible: true,
    })
    const plan95 = makePlannerSummaryResult({
      currentStage: 'a2',
      carriedAsMark: 95,
      combinedTarget: 226,
      impossible: true,
    })
    const saved90: SubjectStageResult = {
      id: 'sr-seq-1',
      user_subject_id: manualA2Enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }
    const edited95: SubjectStageResult = {
      ...saved90,
      score_obtained: 95,
      updated_at: '2026-12-08T01:00:00Z',
    }

    let resolveSavePlan!: (res: PlannerResult) => void
    const savePlanPromise = new Promise<PlannerResult>((r) => {
      resolveSavePlan = r
    })
    let resolveEditPlan!: (res: PlannerResult) => void
    const editPlanPromise = new Promise<PlannerResult>((r) => {
      resolveEditPlan = r
    })
    let resolveDeletePlan!: (res: PlannerResult) => void
    const deletePlanPromise = new Promise<PlannerResult>((r) => {
      resolveDeletePlan = r
    })

    saveManualA2PreviewAsResult
      .mockResolvedValueOnce({ success: true, result: saved90 })
      .mockResolvedValueOnce({ success: true, result: edited95 })
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true })
    getTargetGradePlan
      .mockReturnValueOnce(savePlanPromise)
      .mockReturnValueOnce(editPlanPromise)
      .mockReturnValueOnce(deletePlanPromise)
      .mockResolvedValue(cfRequiredPlan)

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={cfRequiredPlan}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    expect(screen.getByText(/Select a carried AS sitting to continue\./i)).toBeTruthy()

    // 1) Save 90/125 while planner refresh is unresolved: old CF-required prompt must vanish immediately
    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    expect(await screen.findByText(/90 \/ 125/)).toBeTruthy()
    expect(screen.queryByText(/Select a carried AS sitting to continue\./i)).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Updating Threshold Planner')

    // 2) Edit 90 -> 95 BEFORE savePlanPromise resolves (out-of-order test)
    fireEvent.click(screen.getByRole('button', { name: 'Edit actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '95' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/95 \/ 125/)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Updating Threshold Planner')

    // Resolve newer edit request (95) first -> shows 95
    resolveEditPlan(plan95)
    expect(
      await screen.findByRole('heading', { name: 'Target Mathematically Unavailable' })
    ).toBeTruthy()
    expect(screen.getByText(/95 marks/i)).toBeTruthy()

    // Now resolve older save request (90) -> must NOT overwrite newer 95 plan
    resolveSavePlan(plan90)
    await waitFor(() => {
      expect(screen.getByText(/95 marks/i)).toBeTruthy()
      expect(screen.queryByText(/90 marks/i)).toBeNull()
    })

    // 3) Delete final result while planner refresh is unresolved -> stale 95/unavailable evidence vanishes immediately
    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))

    expect(await screen.findByRole('button', { name: 'Exit A2 preview' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Target Mathematically Unavailable' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Updating Threshold Planner')

    resolveDeletePlan(cfRequiredPlan)
    expect(await screen.findByText(/Select a carried AS sitting to continue\./i)).toBeTruthy()
  })

  it('synchronizes Readiness Panel and Threshold Planner on Early Unlock and Completed AS Exams transitions', async () => {
    const lockedAsEnrollment: UserSubject = {
      ...manualA2Enrollment,
      current_stage: 'as',
      a2_unlock_method: null,
      a2_unlocked_at: null,
    }
    const asPlan = makePlannerSummaryResult({ currentStage: 'as', combinedTarget: 98 })
    const cfRequiredPlan: PlannerResult = {
      status: 'carry-forward-selection-required',
      message: 'Select a carried AS sitting to continue.',
      selectedCarryForwardToken: null,
      options: [],
      provenance: {
        publicationId: 'pub-math-a2',
        examYear: 2026,
        examSeries: 'june',
        officialIndexUrl: 'https://example.com/index',
        officialPdfUrl: 'https://example.com/pdf',
        officialPublishedOn: '2026-08-10',
        publishedAt: '2026-08-10T00:00:00Z',
        isFallback: false,
        intendedYear: 2026,
        intendedSeries: 'june',
      },
    }
    const normalTransitionPlan = makePlannerSummaryResult({
      currentStage: 'a2',
      carriedAsMark: 90,
      combinedTarget: 226,
      impossible: true,
    })

    transitionToA2.mockResolvedValue({ success: true })
    getTargetGradePlan.mockResolvedValueOnce(cfRequiredPlan)

    const { rerender } = render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={lockedAsEnrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={asPlan}
        asReadiness={37.3}
        a2Readiness={0}
        groups={makeGroups(false)}
        totalChapters={1}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    // 1) Early Unlock via visible controls
    fireEvent.click(screen.getByRole('button', { name: 'Unlock A2' }))
    fireEvent.click(screen.getByRole('button', { name: /Early Unlock \/ Preview A2/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Now' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Exit A2 preview' })).toBeTruthy()
    expect(await screen.findByText(/Select a carried AS sitting to continue\./i)).toBeTruthy()

    // 2) Reset back to locked AS via server props and exercise Completed AS Exams transition
    getTargetGradePlan.mockResolvedValueOnce(normalTransitionPlan)
    rerender(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={{ ...lockedAsEnrollment }}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={asPlan}
        asReadiness={37.3}
        a2Readiness={0}
        groups={makeGroups(false)}
        totalChapters={1}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Unlock A2' }))
    fireEvent.click(screen.getByRole('button', { name: /Completed AS Exams/i }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Unlock A2' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()
    expect(
      await screen.findByRole('heading', { name: 'Target Mathematically Unavailable' })
    ).toBeTruthy()
  })

  it('exits reconciliation safely with an accessible error on incompatible or rejected planner refreshes', async () => {
    const a2Plan = makePlannerSummaryResult({ currentStage: 'a2', carriedAsMark: null, combinedTarget: 226 })
    const incompatibleAsPlan = makePlannerSummaryResult({ currentStage: 'as', combinedTarget: 98 })
    const validAfterRetryPlan = makePlannerSummaryResult({
      currentStage: 'a2',
      carriedAsMark: 90,
      combinedTarget: 226,
      impossible: true,
    })
    const savedResult: SubjectStageResult = {
      id: 'sr-err-1',
      user_subject_id: manualA2Enrollment.id,
      stage: 'as',
      result_type: 'actual',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    }

    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: savedResult })
    // 1st call returns incompatible AS plan for an A2 enrollment; 2nd (retry) rejects; 3rd (retry) succeeds
    getTargetGradePlan
      .mockResolvedValueOnce(incompatibleAsPlan)
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce(validAfterRetryPlan)

    render(
      <SubjectDetailClientShell
        key={mathSubject.id}
        subject={mathSubject}
        enrollment={manualA2Enrollment}
        headerIcon={<span data-testid="subject-icon" />}
        paperSelections={paperSelections}
        stageResults={[]}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        eligibleCarryForwardSittingsByRoute={{}}
        initialTargetPlan={a2Plan}
        asReadiness={37.3}
        a2Readiness={32.5}
        groups={makeGroups(true)}
        totalChapters={2}
        completedChapters={0}
        inProgressChapters={0}
        avgConfidence={null}
        activeView="planner"
        examLabel="Exam passed"
        examColor="var(--text-muted)"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    // Incompatible response must exit loading and show accessible error without stale figures
    const alert1 = await screen.findByRole('alert')
    expect(alert1.textContent).toContain('incompatible stage or result snapshot')
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(/Combined Target \(A\*\)/i)).toBeNull()

    // Rejected retry must also exit loading and show recoverable error
    fireEvent.click(screen.getByRole('button', { name: 'Retry planner refresh' }))
    const alert2 = await screen.findByRole('alert')
    expect(alert2.textContent).toContain('Failed to refresh Threshold Planner')
    expect(screen.queryByRole('status')).toBeNull()

    // Successful retry recovers cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Retry planner refresh' }))
    expect(
      await screen.findByRole('heading', { name: 'Target Mathematically Unavailable' })
    ).toBeTruthy()
  })
})

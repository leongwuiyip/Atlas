import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import StageReadinessPanel from '@/components/subjects/stage-readiness-panel'
import TargetGradePlanner from '@/components/subjects/target-grade-planner'
import A2TransitionModal from '@/components/subjects/a2-transition-modal'
import { weightedMark, type PlannerResult } from '@/lib/planner'
import type { Subject, SubjectStageResult, UserSubject } from '@/types'

const {
  routerRefresh,
  configureSubjectRoute,
  transitionToA2,
  saveManualA2PreviewAsResult,
  deleteManualA2PreviewAsResult,
  exitManualA2Preview,
  getTargetGradePlan,
} = vi.hoisted(() => ({
  routerRefresh: vi.fn(),
  configureSubjectRoute: vi.fn(),
  transitionToA2: vi.fn(),
  saveManualA2PreviewAsResult: vi.fn(),
  deleteManualA2PreviewAsResult: vi.fn(),
  exitManualA2Preview: vi.fn(),
  getTargetGradePlan: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/route', () => ({
  configureSubjectRoute,
  transitionToA2,
  saveManualA2PreviewAsResult,
  deleteManualA2PreviewAsResult,
  exitManualA2Preview,
}))

vi.mock('@/lib/actions/target-planner', () => ({
  getTargetGradePlan,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.localStorage.clear()
})

const mathSubject: Subject = {
  id: '07aa2f25-f47d-53a8-bbf7-2a3484fd5896',
  name: 'Mathematics',
  code: '9709',
  color_hex: '#5B7FFF',
  icon: 'Calculator',
  is_global: true,
  created_by: null,
  created_at: '2026-01-01T00:00:00Z',
  is_available: true,
}

const baseEnrollment: UserSubject = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  subject_id: mathSubject.id,
  exam_date: '2026-06-15',
  target_grade: 'A*',
  priority: 4,
  is_archived: false,
  study_route: 'staged',
  current_stage: 'as',
  a2_unlocked_at: null,
  a2_unlock_method: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-12-04T09:00:00Z',
}

const juneSitting: SubjectStageResult = {
  id: '33333333-3333-4333-8333-333333333333',
  user_subject_id: baseEnrollment.id,
  stage: 'as',
  result_type: 'actual',
  score_obtained: 110,
  score_maximum: 125,
  exam_series: 'may_jun',
  exam_year: 2025,
  carry_forward: true,
  created_at: '2026-12-04T09:05:00Z',
  updated_at: '2026-12-04T09:05:00Z',
}

const novSitting: SubjectStageResult = {
  id: '44444444-4444-4444-8444-444444444444',
  user_subject_id: baseEnrollment.id,
  stage: 'as',
  result_type: 'actual',
  score_obtained: 115,
  score_maximum: 125,
  exam_series: 'oct_nov',
  exam_year: 2025,
  carry_forward: true,
  created_at: '2026-12-04T09:10:00Z',
  updated_at: '2026-12-04T09:10:00Z',
}

const cfRequiredResult: PlannerResult = {
  status: 'carry-forward-selection-required',
  message: 'Multiple approved AS carry-forward sittings match this route.',
  selectedCarryForwardToken: null,
  options: [
    {
      rawCarryForwardToken: '83',
      entryOptionCode: 'EC',
      carriedExamYear: 2025,
      carriedExamSeries: 'june',
      label: 'June 2025 AS result',
      carriedAsComponents: ['15', '55'],
    },
    {
      rawCarryForwardToken: '93',
      entryOptionCode: 'IC',
      carriedExamYear: 2025,
      carriedExamSeries: 'november',
      label: 'November 2025 AS result',
      carriedAsComponents: ['15', '55'],
    },
  ],
  provenance: {
    publicationId: 'pub-1',
    examYear: 2026,
    examSeries: 'june',
    officialIndexUrl: 'https://example.com',
    officialPdfUrl: 'https://example.com/9709.pdf',
    officialPublishedOn: '2026-08-10',
    publishedAt: '2026-08-10',
    isFallback: false,
    intendedYear: 2026,
    intendedSeries: 'june',
  },
}

const resolvedJunePlan: PlannerResult = {
  status: 'available',
  summary: {
    subjectId: mathSubject.id,
    subjectName: 'Mathematics',
    subjectCode: '9709',
    colorHex: '#5B7FFF',
    studyRoute: 'staged',
    currentStage: 'a2',
    targetGrade: 'A*',
    officialCombinedTarget: weightedMark(227),
    combinedMaximumMark: weightedMark(250),
    estimatedCombinedMark: weightedMark(213.7),
    marksStillNeeded: weightedMark(13.3),
    latestComparableGrade: 'A',
    rollingPredictedGrade: 'A',
    perPaperAllocationEligible: true,
    safetyMargin: { type: 'none' },
    adjustedCombinedTarget: weightedMark(227),
    resolvedOptionCode: 'GC',
    isOptionResolved: true,
    selectedCarryForwardOption: cfRequiredResult.options[0],
    availableCarryForwardOptions: cfRequiredResult.options,
    stagedBreakdown: {
      kind: 'verified_official',
      officialWeightedAsContribution: weightedMark(110),
      remainingA2Required: weightedMark(117),
      a2MaximumWeightedMark: weightedMark(125),
      isMathematicallyPossible: true,
    },
    provenance: cfRequiredResult.provenance,
  },
  paperPlans: [],
}

const provisionalPlan: PlannerResult = {
  ...resolvedJunePlan,
  summary: {
    ...resolvedJunePlan.summary,
    estimatedCombinedMark: null,
    marksStillNeeded: null,
    rollingPredictedGrade: null,
    stagedBreakdown: {
      kind: 'estimated_halfway',
      estimatedAsContribution: weightedMark(114),
      remainingA2Required: weightedMark(113),
      a2MaximumWeightedMark: weightedMark(125),
      isMathematicallyPossible: true,
    },
    estimatedCombinedUnavailableReason:
      'Awaiting recorded AS mark — log actual AS result or >= 2 attempts per paper.',
  },
}

describe('TargetGradePlanner genuine refresh lifecycle & race protection', () => {
  it('selects sitting via UI, persists token, restores across unmount/remount, and ignores stale async responses', async () => {
    let resolveOlder!: (v: PlannerResult) => void
    const olderPromise = new Promise<PlannerResult>((r) => {
      resolveOlder = r
    })
    getTargetGradePlan.mockReturnValueOnce(olderPromise)

    const { unmount } = render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-1"
        initialResult={cfRequiredResult}
      />
    )

    fireEvent.click(screen.getByRole('radio', { name: /June 2025 AS result/i }))
    expect(window.localStorage.getItem(`atlas_planner_cf_v1:acct-1:${mathSubject.id}`)).toBe('83')

    const novPlan: PlannerResult = {
      ...resolvedJunePlan,
      summary: {
        ...resolvedJunePlan.summary,
        estimatedCombinedMark: weightedMark(218.7),
        marksStillNeeded: weightedMark(8.3),
        selectedCarryForwardOption: cfRequiredResult.options[1],
      },
    }
    getTargetGradePlan.mockResolvedValueOnce(novPlan)
    fireEvent.click(screen.getByRole('radio', { name: /November 2025 AS result/i }))
    expect(window.localStorage.getItem(`atlas_planner_cf_v1:acct-1:${mathSubject.id}`)).toBe('93')

    await waitFor(() => expect(screen.getByText('218.7')).toBeTruthy())

    await act(async () => {
      resolveOlder(resolvedJunePlan)
    })
    expect(screen.getByText('218.7')).toBeTruthy()

    unmount()
    getTargetGradePlan.mockResolvedValueOnce(novPlan)
    render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-1"
        initialResult={cfRequiredResult}
      />
    )

    await waitFor(() =>
      expect(getTargetGradePlan).toHaveBeenLastCalledWith(mathSubject.id, {
        selectedVariants: {},
        safetyMargin: { type: 'none' },
        selectedCarryForwardToken: '93',
      })
    )
    expect(await screen.findByText('218.7')).toBeTruthy()
  })

  it('renders rich evidence, switching, and persistence for impossible-target results', async () => {
    const impossibleJune: Extract<PlannerResult, { status: 'impossible-target' }> = {
      status: 'impossible-target',
      message: 'The requested target grade is mathematically impossible for this combination.',
      reason: 'Target mark (137) exceeds the maximum possible score (125)',
      summary: {
        ...resolvedJunePlan.summary,
        officialCombinedTarget: weightedMark(227),
        combinedMaximumMark: weightedMark(250),
        estimatedCombinedMark: weightedMark(195.5),
        marksStillNeeded: weightedMark(31.5),
        rollingPredictedGrade: 'B',
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: weightedMark(90),
          remainingA2Required: weightedMark(137),
          a2MaximumWeightedMark: weightedMark(125),
          isMathematicallyPossible: false,
        },
      },
      paperPlans: [
        {
          subjectPaperId: 'sp-p3',
          componentPaperNumber: 3,
          componentName: 'Pure Mathematics 3',
          stage: 'a2',
          targetVariantChoice: '35',
          availableVariants: [
            { variantCode: '35', label: 'Variant 35' } as never,
            { variantCode: '31', label: 'Variant 31' } as never,
          ],
          rawMaximumMark: 75 as never,
          officialWeightingFactor: 1 as never,
          requiredMark: null,
          requiredMarkWithSafetyMargin: null,
          isAllocationAvailable: false,
          allocationUnavailableReason: 'Target mark (137) exceeds the maximum possible score (125)',
          evidence: {
            attemptCount: 2,
            hasSufficientSample: true,
            latestNormalizedScore: 64 as never,
            unweightedLifetimeAverage: 63 as never,
            recencyWeightedBaseline: 63.3 as never,
            latestGap: null,
            lifetimeAverageGap: null,
            baselineGap: null,
            variability: null,
            recentAttempts: [],
          } as never,
        } as never,
      ],
    }

    const impossibleNov: Extract<PlannerResult, { status: 'impossible-target' }> = {
      ...impossibleJune,
      reason: 'Target mark (131) exceeds the maximum possible score (125)',
      summary: {
        ...impossibleJune.summary,
        estimatedCombinedMark: weightedMark(201.5),
        marksStillNeeded: weightedMark(25.5),
        selectedCarryForwardOption: cfRequiredResult.options[1],
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: weightedMark(96),
          remainingA2Required: weightedMark(131),
          a2MaximumWeightedMark: weightedMark(125),
          isMathematicallyPossible: false,
        },
      },
    }

    const { unmount } = render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-imp"
        initialResult={impossibleJune}
      />
    )

    expect(screen.getByText('Target Mathematically Unavailable')).toBeTruthy()
    expect(screen.getByText('195.5')).toBeTruthy()
    expect(screen.getByText(/exceeds achievable remaining capacity/i)).toBeTruthy()
    expect(screen.getByText('Rolling Predicted Grade')).toBeTruthy()
    expect(screen.getByText('B')).toBeTruthy()
    expect(screen.getByText('Pure Mathematics 3')).toBeTruthy()
    expect(screen.getAllByText(/Target mark \(137\) exceeds/i).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: /31/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /35/i })).toBeTruthy()

    getTargetGradePlan.mockResolvedValueOnce(impossibleNov)
    fireEvent.click(screen.getByRole('radio', { name: /November 2025 AS result/i }))
    await waitFor(() =>
      expect(getTargetGradePlan).toHaveBeenCalledWith(
        mathSubject.id,
        expect.objectContaining({ selectedCarryForwardToken: '93' })
      )
    )
    expect(window.localStorage.getItem(`atlas_planner_cf_v1:acct-imp:${mathSubject.id}`)).toBe('93')
    await waitFor(() => expect(screen.getByText('201.5')).toBeTruthy())

    unmount()
    getTargetGradePlan.mockClear()
    getTargetGradePlan.mockResolvedValueOnce(impossibleNov)
    render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-imp"
        initialResult={cfRequiredResult}
      />
    )
    await waitFor(() =>
      expect(getTargetGradePlan).toHaveBeenCalledWith(
        mathSubject.id,
        expect.objectContaining({ selectedCarryForwardToken: '93' })
      )
    )
    expect(await screen.findByText('201.5')).toBeTruthy()
  })

  it('gives authoritative server-selected June token precedence over stored November token on mount and same-subject prop update', async () => {
    const impossibleJune: Extract<PlannerResult, { status: 'impossible-target' }> = {
      status: 'impossible-target',
      message: 'The requested target grade is mathematically impossible for this combination.',
      reason: 'Target mark (137) exceeds the maximum possible score (125)',
      summary: {
        ...resolvedJunePlan.summary,
        officialCombinedTarget: weightedMark(227),
        combinedMaximumMark: weightedMark(250),
        estimatedCombinedMark: weightedMark(195.5),
        marksStillNeeded: weightedMark(31.5),
        rollingPredictedGrade: 'B',
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: weightedMark(90),
          remainingA2Required: weightedMark(137),
          a2MaximumWeightedMark: weightedMark(125),
          isMathematicallyPossible: false,
        },
      },
      paperPlans: [],
    }
    const impossibleNov: Extract<PlannerResult, { status: 'impossible-target' }> = {
      ...impossibleJune,
      summary: {
        ...impossibleJune.summary,
        estimatedCombinedMark: weightedMark(201.5),
        selectedCarryForwardOption: cfRequiredResult.options[1],
      },
    }

    // 1. Mount / refresh direction: stored '93', server returns authoritative June '83'
    const key = `atlas_planner_cf_v1:acct-del:${mathSubject.id}`
    window.localStorage.setItem(key, '93')
    getTargetGradePlan.mockClear()

    const { unmount } = render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-del"
        initialResult={impossibleJune}
      />
    )

    expect(getTargetGradePlan).not.toHaveBeenCalled()
    expect(screen.getByText('195.5')).toBeTruthy()
    expect(screen.getByText(/User-Recorded Weighted AS Mark/i)).toBeTruthy()
    expect((screen.getByRole('radio', { name: /June 2025 AS result/i }) as HTMLInputElement).checked).toBe(true)
    expect(window.localStorage.getItem(key)).toBe('83')
    unmount()

    // 2. Same-subject prop-update direction: user selected '93', then parent refreshes with authoritative June '83'
    window.localStorage.removeItem(key)
    const { rerender } = render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-del"
        initialResult={cfRequiredResult}
      />
    )

    getTargetGradePlan.mockResolvedValueOnce(impossibleNov)
    fireEvent.click(screen.getByRole('radio', { name: /November 2025 AS result/i }))
    await waitFor(() => expect(screen.getByText('201.5')).toBeTruthy())
    expect(window.localStorage.getItem(key)).toBe('93')

    getTargetGradePlan.mockClear()
    rerender(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-del"
        initialResult={impossibleJune}
      />
    )

    expect(getTargetGradePlan).not.toHaveBeenCalled()
    expect(screen.getByText('195.5')).toBeTruthy()
    expect(screen.getByText(/User-Recorded Weighted AS Mark/i)).toBeTruthy()
    expect((screen.getByRole('radio', { name: /June 2025 AS result/i }) as HTMLInputElement).checked).toBe(true)
    expect(window.localStorage.getItem(key)).toBe('83')
  })

  it('ignores and prunes incompatible/stale/different-account tokens', () => {
    window.localStorage.setItem(`atlas_planner_cf_v1:acct-1:${mathSubject.id}`, '999')
    window.localStorage.setItem(`atlas_planner_cf_v1:acct-2:${mathSubject.id}`, '83')

    render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct-1"
        initialResult={cfRequiredResult}
      />
    )

    expect(getTargetGradePlan).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(`atlas_planner_cf_v1:acct-1:${mathSubject.id}`)).toBeNull()
    expect(window.localStorage.getItem(`atlas_planner_cf_v1:acct-2:${mathSubject.id}`)).toBe('83')
  })
})

describe('Full AS -> A2 User Journey (Actual UI Interactions)', () => {
  it('performs every mutation through visible UI controls from AS -> Early Unlock -> Record -> Multi-sitting -> Delete -> Exit', async () => {
    const eligibleSittings = [
      { examSeries: 'may_jun' as const, examYear: 2025, maximumMark: 125 },
      { examSeries: 'oct_nov' as const, examYear: 2025, maximumMark: 125 },
    ]

    // 1. Start in staged AS -> open Unlock A2 -> Early Unlock / Preview A2 -> Unlock Now
    transitionToA2.mockResolvedValueOnce({ success: true })
    const { rerender } = render(
      <StageReadinessPanel
        enrollment={baseEnrollment}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={null}
        eligibleCarryForwardSittings={eligibleSittings}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Unlock A2' }))
    fireEvent.click(screen.getByRole('button', { name: /Early Unlock \/ Preview A2/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Now' }))
    await waitFor(() =>
      expect(transitionToA2).toHaveBeenCalledWith(
        expect.objectContaining({
          userSubjectId: baseEnrollment.id,
          unlockMethod: 'manual',
          resultType: undefined,
        })
      )
    )

    // 2. Rerender returned manual-A2 state without result -> Exit A2 preview is available
    const manualNoResult: UserSubject = {
      ...baseEnrollment,
      current_stage: 'a2',
      a2_unlock_method: 'manual',
      a2_unlocked_at: '2026-12-05T01:00:00Z',
    }
    rerender(
      <StageReadinessPanel
        enrollment={manualNoResult}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={0}
        stageResults={[]}
        eligibleCarryForwardSittings={eligibleSittings}
        plannerResult={provisionalPlan}
      />
    )
    expect(screen.getByRole('button', { name: 'Exit A2 preview' })).toBeTruthy()
    expect(screen.getByText('Provisional Atlas Estimate')).toBeTruthy()

    // 3. Open Record actual AS result -> enter 110, May/Jun 2025, carry-forward ON -> submit
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: juneSitting })
    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '110' } })
    fireEvent.change(screen.getByLabelText('Exam Series'), { target: { value: 'may_jun' } })
    fireEvent.change(screen.getByLabelText('Exam Year'), { target: { value: '2025' } })
    const cfCheckbox = screen.getByRole('checkbox', { name: /Carry forward/i }) as HTMLInputElement
    expect(cfCheckbox.checked).toBe(true)
    expect((screen.getByLabelText('Score Maximum') as HTMLInputElement).value).toBe('125')
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))
    await waitFor(() =>
      expect(saveManualA2PreviewAsResult).toHaveBeenCalledWith({
        userSubjectId: manualNoResult.id,
        resultId: null,
        scoreObtained: 110,
        scoreMaximum: 125,
        examSeries: 'may_jun',
        examYear: 2025,
        carryForward: true,
      })
    )

    // 4. Rerender with June sitting -> Exit A2 preview absent, Route Setup disables AS Level Only, Grade A shown
    rerender(
      <StageReadinessPanel
        enrollment={manualNoResult}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={32.5}
        stageResults={[juneSitting]}
        eligibleCarryForwardSittings={eligibleSittings}
        plannerResult={resolvedJunePlan}
      />
    )
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()
    expect(screen.getByText('Grade A')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Route' }))
    expect((screen.getByRole('radio', { name: /AS Level Only/i }) as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close route setup sheet' }))

    // 5. Add second sitting through Record another sitting
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: novSitting })
    fireEvent.click(screen.getByRole('button', { name: 'Record another sitting' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '115' } })
    fireEvent.change(screen.getByLabelText('Exam Series'), { target: { value: 'oct_nov' } })
    fireEvent.change(screen.getByLabelText('Exam Year'), { target: { value: '2025' } })
    expect((screen.getByRole('checkbox', { name: /Carry forward/i }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))
    await waitFor(() =>
      expect(saveManualA2PreviewAsResult).toHaveBeenLastCalledWith({
        userSubjectId: manualNoResult.id,
        resultId: null,
        scoreObtained: 115,
        scoreMaximum: 125,
        examSeries: 'oct_nov',
        examYear: 2025,
        carryForward: true,
      })
    )

    // 6. Rerender with 2 sittings -> test Cancel + focus restoration, server error preservation, then delete Oct/Nov
    rerender(
      <StageReadinessPanel
        enrollment={manualNoResult}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={32.5}
        stageResults={[juneSitting, novSitting]}
        eligibleCarryForwardSittings={eligibleSittings}
        plannerResult={resolvedJunePlan}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Oct\/Nov 2025/i }))
    const deleteTrigger = screen.getByRole('button', { name: 'Delete actual AS result' })
    deleteTrigger.focus()
    fireEvent.click(deleteTrigger)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(deleteTrigger)
    expect(deleteManualA2PreviewAsResult).not.toHaveBeenCalled()

    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ error: 'Temporary delete error' })
    fireEvent.click(deleteTrigger)
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Temporary delete error')

    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, deletedId: novSitting.id })
    fireEvent.click(await screen.findByRole('button', { name: 'Delete result' }))
    await waitFor(() =>
      expect(deleteManualA2PreviewAsResult).toHaveBeenLastCalledWith({
        userSubjectId: manualNoResult.id,
        resultId: novSitting.id,
      })
    )

    // 7. Rerender with 1 sitting remaining -> other sitting preserved, Exit Preview still absent
    rerender(
      <StageReadinessPanel
        enrollment={manualNoResult}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={32.5}
        stageResults={[juneSitting]}
        eligibleCarryForwardSittings={eligibleSittings}
        plannerResult={resolvedJunePlan}
      />
    )
    expect(screen.getByText('110 / 125')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()

    // 8. Delete final sitting -> verify exitManualA2Preview NOT called by deletion alone
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, deletedId: juneSitting.id })
    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))
    await waitFor(() =>
      expect(deleteManualA2PreviewAsResult).toHaveBeenLastCalledWith({
        userSubjectId: manualNoResult.id,
        resultId: juneSitting.id,
      })
    )
    expect(exitManualA2Preview).not.toHaveBeenCalled()

    // 9. Rerender with 0 actual results & provisional planner -> Exit A2 preview available -> confirm exit
    rerender(
      <StageReadinessPanel
        enrollment={manualNoResult}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={32.5}
        stageResults={[]}
        eligibleCarryForwardSittings={eligibleSittings}
        plannerResult={provisionalPlan}
      />
    )
    expect(screen.getByText('Provisional Atlas Estimate')).toBeTruthy()
    const exitBtn = screen.getByRole('button', { name: 'Exit A2 preview' })
    exitManualA2Preview.mockResolvedValueOnce({ success: true })
    fireEvent.click(exitBtn)
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))
    await waitFor(() => expect(exitManualA2Preview).toHaveBeenCalledWith(manualNoResult.id))

    // 10. Rerender returned staged-AS state -> A2 Preview controls no longer active
    rerender(
      <StageReadinessPanel
        enrollment={baseEnrollment}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={null}
        stageResults={[]}
      />
    )
    expect(screen.getByRole('button', { name: 'Unlock A2' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Record actual AS result' })).toBeNull()
  })

  it('executes standard Completed AS Exams transition with locked official max and no Exit/Delete controls', async () => {
    transitionToA2.mockResolvedValueOnce({ success: true })
    render(
      <A2TransitionModal
        isOpen={true}
        onClose={vi.fn()}
        enrollment={baseEnrollment}
        subject={mathSubject}
        eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Completed AS Exams/i }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '105' } })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock A2' }))

    await waitFor(() =>
      expect(transitionToA2).toHaveBeenCalledWith(
        expect.objectContaining({
          userSubjectId: baseEnrollment.id,
          unlockMethod: 'normal_transition',
          resultType: 'actual',
          scoreObtained: 105,
          scoreMaximum: 125,
          examSeries: 'may_jun',
          examYear: 2025,
          carryForward: true,
        })
      )
    )

    cleanup()
    const normalA2: UserSubject = {
      ...baseEnrollment,
      current_stage: 'a2',
      a2_unlock_method: 'normal_transition',
      a2_unlocked_at: '2026-12-05T01:05:00Z',
    }
    render(
      <StageReadinessPanel
        enrollment={normalA2}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={0}
        stageResults={[{ ...juneSitting, score_obtained: 105 }]}
        plannerResult={resolvedJunePlan}
      />
    )
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete actual AS result' })).toBeNull()
  })
})

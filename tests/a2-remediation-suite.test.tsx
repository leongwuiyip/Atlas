import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RouteSetupSheet from '@/components/subjects/route-setup-sheet'
import StageReadinessPanel from '@/components/subjects/stage-readiness-panel'
import A2TransitionModal from '@/components/subjects/a2-transition-modal'
import AsResultModal from '@/components/subjects/as-result-modal'
import TargetGradePlanner from '@/components/subjects/target-grade-planner'
import TargetGradePlannerPaperCard from '@/components/subjects/target-grade-planner-paper-card'
import { weightedMark, type PaperPlanResult, type PlannerResult } from '@/lib/planner'
import type { Subject, SubjectStageResult, UserSubject } from '@/types'

const {
  routerRefresh,
  configureSubjectRoute,
  transitionToA2,
  deleteManualA2PreviewAsResult,
  saveManualA2PreviewAsResult,
  exitManualA2Preview,
  getTargetGradePlan,
} = vi.hoisted(() => ({
  routerRefresh: vi.fn(),
  configureSubjectRoute: vi.fn(),
  transitionToA2: vi.fn(),
  deleteManualA2PreviewAsResult: vi.fn(),
  saveManualA2PreviewAsResult: vi.fn(),
  exitManualA2Preview: vi.fn(),
  getTargetGradePlan: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/route', () => ({
  configureSubjectRoute,
  transitionToA2,
  deleteManualA2PreviewAsResult,
  saveManualA2PreviewAsResult,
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

const manualA2Enrollment: UserSubject = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  subject_id: mathSubject.id,
  exam_date: '2026-06-15',
  target_grade: 'A*',
  priority: 4,
  is_archived: false,
  study_route: 'staged',
  current_stage: 'a2',
  a2_unlocked_at: '2026-12-04T09:00:00Z',
  a2_unlock_method: 'manual',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-12-04T09:00:00Z',
}

const actualAsResult: SubjectStageResult = {
  id: '33333333-3333-4333-8333-333333333333',
  user_subject_id: manualA2Enrollment.id,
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

describe('DEFECT-01: RouteSetupSheet relock guard', () => {
  it('disables AS Level Only with accessible hint when staged A2 has an actual AS result', () => {
    render(
      <RouteSetupSheet
        isOpen={true}
        onClose={vi.fn()}
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        hasActualAsResult={true}
      />
    )
    const asOnlyRadio = screen.getByRole('radio', { name: /AS Level Only/i }) as HTMLInputElement
    expect(asOnlyRadio.disabled).toBe(true)
    expect(asOnlyRadio.getAttribute('aria-describedby')).toBe('route-as-only-locked-hint')
    expect(screen.getByText(/AS Level Only is disabled because an actual AS result has been recorded/i)).toBeTruthy()
  })
})

describe('DEFECT-02: Manual A2 Preview actual AS result deletion', () => {
  it('shows Delete actual AS result for manual A2, supports cancel, error preservation, and confirmation', async () => {
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ error: 'Server rejected delete' })
    render(
      <StageReadinessPanel
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        asReadiness={40}
        a2Readiness={20}
        stageResults={[actualAsResult]}
      />
    )

    const delBtn = screen.getByRole('button', { name: 'Delete actual AS result' })
    fireEvent.click(delBtn)
    expect(screen.getByRole('heading', { name: 'Delete actual AS result?' })).toBeTruthy()
    expect(screen.getAllByText(/May\/Jun 2025 \(110 \/ 125\)/).length).toBeGreaterThanOrEqual(1)

    // Error keeps dialog open
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Server rejected delete')

    // Success closes dialog & refreshes
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, deletedId: actualAsResult.id })
    fireEvent.click(await screen.findByRole('button', { name: 'Delete result' }))
    await waitFor(() => expect(routerRefresh).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('heading', { name: 'Delete actual AS result?' })).toBeNull()
  })

  it('hides Delete actual AS result for normal_transition A2 enrollments', () => {
    render(
      <StageReadinessPanel
        enrollment={{ ...manualA2Enrollment, a2_unlock_method: 'normal_transition' }}
        subject={mathSubject}
        asReadiness={40}
        a2Readiness={20}
        stageResults={[actualAsResult]}
      />
    )
    expect(screen.queryByRole('button', { name: 'Delete actual AS result' })).toBeNull()
  })
})

describe('DEFECT-03: A2TransitionModal official carry-forward maxima', () => {
  it.each([
    ['9709', 125],
    ['9231', 125],
    ['9701', 130],
    ['9702', 130],
    ['9618', 150],
  ])('auto-fills and locks %s official maximum %d in Completed AS Exams', (code, expectedMax) => {
    render(
      <A2TransitionModal
        isOpen={true}
        onClose={vi.fn()}
        enrollment={{ ...manualA2Enrollment, current_stage: 'as', a2_unlock_method: null }}
        subject={{ ...mathSubject, code }}
        eligibleCarryForwardSittings={[
          { examSeries: 'may_jun', examYear: 2025, maximumMark: expectedMax },
          { examSeries: 'oct_nov', examYear: 2025, maximumMark: expectedMax },
        ]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Completed AS Exams/i }))

    // Initializes immediately to deterministic eligible sitting (2025) without manual year change
    const yearInput = screen.getByLabelText('Exam Year') as HTMLInputElement
    expect(yearInput.value).toBe('2025')

    const maxInput = screen.getByLabelText('Total Available') as HTMLInputElement
    expect(maxInput.value).toBe(String(expectedMax))
    expect(maxInput.readOnly).toBe(true)
    expect(maxInput.getAttribute('aria-readonly')).toBe('true')
    expect(maxInput.getAttribute('aria-describedby')).toBe('transition-score-max-hint')

    const submitBtn = screen.getByRole('button', { name: 'Unlock A2' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(false)

    // Unmatched March sitting unlocks field, removes hint, disables submit with accessible reason
    fireEvent.change(screen.getByLabelText('Exam Series'), { target: { value: 'feb_mar' } })
    expect(maxInput.readOnly).toBe(false)
    expect(maxInput.getAttribute('aria-describedby')).toBeNull()
    expect(screen.getByText(/No published carry-forward sitting matches/i)).toBeTruthy()
    expect(submitBtn.disabled).toBe(true)
    expect(submitBtn.getAttribute('aria-describedby')).toBe('transition-cf-unavailable-hint')

    // Unchecking carry-forward re-enables submit and allows user-entered maximum
    fireEvent.click(screen.getByRole('checkbox', { name: /Carry forward this AS result/i }))
    expect(submitBtn.disabled).toBe(false)
    fireEvent.change(maxInput, { target: { value: '100' } })
    expect(maxInput.value).toBe('100')
  })

  it('recomputes eligible sittings and maximum immediately when route combination changes during as_only -> staged', async () => {
    transitionToA2.mockResolvedValueOnce({ success: true })
    render(
      <A2TransitionModal
        isOpen={true}
        onClose={vi.fn()}
        enrollment={{ ...manualA2Enrollment, study_route: 'as_only', current_stage: 'as', a2_unlock_method: null }}
        subject={mathSubject}
        paperSelections={[
          { component_name: 'Pure Mathematics 1', paper_number: 1, stage: 'as' },
          { component_name: 'Pure Mathematics 2', paper_number: 2, stage: 'as' },
        ]}
        eligibleCarryForwardSittingsByRoute={{
          mech_stats: [{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }],
          stats_mech: [{ examSeries: 'oct_nov', examYear: 2025, maximumMark: 130 }],
          stats_double: [],
        }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Continue to A2 \(Switch to Staged\)/i }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Record actual AS result now/i }))

    const unlockBtn = screen.getByRole('button', { name: 'Unlock Now' }) as HTMLButtonElement

    // 1. Select mech_stats -> May/Jun 2025, max 125 locked
    const mechStatsRadio = screen.getByRole('radio', { name: /Pure 1 \+ Mechanics \(AS\) → Pure 3 \+ Stats 1 \(A2\)/i }) as HTMLInputElement
    fireEvent.click(mechStatsRadio)
    expect(mechStatsRadio.checked).toBe(true)
    expect((screen.getByLabelText('Exam Series') as HTMLSelectElement).value).toBe('may_jun')
    expect((screen.getByLabelText('Exam Year') as HTMLInputElement).value).toBe('2025')
    const maxInput = screen.getByLabelText('Total Available') as HTMLInputElement
    expect(maxInput.value).toBe('125')
    expect(maxInput.readOnly).toBe(true)
    expect(maxInput.getAttribute('aria-readonly')).toBe('true')
    expect(screen.getByText(/Fixed to published carry-forward maximum \(125 marks\)/i)).toBeTruthy()
    expect(unlockBtn.disabled).toBe(false)

    // 2. Switch to stats_mech -> Oct/Nov 2025, max 130 locked
    const statsMechRadio = screen.getByRole('radio', { name: /Pure 1 \+ Stats 1 \(AS\) → Pure 3 \+ Mechanics \(A2\)/i }) as HTMLInputElement
    fireEvent.click(statsMechRadio)
    expect(statsMechRadio.checked).toBe(true)
    expect((screen.getByLabelText('Exam Series') as HTMLSelectElement).value).toBe('oct_nov')
    expect((screen.getByLabelText('Exam Year') as HTMLInputElement).value).toBe('2025')
    expect(maxInput.value).toBe('130')
    expect(maxInput.readOnly).toBe(true)
    expect(maxInput.getAttribute('aria-readonly')).toBe('true')
    expect(screen.getByText(/Fixed to published carry-forward maximum \(130 marks\)/i)).toBeTruthy()
    expect(unlockBtn.disabled).toBe(false)

    // 3. Switch to stats_double (no eligible evidence) -> prior locked 130 cleared, warning + disabled submit
    const statsDoubleRadio = screen.getByRole('radio', { name: /Pure 1 \+ Stats 1 \(AS\) → Pure 3 \+ Stats 2 \(A2\)/i }) as HTMLInputElement
    fireEvent.click(statsDoubleRadio)
    expect(statsDoubleRadio.checked).toBe(true)
    expect(maxInput.value).toBe('100')
    expect(maxInput.readOnly).toBe(false)
    expect(maxInput.getAttribute('aria-readonly')).toBe('false')
    expect(screen.getByText(/No published carry-forward evidence exists for this staged route yet/i)).toBeTruthy()
    expect(unlockBtn.disabled).toBe(true)
    expect(unlockBtn.getAttribute('aria-describedby')).toBe('transition-cf-unavailable-hint')

    // 4. Switch back to mech_stats, enter score 95, submit and verify route + result payload
    fireEvent.click(mechStatsRadio)
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '95' } })
    fireEvent.click(unlockBtn)

    await waitFor(() =>
      expect(transitionToA2).toHaveBeenCalledWith(
        expect.objectContaining({
          unlockMethod: 'manual',
          resultType: 'actual',
          scoreObtained: 95,
          scoreMaximum: 125,
          examSeries: 'may_jun',
          examYear: 2025,
          carryForward: true,
          paperSelections: [
            { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
            { component_name: 'Mechanics', paper_number: 4, stage: 'as' },
            { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
            { component_name: 'Statistics 1', paper_number: 5, stage: 'a2' },
          ],
        })
      )
    )
  })
})

describe('DEFECT-04: StageReadinessPanel Overall Projection', () => {
  it('displays exact rolling predicted grade and never the hardcoded calibration message', () => {
    const plannerResult: PlannerResult = {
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
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: weightedMark(110),
          remainingA2Required: weightedMark(117),
          a2MaximumWeightedMark: weightedMark(125),
          isMathematicallyPossible: true,
        },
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
      },
      paperPlans: [],
    }

    render(
      <StageReadinessPanel
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        asReadiness={37}
        a2Readiness={32}
        stageResults={[actualAsResult]}
        plannerResult={plannerResult}
      />
    )
    expect(screen.getByText('Grade A')).toBeTruthy()
    expect(screen.getByText(/Estimated combined 213\.7 \/ 250/)).toBeTruthy()
    expect(screen.queryByText(/calibration pending/i)).toBeNull()
  })

  it('displays calculated predicted grade and estimate alongside impossible-target warning, and keeps insufficient evidence unavailable', () => {
    const baseImpossible: PlannerResult = {
      status: 'impossible-target',
      message: 'The requested target grade is mathematically impossible for this combination.',
      reason: 'Target mark (137) exceeds the maximum possible score (125)',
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
        estimatedCombinedMark: weightedMark(195.5),
        marksStillNeeded: weightedMark(31.5),
        latestComparableGrade: 'B',
        rollingPredictedGrade: 'B',
        perPaperAllocationEligible: true,
        safetyMargin: { type: 'none' },
        adjustedCombinedTarget: weightedMark(227),
        resolvedOptionCode: 'GC',
        isOptionResolved: true,
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: weightedMark(90),
          remainingA2Required: weightedMark(137),
          a2MaximumWeightedMark: weightedMark(125),
          isMathematicallyPossible: false,
        },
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
      },
      paperPlans: [],
    }

    const { rerender } = render(
      <StageReadinessPanel
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        asReadiness={40}
        a2Readiness={20}
        stageResults={[actualAsResult]}
        plannerResult={baseImpossible}
      />
    )
    expect(screen.getByText('Grade B')).toBeTruthy()
    expect(screen.getByText(/Estimated combined 195.5 \/ 250\. Selected target grade is mathematically unavailable\./i)).toBeTruthy()

    rerender(
      <StageReadinessPanel
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        asReadiness={40}
        a2Readiness={20}
        stageResults={[actualAsResult]}
        plannerResult={{
          ...baseImpossible,
          summary: {
            ...baseImpossible.summary,
            estimatedCombinedMark: null,
            marksStillNeeded: null,
            rollingPredictedGrade: null,
            estimatedCombinedUnavailableReason: 'Log at least 2 comparable attempts for each required paper to calculate rolling grade',
          },
        }}
      />
    )
    expect(screen.getByText('Target mathematically unavailable')).toBeTruthy()
    expect(screen.getByText(/Log at least 2 comparable attempts/i)).toBeTruthy()
  })
})

describe('AsResultModal deterministic defaults & editing preservation', () => {
  it('defaults new Mathematics result to supported 2025 sitting with fixed 125, preserves edit state, and disables unsupported sitting', async () => {
    const { rerender } = render(
      <AsResultModal
        isOpen={true}
        onClose={vi.fn()}
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        eligibleCarryForwardSittings={[
          { examSeries: 'may_jun', examYear: 2025, maximumMark: 125 },
          { examSeries: 'oct_nov', examYear: 2025, maximumMark: 125 },
        ]}
      />
    )

    expect((screen.getByLabelText('Exam Series') as HTMLSelectElement).value).toBe('oct_nov')
    expect((screen.getByLabelText('Exam Year') as HTMLInputElement).value).toBe('2025')
    const maxInput = screen.getByLabelText('Score Maximum') as HTMLInputElement
    expect(maxInput.value).toBe('125')
    expect(maxInput.readOnly).toBe(true)
    expect((screen.getByRole('checkbox', { name: /Carry forward/i }) as HTMLInputElement).checked).toBe(true)

    saveManualA2PreviewAsResult.mockResolvedValueOnce({
      error: 'No published carry-forward evidence exists for Feb / Mar 2025',
    })
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '91' } })
    fireEvent.change(screen.getByLabelText('Exam Series'), { target: { value: 'feb_mar' } })
    expect(maxInput.readOnly).toBe(false)
    expect(screen.getByText(/No published carry-forward evidence exists for/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))
    expect((await screen.findByRole('alert')).textContent).toContain('No published carry-forward evidence exists')

    rerender(
      <AsResultModal
        key="edit-mode"
        isOpen={true}
        onClose={vi.fn()}
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        editingResult={{
          ...actualAsResult,
          exam_series: 'oct_nov',
          exam_year: 2025,
          carry_forward: false,
          score_obtained: 92,
          score_maximum: 100,
        }}
        eligibleCarryForwardSittings={[
          { examSeries: 'may_jun', examYear: 2025, maximumMark: 125 },
          { examSeries: 'oct_nov', examYear: 2025, maximumMark: 125 },
        ]}
      />
    )
    expect((screen.getByLabelText('Exam Series') as HTMLSelectElement).value).toBe('oct_nov')
    expect((screen.getByLabelText('Exam Year') as HTMLInputElement).value).toBe('2025')
    expect((screen.getByLabelText('Score Maximum') as HTMLInputElement).value).toBe('100')
    expect((screen.getByRole('checkbox', { name: /Carry forward/i }) as HTMLInputElement).checked).toBe(false)
  })
})

describe('DEFECT-05: TargetGradePlanner sitting persistence across refresh', () => {
  it('preserves selectedCarryForwardToken across remount/refresh and recomputes', async () => {
    const cfRequired: PlannerResult = {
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

    const resolvedPlan: PlannerResult = {
      status: 'no-target-grade',
      message: 'Select a target grade',
    }
    getTargetGradePlan.mockResolvedValue(resolvedPlan)

    window.localStorage.setItem(`atlas_planner_cf_v1:acct1:${mathSubject.id}`, '83')

    render(
      <TargetGradePlanner
        subjectId={mathSubject.id}
        subjectColor="#5B7FFF"
        accountScope="acct1"
        initialResult={cfRequired}
      />
    )

    await waitFor(() =>
      expect(getTargetGradePlan).toHaveBeenCalledWith(mathSubject.id, {
        selectedVariants: {},
        safetyMargin: { type: 'none' },
        selectedCarryForwardToken: '83',
      })
    )
  })
})

describe('Immediate post-mutation UI reconciliation without reload', () => {
  it('reconciles save, edit, multi-sitting delete, final delete, and exit preview immediately without rerender', async () => {
    const savedJune: SubjectStageResult = {
      ...actualAsResult,
      id: 'sr-june-rec',
      score_obtained: 90,
      score_maximum: 125,
      exam_series: 'may_jun',
      exam_year: 2025,
      carry_forward: true,
    }
    const editedJune: SubjectStageResult = {
      ...savedJune,
      score_obtained: 95,
    }
    const savedNov: SubjectStageResult = {
      ...actualAsResult,
      id: 'sr-nov-rec',
      score_obtained: 96,
      score_maximum: 125,
      exam_series: 'oct_nov',
      exam_year: 2025,
      carry_forward: true,
    }

    render(
      <StageReadinessPanel
        enrollment={manualA2Enrollment}
        subject={mathSubject}
        asReadiness={37.3}
        a2Readiness={32.5}
        stageResults={[]}
        eligibleCarryForwardSittings={[
          { examSeries: 'may_jun', examYear: 2025, maximumMark: 125 },
          { examSeries: 'oct_nov', examYear: 2025, maximumMark: 125 },
        ]}
      />
    )

    // 1. Save manual result -> immediately displays 90 / 125 and hides Exit A2 preview
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: savedJune })
    fireEvent.click(screen.getByRole('button', { name: 'Record actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '90' } })
    fireEvent.change(screen.getByLabelText('Exam Series'), { target: { value: 'may_jun' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    expect(await screen.findByText(/90 \/ 125/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()

    // 2. Edit result -> immediately displays 95 / 125 without reload
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: editedJune })
    fireEvent.click(screen.getByRole('button', { name: 'Edit actual AS result' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '95' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/95 \/ 125/)).toBeTruthy()

    // 3. Add Oct/Nov sitting and delete Oct/Nov -> immediately removes Oct/Nov and shows May/Jun 95 / 125
    saveManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, result: savedNov })
    fireEvent.click(screen.getByRole('button', { name: 'Record another sitting' }))
    fireEvent.change(screen.getByLabelText('Score Obtained'), { target: { value: '96' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save AS result' }))

    expect(await screen.findByText(/Recorded AS sittings \(2\)/i)).toBeTruthy()

    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, deletedId: savedNov.id })
    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))

    await waitFor(() => expect(screen.queryByText(/Recorded AS sittings \(2\)/i)).toBeNull())
    expect(screen.getByText(/95 \/ 125/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Exit A2 preview' })).toBeNull()

    // 4. Delete final May/Jun sitting -> immediately removes 95 / 125 and reveals Exit A2 preview
    deleteManualA2PreviewAsResult.mockResolvedValueOnce({ success: true, deletedId: savedJune.id })
    fireEvent.click(screen.getByRole('button', { name: 'Delete actual AS result' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete result' }))

    expect(await screen.findByRole('button', { name: 'Exit A2 preview' })).toBeTruthy()
    expect(screen.queryByText(/95 \/ 125/)).toBeNull()
    expect(screen.getByText(/Select carried AS sitting/i)).toBeTruthy()

    // 5. Exit A2 preview -> immediately shows Staged (AS) and Unlock A2 without reload
    exitManualA2Preview.mockResolvedValueOnce({ success: true })
    fireEvent.click(screen.getByRole('button', { name: 'Exit A2 preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm exit' }))

    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unlock A2' })).toBeTruthy()
  })
})

describe('TargetGradePlannerPaperCard truthful gap & evidence copy', () => {
  const basePaperPlan: PaperPlanResult = {
    subjectPaperId: 'sp-p3',
    componentPaperNumber: 3,
    componentName: 'Pure Mathematics 3',
    stage: 'a2',
    sourceKind: null,
    targetVariantChoice: '35',
    availableVariants: [{ variantCode: '35', label: 'Variant 35' } as never],
    rawMaximumMark: 75 as never,
    officialWeightingFactor: 1 as never,
    benchmarkFloorMark: 55 as never,
    requiredMark: null,
    requiredMarkWithSafetyMargin: null,
    isAllocationAvailable: false,
    allocationUnavailableReason: 'Target mark (137) exceeds the maximum possible score (125)',
    includedVariants: ['35'],
    hasApprovedAverage: false,
    isAStarEstimate: false,
    latestGap: null,
    lifetimeAverageGap: null,
    baselineGap: null,
    evidence: {
      attemptCount: 2,
      latestRawScore: 64 as never,
      latestRawMax: 75 as never,
      officialMax: 75 as never,
      latestNormalizedScore: 64 as never,
      latestAttemptDate: '2026-12-02',
      latestHistoricalGrade: 'A',
      unweightedLifetimeAverage: 63 as never,
      recencyWeightedBaseline: 63.3 as never,
      variability: 1.4 as never,
      trend: 'improving',
      trendDelta: 2,
      hasSufficientSample: true,
      rollingPredictedScore: 63.3 as never,
    },
  }

  it('shows Gap unavailable instead of None logged when evidence exists but allocation is unavailable', () => {
    render(
      <TargetGradePlannerPaperCard
        paperPlan={basePaperPlan}
        subjectColor="#5B7FFF"
        selectedVariant="35"
        onSelectVariant={vi.fn()}
      />
    )
    expect(screen.getAllByText('Gap unavailable')).toHaveLength(3)
    expect(screen.queryByText('None logged')).toBeNull()
    expect(screen.queryByText('No attempts logged')).toBeNull()
    expect(screen.getByText(/Benchmark Floor only/i)).toBeTruthy()
  })

  it('shows Gap unavailable instead of None logged for insufficient sample when 1 attempt exists and allocation is unavailable', () => {
    render(
      <TargetGradePlannerPaperCard
        paperPlan={{
          ...basePaperPlan,
          evidence: {
            ...basePaperPlan.evidence,
            attemptCount: 1,
            hasSufficientSample: false,
            rollingPredictedScore: null,
          },
        }}
        subjectColor="#5B7FFF"
        selectedVariant="35"
        onSelectVariant={vi.fn()}
      />
    )
    expect(screen.getAllByText('Gap unavailable')).toHaveLength(3)
    expect(screen.queryByText('None logged')).toBeNull()
  })

  it('shows No attempts logged when no attempts exist', () => {
    render(
      <TargetGradePlannerPaperCard
        paperPlan={{
          ...basePaperPlan,
          evidence: {
            ...basePaperPlan.evidence,
            attemptCount: 0,
            latestRawScore: null,
            latestRawMax: null,
            latestNormalizedScore: null,
            latestAttemptDate: null,
            latestHistoricalGrade: null,
            unweightedLifetimeAverage: null,
            recencyWeightedBaseline: null,
            variability: null,
            hasSufficientSample: false,
            rollingPredictedScore: null,
          },
        }}
        subjectColor="#5B7FFF"
        selectedVariant="35"
        onSelectVariant={vi.fn()}
      />
    )
    expect(screen.getAllByText('No attempts logged')).toHaveLength(3)
    expect(screen.queryByText('Gap unavailable')).toBeNull()
  })

  it('shows numeric mark gaps and required target when allocation is available', () => {
    render(
      <TargetGradePlannerPaperCard
        paperPlan={{
          ...basePaperPlan,
          isAllocationAvailable: true,
          allocationUnavailableReason: undefined,
          requiredMark: 74 as never,
          requiredMarkWithSafetyMargin: 74 as never,
          baselineGap: 10.7 as never,
          latestGap: 10 as never,
          lifetimeAverageGap: 11 as never,
        }}
        subjectColor="#5B7FFF"
        selectedVariant="35"
        onSelectVariant={vi.fn()}
      />
    )
    expect(screen.getByText('10.7 marks below baseline')).toBeTruthy()
    expect(screen.getByText('10 marks below latest')).toBeTruthy()
    expect(screen.getByText('11 marks below average')).toBeTruthy()
    expect(screen.queryByText('Gap unavailable')).toBeNull()
    expect(screen.queryByText('None logged')).toBeNull()
  })
})

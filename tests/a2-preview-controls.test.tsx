// @vitest-environment jsdom

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import StageReadinessPanel from '@/components/subjects/stage-readiness-panel'
import TargetGradePlannerSummary from '@/components/subjects/target-grade-planner-summary'
import { selectAsStageResults } from '@/lib/subjects/as-result-selection'
import type { Subject, SubjectStageResult, UserSubject } from '@/types'
import type { SubjectLevelPlanSummary } from '@/lib/planner'

const mockRefresh = vi.fn()
const mockSaveAction = vi.fn()
const mockExitAction = vi.fn()
const mockInvalidate = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}))

vi.mock('@/lib/actions/route', () => ({
  saveManualA2PreviewAsResult: (...args: unknown[]) => mockSaveAction(...args),
  exitManualA2Preview: (...args: unknown[]) => mockExitAction(...args),
  configureSubjectRoute: vi.fn(),
  transitionToA2: vi.fn(),
}))

vi.mock('@/lib/session-cache', () => ({
  invalidateSessionCache: (...args: unknown[]) => mockInvalidate(...args),
}))

const SUBJECT: Subject = {
  id: '00000000-0000-4000-a000-000000000010',
  name: 'Mathematics',
  code: '9709',
  color_hex: '#3b82f6',
  icon: 'Calculator',
  is_global: true,
  is_available: true,
  created_by: null,
  created_at: '2026-01-01T00:00:00Z',
}

function makeEnrollment(overrides: Partial<UserSubject> = {}): UserSubject {
  return {
    id: '00000000-0000-4000-a000-000000000020',
    user_id: '00000000-0000-4000-a000-000000000001',
    subject_id: SUBJECT.id,
    study_route: 'staged',
    current_stage: 'a2',
    a2_unlocked_at: '2026-10-01T00:00:00Z',
    a2_unlock_method: 'manual',
    target_grade: 'A*',
    exam_date: '2026-06-10',
    priority: 1,
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    ...overrides,
  }
}

function makeResult(overrides: Partial<SubjectStageResult> = {}): SubjectStageResult {
  return {
    id: '00000000-0000-4000-a000-000000000031',
    user_subject_id: '00000000-0000-4000-a000-000000000020',
    stage: 'as',
    result_type: 'actual',
    score_obtained: 96,
    score_maximum: 125,
    exam_series: 'may_jun',
    exam_year: 2025,
    carry_forward: true,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    ...overrides,
  }
}

describe('A2 Preview Result & Exit Controls', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  describe('Deterministic AS result selection', () => {
    it('prefers actual over estimate, carry_forward over non-carry-forward, and newest sitting', () => {
      const estimate = makeResult({
        id: 'est-1',
        result_type: 'expected',
        exam_year: 2026,
        carry_forward: false,
      })
      const olderActual = makeResult({
        id: 'act-2024',
        result_type: 'actual',
        exam_series: 'oct_nov',
        exam_year: 2024,
        carry_forward: true,
      })
      const nonCfNewer = makeResult({
        id: 'act-2026-nocf',
        result_type: 'actual',
        exam_series: 'may_jun',
        exam_year: 2026,
        carry_forward: false,
      })
      const cfNewest = makeResult({
        id: 'act-2025-cf',
        result_type: 'actual',
        exam_series: 'oct_nov',
        exam_year: 2025,
        carry_forward: true,
      })

      const selected = selectAsStageResults([estimate, olderActual, nonCfNewer, cfNewest])
      expect(selected.primaryResult?.id).toBe('act-2025-cf')
      expect(selected.actualResults.map((r) => r.id)).toEqual([
        'act-2025-cf',
        'act-2024',
        'act-2026-nocf',
      ])
    })

    it('respects explicit selectedResultId while preserving all actual sittings', () => {
      const s1 = makeResult({ id: 's1', exam_series: 'may_jun', exam_year: 2025 })
      const s2 = makeResult({ id: 's2', exam_series: 'oct_nov', exam_year: 2024, carry_forward: false })

      const selected = selectAsStageResults([s1, s2], 's2')
      expect(selected.primaryResult?.id).toBe('s2')
      expect(selected.actualResults).toHaveLength(2)
    })
  })

  describe('StageReadinessPanel visibility & terminology', () => {
    it('shows Record actual AS result and Exit A2 preview only for manual A2 preview without actual result', () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      expect(screen.getByRole('button', { name: /Record actual AS result/i })).toBeTruthy()
      expect(screen.getByRole('button', { name: /Exit A2 preview/i })).toBeTruthy()
    })

    it('hides Exit A2 preview and shows Edit actual AS result when an actual AS result exists', () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[makeResult()]}
        />
      )

      expect(screen.getByRole('button', { name: /Edit actual AS result/i })).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Exit A2 preview/i })).toBeNull()
      expect(screen.getByText(/User-Recorded Actual/i)).toBeTruthy()
      expect(screen.getByText(/not independently verified by Cambridge/i)).toBeTruthy()
      expect(screen.queryByText(/Official Actual/i)).toBeNull()
    })

    it('hides preview controls for normal_transition A2 enrollments', () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment({ a2_unlock_method: 'normal_transition' })}
          subject={SUBJECT}
          asReadiness={80}
          a2Readiness={40}
          stageResults={[makeResult()]}
        />
      )

      expect(screen.queryByRole('button', { name: /Record actual AS result/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /Edit actual AS result/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /Exit A2 preview/i })).toBeNull()
    })

    it('lets user switch between multiple preserved actual sittings before editing', () => {
      const s1 = makeResult({ id: 's1', exam_series: 'may_jun', exam_year: 2025, score_obtained: 96, score_maximum: 125 })
      const s2 = makeResult({ id: 's2', exam_series: 'oct_nov', exam_year: 2024, score_obtained: 88, score_maximum: 125, carry_forward: false })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={75}
          a2Readiness={30}
          stageResults={[s2, s1]}
        />
      )

      expect(screen.getByText(/Recorded AS sittings \(2\)/i)).toBeTruthy()
      const s2Btn = screen.getByRole('button', { name: /Oct\/Nov 2024 \(88\/125\)/i })
      fireEvent.click(s2Btn)
      expect(s2Btn.getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(screen.getByRole('button', { name: /Edit actual AS result/i }))
      expect((screen.getByLabelText(/Score Obtained/i) as HTMLInputElement).value).toBe('88')
    })
  })

  describe('AsResultModal interactions, accessibility, and failure preservation', () => {
    it('submits valid actual AS result, closes, invalidates cache, and refreshes', async () => {
      mockSaveAction.mockResolvedValue({ success: true })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      const trigger = screen.getByRole('button', { name: /Record actual AS result/i })
      expect(trigger.style.minHeight).toBe('44px')
      fireEvent.click(trigger)

      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(screen.getByText(/Atlas does not independently verify results with Cambridge/i)).toBeTruthy()

      fireEvent.change(screen.getByLabelText(/Score Obtained/i), { target: { value: '95' } })
      fireEvent.change(screen.getByLabelText(/Score Maximum/i), { target: { value: '125' } })
      fireEvent.change(screen.getByLabelText(/Exam Year/i), { target: { value: '2025' } })

      fireEvent.click(screen.getByRole('button', { name: /Save AS result/i }))

      await waitFor(() => {
        expect(mockSaveAction).toHaveBeenCalledWith({
          userSubjectId: '00000000-0000-4000-a000-000000000020',
          resultId: null,
          scoreObtained: 95,
          scoreMaximum: 125,
          examSeries: 'may_jun',
          examYear: 2025,
          carryForward: false,
        })
      })

      await waitFor(() => {
        expect(mockInvalidate).toHaveBeenCalledWith(SUBJECT.id)
        expect(mockRefresh).toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).toBeNull()
      })
    })

    it('keeps dialog open and shows alert error when save fails', async () => {
      mockSaveAction.mockResolvedValue({ error: 'An actual AS result for this exam series and year already exists.' })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Record actual AS result/i }))
      fireEvent.change(screen.getByLabelText(/Score Obtained/i), { target: { value: '95' } })
      fireEvent.change(screen.getByLabelText(/Score Maximum/i), { target: { value: '125' } })
      fireEvent.click(screen.getByRole('button', { name: /Save AS result/i }))

      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toContain('already exists')
      })
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect((screen.getByLabelText(/Score Obtained/i) as HTMLInputElement).value).toBe('95')
      expect(mockRefresh).not.toHaveBeenCalled()
    })

    it('closes on Escape and restores focus to trigger button', async () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      const trigger = screen.getByRole('button', { name: /Record actual AS result/i })
      trigger.focus()
      fireEvent.click(trigger)
      expect(screen.getByRole('dialog')).toBeTruthy()

      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(document.activeElement).toBe(trigger)
      })
    })

    it('restores focus to Edit actual AS result and Record another sitting triggers on Escape and Cancel', async () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[makeResult()]}
        />
      )

      const editTrigger = screen.getByRole('button', { name: /Edit actual AS result/i })
      editTrigger.focus()
      fireEvent.click(editTrigger)
      expect(screen.getByRole('dialog')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }))
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(document.activeElement).toBe(editTrigger)
      })

      const recordAnotherTrigger = screen.getByRole('button', { name: /Record another sitting/i })
      recordAnotherTrigger.focus()
      fireEvent.click(recordAnotherTrigger)
      expect(screen.getByRole('dialog')).toBeTruthy()
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(document.activeElement).toBe(recordAnotherTrigger)
      })
    })

    it('does not default carry-forward to true when no published evidence exists and preserves data on server rejection', async () => {
      mockSaveAction.mockResolvedValue({
        error: 'No published carry-forward evidence exists for the selected exam series and year on this route.',
      })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
          eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Record actual AS result/i }))

      const cfCheckbox = screen.getByLabelText(/Carry forward this AS mark to A2/i) as HTMLInputElement
      expect(cfCheckbox.checked).toBe(false)

      // Enter an unpublished year (2024) and check carry-forward to verify hint + server rejection preservation
      fireEvent.change(screen.getByLabelText(/Score Obtained/i), { target: { value: '91' } })
      fireEvent.change(screen.getByLabelText(/Score Maximum/i), { target: { value: '125' } })
      fireEvent.change(screen.getByLabelText(/Exam Year/i), { target: { value: '2024' } })
      expect(screen.getByText(/No published carry-forward evidence exists for May \/ June 2024/i)).toBeTruthy()

      fireEvent.click(cfCheckbox)
      expect(cfCheckbox.checked).toBe(true)

      fireEvent.click(screen.getByRole('button', { name: /Save AS result/i }))
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toContain('No published carry-forward evidence exists')
      })
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect((screen.getByLabelText(/Score Obtained/i) as HTMLInputElement).value).toBe('91')
      expect((screen.getByLabelText(/Exam Year/i) as HTMLInputElement).value).toBe('2024')
    })

    it.each([
      { label: 'Mathematics 9709', code: '9709', max: 125 },
      { label: 'Further Mathematics 9231', code: '9231', max: 125 },
      { label: 'Chemistry 9701', code: '9701', max: 130 },
      { label: 'Physics 9702', code: '9702', max: 130 },
      { label: 'Computer Science 9618', code: '9618', max: 150 },
    ])('auto-fills and locks published carry-forward maximum ($max) for $label and unlocks when unchecked', ({ code, max }) => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={{ ...SUBJECT, code }}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
          eligibleCarryForwardSittings={[
            { examSeries: 'may_jun', examYear: 2025, maximumMark: max },
            { examSeries: 'oct_nov', examYear: 2025, maximumMark: max + 5 },
          ]}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Record actual AS result/i }))

      const maxInput = screen.getByLabelText(/Score Maximum/i) as HTMLInputElement
      const yearInput = screen.getByLabelText(/Exam Year/i) as HTMLInputElement
      const seriesSelect = screen.getByLabelText(/Exam Series/i) as HTMLSelectElement
      const cfCheckbox = screen.getByLabelText(/Carry forward this AS mark to A2/i) as HTMLInputElement

      // Unmatched initial year (2026) -> editable, default 100, no dangling aria-describedby
      expect(maxInput.readOnly).toBe(false)
      expect(maxInput.getAttribute('aria-describedby')).toBeNull()
      expect(maxInput.value).toBe('100')

      // Change to matched sitting (May / June 2025) and toggle carry-forward ON -> auto-fills and locks
      fireEvent.change(yearInput, { target: { value: '2025' } })
      fireEvent.click(cfCheckbox)
      expect(cfCheckbox.checked).toBe(true)
      expect(maxInput.value).toBe(String(max))
      expect(maxInput.readOnly).toBe(true)
      expect(maxInput.getAttribute('aria-readonly')).toBe('true')
      expect(maxInput.getAttribute('aria-describedby')).toBe('as-score-maximum-hint')
      const hintEl = document.getElementById('as-score-maximum-hint')
      expect(hintEl?.textContent).toMatch(new RegExp(`Fixed to published carry-forward maximum \\(${max} marks\\)`, 'i'))

      // Switch to another eligible sitting (Oct / Nov 2025) -> updates locked maximum
      fireEvent.change(seriesSelect, { target: { value: 'oct_nov' } })
      expect(maxInput.value).toBe(String(max + 5))
      expect(maxInput.readOnly).toBe(true)
      expect(maxInput.getAttribute('aria-describedby')).toBe('as-score-maximum-hint')

      // Toggle carry-forward OFF -> restores editing and removes aria-describedby
      fireEvent.click(cfCheckbox)
      expect(cfCheckbox.checked).toBe(false)
      expect(maxInput.readOnly).toBe(false)
      expect(maxInput.getAttribute('aria-describedby')).toBeNull()
      expect(document.getElementById('as-score-maximum-hint')).toBeNull()
      fireEvent.change(maxInput, { target: { value: '111' } })
      expect(maxInput.value).toBe('111')
    })

    it('opens Edit actual AS result with locked published maximum for a valid carried sitting', () => {
      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[makeResult({ score_obtained: 96, score_maximum: 125, exam_series: 'may_jun', exam_year: 2025, carry_forward: true })]}
          eligibleCarryForwardSittings={[{ examSeries: 'may_jun', examYear: 2025, maximumMark: 125 }]}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Edit actual AS result/i }))
      const maxInput = screen.getByLabelText(/Score Maximum/i) as HTMLInputElement
      expect(maxInput.value).toBe('125')
      expect(maxInput.readOnly).toBe(true)
    })
  })

  describe('ExitA2PreviewDialog interactions and failure preservation', () => {
    it('confirms exit, calls exitManualA2Preview, invalidates cache, and refreshes', async () => {
      mockExitAction.mockResolvedValue({ success: true })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      const trigger = screen.getByRole('button', { name: /Exit A2 preview/i })
      expect(trigger.style.minHeight).toBe('44px')
      fireEvent.click(trigger)

      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(screen.getByText(/A2 work, notes, past papers, practice sessions, and history are retained/i)).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: /Confirm exit/i }))

      await waitFor(() => {
        expect(mockExitAction).toHaveBeenCalledWith('00000000-0000-4000-a000-000000000020')
        expect(mockInvalidate).toHaveBeenCalledWith(SUBJECT.id)
        expect(mockRefresh).toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).toBeNull()
      })
    })

    it('keeps dialog open and shows alert on exit failure', async () => {
      mockExitAction.mockResolvedValue({ error: 'Cannot exit A2 preview after an actual AS result has been recorded.' })

      render(
        <StageReadinessPanel
          enrollment={makeEnrollment()}
          subject={SUBJECT}
          asReadiness={70}
          a2Readiness={20}
          stageResults={[]}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Exit A2 preview/i }))
      fireEvent.click(screen.getByRole('button', { name: /Confirm exit/i }))

      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toContain('Cannot exit A2 preview')
      })
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(mockRefresh).not.toHaveBeenCalled()
    })
  })

  describe('Planner terminology compliance', () => {
    it('does not label user-entered AS results as independently verified by Cambridge', () => {
      const summary: SubjectLevelPlanSummary = {
        subjectId: SUBJECT.id,
        subjectName: 'Mathematics',
        subjectCode: '9709',
        colorHex: '#3b82f6',
        studyRoute: 'staged',
        targetGrade: 'A*',
        officialCombinedTarget: 220 as never,
        combinedMaximumMark: 250 as never,
        estimatedCombinedMark: null,
        marksStillNeeded: null,
        latestComparableGrade: null,
        rollingPredictedGrade: null,
        stagedBreakdown: {
          kind: 'verified_official',
          officialWeightedAsContribution: 96 as never,
          remainingA2Required: 124 as never,
          a2MaximumWeightedMark: 125 as never,
          isMathematicallyPossible: true,
        },
        provenance: {
          publicationId: 'pub-1',
          examYear: 2026,
          examSeries: 'june',
          officialIndexUrl: 'https://example.com',
          officialPdfUrl: 'https://example.com/pdf',
          officialPublishedOn: null,
          publishedAt: '2026-06-01T00:00:00Z',
          isFallback: false,
          intendedYear: 2026,
          intendedSeries: 'june',
        },
        perPaperAllocationEligible: true,
        safetyMargin: { type: 'none' },
        adjustedCombinedTarget: 220 as never,
        resolvedOptionCode: 'DY',
        isOptionResolved: true,
      }

      render(<TargetGradePlannerSummary summary={summary} onSelectSafetyMargin={vi.fn()} />)

      expect(screen.getByText('User-Recorded Weighted AS Mark')).toBeTruthy()
      expect(screen.getByText('Recorded Weighted AS Contribution:')).toBeTruthy()
      expect(screen.queryByText('Verified Weighted AS Mark')).toBeNull()
      expect(screen.queryByText('Verified Weighted AS Contribution:')).toBeNull()
    })
  })
})

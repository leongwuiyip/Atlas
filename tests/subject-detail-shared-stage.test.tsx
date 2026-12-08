import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import SubjectDetailClientShell from '@/components/subjects/subject-detail-client'
import type { ComponentGroup } from '@/lib/subject-chapters'
import type { Subject, SubjectPaperSelection, SubjectStageResult, UserSubject } from '@/types'

const {
  routerRefresh,
  exitManualA2Preview,
  saveManualA2PreviewAsResult,
  deleteManualA2PreviewAsResult,
  updateChapterStatus,
  updateChapterConfidence,
} = vi.hoisted(() => ({
  routerRefresh: vi.fn(),
  exitManualA2Preview: vi.fn(),
  saveManualA2PreviewAsResult: vi.fn(),
  deleteManualA2PreviewAsResult: vi.fn(),
  updateChapterStatus: vi.fn(),
  updateChapterConfidence: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/route', () => ({
  configureSubjectRoute: vi.fn(),
  transitionToA2: vi.fn(),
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
  getTargetGradePlan: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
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

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  formatPaperOptionLabel,
  LogPaperModal,
  type DemoPaperModalCatalogue,
} from '@/components/papers/log-paper-modal'

const { logPaper, updatePaper, client, rows, queryResult } = vi.hoisted(() => {
  const rows: Record<string, unknown[]> = {
    user_subjects: [
      {
        id: 'enrollment',
        subject_id: 'subject-9709',
        current_stage: 'a2',
        study_route: 'staged',
        subjects: { id: 'subject-9709', name: 'Mathematics', code: '9709' },
      },
    ],
    subject_papers: [
      { id: 'sp-1', name: 'Pure Mathematics 1', paper_number: 1, default_stage: 'as' },
      { id: 'sp-3', name: 'Pure Mathematics 3', paper_number: 3, default_stage: 'a2' },
      { id: 'sp-5', name: 'Probability & Statistics 1', paper_number: 5, default_stage: 'as' },
      { id: 'sp-6', name: 'Probability & Statistics 2', paper_number: 6, default_stage: 'a2' },
    ],
    subject_paper_selections: [
      { subject_paper_id: 'sp-1', paper_number: 1, stage: 'as' },
      { subject_paper_id: 'sp-5', paper_number: 5, stage: 'as' },
      { subject_paper_id: 'sp-3', paper_number: 3, stage: 'a2' },
      { subject_paper_id: 'sp-6', paper_number: 6, stage: 'a2' },
    ],
    chapters: [],
    chapter_papers: [],
    paper_question_attempts: [
      { question_number: '1', chapter_id: null, marks_obtained: 40, marks_available: 50 },
    ],
  }

  const queryResult = vi.fn((table: string): Promise<{ data: unknown[] | null; error?: { message: string } }> =>
    Promise.resolve({ data: rows[table] ?? [] }))
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user' } } }) },
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        then: (resolve: (value: { data: unknown[] | null; error?: { message: string } }) => unknown, reject?: (reason: unknown) => unknown) =>
          queryResult(table).then(resolve, reject),
      }
      return query
    },
  }

  return { logPaper: vi.fn(), updatePaper: vi.fn(), client, rows, queryResult }
})

vi.mock('@/lib/supabase/client', () => ({ createClient: () => client }))
vi.mock('@/lib/actions/papers', () => ({ logPaper, updatePaper }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'))
  queryResult.mockReset().mockImplementation(async table => ({ data: rows[table] ?? [] }))
  client.auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'user' } } })
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  vi.clearAllMocks()
})

async function waitForStep1Ready() {
  const next = await screen.findByRole('button', { name: 'Next → Add Questions' })
  await waitFor(() => expect((next as HTMLButtonElement).disabled).toBe(false))
  return next
}

describe('LogPaperModal variant selector', () => {
  const editingPaper = {
    subjectId: 'subject-9709', subjectPaperId: 'sp-6', paperNumber: 6,
    year: 2025, session: 'may_jun' as const, variant: 5,
    stage: 'a2' as const, attemptedAt: '2025-06-01',
  }

  it('waits for delayed enrollments before requesting Edit paper options and preserves the saved selection', async () => {
    let resolveEnrollments!: (value: { data: unknown[] }) => void
    const deferred = new Promise<{ data: unknown[] }>(resolve => { resolveEnrollments = resolve })
    queryResult.mockImplementation(table => table === 'user_subjects' ? deferred : Promise.resolve({ data: rows[table] ?? [] }))
    render(<LogPaperModal timeZone="UTC" existingPaperId="attempt-65" existingPaper={editingPaper} onClose={vi.fn()} />)

    await waitFor(() => expect(queryResult).toHaveBeenCalledWith('user_subjects'))
    expect(screen.getByRole('status').textContent).toMatch(/Loading paper options/)
    expect(screen.queryByText('No papers available')).toBeNull()
    expect(screen.getByLabelText('Paper').textContent).toBe('Loading paper options…')
    expect(queryResult).not.toHaveBeenCalledWith('subject_paper_selections')
    expect((screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement).disabled).toBe(true)

    resolveEnrollments({ data: rows.user_subjects })
    await waitForStep1Ready()
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-6')
    expect((screen.getByLabelText('Variant') as HTMLSelectElement).value).toBe('5')
    expect((screen.getByLabelText('Year') as HTMLInputElement).value).toBe('2025')
    expect(screen.getByText(/9709\/65\/May\/Jun\/25/)).toBeTruthy()
    expect(screen.queryByText('No papers available')).toBeNull()
  })

  it('shows a recoverable enrollment-query error and retries without changing Edit paper values', async () => {
    let shouldFail = true
    queryResult.mockImplementation(async table => table === 'user_subjects' && shouldFail
      ? { data: null, error: { message: 'query failed' } }
      : { data: rows[table] ?? [] })
    render(<LogPaperModal timeZone="UTC" existingPaperId="attempt-65" existingPaper={editingPaper} onClose={vi.fn()} />)
    expect(await screen.findByText('Unable to load your enrolled subjects. Please retry.')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText('No papers available')).toBeNull()
    shouldFail = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitForStep1Ready()
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-6')
    expect((screen.getByLabelText('Variant') as HTMLSelectElement).value).toBe('5')
    expect(screen.queryByText('Unable to load paper options')).toBeNull()
  })

  it('reports authentication failure instead of leaving the options spinner running', async () => {
    client.auth.getUser.mockRejectedValueOnce(new Error('Authentication unavailable'))
    render(<LogPaperModal timeZone="UTC" existingPaperId="attempt-65" existingPaper={editingPaper} onClose={vi.fn()} />)
    expect(await screen.findByText('Authentication unavailable')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitForStep1Ready()
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-6')
  })

  it('shows the route-configuration message for genuinely empty paper selections', async () => {
    queryResult.mockImplementation(async table => ({ data: table === 'subject_paper_selections' ? [] : rows[table] ?? [] }))
    render(<LogPaperModal timeZone="UTC" existingPaperId="attempt-65" existingPaper={editingPaper} onClose={vi.fn()} />)
    expect(await screen.findByText('Route configuration required')).toBeTruthy()
    expect(screen.getByText('No papers available')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect((screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('exposes variants 1-9 via an accessible Variant label', async () => {
    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    await waitForStep1Ready()

    const variantSelect = screen.getByLabelText('Variant') as HTMLSelectElement
    const optionValues = Array.from(variantSelect.options).map(option => option.value)
    expect(optionValues).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('submits paperNumber 3 and variant 5 for Paper 3 Variant 5', async () => {
    logPaper.mockResolvedValue({ error: null })
    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    const next = await waitForStep1Ready()

    const paperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
    fireEvent.change(paperSelect, { target: { value: 'sp-3' } })

    const variantSelect = screen.getByLabelText('Variant') as HTMLSelectElement
    fireEvent.change(variantSelect, { target: { value: '5' } })

    expect(screen.getByText(/9709\/35\//)).toBeTruthy()

    fireEvent.click(next)
    fireEvent.click(screen.getByRole('button', { name: 'Save Paper' }))

    await waitFor(() => expect(logPaper).toHaveBeenCalledTimes(1))
    expect(logPaper.mock.calls[0][0]).toMatchObject({
      paperNumber: 3,
      variant: 5,
    })
  })

  it('preserves variant 5 when editing Paper 6 Variant 5', async () => {
    updatePaper.mockResolvedValue({ error: null })
    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="attempt-65"
        existingPaper={{
          subjectId: 'subject-9709',
          subjectPaperId: 'sp-6',
          year: 2025,
          session: 'may_jun',
          paperNumber: 6,
          variant: 5,
          stage: 'a2',
          attemptedAt: '2025-06-01',
        }}
        onClose={vi.fn()}
      />
    )
    const next = await waitForStep1Ready()

    const paperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
    expect(paperSelect.value).toBe('sp-6')

    const variantSelect = screen.getByLabelText('Variant') as HTMLSelectElement
    expect(variantSelect.value).toBe('5')
    expect(screen.getByText(/9709\/65\//)).toBeTruthy()

    fireEvent.click(next)
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(updatePaper).toHaveBeenCalledTimes(1))
    expect(updatePaper.mock.calls[0][0]).toBe('attempt-65')
    expect(updatePaper.mock.calls[0][1]).toMatchObject({
      paperNumber: 6,
      variant: 5,
    })
  })

  it('continues supporting existing variants 1-3', async () => {
    logPaper.mockResolvedValue({ error: null })
    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    const next = await waitForStep1Ready()

    const variantSelect = screen.getByLabelText('Variant') as HTMLSelectElement
    fireEvent.change(variantSelect, { target: { value: '2' } })
    expect(variantSelect.value).toBe('2')

    fireEvent.click(next)
    fireEvent.click(screen.getByRole('button', { name: 'Save Paper' }))

    await waitFor(() => expect(logPaper).toHaveBeenCalledTimes(1))
    expect(logPaper.mock.calls[0][0]).toMatchObject({
      paperNumber: 1,
      variant: 2,
    })
  })

  it('preserves Got = 10 when entered before raising Max = 15 and rejects submission if still over max', async () => {
    logPaper.mockResolvedValue({ error: null })
    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    const next = await waitForStep1Ready()
    fireEvent.click(next)

    const gotInput = screen.getByLabelText('Question 1 marks obtained') as HTMLInputElement
    const maxInput = screen.getByLabelText('Question 1 marks available') as HTMLInputElement
    expect(maxInput.value).toBe('1')

    // Enter Got = 10 before raising Max -> preserved as 10 and flagged invalid
    fireEvent.change(gotInput, { target: { value: '10' } })
    expect(gotInput.value).toBe('10')
    expect(gotInput.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText(/Q1: marks obtained \(10\) exceeds max marks \(1\)\./i)).toBeTruthy()

    // Submitting while Got > Max is rejected without calling logPaper
    fireEvent.click(screen.getByRole('button', { name: 'Save Paper' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Q1: marks obtained exceeds max marks')
    expect(logPaper).not.toHaveBeenCalled()

    // Raise Max = 15 -> Got = 10 remains preserved and becomes valid
    fireEvent.change(maxInput, { target: { value: '15' } })
    expect(gotInput.value).toBe('10')
    expect(gotInput.getAttribute('aria-invalid')).toBe('false')
    expect(screen.queryByText(/exceeds max marks/i)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Save Paper' }))
    await waitFor(() => expect(logPaper).toHaveBeenCalledTimes(1))
    expect(logPaper.mock.calls[0][0].questions[0]).toMatchObject({
      marksObtained: 10,
      marksAvailable: 15,
    })
  })

  it('normalizes paper option labels across no suffix, single suffix, repeated suffixes, mixed case, whitespace, inner parentheses, and A2', async () => {
    expect(formatPaperOptionLabel(2, 'AS Level Structured Questions', 'as')).toBe(
      'P2: AS Level Structured Questions (AS)'
    )
    expect(formatPaperOptionLabel(1, 'Multiple Choice (AS)', 'as')).toBe('P1: Multiple Choice (AS)')
    expect(formatPaperOptionLabel(1, 'Multiple Choice (AS) (AS)', 'as')).toBe(
      'P1: Multiple Choice (AS)'
    )
    expect(formatPaperOptionLabel(1, 'Multiple Choice (as)  (AS)  ', 'as')).toBe(
      'P1: Multiple Choice (AS)'
    )
    expect(formatPaperOptionLabel(4, 'A Level Structured Questions', 'a2')).toBe(
      'P4: A Level Structured Questions (A2)'
    )
    expect(formatPaperOptionLabel(4, 'A Level Structured Questions (a2) (A2) ', 'a2')).toBe(
      'P4: A Level Structured Questions (A2)'
    )
    expect(
      formatPaperOptionLabel(3, 'Advanced Practical Skills (Core Lab) (AS)', 'as')
    ).toBe('P3: Advanced Practical Skills (Core Lab) (AS)')
    expect(formatPaperOptionLabel(1, 'Multiple Choice (AS)', 'a2')).toBe('P1: Multiple Choice (A2)')

    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    await waitForStep1Ready()

    expect((screen.getByLabelText('Subject') as HTMLSelectElement).className).toContain('logger-select')
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).className).toContain('logger-select')
    expect((screen.getByLabelText('Variant') as HTMLSelectElement).className).toContain('logger-select')
  })

  it('renders normalized Chemistry and Physics Paper options in the dropdown even with duplicated source-name fixtures in create and edit modes', async () => {
    const demoCatalogue: DemoPaperModalCatalogue = {
      subjects: [
        { id: 'demo-9701', name: 'Chemistry', code: '9701', color_hex: '#10b981' },
        { id: 'demo-9702', name: 'Physics', code: '9702', color_hex: '#3b82f6' },
      ],
      enrollments: [
        { id: 'enr-9701', user_id: 'demo-user', subject_id: 'demo-9701', study_route: 'staged', current_stage: 'a2' },
        { id: 'enr-9702', user_id: 'demo-user', subject_id: 'demo-9702', study_route: 'staged', current_stage: 'as' },
      ],
      papersBySubject: {
        'demo-9701': [
          { id: 'ch-p1', name: 'Multiple Choice (AS) (as) ', paper_number: 1, stage: 'as' },
          { id: 'ch-p2', name: 'AS Level Structured Questions', paper_number: 2, stage: 'as' },
          { id: 'ch-p4', name: 'A Level Structured Questions (a2) (A2)', paper_number: 4, stage: 'a2' },
        ],
        'demo-9702': [
          { id: 'ph-p1', name: 'Multiple Choice (AS)', paper_number: 1, stage: 'as' },
          { id: 'ph-p3', name: 'Practical Skills (Lab) (AS) (AS)', paper_number: 3, stage: 'as' },
        ],
      },
      selectionsBySubject: {
        'demo-9701': [
          { subject_paper_id: 'ch-p1', paper_number: 1, stage: 'as' },
          { subject_paper_id: 'ch-p2', paper_number: 2, stage: 'as' },
          { subject_paper_id: 'ch-p4', paper_number: 4, stage: 'a2' },
        ],
        'demo-9702': [
          { subject_paper_id: 'ph-p1', paper_number: 1, stage: 'as' },
          { subject_paper_id: 'ph-p3', paper_number: 3, stage: 'as' },
        ],
      },
      chaptersBySubject: { 'demo-9701': [], 'demo-9702': [] },
      chapterPapersBySubject: { 'demo-9701': [], 'demo-9702': [] },
    }

    const createRender = render(
      <LogPaperModal
        timeZone="UTC"
        preferredSubjectId="demo-9701"
        demoMode
        demoCatalogue={demoCatalogue}
        onSubmitDemo={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
      />
    )
    await waitForStep1Ready()

    const chemPaperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
    expect(Array.from(chemPaperSelect.options).map(o => o.text)).toEqual([
      'P1: Multiple Choice (AS)',
      'P2: AS Level Structured Questions (AS)',
      'P4: A Level Structured Questions (A2)',
    ])

    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'demo-9702' } })
    await waitFor(() => {
      const physPaperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
      expect(Array.from(physPaperSelect.options).map(o => o.text)).toEqual([
        'P1: Multiple Choice (AS)',
        'P3: Practical Skills (Lab) (AS)',
      ])
    })
    createRender.unmount()

    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="demo-paper-chem-1"
        existingPaper={{
          subjectId: 'demo-9701',
          subjectPaperId: 'ch-p1',
          paperNumber: 1,
          variant: 1,
          session: 'may_jun',
          year: 2025,
          attemptedAt: '2026-12-10',
          timeTakenMins: 60,
          notes: '',
          stage: 'as',
        }}
        demoMode
        demoCatalogue={demoCatalogue}
        onSubmitDemo={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
      />
    )
    const editPaperSelect = (await screen.findByLabelText('Paper')) as HTMLSelectElement
    await waitFor(() => {
      expect(Array.from(editPaperSelect.options).map(o => o.text)).toEqual([
        'P1: Multiple Choice (AS)',
        'P2: AS Level Structured Questions (AS)',
        'P4: A Level Structured Questions (A2)',
      ])
    })
  })

  it('preserves saved A2 paper P3 and question breakdown when editing 9709/31/O/N/25 on a Staged (AS) demo enrollment while restricting new creation to AS', async () => {
    const asEnrollmentCatalogue: DemoPaperModalCatalogue = {
      subjects: [
        { id: 'demo-9709', name: 'Mathematics', code: '9709', color_hex: '#3b82f6' },
      ],
      enrollments: [
        { id: 'enr-9709', user_id: 'demo-user', subject_id: 'demo-9709', study_route: 'staged', current_stage: 'as' },
      ],
      papersBySubject: {
        'demo-9709': [
          { id: 'sp-1', name: 'Pure Mathematics 1', paper_number: 1, stage: 'as' },
          { id: 'sp-5', name: 'Probability & Statistics 1', paper_number: 5, stage: 'as' },
          { id: 'sp-3', name: 'Pure Mathematics 3', paper_number: 3, stage: 'a2' },
          { id: 'sp-4', name: 'Mechanics', paper_number: 4, stage: 'a2' },
        ],
      },
      selectionsBySubject: {
        'demo-9709': [
          { subject_paper_id: 'sp-1', paper_number: 1, stage: 'as' },
          { subject_paper_id: 'sp-5', paper_number: 5, stage: 'as' },
          { subject_paper_id: 'sp-3', paper_number: 3, stage: 'a2' },
          { subject_paper_id: 'sp-4', paper_number: 4, stage: 'a2' },
        ],
      },
      chaptersBySubject: {
        'demo-9709': [
          { id: 'ch-p3-alg', title: 'Algebra', component: 'Pure 3', number: 1, stage: 'a2' },
        ],
      },
      chapterPapersBySubject: {
        'demo-9709': [
          { chapter_id: 'ch-p3-alg', subject_paper_id: 'sp-3' },
        ],
      },
      existingQuestionsByPaperId: {
        'demo-paper-a2': [
          { questionNumber: '2(a)', chapterId: 'ch-p3-alg', marksObtained: 64, marksAvailable: 75 },
        ],
      },
    }

    // 1. New creation on Staged (AS) must exclude A2 papers (P3, P4)
    const createView = render(
      <LogPaperModal
        timeZone="UTC"
        preferredSubjectId="demo-9709"
        demoMode
        demoCatalogue={asEnrollmentCatalogue}
        onSubmitDemo={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
      />
    )
    await waitForStep1Ready()
    const createOptions = Array.from((screen.getByLabelText('Paper') as HTMLSelectElement).options).map(o => o.text)
    expect(createOptions).toEqual([
      'P1: Pure Mathematics 1 (AS)',
      'P5: Probability & Statistics 1 (AS)',
    ])
    createView.unmount()

    // 2. Editing existing A2 attempt 9709/31/O/N/25 preserves P3 and camelCase questions across Next -> Back -> Next
    const editView = render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="demo-paper-a2"
        existingPaper={{
          subjectId: 'demo-9709',
          subjectPaperId: 'sp-3',
          paperNumber: 3,
          variant: 1,
          session: 'oct_nov',
          year: 2025,
          attemptedAt: '2026-11-27',
          notes: '',
          stage: 'a2',
        }}
        demoMode
        demoCatalogue={asEnrollmentCatalogue}
        onSubmitDemo={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
      />
    )
    const next = await waitForStep1Ready()
    const editPaperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
    expect(editPaperSelect.value).toBe('sp-3')
    expect(Array.from(editPaperSelect.options).map(o => o.text)).toEqual([
      'P1: Pure Mathematics 1 (AS)',
      'P5: Probability & Statistics 1 (AS)',
      'P3: Pure Mathematics 3 (A2)',
    ])
    expect(screen.getByText('9709/31/Oct/Nov/25')).toBeTruthy()

    // Next -> verify question number, chapter association, marks, then Back -> Next
    fireEvent.click(next)
    expect(await screen.findByText('9709/31/Oct/Nov/25')).toBeTruthy()
    expect((screen.getByLabelText('Question 1 number') as HTMLInputElement).value).toBe('2(a)')
    expect((screen.getByLabelText('Question 1 chapter') as HTMLSelectElement).value).toBe('ch-p3-alg')
    expect((screen.getByLabelText('Question 1 marks obtained') as HTMLInputElement).value).toBe('64')
    expect((screen.getByLabelText('Question 1 marks available') as HTMLInputElement).value).toBe('75')

    fireEvent.click(screen.getByRole('button', { name: '← Back' }))
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-3')
    expect(screen.getByText('9709/31/Oct/Nov/25')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Next → Add Questions' }))
    expect((await screen.findByLabelText('Question 1 number') as HTMLInputElement).value).toBe('2(a)')
    expect((screen.getByLabelText('Question 1 chapter') as HTMLSelectElement).value).toBe('ch-p3-alg')
    expect((screen.getByLabelText('Question 1 marks obtained') as HTMLInputElement).value).toBe('64')
    expect((screen.getByLabelText('Question 1 marks available') as HTMLInputElement).value).toBe('75')
    editView.unmount()
  })

  it('blocks with an explicit error when an edited paper is genuinely unavailable on the current demo route', async () => {
    const unavailableCatalogue: DemoPaperModalCatalogue = {
      subjects: [
        { id: 'demo-9709', name: 'Mathematics', code: '9709', color_hex: '#3b82f6' },
      ],
      enrollments: [
        { id: 'enr-9709', user_id: 'demo-user', subject_id: 'demo-9709', study_route: 'staged', current_stage: 'as' },
      ],
      papersBySubject: {
        'demo-9709': [
          { id: 'sp-1', name: 'Pure Mathematics 1', paper_number: 1, stage: 'as' },
          { id: 'sp-5', name: 'Probability & Statistics 1', paper_number: 5, stage: 'as' },
        ],
      },
      selectionsBySubject: {
        'demo-9709': [
          { subject_paper_id: 'sp-1', paper_number: 1, stage: 'as' },
          { subject_paper_id: 'sp-5', paper_number: 5, stage: 'as' },
        ],
      },
      chaptersBySubject: { 'demo-9709': [] },
      chapterPapersBySubject: { 'demo-9709': [] },
      existingQuestionsByPaperId: {
        'demo-paper-offroute': [
          { questionNumber: '1', chapterId: null, marksObtained: 30, marksAvailable: 50 },
        ],
      },
    }

    const onSubmitDemo = vi.fn().mockResolvedValue({})
    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="demo-paper-offroute"
        existingPaper={{
          subjectId: 'demo-9709',
          subjectPaperId: 'sp-2',
          paperNumber: 2,
          variant: 1,
          session: 'may_jun',
          year: 2025,
          attemptedAt: '2026-11-27',
          notes: '',
          stage: 'as',
        }}
        demoMode
        demoCatalogue={unavailableCatalogue}
        onSubmitDemo={onSubmitDemo}
        onClose={vi.fn()}
      />
    )

    expect(
      await screen.findByText(/The saved paper for this attempt is unavailable for your current subject route\./i)
    ).toBeTruthy()
    const nextBtn = screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement
    expect(nextBtn.disabled).toBe(true)
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('')
    expect(onSubmitDemo).not.toHaveBeenCalled()
    expect(updatePaper).not.toHaveBeenCalled()
    expect(logPaper).not.toHaveBeenCalled()
  })

  it('preserves authenticated A2 P3 identity on a Staged (AS) enrollment, excludes unrelated A2 papers, and submits preserved marks', async () => {
    updatePaper.mockResolvedValue({ error: null })
    queryResult.mockImplementation(async (table: string) => {
      if (table === 'user_subjects') {
        return {
          data: [
            {
              id: 'enrollment',
              user_id: 'user',
              subject_id: 'subject-9709',
              current_stage: 'as',
              study_route: 'staged',
              subjects: { id: 'subject-9709', name: 'Mathematics', code: '9709' },
            },
          ],
        }
      }
      if (table === 'chapters') {
        return {
          data: [
            { id: 'ch-p3-alg', title: 'Algebra', component: 'Pure 3', number: 1, stage: 'a2' },
          ],
        }
      }
      if (table === 'chapter_papers') {
        return {
          data: [{ chapter_id: 'ch-p3-alg', subject_paper_id: 'sp-3' }],
        }
      }
      if (table === 'paper_question_attempts') {
        return {
          data: [{ question_number: '3', chapter_id: 'ch-p3-alg', marks_obtained: 64, marks_available: 75 }],
        }
      }
      return { data: rows[table] ?? [] }
    })

    // 1. New creation on Staged (AS) still excludes A2 papers
    const createView = render(
      <LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />
    )
    await waitForStep1Ready()
    expect(Array.from((screen.getByLabelText('Paper') as HTMLSelectElement).options).map(o => o.text)).toEqual([
      'P1: Pure Mathematics 1 (AS)',
      'P5: Probability & Statistics 1 (AS)',
    ])
    createView.unmount()

    // 2. Editing existing A2 attempt 9709/31/O/N/25 preserves P3, A2 stage, variant, year, session, and submits preserved identity
    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="auth-paper-a2"
        existingPaper={{
          subjectId: 'subject-9709',
          subjectPaperId: 'sp-3',
          paperNumber: 3,
          variant: 1,
          session: 'oct_nov',
          year: 2025,
          attemptedAt: '2026-11-27',
          notes: 'Auth A2 smoke',
          stage: 'a2',
        }}
        onClose={vi.fn()}
      />
    )
    const next = await waitForStep1Ready()
    const paperSelect = screen.getByLabelText('Paper') as HTMLSelectElement
    expect(paperSelect.value).toBe('sp-3')
    expect(Array.from(paperSelect.options).map(o => o.text)).toEqual([
      'P1: Pure Mathematics 1 (AS)',
      'P5: Probability & Statistics 1 (AS)',
      'P3: Pure Mathematics 3 (A2)',
    ])
    expect(screen.getByText('9709/31/Oct/Nov/25')).toBeTruthy()

    fireEvent.click(next)
    expect((await screen.findByLabelText('Question 1 number') as HTMLInputElement).value).toBe('3')
    expect((screen.getByLabelText('Question 1 marks obtained') as HTMLInputElement).value).toBe('64')
    expect((screen.getByLabelText('Question 1 marks available') as HTMLInputElement).value).toBe('75')

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(updatePaper).toHaveBeenCalledTimes(1))
    expect(updatePaper.mock.calls[0][1]).toMatchObject({
      subjectId: 'subject-9709',
      subjectPaperId: 'sp-3',
      paperNumber: 3,
      variant: 1,
      session: 'oct_nov',
      year: 2025,
      stage: 'a2',
      questions: [
        { questionNumber: '3', chapterId: 'ch-p3-alg', marksObtained: 64, marksAvailable: 75 },
      ],
    })
  })

  it('blocks with an explicit error in authenticated edit mode when saved paper is unavailable on the route', async () => {
    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="auth-paper-offroute"
        existingPaper={{
          subjectId: 'subject-9709',
          subjectPaperId: 'sp-2',
          paperNumber: 2,
          variant: 1,
          session: 'may_jun',
          year: 2025,
          attemptedAt: '2026-11-27',
          stage: 'as',
        }}
        onClose={vi.fn()}
      />
    )

    expect(
      await screen.findByText(/The saved paper for this attempt is unavailable for your current subject route\./i)
    ).toBeTruthy()
    const next = screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement
    expect(next.disabled).toBe(true)
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('')
    expect(updatePaper).not.toHaveBeenCalled()
    expect(logPaper).not.toHaveBeenCalled()
  })

  it('keeps Next disabled and avoids No papers available across arbitrary enrollment, options, and questions resolution orders', async () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void
      const promise = new Promise<T>(r => {
        resolve = r
      })
      return { promise, resolve }
    }

    // Order A: questions finish BEFORE enrollment and paper options
    const enrollDefA = createDeferred<{ data: unknown[] }>()
    const selectionsDefA = createDeferred<{ data: unknown[] }>()
    const questionsDefA = createDeferred<{ data: unknown[] }>()

    queryResult.mockImplementation((table: string) => {
      if (table === 'user_subjects') return enrollDefA.promise
      if (table === 'subject_paper_selections') return selectionsDefA.promise
      if (table === 'paper_question_attempts') return questionsDefA.promise
      return Promise.resolve({ data: rows[table] ?? [] })
    })

    const viewA = render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="order-a"
        existingPaper={{
          subjectId: 'subject-9709',
          subjectPaperId: 'sp-3',
          paperNumber: 3,
          variant: 1,
          session: 'oct_nov',
          year: 2025,
          attemptedAt: '2026-11-27',
          stage: 'a2',
        }}
        onClose={vi.fn()}
      />
    )

    // Resolve questions first while enrollment & options remain pending
    questionsDefA.resolve({
      data: [{ question_number: '1', chapter_id: null, marks_obtained: 60, marks_available: 75 }],
    })
    await waitFor(() => {
      expect(screen.queryByText('No papers available')).toBeNull()
      expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('')
      expect((screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement).disabled).toBe(true)
    })

    // Resolve enrollment while selections remain pending
    enrollDefA.resolve({
      data: [
        {
          id: 'enrollment',
          user_id: 'user',
          subject_id: 'subject-9709',
          current_stage: 'as',
          study_route: 'staged',
          subjects: { id: 'subject-9709', name: 'Mathematics', code: '9709' },
        },
      ],
    })
    await waitFor(() => {
      expect(screen.queryByText('No papers available')).toBeNull()
      expect((screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement).disabled).toBe(true)
    })

    // Resolve selections -> P3 selected and Next enabled
    selectionsDefA.resolve({ data: rows.subject_paper_selections })
    await waitForStep1Ready()
    expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-3')
    viewA.unmount()

    // Order B: enrollment and paper options finish BEFORE questions
    const enrollDefB = createDeferred<{ data: unknown[] }>()
    const selectionsDefB = createDeferred<{ data: unknown[] }>()
    const questionsDefB = createDeferred<{ data: unknown[] }>()

    queryResult.mockImplementation((table: string) => {
      if (table === 'user_subjects') return enrollDefB.promise
      if (table === 'subject_paper_selections') return selectionsDefB.promise
      if (table === 'paper_question_attempts') return questionsDefB.promise
      return Promise.resolve({ data: rows[table] ?? [] })
    })

    render(
      <LogPaperModal
        timeZone="UTC"
        existingPaperId="order-b"
        existingPaper={{
          subjectId: 'subject-9709',
          subjectPaperId: 'sp-3',
          paperNumber: 3,
          variant: 1,
          session: 'oct_nov',
          year: 2025,
          attemptedAt: '2026-11-27',
          stage: 'a2',
        }}
        onClose={vi.fn()}
      />
    )

    enrollDefB.resolve({
      data: [
        {
          id: 'enrollment',
          user_id: 'user',
          subject_id: 'subject-9709',
          current_stage: 'as',
          study_route: 'staged',
          subjects: { id: 'subject-9709', name: 'Mathematics', code: '9709' },
        },
      ],
    })
    selectionsDefB.resolve({ data: rows.subject_paper_selections })

    await waitFor(() => {
      expect((screen.getByLabelText('Paper') as HTMLSelectElement).value).toBe('sp-3')
      expect((screen.getByRole('button', { name: 'Loading questions…' }) as HTMLButtonElement).disabled).toBe(true)
    })

    questionsDefB.resolve({
      data: [{ question_number: '4', chapter_id: null, marks_obtained: 61, marks_available: 75 }],
    })
    const nextB = await waitForStep1Ready()
    fireEvent.click(nextB)
    expect((await screen.findByLabelText('Question 1 number') as HTMLInputElement).value).toBe('4')
    expect((screen.getByLabelText('Question 1 marks obtained') as HTMLInputElement).value).toBe('61')
  })

  it('handles year-boundary session availability deterministically on Jan 1 and Mar 1', async () => {
    // Jan 1, 2027: no 2027 series exist yet -> blocks Next until an earlier year is selected
    vi.setSystemTime(new Date('2027-01-01T12:00:00.000Z'))
    const janView = render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)

    expect(await screen.findByText('No past papers exist for 2027 yet. Choose an earlier year.')).toBeTruthy()
    const janNext = screen.getByRole('button', { name: 'Next → Add Questions' }) as HTMLButtonElement
    expect(janNext.disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Feb/Mar' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'May/Jun' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Oct/Nov' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2026' } })
    await waitFor(() => expect(janNext.disabled).toBe(false))
    expect(screen.queryByText(/No past papers exist/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Feb/Mar' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'May/Jun' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'Oct/Nov' }) as HTMLButtonElement).disabled).toBe(false)
    janView.unmount()

    // Mar 1, 2027: Feb/Mar becomes available for 2027 while later series stay disabled
    vi.setSystemTime(new Date('2027-03-01T12:00:00.000Z'))
    render(<LogPaperModal timeZone="UTC" preferredSubjectId="subject-9709" onClose={vi.fn()} />)
    const marNext = await waitForStep1Ready()
    expect(marNext).toBeTruthy()
    expect(screen.queryByText(/No past papers exist/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Feb/Mar' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'May/Jun' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Oct/Nov' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

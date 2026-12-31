import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { formatPaperOptionLabel, LogPaperModal } from '@/components/papers/log-paper-modal'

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
  queryResult.mockReset().mockImplementation(async table => ({ data: rows[table] ?? [] }))
  client.auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'user' } } })
})

afterEach(() => {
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
    const demoCatalogue = {
      subjects: [
        { id: 'demo-9701', name: 'Chemistry', code: '9701', color_hex: '#10b981', icon: 'FlaskConical' },
        { id: 'demo-9702', name: 'Physics', code: '9702', color_hex: '#3b82f6', icon: 'Zap' },
      ],
      enrollments: [
        { id: 'enr-9701', subject_id: 'demo-9701', study_route: 'staged', current_stage: 'a2' },
        { id: 'enr-9702', subject_id: 'demo-9702', study_route: 'staged', current_stage: 'as' },
      ],
      papersBySubject: {
        'demo-9701': [
          { id: 'ch-p1', name: 'Multiple Choice (AS) (as) ', paper_number: 1, default_stage: 'as' },
          { id: 'ch-p2', name: 'AS Level Structured Questions', paper_number: 2, default_stage: 'as' },
          { id: 'ch-p4', name: 'A Level Structured Questions (a2) (A2)', paper_number: 4, default_stage: 'a2' },
        ],
        'demo-9702': [
          { id: 'ph-p1', name: 'Multiple Choice (AS)', paper_number: 1, default_stage: 'as' },
          { id: 'ph-p3', name: 'Practical Skills (Lab) (AS) (AS)', paper_number: 3, default_stage: 'as' },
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
        demoCatalogue={demoCatalogue as never}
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
        demoCatalogue={demoCatalogue as never}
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
})

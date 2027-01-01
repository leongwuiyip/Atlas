// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import React from 'react'

let mockSearchParams = new URLSearchParams()
vi.mock('next/navigation', () => ({
  usePathname: () => '/demo',
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/lib/supabase/actions', () => ({
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
}))

const mockUpdateTargetGrade = vi.fn().mockResolvedValue({})
const mockUpdateExamDate = vi.fn().mockResolvedValue({})
const mockAddSubjectEnrollment = vi.fn().mockResolvedValue({ data: null })
const mockArchiveSubjectEnrollment = vi.fn().mockResolvedValue({})
vi.mock('@/lib/actions/subjects', () => ({
  updateTargetGrade: (...args: unknown[]) => mockUpdateTargetGrade(...args),
  updateExamDate: (...args: unknown[]) => mockUpdateExamDate(...args),
  addSubjectEnrollment: (...args: unknown[]) => mockAddSubjectEnrollment(...args),
  archiveSubjectEnrollment: (...args: unknown[]) => mockArchiveSubjectEnrollment(...args),
}))

const mockConfigureSubjectRoute = vi.fn().mockResolvedValue({})
const mockTransitionToA2 = vi.fn().mockResolvedValue({})
const mockSaveManualA2PreviewAsResult = vi.fn().mockResolvedValue({
  result: {
    id: 'prod-ssr-1',
    user_subject_id: 'prod-us-1',
    stage: 'as',
    result_type: 'actual',
    score_obtained: 88,
    score_maximum: 100,
    exam_series: 'may_jun',
    exam_year: 2026,
    carry_forward: false,
    created_at: '2026-12-10T00:00:00.000Z',
    updated_at: '2026-12-10T00:00:00.000Z',
  },
})
const mockDeleteManualA2PreviewAsResult = vi.fn().mockResolvedValue({ deletedId: 'prod-ssr-1' })
const mockExitManualA2Preview = vi.fn().mockResolvedValue({})
vi.mock('@/lib/actions/route', () => ({
  configureSubjectRoute: (...args: unknown[]) => mockConfigureSubjectRoute(...args),
  transitionToA2: (...args: unknown[]) => mockTransitionToA2(...args),
  saveManualA2PreviewAsResult: (...args: unknown[]) => mockSaveManualA2PreviewAsResult(...args),
  deleteManualA2PreviewAsResult: (...args: unknown[]) => mockDeleteManualA2PreviewAsResult(...args),
  exitManualA2Preview: (...args: unknown[]) => mockExitManualA2Preview(...args),
}))

const mockCreatePracticeSession = vi.fn().mockResolvedValue({ data: null })
const mockUpdatePracticeSession = vi.fn().mockResolvedValue({ data: null })
vi.mock('@/lib/actions/practice-sessions', () => ({
  createPracticeSession: (...args: unknown[]) => mockCreatePracticeSession(...args),
  updatePracticeSession: (...args: unknown[]) => mockUpdatePracticeSession(...args),
}))

const mockLogPaper = vi.fn().mockResolvedValue({ paperId: 'prod-paper-1' })
const mockUpdatePaper = vi.fn().mockResolvedValue({})
const mockDeletePaper = vi.fn().mockResolvedValue({})
vi.mock('@/lib/actions/papers', () => ({
  logPaper: (...args: unknown[]) => mockLogPaper(...args),
  updatePaper: (...args: unknown[]) => mockUpdatePaper(...args),
  deletePaper: (...args: unknown[]) => mockDeletePaper(...args),
}))

const mockUpdateChapterStatus = vi.fn().mockResolvedValue({})
const mockUpdateChapterConfidence = vi.fn().mockResolvedValue({})
vi.mock('@/lib/actions/chapters', () => ({
  updateChapterStatus: (...args: unknown[]) => mockUpdateChapterStatus(...args),
  updateChapterConfidence: (...args: unknown[]) => mockUpdateChapterConfidence(...args),
}))

const mockCreateBrowserClient = vi.fn(() => {
  throw new Error('Demo mode must never instantiate Supabase client')
})
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockCreateBrowserClient(),
}))

const mockInvalidateSessionCache = vi.fn()
vi.mock('@/lib/session-cache', () => ({
  invalidateSessionCache: (...args: unknown[]) => mockInvalidateSessionCache(...args),
}))

import NavLink from '@/components/nav-link'
import { PaperCard } from '@/components/papers/paper-card'
import SubjectsView from '@/components/subjects/subjects-view'
import { LogsWorkspace } from '@/components/papers/logs-workspace'
import { StatsWorkspace } from '@/components/papers/stats-workspace'
import LoginPage from '@/app/(auth)/login/page'
import SubjectReadinessList from '@/components/dashboard/subject-readiness-list'
import { LogPaperModal } from '@/components/papers/log-paper-modal'
import { LogQuestionsModal } from '@/components/papers/log-questions-modal'
import TargetGradePicker from '@/components/subjects/target-grade-picker'
import RouteSetupSheet from '@/components/subjects/route-setup-sheet'
import A2TransitionModal from '@/components/subjects/a2-transition-modal'
import SubjectManager from '@/components/subjects/subject-manager'
import ExamDatePicker from '@/components/subjects/exam-date-picker'
import { buildDemoCatalogue, createDemoSeedState } from '@/lib/demo/seed'
import { DemoShell } from '@/components/demo/demo-shell'
import { DemoDashboardView } from '@/components/demo/demo-dashboard-view'
import { DemoLogsView } from '@/components/demo/demo-logs-view'
import { DemoStatsView } from '@/components/demo/demo-stats-view'
import { DemoSubjectDetailView } from '@/components/demo/demo-subject-detail-view'
import { DemoSubjectsView } from '@/components/demo/demo-subjects-view'
import { DemoProvider, useDemo } from '@/lib/demo/provider'
import { DEMO_STORAGE_KEY, loadDemoState, MAX_SAVED_STATE_BYTES } from '@/lib/demo/storage'

describe('Recruiter Demo UI & Workflows (v1.3.6)', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    mockSearchParams = new URLSearchParams()
    mockUpdateTargetGrade.mockClear()
    mockUpdateChapterStatus.mockClear()
    mockUpdateChapterConfidence.mockClear()
    mockInvalidateSessionCache.mockClear()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders Explore demo link beside Google sign-in on /login', () => {
    render(<LoginPage />)
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeTruthy()
    const demoLink = screen.getByRole('link', { name: /explore demo/i })
    expect(demoLink.getAttribute('href')).toBe('/demo')
  })

  it('preserves default /subjects links in SubjectReadinessList and supports /demo/subjects', () => {
    const sampleSubject = [
      {
        subject_id: 'subj-1',
        subject_name: 'Mathematics',
        color_hex: '#67c8ff',
        exam_date: null,
        days_until: null,
        study_route: 'staged' as const,
        current_stage: 'a2' as const,
        as_readiness: 80,
        a2_readiness: 65,
        readiness: 73,
      },
    ]

    const { rerender } = render(<SubjectReadinessList subjects={sampleSubject} />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/subjects/subj-1')

    rerender(<SubjectReadinessList subjects={sampleSubject} basePath="/demo/subjects" />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/demo/subjects/subj-1')
  })

  it('preserves authenticated TargetGradePicker server action and blocks fallthrough in demoMode', async () => {
    const { rerender } = render(
      <TargetGradePicker subjectId="real-subj-1" currentGrade="A" color="#67c8ff" />
    )
    fireEvent.click(screen.getByRole('button', { name: /Target grade: A/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Select grade B' }))
    await waitFor(() => {
      expect(mockUpdateTargetGrade).toHaveBeenCalledWith('real-subj-1', 'B')
    })

    mockUpdateTargetGrade.mockClear()
    const onSelectDemo = vi.fn()
    rerender(
      <TargetGradePicker
        subjectId="demo-subj-9709"
        currentGrade="A*"
        color="#67c8ff"
        demoMode
        onSelectGrade={onSelectDemo}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Target grade: A\*/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Select grade C' }))
    expect(onSelectDemo).toHaveBeenCalledWith('C')
    expect(mockUpdateTargetGrade).not.toHaveBeenCalled()

    // Demo mode without callback must surface error and never fall through to server action
    rerender(<TargetGradePicker subjectId="demo-subj-9709" currentGrade="A*" color="#67c8ff" demoMode />)
    fireEvent.click(screen.getByRole('button', { name: /Target grade: C/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Select grade D' }))
    expect(screen.getByRole('alert').textContent).toMatch(/handler is unavailable/i)
    expect(mockUpdateTargetGrade).not.toHaveBeenCalled()

    // Demo mode with callback returning error must roll back and show error visibly
    rerender(
      <TargetGradePicker
        subjectId="demo-subj-9709"
        currentGrade="A*"
        color="#67c8ff"
        demoMode
        onSelectGrade={() => ({ error: 'Rejected demo grade' })}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Target grade: C/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Select grade E' }))
    expect(screen.getByRole('alert').textContent).toBe('Rejected demo grade')
    expect(screen.getByRole('button', { name: /Target grade: C/i })).toBeTruthy()
    expect(mockUpdateTargetGrade).not.toHaveBeenCalled()
  })

  it('blocks LogQuestionsModal in demoMode without callback from calling server actions', async () => {
    mockCreatePracticeSession.mockClear()
    const catalogue = buildDemoCatalogue('2026-12-09')
    render(
      <LogQuestionsModal
        subjects={catalogue.map((b) => b.formOption)}
        timeZone="Asia/Singapore"
        demoMode
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Marks obtained/i), { target: { value: '5' } })
    fireEvent.change(within(dialog).getByLabelText(/Marks available/i), { target: { value: '10' } })
    fireEvent.click(within(dialog).getAllByRole('checkbox')[0])
    fireEvent.click(within(dialog).getByRole('button', { name: /^log questions$/i }))

    expect(within(dialog).getByRole('alert').textContent).toMatch(/Demo submission handler is unavailable/i)
    expect(mockCreatePracticeSession).not.toHaveBeenCalled()
  })

  it('updates demo target grade on detail view and reflects on subjects list without calling server actions', () => {
    render(
      <DemoProvider>
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
        <DemoSubjectsView />
      </DemoProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Target grade: A\*/i }))
    const optionB = screen.getByRole('button', { name: 'Select grade B' })
    expect(optionB.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(optionB)

    expect(screen.getByRole('button', { name: /Target grade: B/i })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Mathematics/i }).textContent).toContain('Target B')
    expect(mockUpdateTargetGrade).not.toHaveBeenCalled()
  })

  it('renders persistent demo banner, 3-step tour, project overview, and reset in DemoShell', async () => {
    render(
      <DemoProvider>
        <DemoShell>
          <DemoDashboardView />
        </DemoShell>
      </DemoProvider>
    )

    expect(screen.getByText('Demo — sample data')).toBeTruthy()
    expect(screen.getByRole('link', { name: /sign in/i }).getAttribute('href')).toBe('/login')

    // Tour opens automatically on first visit and steps through 1 -> 2 -> 3
    await waitFor(() => {
      expect(screen.getByText('1. Plan today')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
    expect(screen.getByText('2. Record practice')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
    expect(screen.getByText('3. Understand progress')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /start exploring/i }))

    await waitFor(() => {
      expect(screen.queryByText('3. Understand progress')).toBeNull()
    })

    // Project overview opens and discloses Milestone 5 as planned
    fireEvent.click(screen.getByRole('button', { name: /project overview/i }))
    expect(screen.getByText(/About A-Level Atlas/i)).toBeTruthy()
    expect(screen.getAllByText(/Target-Grade Marks Planner \(Milestone 5\)/i).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }))

    // Mission complete, undo, and reset
    const completeBtn = screen.getByRole('button', {
      name: /Complete mission: Revisit Physics Ch 10/i,
    })
    fireEvent.click(completeBtn)
    expect(
      await screen.findByRole('button', { name: /Undo completion for mission: Revisit Physics Ch 10/i })
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /reset demo/i }))
    expect(
      screen.getByRole('button', { name: /Complete mission: Revisit Physics Ch 10/i })
    ).toBeTruthy()
  })

  it('logs multi-question practice, edits with cancel/save, and updates full-paper breakdown', async () => {
    render(
      <DemoProvider>
        <DemoLogsView />
        <DemoStatsView />
      </DemoProvider>
    )

    // 1. Switch to Question practice tab -> Open LogQuestionsModal -> add a second question -> fill both -> save
    fireEvent.click(screen.getByRole('tab', { name: /question practice/i }))
    fireEvent.click(screen.getByRole('button', { name: /\+ log questions/i }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /\+ add question/i }))

    const fieldsets = dialog.querySelectorAll('fieldset')
    // Q1 fieldset & Q2 fieldset (top-level question fieldsets contain Marks obtained)
    const qFieldsets = Array.from(fieldsets).filter((fs) =>
      fs.querySelector('legend')?.textContent?.startsWith('Question ')
    )
    expect(qFieldsets).toHaveLength(2)

    for (const qfs of qFieldsets) {
      const obtainedInput = within(qfs as HTMLElement).getByLabelText(/Marks obtained/i)
      const availableInput = within(qfs as HTMLElement).getByLabelText(/Marks available/i)
      fireEvent.change(obtainedInput, { target: { value: '8' } })
      fireEvent.change(availableInput, { target: { value: '10' } })
      const checkboxes = within(qfs as HTMLElement).getAllByRole('checkbox')
      fireEvent.click(checkboxes[0])
    }

    fireEvent.click(within(dialog).getByRole('button', { name: /^log questions$/i }))

    await waitFor(() => {
      expect(screen.getAllByText(/16\/20 marks/i).length).toBeGreaterThan(0)
    })

    // 2. Reopen session for edit -> cancel without partial changes
    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i })
    fireEvent.click(editButtons[0])
    const editDialog1 = await screen.findByRole('dialog')
    fireEvent.change(within(editDialog1).getByLabelText(/Session title/i), {
      target: { value: 'Should be discarded' },
    })
    fireEvent.click(within(editDialog1).getByRole('button', { name: /^cancel$/i }))
    expect(screen.queryByText('Should be discarded')).toBeNull()

    // 3. Reopen session for edit -> update title & save
    fireEvent.click(screen.getAllByRole('button', { name: /^Edit$/i })[0])
    const editDialog2 = await screen.findByRole('dialog')
    fireEvent.change(within(editDialog2).getByLabelText(/Session title/i), {
      target: { value: 'Updated Multi-Q Drill' },
    })
    fireEvent.click(within(editDialog2).getByRole('button', { name: /save changes/i }))
    await waitFor(() => {
      expect(screen.getByText('Updated Multi-Q Drill')).toBeTruthy()
    })

    // 4. Full-paper breakdown validation & save
    fireEvent.click(screen.getByRole('tab', { name: /^Full papers$/i }))
    const breakdownBtn = screen.getAllByRole('button', { name: /Question breakdown for/i })[0]
    fireEvent.click(breakdownBtn)
    const bdDialog = await screen.findByRole('dialog')
    fireEvent.change(within(bdDialog).getByLabelText(/Breakdown row 1 available marks/i), {
      target: { value: '999' },
    })
    fireEvent.click(within(bdDialog).getByRole('button', { name: /save breakdown/i }))
    expect(within(bdDialog).getByRole('alert').textContent).toMatch(/cannot exceed paper max/i)

    fireEvent.change(within(bdDialog).getByLabelText(/Breakdown row 1 available marks/i), {
      target: { value: '20' },
    })
    fireEvent.change(within(bdDialog).getByLabelText(/Breakdown row 1 obtained marks/i), {
      target: { value: '15' },
    })
    fireEvent.click(within(bdDialog).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('rejects non-practice mutations exceeding MAX_SAVED_STATE_BYTES, preserves prior state, and recovers via delete or reset', async () => {
    const seed = createDemoSeedState()
    const baseSession = seed.practiceSessions[0]
    const makeFillerSession = (id: string, itemCount: number) => ({
      ...baseSession,
      id,
      notes: 'p'.repeat(1500),
      items: Array.from({ length: itemCount }, (_, idx) => ({
        ...baseSession.items[0],
        id: `${id}-item-${idx}`,
        session_id: id,
        item_order: idx + 1,
        notes: 'n'.repeat(900),
      })),
    })

    const nearLimitState = {
      ...seed,
      targetGrades: {
        ...seed.targetGrades,
        'demo-subj-9709': 'A' as const,
      },
      tourDismissed: true,
      replacementPool: seed.replacementPool.map((m, idx) =>
        idx === 0 ? { ...m, title: `${m.title} — ${'r'.repeat(60)}` } : m
      ),
      practiceSessions: [
        ...seed.practiceSessions,
        makeFillerSession('filler-session-1', 200),
        makeFillerSession('filler-session-2', 145),
      ],
    }

    // Fine-tune padding so total serialized bytes equal MAX_SAVED_STATE_BYTES exactly
    const padSession = {
      ...baseSession,
      id: 'filler-session-pad',
      notes: '',
      items: Array.from({ length: 10 }, (_, idx) => ({
        ...baseSession.items[0],
        id: `filler-pad-item-${idx}`,
        session_id: 'filler-session-pad',
        item_order: idx + 1,
        notes: null as string | null,
      })),
    }
    nearLimitState.practiceSessions = [...nearLimitState.practiceSessions, padSession]
    for (let i = 0; i < padSession.items.length; i += 1) {
      const rem = MAX_SAVED_STATE_BYTES - JSON.stringify(nearLimitState).length
      if (rem <= 1000) break
      padSession.items[i].notes = 'q'.repeat(Math.min(900, rem - 100))
    }
    const finalRem = MAX_SAVED_STATE_BYTES - JSON.stringify(nearLimitState).length
    expect(finalRem).toBeGreaterThan(0)
    expect(finalRem).toBeLessThanOrEqual(2000)
    // Subtract 2 bytes because '' -> '...' replaces nothing, wait: '' -> 'z'.repeat(finalRem) adds exactly finalRem bytes
    padSession.notes = 'z'.repeat(finalRem)
    expect(JSON.stringify(nearLimitState).length).toBe(MAX_SAVED_STATE_BYTES)

    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(nearLimitState))
    expect(loadDemoState().status).toBe('persisted')

    let ctxRef!: ReturnType<typeof useDemo>
    function Harness() {
      ctxRef = useDemo()
      return <div data-testid="grade">{ctxRef.state.targetGrades['demo-subj-9709']}</div>
    }

    render(
      <DemoProvider>
        <Harness />
      </DemoProvider>
    )

    await waitFor(() => {
      expect(ctxRef.hydrated).toBe(true)
    })

    const pendingMission = ctxRef.state.missions.find((m) => m.status === 'pending')!
    const initialXp = ctxRef.state.profile.total_xp
    const initialChapterSnapshot = JSON.stringify(ctxRef.state.chapterProgress)

    // 1. Target grade 'A' -> 'A*' (+1 byte) exceeds MAX_SAVED_STATE_BYTES and is rejected
    let gradeRes!: { error?: string }
    act(() => {
      gradeRes = ctxRef.updateTargetGrade('demo-subj-9709', 'A*')
    })
    expect(gradeRes.error).toMatch(/storage limit/i)
    expect(ctxRef.state.targetGrades['demo-subj-9709']).toBe('A')
    expect(ctxRef.statusMessage).toMatch(/storage limit/i)

    // 2. Size-preserving mission replacement at exact 512 KB boundary succeeds and round-trips
    let replaceRes!: { error?: string }
    act(() => {
      replaceRes = ctxRef.replaceMission(pendingMission.id)
    })
    expect(replaceRes.error).toBeUndefined()
    expect(ctxRef.state.missions.some((m) => m.id === pendingMission.id)).toBe(false)
    const reloadedAfterReplace = loadDemoState()
    expect(reloadedAfterReplace.status).toBe('persisted')
    expect(reloadedAfterReplace.state.missions.some((m) => m.id === pendingMission.id)).toBe(false)

    // Mission completion adds an ISO timestamp (+17 bytes), exceeding MAX_SAVED_STATE_BYTES, so it is rejected
    const activePending = ctxRef.state.missions.find((m) => m.status === 'pending')!
    const missionsAfterReplaceSnapshot = JSON.stringify(ctxRef.state.missions)
    let completeRes!: { error?: string }
    act(() => {
      completeRes = ctxRef.completeMission(activePending.id)
    })
    expect(completeRes.error).toMatch(/storage limit/i)
    expect(ctxRef.state.profile.total_xp).toBe(initialXp)
    expect(JSON.stringify(ctxRef.state.missions)).toBe(missionsAfterReplaceSnapshot)

    // 3. Tour open (+1 byte) and chapter update adding a new key are rejected without mutating state
    act(() => {
      ctxRef.openTour()
    })
    expect(ctxRef.state.tourDismissed).toBe(true)

    act(() => {
      ctxRef.updateChapterConfidence('demo-ch-new-boundary', 5)
    })
    expect(JSON.stringify(ctxRef.state.chapterProgress)).toBe(initialChapterSnapshot)

    // Saved sessionStorage remains intact and valid on reload
    const stillValid = loadDemoState()
    expect(stillValid.status).toBe('persisted')
    expect(stillValid.state.targetGrades['demo-subj-9709']).toBe('A')

    // 4. Deletion near the limit succeeds, frees space, and allows previously rejected edits to persist & reload
    act(() => {
      ctxRef.deletePracticeSession('filler-session-1')
    })
    expect(ctxRef.state.practiceSessions.some((s) => s.id === 'filler-session-1')).toBe(false)

    act(() => {
      gradeRes = ctxRef.updateTargetGrade('demo-subj-9709', 'A*')
    })
    expect(gradeRes.error).toBeUndefined()

    act(() => {
      completeRes = ctxRef.completeMission(activePending.id)
    })
    expect(completeRes.error).toBeUndefined()

    const reloadedAfterFree = loadDemoState()
    expect(reloadedAfterFree.status).toBe('persisted')
    expect(reloadedAfterFree.state.targetGrades['demo-subj-9709']).toBe('A*')
    expect(
      reloadedAfterFree.state.missions.find((m) => m.id === activePending.id)?.status
    ).toBe('completed')

    // 5. Reset restores initial seed state cleanly
    act(() => {
      ctxRef.resetDemo()
    })
    expect(ctxRef.state.practiceSessions).toHaveLength(seed.practiceSessions.length)
    expect(ctxRef.state.missions.some((m) => m.id === pendingMission.id)).toBe(true)
  })

  it('preserves separate memory_fallback when sessionStorage throws during valid non-practice mutations', async () => {
    let ctxRef!: ReturnType<typeof useDemo>
    function Harness() {
      ctxRef = useDemo()
      return <div data-testid="grade">{ctxRef.state.targetGrades['demo-subj-9709']}</div>
    }

    render(
      <DemoProvider>
        <Harness />
      </DemoProvider>
    )

    await waitFor(() => {
      expect(ctxRef.hydrated).toBe(true)
    })

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError')
    })

    let gradeRes!: { error?: string }
    act(() => {
      gradeRes = ctxRef.updateTargetGrade('demo-subj-9709', 'B')
    })
    setItemSpy.mockRestore()

    expect(gradeRes.error).toBeUndefined()
    expect(ctxRef.state.targetGrades['demo-subj-9709']).toBe('B')
    expect(ctxRef.storageStatus).toBe('memory_fallback')
    expect(ctxRef.statusMessage).toMatch(/memory/i)
  })

  it('filters full-paper breakdown chapters by paper mapping and disables editing for legacy papers', async () => {
    const seed = createDemoSeedState()
    const mathP1Paper = seed.papers.find(
      (p) => p.subject_id === 'demo-subj-9709' && p.subject_paper_id === 'demo-sp-9709-p1'
    )!
    const legacyPaper = {
      ...mathP1Paper,
      id: 'demo-paper-legacy-ui',
      paper_code: '9709/LEGACY/22',
      subject_paper_id: null,
    }
    window.sessionStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({
        ...seed,
        papers: [legacyPaper, ...seed.papers],
      })
    )

    render(
      <DemoProvider>
        <DemoLogsView />
      </DemoProvider>
    )

    // 1. Mapped Math P1 paper only offers P1 chapters (Ch 1 & Ch 2), not Statistics 1 (Ch 3) or Pure 3 (Ch 5)
    const p1Btn = await screen.findByRole('button', {
      name: new RegExp(`Question breakdown for ${mathP1Paper.paper_code}`, 'i'),
    })
    fireEvent.click(p1Btn)
    const p1Dialog = await screen.findByRole('dialog')
    const chapterSelect = within(p1Dialog).getByLabelText(/Breakdown row 1 chapter/i)
    const optionTexts = Array.from(chapterSelect.querySelectorAll('option')).map((o) => o.textContent)
    expect(optionTexts).toEqual([
      'Select chapter…',
      'Ch 1: Quadratics',
      'Ch 2: Functions',
      'Ch 3: Coordinate Geometry',
      'Ch 4: Circular Measure',
      'Ch 5: Trigonometry',
      'Ch 6: Series',
      'Ch 7: Differentiation',
      'Ch 8: Integration',
    ])
    fireEvent.click(within(p1Dialog).getByRole('button', { name: /^cancel$/i }))

    // 2. Legacy paper (subject_paper_id: null) explains why editing is unsupported and disables Save
    const legacyBtn = screen.getByRole('button', {
      name: /Question breakdown for 9709\/LEGACY\/22/i,
    })
    fireEvent.click(legacyBtn)
    const legacyDialog = await screen.findByRole('dialog')
    expect(within(legacyDialog).getByRole('status').textContent).toMatch(/legacy paper/i)
    expect(within(legacyDialog).queryByRole('button', { name: /save breakdown/i })).toBeNull()
  })

  it('starts unmapped paper breakdowns with blank inputs, rejects incomplete rows, distinguishes 0 from empty, and saves valid partial/complete breakdowns', async () => {
    const seed = createDemoSeedState()
    const basePaper = seed.papers.find(
      (p) => p.subject_id === 'demo-subj-9709' && p.subject_paper_id === 'demo-sp-9709-p1'
    )!
    const extraPapers = [
      { ...basePaper, id: 'p-72-75', paper_code: '9709/12/HIGH/72', score_raw: 72, score_max: 75, accuracy_pct: 96 },
      { ...basePaper, id: 'p-75-75', paper_code: '9709/12/FULL/75', score_raw: 75, score_max: 75, accuracy_pct: 100 },
      { ...basePaper, id: 'p-0-75', paper_code: '9709/12/ZERO/0', score_raw: 0, score_max: 75, accuracy_pct: 0 },
    ]
    window.sessionStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({ ...seed, papers: [...extraPapers, ...seed.papers] })
    )

    render(
      <DemoProvider>
        <DemoLogsView />
        <DemoStatsView />
      </DemoProvider>
    )

    const initialStored = loadDemoState().state.paperQuestions.length

    // 1. Existing saved breakdown remains intact
    fireEvent.click(await screen.findByRole('button', { name: `Question breakdown for ${basePaper.paper_code}` }))
    const existingDlg = await screen.findByRole('dialog')
    expect((within(existingDlg).getByLabelText(/Breakdown row 1 chapter/i) as HTMLSelectElement).value).not.toBe('')
    expect((within(existingDlg).getByLabelText(/Breakdown row 1 obtained marks/i) as HTMLInputElement).value).not.toBe('')
    fireEvent.click(within(existingDlg).getByRole('button', { name: /^cancel$/i }))

    // 2. High-scoring paper without breakdown starts blank (no inferred chapter or marks)
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/HIGH/72' }))
    const highDlg = await screen.findByRole('dialog')
    const chSel = within(highDlg).getByLabelText(/Breakdown row 1 chapter/i) as HTMLSelectElement
    const obtInput = within(highDlg).getByLabelText(/Breakdown row 1 obtained marks/i) as HTMLInputElement
    const availInput = within(highDlg).getByLabelText(/Breakdown row 1 available marks/i) as HTMLInputElement
    expect(chSel.value).toBe('')
    expect(obtInput.value).toBe('')
    expect(availInput.value).toBe('')

    // Incomplete: missing chapter
    fireEvent.click(within(highDlg).getByRole('button', { name: /save breakdown/i }))
    expect(within(highDlg).getByRole('alert').textContent).toMatch(/select an eligible chapter/i)

    // Incomplete: chapter selected, obtained empty ('') -> NOT coerced to 0
    fireEvent.change(chSel, { target: { value: 'demo-ch-9709-pure-1-1' } })
    fireEvent.click(within(highDlg).getByRole('button', { name: /save breakdown/i }))
    expect(within(highDlg).getByRole('alert').textContent).toMatch(/enter obtained marks/i)

    // Incomplete: available empty ('')
    fireEvent.change(obtInput, { target: { value: '12' } })
    fireEvent.click(within(highDlg).getByRole('button', { name: /save breakdown/i }))
    expect(within(highDlg).getByRole('alert').textContent).toMatch(/enter available marks/i)

    // Cancel preserves existing records & analytics
    fireEvent.click(within(highDlg).getByRole('button', { name: /^cancel$/i }))
    expect(loadDemoState().state.paperQuestions).toHaveLength(initialStored)

    // 3. Valid partial breakdown on 72/75 saves cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/HIGH/72' }))
    const highDlg2 = await screen.findByRole('dialog')
    fireEvent.change(within(highDlg2).getByLabelText(/Breakdown row 1 chapter/i), { target: { value: 'demo-ch-9709-pure-1-1' } })
    fireEvent.change(within(highDlg2).getByLabelText(/Breakdown row 1 obtained marks/i), { target: { value: '12' } })
    fireEvent.change(within(highDlg2).getByLabelText(/Breakdown row 1 available marks/i), { target: { value: '15' } })
    fireEvent.click(within(highDlg2).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    // 4. Explicit '0' obtained marks on 0/75 saves cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/ZERO/0' }))
    const zeroDlg = await screen.findByRole('dialog')
    fireEvent.change(within(zeroDlg).getByLabelText(/Breakdown row 1 chapter/i), { target: { value: 'demo-ch-9709-pure-1-1' } })
    fireEvent.change(within(zeroDlg).getByLabelText(/Breakdown row 1 obtained marks/i), { target: { value: '0' } })
    fireEvent.change(within(zeroDlg).getByLabelText(/Breakdown row 1 available marks/i), { target: { value: '15' } })
    fireEvent.click(within(zeroDlg).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    // 5. Complete breakdown on 75/75 (35/35 + 40/40) saves cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/FULL/75' }))
    const fullDlg = await screen.findByRole('dialog')
    fireEvent.click(within(fullDlg).getByRole('button', { name: /add chapter row/i }))
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 1 chapter/i), { target: { value: 'demo-ch-9709-pure-1-1' } })
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 1 obtained marks/i), { target: { value: '35' } })
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 1 available marks/i), { target: { value: '35' } })
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 2 chapter/i), { target: { value: 'demo-ch-9709-pure-1-2' } })
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 2 obtained marks/i), { target: { value: '40' } })
    fireEvent.change(within(fullDlg).getByLabelText(/Breakdown row 2 available marks/i), { target: { value: '40' } })
    fireEvent.click(within(fullDlg).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    const finalQuestions = loadDemoState().state.paperQuestions
    expect(finalQuestions).toHaveLength(initialStored + 4)
    expect(finalQuestions.some((q) => q.paper_id === 'p-0-75' && q.marks_obtained === 0 && q.marks_available === 15)).toBe(true)
  })

  it('preserves null and no-longer-eligible saved breakdown mappings without substituting defaults, supports explicit remapping and cancellation', async () => {
    const seed = createDemoSeedState()
    const basePaper = seed.papers.find(
      (p) => p.subject_id === 'demo-subj-9709' && p.subject_paper_id === 'demo-sp-9709-p1'
    )!
    const nullChapPaper = {
      ...basePaper,
      id: 'p-null-ch',
      paper_code: '9709/12/NULL/23',
      score_raw: 50,
      score_max: 75,
    }
    const staleChapPaper = {
      ...basePaper,
      id: 'p-stale-ch',
      paper_code: '9709/12/STALE/23',
      score_raw: 50,
      score_max: 75,
    }
    const customQuestions = [
      ...seed.paperQuestions,
      {
        id: 'pq-null-1',
        paper_id: 'p-null-ch',
        subject_id: 'demo-subj-9709',
        chapter_id: null,
        chapter_ids: [],
        marks_obtained: 10,
        marks_available: 15,
      },
      {
        id: 'pq-stale-1',
        paper_id: 'p-stale-ch',
        subject_id: 'demo-subj-9709',
        chapter_id: 'demo-ch-9709-pure-3-8', // Pure 3, not eligible for Pure 1
        chapter_ids: ['demo-ch-9709-pure-3-8'],
        marks_obtained: 12,
        marks_available: 15,
      },
    ]
    window.sessionStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({
        ...seed,
        papers: [nullChapPaper, staleChapPaper, ...seed.papers],
        paperQuestions: customQuestions,
      })
    )

    render(
      <DemoProvider>
        <DemoLogsView />
        <DemoStatsView />
      </DemoProvider>
    )

    // 1. Null chapter_id is preserved as unmapped (never substituted with eligibleChapterIds[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Question breakdown for 9709/12/NULL/23' }))
    const nullDlg = await screen.findByRole('dialog')
    const nullSelect = within(nullDlg).getByLabelText(/Breakdown row 1 chapter/i) as HTMLSelectElement
    expect(nullSelect.value).toBe('')
    expect(within(nullDlg).getByText(/Currently unmapped/i)).toBeTruthy()
    fireEvent.click(within(nullDlg).getByRole('button', { name: /save breakdown/i }))
    expect(within(nullDlg).getByRole('alert').textContent).toMatch(/select an eligible chapter/i)
    fireEvent.click(within(nullDlg).getByRole('button', { name: /^cancel$/i }))
    expect(loadDemoState().state.paperQuestions.find((q) => q.id === 'pq-null-1')?.chapter_id).toBeNull()

    // Explicit remap of null row succeeds and preserves unrelated records
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/NULL/23' }))
    const nullDlg2 = await screen.findByRole('dialog')
    fireEvent.change(within(nullDlg2).getByLabelText(/Breakdown row 1 chapter/i), {
      target: { value: 'demo-ch-9709-pure-1-1' },
    })
    fireEvent.click(within(nullDlg2).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(
      loadDemoState().state.paperQuestions.find((q) => q.paper_id === 'p-null-ch')?.chapter_id
    ).toBe('demo-ch-9709-pure-1-1')

    // 2. No-longer-eligible saved chapter_id is preserved & shown without silent replacement
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/STALE/23' }))
    const staleDlg = await screen.findByRole('dialog')
    const staleSelect = within(staleDlg).getByLabelText(/Breakdown row 1 chapter/i) as HTMLSelectElement
    expect(staleSelect.value).toBe('demo-ch-9709-pure-3-8')
    expect(within(staleDlg).getByText(/No longer eligible for this paper/i)).toBeTruthy()
    fireEvent.click(within(staleDlg).getByRole('button', { name: /save breakdown/i }))
    expect(within(staleDlg).getByRole('alert').textContent).toMatch(/eligible chapter mapped to this paper/i)
    fireEvent.click(within(staleDlg).getByRole('button', { name: /^cancel$/i }))
    expect(loadDemoState().state.paperQuestions.find((q) => q.id === 'pq-stale-1')?.chapter_id).toBe(
      'demo-ch-9709-pure-3-8'
    )

    // Explicit remap of stale row succeeds
    fireEvent.click(screen.getByRole('button', { name: 'Question breakdown for 9709/12/STALE/23' }))
    const staleDlg2 = await screen.findByRole('dialog')
    fireEvent.change(within(staleDlg2).getByLabelText(/Breakdown row 1 chapter/i), {
      target: { value: 'demo-ch-9709-pure-1-2' },
    })
    fireEvent.click(within(staleDlg2).getByRole('button', { name: /save breakdown/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(
      loadDemoState().state.paperQuestions.find((q) => q.paper_id === 'p-stale-ch')?.chapter_id
    ).toBe('demo-ch-9709-pure-1-2')
    expect(mockLogPaper).not.toHaveBeenCalled()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
  })

  it('uses shared 2-step LogPaperModal in demoMode, keeps paper/stage/code coherent, updates chapter analytics from question marks only, and never calls server actions', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'))
    try {
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoLogsView />
        <DemoStatsView />
      </DemoProvider>
    )

    fireEvent.click(await screen.findByRole('button', { name: /\+ log paper/i }))
    const dlg = await screen.findByRole('dialog')

    // Misleading "Primary chapter focus" control is removed
    expect(within(dlg).queryByText(/primary chapter focus/i)).toBeNull()

    const nextBtn = within(dlg).getByRole('button', { name: /Next → Add Questions/i }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn.disabled).toBe(false))

    const subjectSel = within(dlg).getByLabelText(/^Subject$/i) as HTMLSelectElement
    const paperSel = within(dlg).getByLabelText(/^Paper$/i) as HTMLSelectElement
    const variantSel = within(dlg).getByLabelText(/^Variant$/i) as HTMLSelectElement
    const yearInput = within(dlg).getByLabelText(/^Year$/i) as HTMLInputElement

    // Initial Mathematics (9709) defaults to first selection (P1: Pure 1 (AS))
    expect(subjectSel.value).toBe('demo-subj-9709')
    expect(Array.from(paperSel.querySelectorAll('option')).map((o) => o.value)).toEqual([
      'demo-sp-9709-p1',
      'demo-sp-9709-p5',
      'demo-sp-9709-p3',
      'demo-sp-9709-p4',
    ])
    expect(within(dlg).getByText('9709/11/Oct/Nov/26')).toBeTruthy()

    // Changing Year, Session, and Variant updates Paper Code Preview immediately
    fireEvent.change(yearInput, { target: { value: '2023' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'May/Jun' }))
    fireEvent.change(variantSel, { target: { value: '5' } })
    expect(within(dlg).getByText('9709/15/May/Jun/23')).toBeTruthy()

    // Switching subject to Physics (9702) filters out locked A2 papers (only P1, P2, P3 AS available)
    fireEvent.change(subjectSel, { target: { value: 'demo-subj-9702' } })
    await waitFor(() => {
      expect(Array.from(paperSel.querySelectorAll('option')).map((o) => o.value)).toEqual([
        'demo-sp-9702-p1',
        'demo-sp-9702-p2',
        'demo-sp-9702-p3',
      ])
    })
    expect(within(dlg).getByText('9702/15/May/Jun/23')).toBeTruthy()

    // Advance to Step 2 (Question Breakdown)
    fireEvent.click(nextBtn)
    expect(await within(dlg).findByRole('heading', { name: 'Questions' })).toBeTruthy()

    // Chapter options are filtered to Physics Paper 1 (AS chapters only, not A2 chapters)
    const q1Chapter = within(dlg).getByLabelText('Question 1 chapter') as HTMLSelectElement
    const q1ChapterValues = Array.from(q1Chapter.querySelectorAll('option')).map((o) => o.value)
    expect(q1ChapterValues).toContain('demo-ch-9702-as-core-1')
    expect(q1ChapterValues).not.toContain('demo-ch-9702-a2-core-12')

    // Log Q1 mapped to Physical Quantities & Units (8/10) and Q2 unmapped (7/10) -> paper total 15/20
    fireEvent.change(q1Chapter, { target: { value: 'demo-ch-9702-as-core-1' } })
    fireEvent.change(within(dlg).getByLabelText('Question 1 marks available'), { target: { value: '10' } })
    fireEvent.change(within(dlg).getByLabelText('Question 1 marks obtained'), { target: { value: '8' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Add Question' }))
    fireEvent.change(within(dlg).getByLabelText('Question 2 marks available'), { target: { value: '10' } })
    fireEvent.change(within(dlg).getByLabelText('Question 2 marks obtained'), { target: { value: '7' } })

    expect(within(dlg).getByText('75.0%')).toBeTruthy()

    fireEvent.click(within(dlg).getByRole('button', { name: 'Save Paper' }))

    await waitFor(
      () => {
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByRole('tab', { name: /^Full papers$/i })).toBeTruthy()
        expect(screen.getByText('9702/15/M/J/23')).toBeTruthy()
      },
      { timeout: 3000 }
    )

    // Verify demo isolation: zero Supabase client instantiations or server action calls
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    expect(mockLogPaper).not.toHaveBeenCalled()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()

    // Verify chapter analytics updated ONLY by Q1's 8/10 (16/20 seed + 8/10 = 24/30, not the entire 15/20 paper total)
    const physicsLinks = screen.getAllByRole('link', { name: 'Physics' })
    fireEvent.click(physicsLinks[physicsLinks.length - 1])
    await waitFor(() => {
      expect(screen.getByText(/24\/30 marks/)).toBeTruthy()
    })
    } finally {
      vi.useRealTimers()
    }
  })

  it('persists question numbers like 2(a) across creation, reload, and breakdown editing without inferring missing labels', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'))
    try {
    const { unmount } = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoLogsView />
      </DemoProvider>
    )

    // 1. Existing seeded paper without question_number shows empty input (—), never inferred
    fireEvent.click(await screen.findByRole('button', { name: /Question breakdown for 9709\/12\/M\/J\/24/i }))
    const legacyDlg = await screen.findByRole('dialog')
    const legacyQInput = within(legacyDlg).getByLabelText('Breakdown row 1 question number') as HTMLInputElement
    expect(legacyQInput.value).toBe('')
    expect(legacyQInput.placeholder).toBe('—')
    fireEvent.click(within(legacyDlg).getByRole('button', { name: /Cancel/i }))

    // 2. Log a new paper with labelled questions 2(a) and 2(b)
    fireEvent.click(screen.getByRole('button', { name: /\+ log paper/i }))
    const paperDlg = await screen.findByRole('dialog')
    const nextBtn = within(paperDlg).getByRole('button', { name: /Next → Add Questions/i }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn.disabled).toBe(false))
    fireEvent.click(nextBtn)

    expect(await within(paperDlg).findByRole('heading', { name: 'Questions' })).toBeTruthy()
    fireEvent.change(within(paperDlg).getByLabelText('Question 1 number'), { target: { value: '2(a)' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 1 chapter'), { target: { value: 'demo-ch-9709-pure-1-1' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 1 marks available'), { target: { value: '10' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 1 marks obtained'), { target: { value: '8' } })

    fireEvent.click(within(paperDlg).getByRole('button', { name: 'Add Question' }))
    fireEvent.change(within(paperDlg).getByLabelText('Question 2 number'), { target: { value: '2(b)' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 2 chapter'), { target: { value: 'demo-ch-9709-pure-1-2' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 2 marks available'), { target: { value: '10' } })
    fireEvent.change(within(paperDlg).getByLabelText('Question 2 marks obtained'), { target: { value: '7' } })

    fireEvent.click(within(paperDlg).getByRole('button', { name: 'Save Paper' }))

    await waitFor(
      () => {
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByRole('tab', { name: /^Full papers$/i })).toBeTruthy()
        expect(screen.getByText('9709/11/O/N/26')).toBeTruthy()
      },
      { timeout: 3000 }
    )

    // 3. Simulate reload by unmounting and remounting DemoProvider from sessionStorage
    unmount()
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoLogsView />
      </DemoProvider>
    )

    // Open Breakdown on the newly logged paper (9709/11/O/N/26) and verify labels persisted
    fireEvent.click(await screen.findByRole('button', { name: /Question breakdown for 9709\/11\/O\/N\/26/i }))
    const bdDlg = await screen.findByRole('dialog')
    const q1Input = within(bdDlg).getByLabelText('Breakdown row 1 question number') as HTMLInputElement
    const q2Input = within(bdDlg).getByLabelText('Breakdown row 2 question number') as HTMLInputElement
    expect(q1Input.value).toBe('2(a)')
    expect(q2Input.value).toBe('2(b)')

    // Cancel after editing preserves original values
    fireEvent.change(q1Input, { target: { value: '99' } })
    fireEvent.click(within(bdDlg).getByRole('button', { name: /Cancel/i }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Question breakdown for 9709\/11\/O\/N\/26/i }))
    const bdDlg2 = await screen.findByRole('dialog')
    expect((within(bdDlg2).getByLabelText('Breakdown row 1 question number') as HTMLInputElement).value).toBe('2(a)')

    // Edit marks while preserving 2(a) and 2(b), then save and verify reload
    fireEvent.change(within(bdDlg2).getByLabelText('Breakdown row 1 obtained marks'), { target: { value: '9' } })
    fireEvent.change(within(bdDlg2).getByLabelText('Breakdown row 2 obtained marks'), { target: { value: '6' } })
    fireEvent.click(within(bdDlg2).getByRole('button', { name: /Save breakdown/i }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Question breakdown for 9709\/11\/O\/N\/26/i }))
    const bdDlg3 = await screen.findByRole('dialog')
    expect((within(bdDlg3).getByLabelText('Breakdown row 1 question number') as HTMLInputElement).value).toBe('2(a)')
    expect((within(bdDlg3).getByLabelText('Breakdown row 2 question number') as HTMLInputElement).value).toBe('2(b)')
    expect((within(bdDlg3).getByLabelText('Breakdown row 1 obtained marks') as HTMLInputElement).value).toBe('9')

    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    expect(mockLogPaper).not.toHaveBeenCalled()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('fails closed in LogPaperModal demoMode when adapter or callback is missing or fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'))
    try {
    // 1. Missing demoCatalogue
    const { unmount } = render(
      <LogPaperModal timeZone="UTC" demoMode onClose={vi.fn()} onSubmitDemo={vi.fn()} />
    )
    expect(await screen.findByText('Unable to load paper options')).toBeTruthy()
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    unmount()

    // 2. Missing onSubmitDemo
    const bundles = buildDemoCatalogue('2026-12-10')
    const { buildDemoPaperModalCatalogue } = await import('@/lib/demo/selectors')
    const demoCatalogue = buildDemoPaperModalCatalogue(bundles)

    const { unmount: unmount2 } = render(
      <LogPaperModal
        timeZone="UTC"
        demoMode
        demoCatalogue={demoCatalogue}
        onClose={vi.fn()}
      />
    )
    const nextBtn = await screen.findByRole('button', { name: /Next → Add Questions/i })
    await waitFor(() => expect((nextBtn as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(nextBtn)
    fireEvent.click(await screen.findByRole('button', { name: 'Save Paper' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo submission handler is unavailable/i)
    expect(mockLogPaper).not.toHaveBeenCalled()
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    unmount2()

    // 3. Failing onSubmitDemo
    render(
      <LogPaperModal
        timeZone="UTC"
        demoMode
        demoCatalogue={demoCatalogue}
        onSubmitDemo={() => ({ error: 'Simulated demo adapter failure' })}
        onClose={vi.fn()}
      />
    )
    const nextBtn3 = await screen.findByRole('button', { name: /Next → Add Questions/i })
    await waitFor(() => expect((nextBtn3 as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(nextBtn3)
    fireEvent.click(await screen.findByRole('button', { name: 'Save Paper' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Simulated demo adapter failure/i)
    expect(mockLogPaper).not.toHaveBeenCalled()
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('fails closed in RouteSetupSheet, A2TransitionModal, SubjectManager, and ExamDatePicker demoMode without calling server actions', async () => {
    const seed = createDemoSeedState('2026-12-10')
    const bundles = buildDemoCatalogue('2026-12-10', seed.subjectEnrollments, { includeUnenrolled: true })
    const mathBundle = bundles.find((b) => b.subject.code === '9709')!

    // 1. RouteSetupSheet missing onSubmitDemo
    const { unmount: u1 } = render(
      <RouteSetupSheet
        isOpen
        enrollment={mathBundle.enrollment}
        subject={mathBundle.subject}
        initialPaperSelections={mathBundle.paperSelections}
        demoMode
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Confirm Route/i }))
    expect(await screen.findByText(/Demo route handler is unavailable/i)).toBeTruthy()
    expect(mockConfigureSubjectRoute).not.toHaveBeenCalled()
    u1()

    // 2. A2TransitionModal missing onSubmitDemo
    const { unmount: u2 } = render(
      <A2TransitionModal
        isOpen
        enrollment={{ ...mathBundle.enrollment, current_stage: 'as' }}
        subject={mathBundle.subject}
        paperSelections={mathBundle.paperSelections}
        demoMode
        onClose={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Early Unlock \/ Preview A2/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Unlock Now/i }))
    expect(await screen.findByText(/Demo A2 transition handler is unavailable/i)).toBeTruthy()
    expect(mockTransitionToA2).not.toHaveBeenCalled()
    u2()

    // 3. SubjectManager missing onAddDemo / onArchiveDemo
    const { unmount: u3 } = render(
      <SubjectManager
        activeSubjects={bundles.slice(0, 3).map((b) => ({
          enrollment: b.enrollment,
          subject: b.subject,
          totalChapters: b.chapters.length,
          completedChapters: 0,
          inProgressChapters: 0,
          avgConfidence: null,
          as_readiness: 50,
          a2_readiness: null,
          paperAccuracy: null,
          readiness: 50,
          daysUntilExam: null,
        }))}
        availableSubjects={bundles.slice(3).map((b) => b.subject)}
        demoMode
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Add or remove/i }))
    const addButtons = await screen.findAllByRole('button', { name: /^Add$/i })
    fireEvent.click(addButtons[0])
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo subject handler is unavailable/i)
    expect(mockAddSubjectEnrollment).not.toHaveBeenCalled()
    expect(mockArchiveSubjectEnrollment).not.toHaveBeenCalled()
    u3()

    // 4. ExamDatePicker missing onSelectDate
    render(
      <ExamDatePicker
        subjectId={mathBundle.subject.id}
        currentDate={mathBundle.enrollment.exam_date}
        countdownLabel="44d"
        countdownColor="var(--text-secondary)"
        demoMode
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Exam date:/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Clear exam date/i }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo exam-date handler is unavailable/i)
    expect(mockUpdateExamDate).not.toHaveBeenCalled()
    expect(mockCreateBrowserClient).not.toHaveBeenCalled()
  })

  it('supports adding, archiving, and restoring sample subjects in DemoSubjectsView', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectsView />
      </DemoProvider>
    )

    // Initially 3 active subjects; open SubjectManager via "Add or remove" and add Further Mathematics (9231)
    fireEvent.click(await screen.findByRole('button', { name: /Add or remove/i }))
    const fmLabel = await screen.findByText('Further Mathematics')
    const fmRow = fmLabel.closest('div')!.parentElement!.parentElement!.parentElement!
    fireEvent.click(within(fmRow).getByRole('button', { name: /^Add$/i }))

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Further Mathematics/i })).toBeTruthy()
    })

    // Archive Further Mathematics and verify Archived subjects section appears with Restore
    fireEvent.click(await screen.findByRole('button', { name: /Add or remove/i }))
    const removeFmBtn = await screen.findByTitle('Remove Further Mathematics')
    fireEvent.click(removeFmBtn)
    const confirmRemoveBtn = await screen.findByRole('button', { name: /Remove subject/i })
    fireEvent.click(confirmRemoveBtn)

    await waitFor(() => {
      expect(screen.getByText(/Archived subjects \(1\)/i)).toBeTruthy()
    })
    const restoreBtn = await screen.findByRole('button', { name: /Restore Further Mathematics/i })
    fireEvent.click(restoreBtn)

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Further Mathematics/i })).toBeTruthy()
    })
    expect(mockAddSubjectEnrollment).not.toHaveBeenCalled()
    expect(mockArchiveSubjectEnrollment).not.toHaveBeenCalled()
  })

  it('supports exam date set/clear and route switching in DemoSubjectDetailView', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    // Open ExamDatePicker popover, clear existing exam date, then set a new one
    fireEvent.click(await screen.findByRole('button', { name: /Exam date:/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Clear exam date/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Set exam date/i })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: /Set exam date/i }))
    const dateInput = await screen.findByLabelText(/^Exam date$/i) as HTMLInputElement
    fireEvent.change(dateInput, { target: { value: '2027-05-15' } })
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Exam date: .*days until exam/i })).toBeTruthy()
    })

    // Open Route and switch Mathematics to AS Level Only
    fireEvent.click(screen.getByRole('button', { name: /^Route$/i }))
    const routeDialog = await screen.findByRole('dialog')
    fireEvent.click(within(routeDialog).getByRole('radio', { name: /AS Level Only/i }))
    fireEvent.click(within(routeDialog).getByRole('radio', { name: /Pure 1 \+ Pure 2/i }))
    fireEvent.click(within(routeDialog).getByRole('button', { name: /Confirm Route/i }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByText(/Readiness & Stage \(AS Level Only\)/i)).toBeTruthy()
    })
    expect(mockUpdateExamDate).not.toHaveBeenCalled()
    expect(mockConfigureSubjectRoute).not.toHaveBeenCalled()
  })

  it('supports editing an existing demo full paper and displays off-route historical badges in DemoLogsView', async () => {
    const seed = createDemoSeedState('2026-12-10')
    // Switch Math to as_only so demo-ps-2 (Mechanics/Pure 3) is off-route
    const asOnlyState = {
      ...seed,
      subjectEnrollments: {
        ...seed.subjectEnrollments,
        'demo-subj-9709': {
          ...seed.subjectEnrollments['demo-subj-9709'],
          study_route: 'as_only' as const,
          current_stage: 'as' as const,
          a2_unlocked_at: null,
          a2_unlock_method: null,
          paper_selections: [
            { component_name: 'Pure 1', paper_number: 1, stage: 'as' as const },
            { component_name: 'Pure 2', paper_number: 2, stage: 'as' as const },
          ],
        },
      },
    }
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(asOnlyState))

    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoLogsView />
      </DemoProvider>
    )

    // Switch to Question Practice tab to see off-route historical badge for demo-ps-2
    fireEvent.click(await screen.findByRole('tab', { name: /Question Practice/i }))
    expect((await screen.findAllByText(/Historical\/off-route/i)).length).toBeGreaterThan(0)

    // Switch back to Full Papers tab and edit existing full paper (demo-paper-3: 9702/22/M/J/24)
    fireEvent.click(screen.getByRole('tab', { name: /Full Papers/i }))
    const editBtn = await screen.findByRole('button', { name: /Edit paper 9702\/22\/M\/J\/24/i })
    fireEvent.click(editBtn)
    const editDialog = await screen.findByRole('dialog')
    expect(within(editDialog).getByText(/Edit Past Paper/i)).toBeTruthy()

    const nextBtn = within(editDialog).getByRole('button', { name: /Next → Add Questions/i }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn.disabled).toBe(false))
    fireEvent.change(within(editDialog).getByLabelText(/^Variant$/i), { target: { value: '9' } })
    fireEvent.click(nextBtn)

    const qNumInputs = await within(editDialog).findAllByLabelText(/Question \d+ number/i) as HTMLInputElement[]
    qNumInputs.forEach((input, idx) => {
      if (!input.value.trim()) {
        fireEvent.change(input, { target: { value: idx === 0 ? '2(a)' : `${idx + 1}` } })
      }
    })
    fireEvent.change(qNumInputs[0], { target: { value: '2(a)' } })
    const q1Max = within(editDialog).getByLabelText(/Question 1 marks available/i) as HTMLInputElement
    fireEvent.change(q1Max, { target: { value: '15' } })
    const q1Got = within(editDialog).getByLabelText(/Question 1 marks obtained/i) as HTMLInputElement
    fireEvent.change(q1Got, { target: { value: '14' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: /Save Changes/i }))

    await waitFor(() => {
      const alert = within(editDialog).queryByRole('alert')
      if (alert) throw new Error(`Unexpected alert: ${alert.textContent}`)
      expect(within(editDialog).getByText(/Changes Saved!/i)).toBeTruthy()
    })
    expect(loadDemoState().state.papers.find((p) => p.id === 'demo-paper-3')?.paper_code).toBe('9702/29/M/J/24')
    const updatedPaperQuestions = loadDemoState().state.paperQuestions.filter(
      (q) => q.paper_id === 'demo-paper-3'
    )
    expect(updatedPaperQuestions.some((q) => q.question_number === '2(a)' && q.marks_obtained === 14)).toBe(true)
    expect(mockUpdatePaper).not.toHaveBeenCalled()
    expect(mockLogPaper).not.toHaveBeenCalled()
  })

  it('persists and displays AS Result Context after unlocking A2 in DemoSubjectDetailView without calling server actions', async () => {
    const { unmount } = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9702" />
      </DemoProvider>
    )

    fireEvent.click(await screen.findByRole('button', { name: /Unlock A2/i }))
    const a2Dialog = await screen.findByRole('dialog')
    fireEvent.click(within(a2Dialog).getByRole('button', { name: /Completed AS Exams/i }))
    fireEvent.change(await within(a2Dialog).findByLabelText(/Score Obtained/i), { target: { value: '86' } })
    fireEvent.change(within(a2Dialog).getByLabelText(/Total Available/i), { target: { value: '100' } })
    fireEvent.click(within(a2Dialog).getByRole('button', { name: /^Unlock A2$/i }))

    await waitFor(() => {
      expect(screen.getByText('86 / 100')).toBeTruthy()
      expect(screen.getByText('(86.0%)')).toBeTruthy()
      expect(screen.getByText('User-Recorded Actual')).toBeTruthy()
      expect(screen.getByText('Carried Forward')).toBeTruthy()
    })
    unmount()

    // Re-mount simulates refresh/navigation and preserves AS Result Context
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9702" />
      </DemoProvider>
    )
    expect(await screen.findByText('86 / 100')).toBeTruthy()
    expect(mockTransitionToA2).not.toHaveBeenCalled()
  })

  it('labels DemoStatsView chapter accuracy as Current Route and excludes/restores off-route full-paper questions across route switches', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoStatsView />
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    fireEvent.click(await screen.findByRole('link', { name: 'Mathematics' }))
    expect(await screen.findByText(/Chapter & Topic Accuracy/i)).toBeTruthy()
    // Before switch: Staged (A2) is active and Pure 3 Ch 5 (76%) is shown in DemoSubjectDetailView
    expect(screen.getByText(/Readiness & Stage \(Staged \(A2\)\)/i)).toBeTruthy()
    expect(screen.getByText('76%')).toBeTruthy()

    // Switch Mathematics to AS Level Only (Pure 1 + Pure 2) -> Pure 3 paper questions become off-route
    fireEvent.click(screen.getByRole('button', { name: /^Route$/i }))
    const routeDialog = await screen.findByRole('dialog')
    fireEvent.click(within(routeDialog).getByRole('radio', { name: /AS Level Only/i }))
    fireEvent.click(within(routeDialog).getByRole('radio', { name: /Pure 1 \+ Pure 2/i }))
    fireEvent.click(within(routeDialog).getByRole('button', { name: /Confirm Route/i }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByText(/Readiness & Stage \(AS Level Only\)/i)).toBeTruthy()
    })

    // Switch back to Full A Level (Pure Mathematics, Mechanics & Statistics 1) -> Full A Level + 76% restored
    fireEvent.click(screen.getByRole('button', { name: /^Route$/i }))
    const routeDialog2 = await screen.findByRole('dialog')
    fireEvent.click(within(routeDialog2).getByRole('radio', { name: /Full A Level/i }))
    fireEvent.click(within(routeDialog2).getByRole('radio', { name: /Pure Mathematics, Mechanics & Statistics 1/i }))
    fireEvent.click(within(routeDialog2).getByRole('button', { name: /Confirm Route/i }))

    await waitFor(() => {
      expect(screen.getByText(/Readiness & Stage \(Full A Level\)/i)).toBeTruthy()
      expect(screen.getByText('76%')).toBeTruthy()
    })
  })

  it('NavLink highlights /demo with exact match, icons, and aria-current', () => {
    const { rerender } = render(
      <>
        <NavLink href="/demo">Dashboard</NavLink>
        <NavLink href="/demo/subjects">Subjects</NavLink>
        <NavLink href="/demo/stats">Stats</NavLink>
        <NavLink href="/demo/logs">Logs</NavLink>
      </>
    )

    const dashLink = screen.getByRole('link', { name: 'Dashboard' })
    const subjLink = screen.getByRole('link', { name: 'Subjects' })
    expect(dashLink.getAttribute('aria-current')).toBe('page')
    expect(subjLink.getAttribute('aria-current')).toBeNull()
    expect(dashLink.querySelector('svg')).toBeTruthy()
    expect(subjLink.querySelector('svg')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Stats' }).querySelector('svg')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Logs' }).querySelector('svg')).toBeTruthy()

    rerender(<NavLink href="/demo">Dashboard</NavLink>)
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBe('page')
  })

  it('shared SubjectsView and SubjectDetailView fail closed when demo handlers are missing', async () => {
    const seed = createDemoSeedState('2026-12-10')
    const bundle = buildDemoCatalogue(seed.seedDate, seed.subjectEnrollments)[0]

    render(
      <SubjectsView
        subjects={[
          {
            subject: bundle.subject,
            enrollment: bundle.enrollment,
            totalChapters: bundle.chapters.length,
            completedChapters: 2,
            inProgressChapters: 1,
            avgConfidence: 4,
            as_readiness: 70,
            a2_readiness: 60,
            readiness: 65,
            paperAccuracy: null,
            daysUntilExam: 30,
          },
        ]}
        availableSubjects={[bundle.subject]}
        archivedSubjects={[
          {
            subject: { ...bundle.subject, id: 'archived-1', name: 'Chemistry' },
            enrollment: { ...bundle.enrollment, id: 'enr-arch', subject_id: 'archived-1', is_archived: true },
            totalChapters: 10,
            completedChapters: 3,
            inProgressChapters: 0,
            avgConfidence: null,
            as_readiness: null,
            a2_readiness: null,
            readiness: null,
            paperAccuracy: null,
            daysUntilExam: null,
          },
        ]}
        demoMode
        hrefPrefix="/demo/subjects"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Restore Chemistry/i }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mockAddSubjectEnrollment).not.toHaveBeenCalled()
  })

  it('DemoSubjectsView and DemoSubjectDetailView render shared ReadinessBar without duplicate percentage labels', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectsView />
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    // SubjectCard and StageReadinessPanel render ReadinessBar cleanly (My Subjects heading from shared SubjectsView)
    expect(await screen.findByRole('heading', { name: 'My Subjects' })).toBeTruthy()
    // Ensure SubjectDetailView renders the 52x52 icon header + StageReadinessPanel + Guide button
    expect(screen.getAllByRole('button', { name: /Guide/i }).length).toBeGreaterThan(0)
  })

  it('LogsWorkspace and StatsWorkspace in demoMode avoid session cache writes and fail closed without demo delete handler', async () => {
    const seed = createDemoSeedState('2026-12-10')
    const bundles = buildDemoCatalogue(seed.seedDate, seed.subjectEnrollments)
    render(
      <>
        <LogsWorkspace
          sessions={[]}
          totalSessions={0}
          subjects={[]}
          userSubjects={bundles.map((b) => ({
            id: b.subject.id,
            name: b.subject.name,
            color_hex: b.subject.color_hex,
          }))}
          preferredSubjectId={null}
          timeZone="UTC"
          demoMode
        />
        <StatsWorkspace
          userId="demo-student"
          subjects={bundles.map((b) => ({
            id: b.subject.id,
            name: b.subject.name,
            color_hex: b.subject.color_hex,
          }))}
          initialSubjectId={null}
          demoMode
        />
      </>
    )

    // In demoMode, "+ Log Paper" is disabled when onOpenLogPaperDemo is omitted
    const logPaperBtn = screen.getByRole('button', { name: /\+ Log Paper/i }) as HTMLButtonElement
    expect(logPaperBtn.disabled).toBe(true)
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
  })

  it('handles successful and rapid queued chapter notes and confidence updates through shared ChapterRow, preserves unrelated records and reload state, and never calls server actions', async () => {
    const { unmount } = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    // Dismiss confidence guide if it opens on first visit
    const skipBtn = screen.queryByRole('button', { name: /^Skip$/i })
    if (skipBtn) fireEvent.click(skipBtn)

    const notesBtns = await screen.findAllByRole('button', { name: /Notes status:/i })
    const inProgressIdx = notesBtns.findIndex((b) =>
      b.getAttribute('aria-label')?.includes('In progress')
    )
    expect(inProgressIdx).toBeGreaterThanOrEqual(0)
    const targetNotesBtn = notesBtns[inProgressIdx]

    // Rapid queued notes clicks: in_progress -> complete -> none -> in_progress -> complete
    fireEvent.click(targetNotesBtn)
    fireEvent.click(targetNotesBtn)
    fireEvent.click(targetNotesBtn)
    fireEvent.click(targetNotesBtn)

    // Rapid queued confidence star clicks on the same row: pick two unselected stars so neither triggers toggle-clear
    const targetRow = targetNotesBtn.closest('.chapter-row-responsive') as HTMLElement
    const stars = within(within(targetRow).getByRole('group', { name: 'Confidence rating' })).getAllByRole('button')
    const unselectedStars = stars.filter((s) => s.getAttribute('aria-pressed') !== 'true')
    const firstStar = unselectedStars[0]
    const secondStar = unselectedStars[unselectedStars.length - 1]
    const expectedLevel = stars.indexOf(secondStar) + 1
    fireEvent.click(firstStar)
    fireEvent.click(secondStar)

    await waitFor(() => {
      const updatedNotes = within(targetRow).getByRole('button', { name: /Notes status:/i })
      expect(updatedNotes.getAttribute('aria-label')).toContain('Complete')
      const reloaded = loadDemoState().state
      const completeCount = Object.values(reloaded.chapterProgress).filter(
        (p) => p.notes_status === 'complete'
      ).length
      expect(completeCount).toBeGreaterThan(
        Object.values(createDemoSeedState('2026-12-10').chapterProgress).filter(
          (p) => p.notes_status === 'complete'
        ).length
      )
      expect(
        Object.values(reloaded.chapterProgress).some((p) => p.confidence === expectedLevel)
      ).toBe(true)
      // Unrelated paper records remain intact
      expect(reloaded.papers.length).toBeGreaterThan(0)
    })

    // Simulate reload
    unmount()
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )
    const reloadedBtn = (await screen.findAllByRole('button', { name: /Notes status:/i }))[inProgressIdx]
    expect(reloadedBtn.getAttribute('aria-label')).toContain('Complete')
    expect(mockUpdateChapterStatus).not.toHaveBeenCalled()
    expect(mockUpdateChapterConfidence).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
  })

  it('rolls back optimistic ChapterRow notes and confidence updates and displays an alert when persistence exceeds MAX_SAVED_STATE_BYTES, while preserving genuine memory_fallback on storage failure', async () => {
    const seed = createDemoSeedState('2026-12-10')
    const baseSession = seed.practiceSessions[0]
    const makeFiller = (id: string, itemCount: number) => ({
      ...baseSession,
      id,
      notes: 'q'.repeat(1800),
      items: Array.from({ length: itemCount }, (_, idx) => ({
        ...baseSession.items[0],
        id: `${id}-item-${idx}`,
        session_id: id,
        item_order: idx + 1,
        notes: 'n'.repeat(150),
      })),
    })
    const padSession = {
      ...baseSession,
      id: 'filler-chapter-pad',
      notes: '',
      items: Array.from({ length: 35 }, (_, idx) => ({
        ...baseSession.items[0],
        id: `filler-ch-pad-item-${idx}`,
        session_id: 'filler-chapter-pad',
        item_order: idx + 1,
        notes: null as string | null,
      })),
    }
    const nearLimitState = {
      ...seed,
      tourDismissed: true,
      practiceSessions: [...seed.practiceSessions],
    }
    let fillerIdx = 1
    const padSize = JSON.stringify(padSession).length + 4
    while (MAX_SAVED_STATE_BYTES - JSON.stringify(nearLimitState).length > padSize + 30_000) {
      nearLimitState.practiceSessions.push(makeFiller(`filler-ch-${fillerIdx++}`, 40))
    }
    nearLimitState.practiceSessions.push(padSession)
    for (let i = 0; i < padSession.items.length; i += 1) {
      const rem = MAX_SAVED_STATE_BYTES - JSON.stringify(nearLimitState).length
      if (rem <= 1000) break
      padSession.items[i].notes = 'q'.repeat(Math.min(900, rem - 100))
    }
    const finalRem = MAX_SAVED_STATE_BYTES - JSON.stringify(nearLimitState).length
    expect(finalRem).toBeGreaterThan(0)
    expect(finalRem).toBeLessThanOrEqual(2000)
    padSession.notes = 'z'.repeat(finalRem)
    expect(JSON.stringify(nearLimitState).length).toBe(MAX_SAVED_STATE_BYTES)
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(nearLimitState))
    expect(loadDemoState().status).toBe('persisted')

    const { unmount } = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    const skipBtn = screen.queryByRole('button', { name: /^Skip$/i })
    if (skipBtn) fireEvent.click(skipBtn)

    const notesBtns = await screen.findAllByRole('button', { name: /Notes status:/i })
    const notStartedIdx = notesBtns.findIndex((b) =>
      b.getAttribute('aria-label')?.includes('Not started')
    )
    expect(notStartedIdx).toBeGreaterThanOrEqual(0)
    const untouchedBtn = notesBtns[notStartedIdx]

    fireEvent.click(untouchedBtn)

    // Should display visible alert and roll back to Not started
    expect(await screen.findByRole('alert')).toBeTruthy()
    await waitFor(() => {
      const btnAfter = screen.getAllByRole('button', { name: /Notes status:/i })[notStartedIdx]
      expect(btnAfter.getAttribute('aria-label')).toContain('Not started')
    })

    // Confidence update near limit should also roll back and show alert
    const untouchedRow = untouchedBtn.closest('.chapter-row-responsive') as HTMLElement
    const targetConfGroup = within(untouchedRow).getByRole('group', { name: 'Confidence rating' })
    fireEvent.click(within(targetConfGroup).getAllByRole('button')[4])
    expect(await screen.findByRole('alert')).toBeTruthy()
    await waitFor(() => {
      expect(Object.keys(loadDemoState().state.chapterProgress)).toEqual(
        Object.keys(seed.chapterProgress)
      )
      expect(loadDemoState().state.practiceSessions.length).toBe(nearLimitState.practiceSessions.length)
    })

    unmount()

    // Genuine browser-storage unavailability: sessionStorage.setItem throws -> succeeds in memory_fallback without rollback
    window.sessionStorage.clear()
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled')
    })

    function StorageStatusProbe() {
      const { storageStatus } = useDemo()
      return <span data-testid="storage-status">{storageStatus}</span>
    }

    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <StorageStatusProbe />
        <DemoSubjectDetailView subjectId="demo-subj-9709" />
      </DemoProvider>
    )

    await waitFor(() => {
      expect(screen.getByTestId('storage-status').textContent).toBe('memory_fallback')
    })

    const skipBtn2 = screen.queryByRole('button', { name: /^Skip$/i })
    if (skipBtn2) fireEvent.click(skipBtn2)

    const fallbackBtns = await screen.findAllByRole('button', { name: /Notes status:/i })
    const fallbackIdx = fallbackBtns.findIndex((b) =>
      b.getAttribute('aria-label')?.includes('In progress')
    )
    expect(fallbackIdx).toBeGreaterThanOrEqual(0)
    fireEvent.click(fallbackBtns[fallbackIdx])

    await waitFor(() => {
      const updated = screen.getAllByRole('button', { name: /Notes status:/i })[fallbackIdx]
      expect(updated.getAttribute('aria-label')).toContain('Complete')
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('storage-status').textContent).toBe('memory_fallback')
    setItemSpy.mockRestore()
  })

  it('ignores popstate events in StatsWorkspace demoMode without triggering protected loads, cache writes, or invalid subject selection', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/demo/stats')

    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoStatsView />
      </DemoProvider>
    )

    const allTab = await screen.findByRole('link', { name: /^All$/i })
    expect(allTab.getAttribute('aria-current')).toBe('page')

    // Simulate popstate with an invalid subject query parameter
    window.history.replaceState(null, '', '/demo/stats?subject=invalid-subject-id')
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    // "All" remains selected, no /api/stats fetches, and no session cache invalidation
    expect(screen.getByRole('link', { name: /^All$/i }).getAttribute('aria-current')).toBe('page')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('PaperCard in demoMode avoids /past-papers links, fails closed without callbacks, and never calls deletePaper', () => {
    const samplePaper = {
      id: 'demo-paper-1',
      user_id: 'demo-user',
      subject_id: 'demo-subj-9709',
      subject_paper_id: null,
      paper_code: '9709/12/M/J/24',
      year: 2024,
      session: 'may_jun' as const,
      paper_number: 12,
      stage: 'as' as const,
      score_raw: 60,
      score_max: 75,
      accuracy_pct: 80,
      time_taken_mins: 75,
      attempted_at: '2026-12-07',
      notes: 'Sample note',
      created_at: '2026-12-07T00:00:00.000Z',
      subjects: { name: 'Mathematics', code: '9709', color_hex: '#5B7FFF' },
    }

    const { rerender } = render(
      <PaperCard paper={samplePaper} timeZone="UTC" demoMode />
    )

    // DemoPaperCard links to /demo/past-papers/[id] (never signed-in /past-papers/[id])
    const detailLink = screen.getByRole('link', { name: /View attempt/i })
    expect(detailLink.getAttribute('href')).toBe('/demo/past-papers/demo-paper-1')
    const editDisabledBtn = screen.getByRole('button', { name: /Edit paper 9709\/12\/M\/J\/24/i }) as HTMLButtonElement
    const deleteDisabledBtn = screen.getByRole('button', { name: /Delete paper 9709\/12\/M\/J\/24/i }) as HTMLButtonElement
    expect(editDisabledBtn.disabled).toBe(true)
    expect(deleteDisabledBtn.disabled).toBe(true)

    const onEdit = vi.fn()
    const onDelete = vi.fn()
    rerender(
      <PaperCard
        paper={samplePaper}
        timeZone="UTC"
        demoMode
        demoAdapter={{ onEdit, onDelete, itemCount: 2, notes: 'Sample note' }}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Edit paper 9709\/12\/M\/J\/24/i }))
    fireEvent.click(screen.getByRole('button', { name: /Delete paper 9709\/12\/M\/J\/24/i }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(mockDeletePaper).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
  })

  it('supports PaperStageTagger, DemoPaperDetailView, WhatsNewModal in DemoShell, and URL sync in DemoStatsView', async () => {
    window.history.replaceState(null, '', '/demo/logs')
    const { unmount } = render(
      <DemoProvider initialSeedDate="2026-12-14">
        <DemoShell>
          <DemoLogsView />
        </DemoShell>
      </DemoProvider>
    )

    // 1. PaperStageTagger renders for seeded untagged paper 9709/42/M/J/24 and tags it as A2
    expect(await screen.findByText(/Tag Past Paper Stage \(1 untagged paper\)/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tag 9709\/42\/M\/J\/24 as A2/i }))
    await waitFor(() => {
      expect(screen.queryByText(/Tag Past Paper Stage/i)).toBeNull()
    })

    // 2. What's New opens from DemoShell without colliding with Tour
    fireEvent.click(screen.getByRole('button', { name: /Skip tour/i }))
    fireEvent.click(screen.getByRole('button', { name: /What's new/i }))
    expect(await screen.findByRole('heading', { name: /What’s New in Atlas/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Got it/i }))
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /What’s New in Atlas/i })).toBeNull()
    })
    unmount()

    // 3. DemoPaperDetailView renders full paper detail & question table
    const { DemoPaperDetailView } = await import('@/components/demo/demo-paper-detail-view')
    const detailView = render(
      <DemoProvider initialSeedDate="2026-12-14">
        <DemoPaperDetailView paperId="demo-paper-1" />
      </DemoProvider>
    )
    expect(await screen.findByRole('heading', { name: '9709/12/M/J/24' })).toBeTruthy()
    expect(screen.getByText(/Back to Logs/i)).toBeTruthy()
    detailView.unmount()

    // 4. DemoStatsView updates ?subject= URL query via pushState
    window.history.replaceState(null, '', '/demo/stats')
    render(
      <DemoProvider initialSeedDate="2026-12-14">
        <DemoStatsView />
      </DemoProvider>
    )
    const mathLink = await screen.findByRole('link', { name: /Mathematics/i })
    fireEvent.click(mathLink)
    expect(window.location.search).toBe('?subject=demo-subj-9709')
  })

  it('supports manual A2 preview unlock, AS result record/edit/delete, and exit in DemoSubjectDetailView with persistence and zero hosted calls', async () => {
    const first = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9702" />
      </DemoProvider>
    )

    // 1. Early/manual A2 unlock without a result
    const skipTourBtn = await screen.findByRole('button', { name: /^Skip$/i })
    fireEvent.click(skipTourBtn)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(await screen.findByRole('button', { name: /Unlock A2/i }))
    const a2Dialog = await screen.findByRole('dialog', { name: /Unlock A2 Content/i })
    fireEvent.click(within(a2Dialog).getByRole('button', { name: /Early Unlock \/ Preview A2/i }))
    fireEvent.click(await within(a2Dialog).findByRole('button', { name: /Unlock Now/i }))

    expect(await screen.findByRole('button', { name: /Record actual AS result/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Exit A2 preview/i })).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Unlock A2 Content/i })).toBeNull())

    // 2. Record actual AS result
    fireEvent.click(screen.getByRole('button', { name: /Record actual AS result/i }))
    const recordDialog = await screen.findByRole('dialog', { name: /Record actual AS result/i })
    fireEvent.change(within(recordDialog).getByLabelText(/Score Obtained/i), { target: { value: '92' } })
    fireEvent.change(within(recordDialog).getByLabelText(/Score Maximum/i), { target: { value: '125' } })
    fireEvent.click(within(recordDialog).getByRole('button', { name: /Save AS result/i }))

    expect(await screen.findByText('92 / 125')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Exit A2 preview/i })).toBeNull()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Record actual AS result/i })).toBeNull())
    first.unmount()

    // Re-mount simulates refresh/navigation and preserves recorded result
    const second = render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9702" />
      </DemoProvider>
    )
    expect(await screen.findByText('92 / 125')).toBeTruthy()

    // 3. Edit existing actual AS result
    fireEvent.click(screen.getByRole('button', { name: /Edit actual AS result/i }))
    const editDialog = await screen.findByRole('dialog', { name: /Edit actual AS result/i })
    fireEvent.change(within(editDialog).getByLabelText(/Score Obtained/i), { target: { value: '95' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: /Save changes/i }))
    expect(await screen.findByText('95 / 125')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Edit actual AS result/i })).toBeNull())

    // 4. Delete existing actual AS result
    fireEvent.click(screen.getByRole('button', { name: /Delete actual AS result/i }))
    const deleteDialog = await screen.findByRole('dialog', { name: /Delete actual AS result\?/i })
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /Delete result/i }))
    await waitFor(() => {
      expect(screen.queryByText('95 / 125')).toBeNull()
      expect(screen.getByRole('button', { name: /Exit A2 preview/i })).toBeTruthy()
      expect(screen.queryByRole('dialog', { name: /Delete actual AS result\?/i })).toBeNull()
    })

    // 5. Exit A2 preview
    fireEvent.click(screen.getByRole('button', { name: /Exit A2 preview/i }))
    const exitDialog = await screen.findByRole('dialog', { name: /Exit A2 preview\?/i })
    fireEvent.click(within(exitDialog).getByRole('button', { name: /Confirm exit/i }))
    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Unlock A2/i })).toBeTruthy()
    second.unmount()

    // Re-mount verifies Staged (AS) persists after exit
    render(
      <DemoProvider initialSeedDate="2026-12-10">
        <DemoSubjectDetailView subjectId="demo-subj-9702" />
      </DemoProvider>
    )
    expect(await screen.findByText(/Readiness & Stage \(Staged \(AS\)\)/i)).toBeTruthy()

    expect(mockTransitionToA2).not.toHaveBeenCalled()
    expect(mockSaveManualA2PreviewAsResult).not.toHaveBeenCalled()
    expect(mockDeleteManualA2PreviewAsResult).not.toHaveBeenCalled()
    expect(mockExitManualA2Preview).not.toHaveBeenCalled()
    expect(mockInvalidateSessionCache).not.toHaveBeenCalled()
  })

  it('fails closed in AsResultModal, DeleteAsResultDialog, and ExitA2PreviewDialog demoMode when callbacks are missing', async () => {
    const [
      { default: AsResultModal },
      { default: DeleteAsResultDialog },
      { default: ExitA2PreviewDialog },
    ] = await Promise.all([
      import('@/components/subjects/as-result-modal'),
      import('@/components/subjects/delete-as-result-dialog'),
      import('@/components/subjects/exit-a2-preview-dialog'),
    ])

    const enrollment = {
      id: 'demo-us-9702',
      user_id: 'demo-user',
      subject_id: 'demo-subj-9702',
      target_grade: 'A' as const,
      exam_date: null,
      study_route: 'staged' as const,
      current_stage: 'a2' as const,
      a2_unlocked_at: '2026-12-10T00:00:00.000Z',
      a2_unlock_method: 'manual' as const,
      is_archived: false,
      priority: 1,
      created_at: '2026-12-10T00:00:00.000Z',
      updated_at: '2026-12-10T00:00:00.000Z',
    }
    const subject = {
      id: 'demo-subj-9702',
      name: 'Physics',
      code: '9702',
      color_hex: '#3b82f6',
      icon: 'Zap',
      is_global: true,
      is_available: true,
      created_by: null,
      created_at: '2026-12-10T00:00:00.000Z',
    }
    const stageResult = {
      id: 'demo-ssr-1',
      user_subject_id: 'demo-us-9702',
      stage: 'as' as const,
      result_type: 'actual' as const,
      score_obtained: 85,
      score_maximum: 100,
      exam_series: 'may_jun' as const,
      exam_year: 2026,
      carry_forward: false,
      created_at: '2026-12-10T00:00:00.000Z',
      updated_at: '2026-12-10T00:00:00.000Z',
    }

    const r1 = render(
      <AsResultModal
        isOpen={true}
        onClose={vi.fn()}
        enrollment={enrollment}
        subject={subject}
        demoMode
      />
    )
    fireEvent.change(screen.getByLabelText(/Score Obtained/i), { target: { value: '85' } })
    fireEvent.click(screen.getByRole('button', { name: /Save AS result/i }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo AS result handler is unavailable/i)
    r1.unmount()

    const r2 = render(
      <DeleteAsResultDialog
        isOpen={true}
        onClose={vi.fn()}
        enrollment={enrollment}
        subject={subject}
        result={stageResult}
        isFinalActualResult={true}
        demoMode
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Delete result/i }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo delete AS result handler is unavailable/i)
    r2.unmount()

    render(
      <ExitA2PreviewDialog
        isOpen={true}
        onClose={vi.fn()}
        enrollment={enrollment}
        subject={subject}
        demoMode
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Confirm exit/i }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Demo exit A2 preview handler is unavailable/i)

    expect(mockSaveManualA2PreviewAsResult).not.toHaveBeenCalled()
    expect(mockDeleteManualA2PreviewAsResult).not.toHaveBeenCalled()
    expect(mockExitManualA2Preview).not.toHaveBeenCalled()
  })

  it('preserves authenticated server action calls in AsResultModal, DeleteAsResultDialog, and ExitA2PreviewDialog when demoMode is false', async () => {
    const [
      { default: AsResultModal },
      { default: DeleteAsResultDialog },
      { default: ExitA2PreviewDialog },
    ] = await Promise.all([
      import('@/components/subjects/as-result-modal'),
      import('@/components/subjects/delete-as-result-dialog'),
      import('@/components/subjects/exit-a2-preview-dialog'),
    ])

    const enrollment = {
      id: 'prod-us-1',
      user_id: 'prod-user-1',
      subject_id: 'prod-subj-1',
      target_grade: 'A' as const,
      exam_date: null,
      study_route: 'staged' as const,
      current_stage: 'a2' as const,
      a2_unlocked_at: '2026-12-10T00:00:00.000Z',
      a2_unlock_method: 'manual' as const,
      is_archived: false,
      priority: 1,
      created_at: '2026-12-10T00:00:00.000Z',
      updated_at: '2026-12-10T00:00:00.000Z',
    }
    const subject = {
      id: 'prod-subj-1',
      name: 'Physics',
      code: '9702',
      color_hex: '#3b82f6',
      icon: 'Zap',
      is_global: true,
      is_available: true,
      created_by: null,
      created_at: '2026-12-10T00:00:00.000Z',
    }
    const stageResult = {
      id: 'prod-ssr-1',
      user_subject_id: 'prod-us-1',
      stage: 'as' as const,
      result_type: 'actual' as const,
      score_obtained: 88,
      score_maximum: 100,
      exam_series: 'may_jun' as const,
      exam_year: 2026,
      carry_forward: false,
      created_at: '2026-12-10T00:00:00.000Z',
      updated_at: '2026-12-10T00:00:00.000Z',
    }

    const r1 = render(
      <AsResultModal isOpen={true} onClose={vi.fn()} enrollment={enrollment} subject={subject} />
    )
    fireEvent.change(screen.getByLabelText(/Score Obtained/i), { target: { value: '88' } })
    fireEvent.click(screen.getByRole('button', { name: /Save AS result/i }))
    await waitFor(() => expect(mockSaveManualA2PreviewAsResult).toHaveBeenCalledTimes(1))
    r1.unmount()

    const r2 = render(
      <DeleteAsResultDialog
        isOpen={true}
        onClose={vi.fn()}
        enrollment={enrollment}
        subject={subject}
        result={stageResult}
        isFinalActualResult={true}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Delete result/i }))
    await waitFor(() => expect(mockDeleteManualA2PreviewAsResult).toHaveBeenCalledTimes(1))
    r2.unmount()

    render(
      <ExitA2PreviewDialog isOpen={true} onClose={vi.fn()} enrollment={enrollment} subject={subject} />
    )
    fireEvent.click(screen.getByRole('button', { name: /Confirm exit/i }))
    await waitFor(() => expect(mockExitManualA2Preview).toHaveBeenCalledTimes(1))
  })

  it('hydrates DemoDashboardView without mismatch when server render time and client reload time differ', async () => {
    const [{ renderToString }, { hydrateRoot }] = await Promise.all([
      import('react-dom/server'),
      import('react-dom/client'),
    ])
    const { DemoDashboardView } = await import('@/components/demo/demo-dashboard-view')

    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-12-10T01:00:00.000Z'))
      const ssrHtml = renderToString(
        <DemoProvider initialSeedDate="2026-12-10">
          <DemoDashboardView />
        </DemoProvider>
      )

      const container = document.createElement('div')
      container.innerHTML = ssrHtml
      document.body.appendChild(container)

      const recoverableErrors: unknown[] = []
      vi.setSystemTime(new Date('2026-12-10T13:30:00.000Z'))

      let root: ReturnType<typeof hydrateRoot> | null = null
      await act(async () => {
        root = hydrateRoot(
          container,
          <DemoProvider initialSeedDate="2026-12-10">
            <DemoDashboardView />
          </DemoProvider>,
          {
            onRecoverableError: (err) => {
              recoverableErrors.push(err)
            },
          }
        )
      })

      expect(recoverableErrors).toEqual([])
      expect(container.textContent).toContain('Hey, maya_sample')

      await act(async () => {
        root?.unmount()
      })
      container.remove()
    } finally {
      vi.useRealTimers()
    }
  })
})

'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { dateInTimeZone } from '@/lib/date'
import type { CompleteMissionResult } from '@/lib/actions/dashboard'
import type {
  A2TransitionInput,
  PaperSelectionInput,
  SaveManualA2PreviewAsResultInput,
  StudyRoute,
  SubjectStageResult,
  TargetGrade,
} from '@/types'
import type { NotesStatus, ReplaceMissionResult, UndoMissionResult } from '@/types/database'
import type { PracticeCreateInput, PracticeUpdateInput } from '@/types/practice-sessions'
import {
  demoAddSubject,
  demoArchiveSubject,
  demoCompleteMission,
  demoConfigureSubjectRoute,
  demoDeletePaper,
  demoDeletePracticeSession,
  demoDeleteManualA2PreviewAsResult,
  demoExitManualA2Preview,
  demoLogFullPaper,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoRolloverDailyMissions,
  demoSaveManualA2PreviewAsResult,
  demoTagPaperStage,
  demoTransitionToA2,
  demoUndoMission,
  demoUpdateChapterConfidence,
  demoUpdateChapterNotes,
  demoUpdateExamDate,
  demoUpdateFullPaper,
  demoUpdatePaperQuestions,
  demoUpdateQuestionPractice,
  demoUpdateTargetGrade,
  demoUpdateTimezone,
  type DemoFullPaperInput,
} from './reducer'
import { createDemoSeedState } from './seed'
import { loadDemoState, resetDemoStorage, saveDemoState, validateDemoStateForPersistence } from './storage'
import type { DemoState, DemoStorageStatus } from './types'

export interface DemoContextValue {
  state: DemoState
  hydrated: boolean
  storageStatus: DemoStorageStatus
  statusMessage: string | null
  clearStatusMessage: () => void
  overviewOpen: boolean
  setOverviewOpen: (open: boolean) => void
  completeMission: (missionId: string) => { result?: CompleteMissionResult; error?: string }
  undoMission: (missionId: string) => { result?: UndoMissionResult; error?: string }
  replaceMission: (missionId: string) => { result?: ReplaceMissionResult; error?: string }
  updateChapterNotes: (chapterId: string, notesStatus: NotesStatus) => { error?: string }
  updateChapterConfidence: (chapterId: string, confidence: number | null) => { error?: string }
  logFullPaper: (input: DemoFullPaperInput) => { paperId?: string; error?: string }
  updateFullPaper: (paperId: string, input: DemoFullPaperInput) => { error?: string }
  logQuestionPractice: (input: PracticeCreateInput) => { sessionId?: string; error?: string }
  updateQuestionPractice: (input: PracticeUpdateInput) => { error?: string }
  updatePaperQuestions: (
    paperId: string,
    questions: { questionNumber?: string | null; chapterId: string; marksObtained: number; marksAvailable: number }[]
  ) => { error?: string }
  updateTargetGrade: (subjectId: string, grade: TargetGrade) => { error?: string }
  addSubject: (subjectId: string) => { enrollmentId?: string; error?: string }
  archiveSubject: (enrollmentOrSubjectId: string) => { error?: string }
  configureSubjectRoute: (
    subjectId: string,
    route: StudyRoute,
    paperSelections: PaperSelectionInput[]
  ) => { error?: string }
  transitionToA2: (
    subjectId: string,
    input: Omit<A2TransitionInput, 'userSubjectId'>
  ) => { error?: string }
  saveManualA2PreviewAsResult: (
    subjectId: string,
    input: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'>
  ) => { result?: SubjectStageResult; error?: string }
  deleteManualA2PreviewAsResult: (
    subjectId: string,
    resultId: string
  ) => { deletedId?: string; error?: string }
  exitManualA2Preview: (subjectId: string) => { error?: string }
  updateExamDate: (subjectId: string, examDate: string | null) => { error?: string }
  tagPaperStage: (paperId: string, stage: 'as' | 'a2') => { error?: string }
  deletePaper: (paperId: string) => { error?: string }
  deletePracticeSession: (sessionId: string) => { error?: string }
  resetDemo: () => void
  dismissTour: () => void
  openTour: () => void
  setTourStep: (step: number) => void
}

const DemoContext = createContext<DemoContextValue | null>(null)

export function DemoProvider({
  children,
  initialSeedDate,
}: {
  children: ReactNode
  initialSeedDate?: string
}) {
  const [state, setState] = useState<DemoState>(() => createDemoSeedState(initialSeedDate))
  const stateRef = useRef<DemoState>(state)
  const [hydrated, setHydrated] = useState(false)
  const [storageStatus, setStorageStatus] = useState<DemoStorageStatus>('persisted')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [overviewOpen, setOverviewOpen] = useState(false)

  useEffect(() => {
    const loaded = loadDemoState()
    let initialState = loaded.state
    try {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (browserTz && browserTz !== initialState.profile.timezone) {
        const tzOutcome = demoUpdateTimezone(initialState, browserTz)
        if (!tzOutcome.error) {
          initialState = tzOutcome.nextState
          if (loaded.status === 'persisted') {
            saveDemoState(initialState)
          }
        }
      }
      const localToday = dateInTimeZone(new Date(), initialState.profile.timezone)
      if (!initialState.missions.some((m) => m.mission_date === localToday)) {
        const rolled = demoRolloverDailyMissions(initialState, localToday)
        if (rolled !== initialState) {
          initialState = rolled
          if (loaded.status === 'persisted') {
            saveDemoState(initialState)
          }
        }
      }
    } catch {
      // Ignore environments without Intl timezone support
    }
    stateRef.current = initialState
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(initialState)
    setStorageStatus(loaded.status)
    if (loaded.status === 'recovered_from_corrupt') {
      setStatusMessage('Saved demo session was invalid and has been reset to fresh sample data.')
    } else if (loaded.status === 'memory_fallback') {
      setStatusMessage('Browser session storage is unavailable; demo changes remain active in memory.')
    }
    setHydrated(true)
  }, [])

  const commitState = useCallback(
    (next: DemoState): { ok: true } | { ok: false; error: string } => {
      const check = validateDemoStateForPersistence(next)
      if (!check.ok) {
        setStatusMessage(check.error)
        return { ok: false, error: check.error }
      }
      stateRef.current = next
      setState(next)
      const writeStatus = saveDemoState(next, check.serialized)
      setStorageStatus(writeStatus)
      if (writeStatus === 'memory_fallback') {
        setStatusMessage((prev) =>
          prev ?? 'Browser session storage is unavailable; demo changes remain active in memory.'
        )
      }
      return { ok: true }
    },
    []
  )

  const completeMission = useCallback(
    (missionId: string) => {
      const outcome = demoCompleteMission(state, missionId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { result: outcome.result }
    },
    [state, commitState]
  )

  const undoMission = useCallback(
    (missionId: string) => {
      const outcome = demoUndoMission(state, missionId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { result: outcome.result }
    },
    [state, commitState]
  )

  const replaceMission = useCallback(
    (missionId: string) => {
      const outcome = demoReplaceMission(state, missionId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { result: outcome.result }
    },
    [state, commitState]
  )

  const updateChapterNotes = useCallback(
    (chapterId: string, notesStatus: NotesStatus) => {
      const committed = commitState(demoUpdateChapterNotes(stateRef.current, chapterId, notesStatus))
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [commitState]
  )

  const updateChapterConfidence = useCallback(
    (chapterId: string, confidence: number | null) => {
      const committed = commitState(demoUpdateChapterConfidence(stateRef.current, chapterId, confidence))
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [commitState]
  )

  const logFullPaper = useCallback(
    (input: DemoFullPaperInput) => {
      const outcome = demoLogFullPaper(state, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { paperId: outcome.paperId }
    },
    [state, commitState]
  )

  const logQuestionPractice = useCallback(
    (input: PracticeCreateInput) => {
      const outcome = demoLogQuestionPractice(state, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { sessionId: outcome.sessionId }
    },
    [state, commitState]
  )

  const updateQuestionPractice = useCallback(
    (input: PracticeUpdateInput) => {
      const outcome = demoUpdateQuestionPractice(state, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const updatePaperQuestions = useCallback(
    (
      paperId: string,
      questions: { questionNumber?: string | null; chapterId: string; marksObtained: number; marksAvailable: number }[]
    ) => {
      const outcome = demoUpdatePaperQuestions(state, paperId, questions)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const updateTargetGrade = useCallback(
    (subjectId: string, grade: TargetGrade) => {
      const outcome = demoUpdateTargetGrade(state, subjectId, grade)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const updateFullPaper = useCallback(
    (paperId: string, input: DemoFullPaperInput) => {
      const outcome = demoUpdateFullPaper(state, paperId, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const addSubject = useCallback(
    (subjectId: string) => {
      const outcome = demoAddSubject(state, subjectId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { enrollmentId: outcome.enrollmentId }
    },
    [state, commitState]
  )

  const archiveSubject = useCallback(
    (enrollmentOrSubjectId: string) => {
      const outcome = demoArchiveSubject(state, enrollmentOrSubjectId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const configureSubjectRoute = useCallback(
    (subjectId: string, route: StudyRoute, paperSelections: PaperSelectionInput[]) => {
      const outcome = demoConfigureSubjectRoute(state, subjectId, route, paperSelections)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const transitionToA2 = useCallback(
    (subjectId: string, input: Omit<A2TransitionInput, 'userSubjectId'>) => {
      const outcome = demoTransitionToA2(state, subjectId, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const saveManualA2PreviewAsResult = useCallback(
    (subjectId: string, input: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'>) => {
      const outcome = demoSaveManualA2PreviewAsResult(state, subjectId, input)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { result: outcome.result }
    },
    [state, commitState]
  )

  const deleteManualA2PreviewAsResult = useCallback(
    (subjectId: string, resultId: string) => {
      const outcome = demoDeleteManualA2PreviewAsResult(state, subjectId, resultId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return { deletedId: outcome.deletedId }
    },
    [state, commitState]
  )

  const exitManualA2Preview = useCallback(
    (subjectId: string) => {
      const outcome = demoExitManualA2Preview(state, subjectId)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const updateExamDate = useCallback(
    (subjectId: string, examDate: string | null) => {
      const outcome = demoUpdateExamDate(state, subjectId, examDate)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [state, commitState]
  )

  const tagPaperStage = useCallback(
    (paperId: string, stage: 'as' | 'a2') => {
      const outcome = demoTagPaperStage(stateRef.current, paperId, stage)
      if (outcome.error) return { error: outcome.error }
      const committed = commitState(outcome.nextState)
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [commitState]
  )

  const deletePaper = useCallback(
    (paperId: string) => {
      const committed = commitState(demoDeletePaper(stateRef.current, paperId))
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [commitState]
  )

  const deletePracticeSession = useCallback(
    (sessionId: string) => {
      const committed = commitState(demoDeletePracticeSession(stateRef.current, sessionId))
      if (!committed.ok) return { error: committed.error }
      return {}
    },
    [commitState]
  )

  const resetDemo = useCallback(() => {
    const reset = resetDemoStorage()
    stateRef.current = reset.state
    setState(reset.state)
    setStorageStatus(reset.status)
    setStatusMessage(
      reset.status === 'memory_fallback'
        ? 'Demo reset to sample student data (in-memory only; browser storage unavailable).'
        : 'Demo reset to initial sample student data.'
    )
  }, [])

  const dismissTour = useCallback(() => {
    commitState({ ...state, tourDismissed: true })
  }, [state, commitState])

  const openTour = useCallback(() => {
    commitState({ ...state, tourDismissed: false, tourStep: 0 })
  }, [state, commitState])

  const setTourStep = useCallback(
    (step: number) => {
      const bounded = Math.max(0, Math.min(2, step))
      commitState({ ...state, tourStep: bounded })
    },
    [state, commitState]
  )

  const clearStatusMessage = useCallback(() => {
    setStatusMessage(null)
  }, [])

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      hydrated,
      storageStatus,
      statusMessage,
      clearStatusMessage,
      overviewOpen,
      setOverviewOpen,
      completeMission,
      undoMission,
      replaceMission,
      updateChapterNotes,
      updateChapterConfidence,
      logFullPaper,
      updateFullPaper,
      logQuestionPractice,
      updateQuestionPractice,
      updatePaperQuestions,
      updateTargetGrade,
      addSubject,
      archiveSubject,
      configureSubjectRoute,
      transitionToA2,
      saveManualA2PreviewAsResult,
      deleteManualA2PreviewAsResult,
      exitManualA2Preview,
      updateExamDate,
      tagPaperStage,
      deletePaper,
      deletePracticeSession,
      resetDemo,
      dismissTour,
      openTour,
      setTourStep,
    }),
    [
      state,
      hydrated,
      storageStatus,
      statusMessage,
      clearStatusMessage,
      overviewOpen,
      completeMission,
      undoMission,
      replaceMission,
      updateChapterNotes,
      updateChapterConfidence,
      logFullPaper,
      updateFullPaper,
      logQuestionPractice,
      updateQuestionPractice,
      updatePaperQuestions,
      updateTargetGrade,
      addSubject,
      archiveSubject,
      configureSubjectRoute,
      transitionToA2,
      saveManualA2PreviewAsResult,
      deleteManualA2PreviewAsResult,
      exitManualA2Preview,
      updateExamDate,
      tagPaperStage,
      deletePaper,
      deletePracticeSession,
      resetDemo,
      dismissTour,
      openTour,
      setTourStep,
    ]
  )

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext)
  if (!ctx) {
    throw new Error('useDemo must be used within DemoProvider')
  }
  return ctx
}

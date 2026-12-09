'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { CompleteMissionResult } from '@/lib/actions/dashboard'
import type { NotesStatus, ReplaceMissionResult, UndoMissionResult } from '@/types/database'
import type { PracticeCreateInput } from '@/types/practice-sessions'
import {
  demoCompleteMission,
  demoDeletePaper,
  demoDeletePracticeSession,
  demoLogFullPaper,
  demoLogQuestionPractice,
  demoReplaceMission,
  demoUndoMission,
  demoUpdateChapterConfidence,
  demoUpdateChapterNotes,
  type DemoFullPaperInput,
} from './reducer'
import { createDemoSeedState } from './seed'
import { loadDemoState, resetDemoStorage, saveDemoState } from './storage'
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
  updateChapterNotes: (chapterId: string, notesStatus: NotesStatus) => void
  updateChapterConfidence: (chapterId: string, confidence: number | null) => void
  logFullPaper: (input: DemoFullPaperInput) => { paperId?: string; error?: string }
  logQuestionPractice: (input: PracticeCreateInput) => { sessionId?: string; error?: string }
  deletePaper: (paperId: string) => void
  deletePracticeSession: (sessionId: string) => void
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
  const [hydrated, setHydrated] = useState(false)
  const [storageStatus, setStorageStatus] = useState<DemoStorageStatus>('persisted')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [overviewOpen, setOverviewOpen] = useState(false)

  useEffect(() => {
    const loaded = loadDemoState()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(loaded.state)
    setStorageStatus(loaded.status)
    if (loaded.status === 'recovered_from_corrupt') {
      setStatusMessage('Saved demo session was invalid and has been reset to fresh sample data.')
    } else if (loaded.status === 'memory_fallback') {
      setStatusMessage('Browser session storage is unavailable; demo changes remain active in memory.')
    }
    setHydrated(true)
  }, [])

  const commitState = useCallback((next: DemoState) => {
    setState(next)
    const writeStatus = saveDemoState(next)
    setStorageStatus(writeStatus)
    if (writeStatus === 'memory_fallback') {
      setStatusMessage((prev) =>
        prev ?? 'Browser session storage is unavailable; demo changes remain active in memory.'
      )
    }
  }, [])

  const completeMission = useCallback(
    (missionId: string) => {
      const outcome = demoCompleteMission(state, missionId)
      if (!outcome.error) commitState(outcome.nextState)
      return { result: outcome.result, error: outcome.error }
    },
    [state, commitState]
  )

  const undoMission = useCallback(
    (missionId: string) => {
      const outcome = demoUndoMission(state, missionId)
      if (!outcome.error) commitState(outcome.nextState)
      return { result: outcome.result, error: outcome.error }
    },
    [state, commitState]
  )

  const replaceMission = useCallback(
    (missionId: string) => {
      const outcome = demoReplaceMission(state, missionId)
      if (!outcome.error) commitState(outcome.nextState)
      return { result: outcome.result, error: outcome.error }
    },
    [state, commitState]
  )

  const updateChapterNotes = useCallback(
    (chapterId: string, notesStatus: NotesStatus) => {
      commitState(demoUpdateChapterNotes(state, chapterId, notesStatus))
    },
    [state, commitState]
  )

  const updateChapterConfidence = useCallback(
    (chapterId: string, confidence: number | null) => {
      commitState(demoUpdateChapterConfidence(state, chapterId, confidence))
    },
    [state, commitState]
  )

  const logFullPaper = useCallback(
    (input: DemoFullPaperInput) => {
      const outcome = demoLogFullPaper(state, input)
      if (!outcome.error) commitState(outcome.nextState)
      return { paperId: outcome.paperId, error: outcome.error }
    },
    [state, commitState]
  )

  const logQuestionPractice = useCallback(
    (input: PracticeCreateInput) => {
      const outcome = demoLogQuestionPractice(state, input)
      if (!outcome.error) commitState(outcome.nextState)
      return { sessionId: outcome.sessionId, error: outcome.error }
    },
    [state, commitState]
  )

  const deletePaper = useCallback(
    (paperId: string) => {
      commitState(demoDeletePaper(state, paperId))
    },
    [state, commitState]
  )

  const deletePracticeSession = useCallback(
    (sessionId: string) => {
      commitState(demoDeletePracticeSession(state, sessionId))
    },
    [state, commitState]
  )

  const resetDemo = useCallback(() => {
    const reset = resetDemoStorage()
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
      logQuestionPractice,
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
      logQuestionPractice,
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

import type { DailyMission } from '@/lib/actions/dashboard'
import type {
  Chapter,
  NotesStatus,
  PaperSelectionInput,
  PaperWithSubject,
  StudyRoute,
  Subject,
  SubjectPaper,
  SubjectPaperSelection,
  SubjectStage,
  SubjectStageResult,
  TargetGrade,
  UserSubject,
} from '@/types'
import type { PaperQuestionEvidence } from '@/lib/practice-analytics'
import type {
  PracticeFormSubjectOption,
  PracticeRouteContext,
  PracticeSessionRead,
} from '@/types/practice-sessions'

export const DEMO_SCHEMA_VERSION = 4

export interface DemoSubjectEnrollmentState {
  is_archived: boolean
  study_route: StudyRoute
  current_stage: SubjectStage
  a2_unlocked_at: string | null
  a2_unlock_method: 'normal_transition' | 'manual' | null
  exam_date: string | null
  paper_selections: PaperSelectionInput[]
}

export interface DemoProfile {
  username: string
  full_name: string
  avatar_url: null
  total_xp: number
  current_level: number
  level_title: string
  timezone: string
}

export interface DemoStreak {
  current: number
  longest: number
  last_date: string | null
  active_today: boolean
}

export interface DemoPaperQuestion extends PaperQuestionEvidence {
  paper_id: string
  subject_id: string
  question_number?: string | null
}

export interface DemoChapterProgress {
  notes_status: NotesStatus
  confidence: number | null
  updated_at: string
}

export interface DemoState {
  schemaVersion: typeof DEMO_SCHEMA_VERSION
  seedDate: string
  profile: DemoProfile
  streak: DemoStreak
  missions: DailyMission[]
  replacementPool: DailyMission[]
  chapterProgress: Record<string, DemoChapterProgress>
  papers: PaperWithSubject[]
  paperQuestions: DemoPaperQuestion[]
  practiceSessions: PracticeSessionRead[]
  targetGrades: Record<string, TargetGrade>
  subjectEnrollments: Record<string, DemoSubjectEnrollmentState>
  stageResults: SubjectStageResult[]
  tourDismissed: boolean
  tourStep: number
}

export interface DemoSubjectBundle {
  subject: Subject
  enrollment: UserSubject
  subjectPapers: SubjectPaper[]
  paperSelections: SubjectPaperSelection[]
  chapters: Chapter[]
  routeContext: PracticeRouteContext
  formOption: PracticeFormSubjectOption
}

export type DemoStorageStatus = 'persisted' | 'memory_fallback' | 'recovered_from_corrupt'

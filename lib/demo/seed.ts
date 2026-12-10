import type { DailyMission } from '@/lib/actions/dashboard'
import { dateInTimeZone } from '@/lib/date'
import { computeLevel, computeLevelTitle } from '@/lib/xp'
import { withPracticeEligibility } from '@/lib/practice-analytics'
import type {
  Chapter,
  PaperSelectionInput,
  PaperWithSubject,
  Subject,
  SubjectPaper,
  SubjectPaperSelection,
  UserSubject,
} from '@/types'
import type { PracticeRouteContext, PracticeSessionRead } from '@/types/practice-sessions'
import {
  DEMO_SCHEMA_VERSION,
  type DemoChapterProgress,
  type DemoPaperQuestion,
  type DemoState,
  type DemoSubjectBundle,
  type DemoSubjectEnrollmentState,
} from './types'

export const DEMO_USER_ID = 'demo-sample-student'
export const DEMO_TIMEZONE = 'Asia/Singapore'

function addDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

export function buildDefaultDemoSubjectEnrollments(
  referenceDate = dateInTimeZone(new Date(), DEMO_TIMEZONE)
): Record<string, DemoSubjectEnrollmentState> {
  return {
    'demo-subj-9709': {
      is_archived: false,
      study_route: 'staged',
      current_stage: 'a2',
      a2_unlocked_at: `${addDays(referenceDate, -30)}T08:00:00.000Z`,
      a2_unlock_method: 'normal_transition',
      exam_date: addDays(referenceDate, 44),
      paper_selections: [
        { component_name: 'Pure 1', paper_number: 1, stage: 'as' },
        { component_name: 'Statistics 1', paper_number: 5, stage: 'as' },
        { component_name: 'Pure 3', paper_number: 3, stage: 'a2' },
        { component_name: 'Mechanics', paper_number: 4, stage: 'a2' },
      ],
    },
    'demo-subj-9702': {
      is_archived: false,
      study_route: 'staged',
      current_stage: 'as',
      a2_unlocked_at: null,
      a2_unlock_method: null,
      exam_date: addDays(referenceDate, 29),
      paper_selections: [
        { component_name: 'Multiple Choice (AS)', paper_number: 1, stage: 'as' },
        { component_name: 'AS Level Structured Questions', paper_number: 2, stage: 'as' },
        { component_name: 'Advanced Practical Skills', paper_number: 3, stage: 'as' },
        { component_name: 'A Level Structured Questions', paper_number: 4, stage: 'a2' },
        { component_name: 'Planning, Analysis and Evaluation', paper_number: 5, stage: 'a2' },
      ],
    },
    'demo-subj-9701': {
      is_archived: false,
      study_route: 'full_level',
      current_stage: 'full',
      a2_unlocked_at: `${addDays(referenceDate, -45)}T08:00:00.000Z`,
      a2_unlock_method: 'normal_transition',
      exam_date: addDays(referenceDate, 57),
      paper_selections: [
        { component_name: 'Multiple Choice (AS)', paper_number: 1, stage: 'as' },
        { component_name: 'AS Level Structured Questions', paper_number: 2, stage: 'as' },
        { component_name: 'Advanced Practical Skills', paper_number: 3, stage: 'as' },
        { component_name: 'A Level Structured Questions', paper_number: 4, stage: 'a2' },
        { component_name: 'Planning, Analysis and Evaluation', paper_number: 5, stage: 'a2' },
      ],
    },
  }
}

export function buildDemoCatalogue(
  referenceDate = dateInTimeZone(new Date(), DEMO_TIMEZONE),
  subjectEnrollments?: Record<string, DemoSubjectEnrollmentState>,
  options?: { includeArchived?: boolean; includeUnenrolled?: boolean }
): DemoSubjectBundle[] {
  const ts = `${referenceDate}T08:00:00.000Z`
  const defaults = buildDefaultDemoSubjectEnrollments(referenceDate)
  const enrollmentMap = subjectEnrollments ?? defaults

  // ── 1. Mathematics (9709) — Staged, A2 stage ─────────────────────────────
  const mathSubject: Subject = {
    id: 'demo-subj-9709',
    name: 'Mathematics',
    code: '9709',
    color_hex: '#67c8ff',
    icon: 'Calculator',
    is_global: true,
    is_available: true,
    created_by: null,
    created_at: ts,
  }
  const mathEnrollment: UserSubject = {
    id: 'demo-enr-9709',
    user_id: DEMO_USER_ID,
    subject_id: mathSubject.id,
    exam_date: addDays(referenceDate, 44),
    target_grade: 'A*',
    priority: 1,
    is_archived: false,
    study_route: 'staged',
    current_stage: 'a2',
    a2_unlocked_at: `${addDays(referenceDate, -30)}T08:00:00.000Z`,
    a2_unlock_method: 'normal_transition',
    created_at: ts,
    updated_at: ts,
  }
  const mathPapers: SubjectPaper[] = [
    { id: 'demo-sp-9709-p1', subject_id: mathSubject.id, paper_number: 1, code_suffix: 'P1', name: 'Pure 1', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9709-p2', subject_id: mathSubject.id, paper_number: 2, code_suffix: 'P2', name: 'Pure 2', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9709-p3', subject_id: mathSubject.id, paper_number: 3, code_suffix: 'P3', name: 'Pure 3', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9709-p4', subject_id: mathSubject.id, paper_number: 4, code_suffix: 'P4', name: 'Mechanics', stage_behavior: 'route_dependent', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9709-p5', subject_id: mathSubject.id, paper_number: 5, code_suffix: 'P5', name: 'Statistics 1', stage_behavior: 'route_dependent', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9709-p6', subject_id: mathSubject.id, paper_number: 6, code_suffix: 'P6', name: 'Statistics 2', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
  ]
  const mathSelections: SubjectPaperSelection[] = [
    { id: 'demo-sel-9709-1', user_subject_id: mathEnrollment.id, stage: 'as', component_name: 'Pure 1', paper_number: 1, subject_paper_id: 'demo-sp-9709-p1', created_at: ts },
    { id: 'demo-sel-9709-2', user_subject_id: mathEnrollment.id, stage: 'as', component_name: 'Statistics 1', paper_number: 5, subject_paper_id: 'demo-sp-9709-p5', created_at: ts },
    { id: 'demo-sel-9709-3', user_subject_id: mathEnrollment.id, stage: 'a2', component_name: 'Pure 3', paper_number: 3, subject_paper_id: 'demo-sp-9709-p3', created_at: ts },
    { id: 'demo-sel-9709-4', user_subject_id: mathEnrollment.id, stage: 'a2', component_name: 'Mechanics', paper_number: 4, subject_paper_id: 'demo-sp-9709-p4', created_at: ts },
  ]
  const mathChapters: Chapter[] = [
    { id: 'demo-ch-9709-1', subject_id: mathSubject.id, title: 'Quadratics & Functions', number: 1, component: 'Pure 1', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9709-2', subject_id: mathSubject.id, title: 'Differentiation & Integration (P1)', number: 2, component: 'Pure 1', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9709-3', subject_id: mathSubject.id, title: 'Probability & Discrete Distributions', number: 3, component: 'Statistics 1', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
    { id: 'demo-ch-9709-4', subject_id: mathSubject.id, title: 'Normal Distribution', number: 4, component: 'Statistics 1', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
    { id: 'demo-ch-9709-5', subject_id: mathSubject.id, title: 'Differential Equations & Vectors', number: 5, component: 'Pure 3', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
    { id: 'demo-ch-9709-6', subject_id: mathSubject.id, title: 'Complex Numbers & Integration', number: 6, component: 'Pure 3', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
    { id: 'demo-ch-9709-7', subject_id: mathSubject.id, title: 'Kinematics & Newton’s Laws', number: 7, component: 'Mechanics', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
    { id: 'demo-ch-9709-8', subject_id: mathSubject.id, title: 'Logarithmic, Exponential & Trigonometry (P2)', number: 8, component: 'Pure 2', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
    { id: 'demo-ch-9709-9', subject_id: mathSubject.id, title: 'Poisson Distribution & Hypothesis Testing (S2)', number: 9, component: 'Statistics 2', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
  ]
  const mathChapterPaperMap: Record<string, string[]> = {
    'demo-ch-9709-1': ['demo-sp-9709-p1'],
    'demo-ch-9709-2': ['demo-sp-9709-p1'],
    'demo-ch-9709-3': ['demo-sp-9709-p5'],
    'demo-ch-9709-4': ['demo-sp-9709-p5'],
    'demo-ch-9709-5': ['demo-sp-9709-p3'],
    'demo-ch-9709-6': ['demo-sp-9709-p3'],
    'demo-ch-9709-7': ['demo-sp-9709-p4'],
    'demo-ch-9709-8': ['demo-sp-9709-p2'],
    'demo-ch-9709-9': ['demo-sp-9709-p6'],
  }

  // ── 2. Physics (9702) — Staged, AS stage (A2 locked) ─────────────────────
  const physicsSubject: Subject = {
    id: 'demo-subj-9702',
    name: 'Physics',
    code: '9702',
    color_hex: '#63d6ad',
    icon: 'Zap',
    is_global: true,
    is_available: true,
    created_by: null,
    created_at: ts,
  }
  const physicsEnrollment: UserSubject = {
    id: 'demo-enr-9702',
    user_id: DEMO_USER_ID,
    subject_id: physicsSubject.id,
    exam_date: addDays(referenceDate, 29),
    target_grade: 'A',
    priority: 2,
    is_archived: false,
    study_route: 'staged',
    current_stage: 'as',
    a2_unlocked_at: null,
    a2_unlock_method: null,
    created_at: ts,
    updated_at: ts,
  }
  const physicsPapers: SubjectPaper[] = [
    { id: 'demo-sp-9702-p1', subject_id: physicsSubject.id, paper_number: 1, code_suffix: 'P1', name: 'AS Multiple Choice', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9702-p2', subject_id: physicsSubject.id, paper_number: 2, code_suffix: 'P2', name: 'AS Structured Questions', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9702-p3', subject_id: physicsSubject.id, paper_number: 3, code_suffix: 'P3', name: 'Advanced Practical Skills', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9702-p4', subject_id: physicsSubject.id, paper_number: 4, code_suffix: 'P4', name: 'A2 Structured Questions', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9702-p5', subject_id: physicsSubject.id, paper_number: 5, code_suffix: 'P5', name: 'Planning, Analysis & Evaluation', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
  ]
  const physicsSelections: SubjectPaperSelection[] = [
    { id: 'demo-sel-9702-1', user_subject_id: physicsEnrollment.id, stage: 'as', component_name: 'AS Core', paper_number: 1, subject_paper_id: 'demo-sp-9702-p1', created_at: ts },
    { id: 'demo-sel-9702-2', user_subject_id: physicsEnrollment.id, stage: 'as', component_name: 'AS Core', paper_number: 2, subject_paper_id: 'demo-sp-9702-p2', created_at: ts },
  ]
  const physicsChapters: Chapter[] = [
    { id: 'demo-ch-9702-1', subject_id: physicsSubject.id, title: 'Kinematics & Dynamics', number: 1, component: 'AS Core', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9702-2', subject_id: physicsSubject.id, title: 'Waves & Superposition', number: 2, component: 'AS Core', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9702-3', subject_id: physicsSubject.id, title: 'Electricity & D.C. Circuits', number: 3, component: 'AS Core', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9702-4', subject_id: physicsSubject.id, title: 'Electric & Magnetic Fields (A2)', number: 4, component: 'A2 Core', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
  ]
  const physicsChapterPaperMap: Record<string, string[]> = {
    'demo-ch-9702-1': ['demo-sp-9702-p1', 'demo-sp-9702-p2'],
    'demo-ch-9702-2': ['demo-sp-9702-p1', 'demo-sp-9702-p2'],
    'demo-ch-9702-3': ['demo-sp-9702-p1', 'demo-sp-9702-p2'],
    'demo-ch-9702-4': ['demo-sp-9702-p4'],
  }

  // ── 3. Chemistry (9701) — Full Level ─────────────────────────────────────
  const chemSubject: Subject = {
    id: 'demo-subj-9701',
    name: 'Chemistry',
    code: '9701',
    color_hex: '#ffb454',
    icon: 'FlaskConical',
    is_global: true,
    is_available: true,
    created_by: null,
    created_at: ts,
  }
  const chemEnrollment: UserSubject = {
    id: 'demo-enr-9701',
    user_id: DEMO_USER_ID,
    subject_id: chemSubject.id,
    exam_date: addDays(referenceDate, 57),
    target_grade: 'A',
    priority: 3,
    is_archived: false,
    study_route: 'full_level',
    current_stage: 'full',
    a2_unlocked_at: `${addDays(referenceDate, -45)}T08:00:00.000Z`,
    a2_unlock_method: 'normal_transition',
    created_at: ts,
    updated_at: ts,
  }
  const chemPapers: SubjectPaper[] = [
    { id: 'demo-sp-9701-p1', subject_id: chemSubject.id, paper_number: 1, code_suffix: 'P1', name: 'AS Multiple Choice', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9701-p2', subject_id: chemSubject.id, paper_number: 2, code_suffix: 'P2', name: 'AS Structured Questions', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9701-p3', subject_id: chemSubject.id, paper_number: 3, code_suffix: 'P3', name: 'Advanced Practical Skills', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9701-p4', subject_id: chemSubject.id, paper_number: 4, code_suffix: 'P4', name: 'A2 Structured Questions', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9701-p5', subject_id: chemSubject.id, paper_number: 5, code_suffix: 'P5', name: 'Planning, Analysis & Evaluation', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
  ]
  const chemSelections: SubjectPaperSelection[] = [
    { id: 'demo-sel-9701-1', user_subject_id: chemEnrollment.id, stage: 'as', component_name: 'AS Physical', paper_number: 1, subject_paper_id: 'demo-sp-9701-p1', created_at: ts },
    { id: 'demo-sel-9701-2', user_subject_id: chemEnrollment.id, stage: 'as', component_name: 'AS Organic', paper_number: 2, subject_paper_id: 'demo-sp-9701-p2', created_at: ts },
    { id: 'demo-sel-9701-3', user_subject_id: chemEnrollment.id, stage: 'a2', component_name: 'A2 Physical', paper_number: 4, subject_paper_id: 'demo-sp-9701-p4', created_at: ts },
  ]
  const chemChapters: Chapter[] = [
    { id: 'demo-ch-9701-1', subject_id: chemSubject.id, title: 'Chemical Energetics', number: 1, component: 'AS Physical', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9701-2', subject_id: chemSubject.id, title: 'Hydrocarbons & Halogenoalkanes', number: 2, component: 'AS Organic', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9701-3', subject_id: chemSubject.id, title: 'Reaction Kinetics & Equilibria (A2)', number: 3, component: 'A2 Physical', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
    { id: 'demo-ch-9701-4', subject_id: chemSubject.id, title: 'Carboxylic Acids & Arenes (A2)', number: 4, component: 'A2 Organic', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
  ]
  const chemChapterPaperMap: Record<string, string[]> = {
    'demo-ch-9701-1': ['demo-sp-9701-p1', 'demo-sp-9701-p2'],
    'demo-ch-9701-2': ['demo-sp-9701-p1', 'demo-sp-9701-p2'],
    'demo-ch-9701-3': ['demo-sp-9701-p4'],
    'demo-ch-9701-4': ['demo-sp-9701-p4'],
  }

  // ── 4. Further Mathematics (9231) — Optional Demo Subject ────────────────
  const fmSubject: Subject = {
    id: 'demo-subj-9231',
    name: 'Further Mathematics',
    code: '9231',
    color_hex: '#c084fc',
    icon: 'Sigma',
    is_global: true,
    is_available: true,
    created_by: null,
    created_at: ts,
  }
  const fmEnrollment: UserSubject = {
    id: 'demo-enr-9231',
    user_id: DEMO_USER_ID,
    subject_id: fmSubject.id,
    exam_date: null,
    target_grade: 'A',
    priority: 4,
    is_archived: false,
    study_route: 'staged',
    current_stage: 'as',
    a2_unlocked_at: null,
    a2_unlock_method: null,
    created_at: ts,
    updated_at: ts,
  }
  const fmPapers: SubjectPaper[] = [
    { id: 'demo-sp-9231-p1', subject_id: fmSubject.id, paper_number: 1, code_suffix: 'P1', name: 'Further Pure 1', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9231-p2', subject_id: fmSubject.id, paper_number: 2, code_suffix: 'P2', name: 'Further Pure 2', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9231-p3', subject_id: fmSubject.id, paper_number: 3, code_suffix: 'P3', name: 'Further Mechanics', stage_behavior: 'route_dependent', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9231-p4', subject_id: fmSubject.id, paper_number: 4, code_suffix: 'P4', name: 'Further Probability & Statistics', stage_behavior: 'route_dependent', default_stage: 'a2', created_at: ts },
  ]
  const fmSelections: SubjectPaperSelection[] = [
    { id: 'demo-sel-9231-1', user_subject_id: fmEnrollment.id, stage: 'as', component_name: 'Further Pure 1', paper_number: 1, subject_paper_id: 'demo-sp-9231-p1', created_at: ts },
    { id: 'demo-sel-9231-2', user_subject_id: fmEnrollment.id, stage: 'as', component_name: 'Further Mechanics', paper_number: 3, subject_paper_id: 'demo-sp-9231-p3', created_at: ts },
    { id: 'demo-sel-9231-3', user_subject_id: fmEnrollment.id, stage: 'a2', component_name: 'Further Pure 2', paper_number: 2, subject_paper_id: 'demo-sp-9231-p2', created_at: ts },
    { id: 'demo-sel-9231-4', user_subject_id: fmEnrollment.id, stage: 'a2', component_name: 'Further Probability & Statistics', paper_number: 4, subject_paper_id: 'demo-sp-9231-p4', created_at: ts },
  ]
  const fmChapters: Chapter[] = [
    { id: 'demo-ch-9231-1', subject_id: fmSubject.id, title: 'Roots of Polynomials & Rational Functions', number: 1, component: 'Further Pure 1', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9231-2', subject_id: fmSubject.id, title: 'Momentum, Impulse & Circular Motion', number: 2, component: 'Further Mechanics', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
    { id: 'demo-ch-9231-3', subject_id: fmSubject.id, title: 'Hyperbolic Functions & Second-Order ODEs', number: 3, component: 'Further Pure 2', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
    { id: 'demo-ch-9231-4', subject_id: fmSubject.id, title: 'Continuous Random Variables & Chi-Squared Tests', number: 4, component: 'Further Probability & Statistics', description: null, is_global: true, is_active: true, stage: 'route_dependent', created_at: ts },
  ]
  const fmChapterPaperMap: Record<string, string[]> = {
    'demo-ch-9231-1': ['demo-sp-9231-p1'],
    'demo-ch-9231-2': ['demo-sp-9231-p3'],
    'demo-ch-9231-3': ['demo-sp-9231-p2'],
    'demo-ch-9231-4': ['demo-sp-9231-p4'],
  }

  // ── 5. Computer Science (9618) — Optional Demo Subject ───────────────────
  const csSubject: Subject = {
    id: 'demo-subj-9618',
    name: 'Computer Science',
    code: '9618',
    color_hex: '#f472b6',
    icon: 'Cpu',
    is_global: true,
    is_available: true,
    created_by: null,
    created_at: ts,
  }
  const csEnrollment: UserSubject = {
    id: 'demo-enr-9618',
    user_id: DEMO_USER_ID,
    subject_id: csSubject.id,
    exam_date: null,
    target_grade: 'A',
    priority: 5,
    is_archived: false,
    study_route: 'staged',
    current_stage: 'as',
    a2_unlocked_at: null,
    a2_unlock_method: null,
    created_at: ts,
    updated_at: ts,
  }
  const csPapers: SubjectPaper[] = [
    { id: 'demo-sp-9618-p1', subject_id: csSubject.id, paper_number: 1, code_suffix: 'P1', name: 'Theory Fundamentals', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9618-p2', subject_id: csSubject.id, paper_number: 2, code_suffix: 'P2', name: 'Fundamental Problem-solving & Programming', stage_behavior: 'fixed_as', default_stage: 'as', created_at: ts },
    { id: 'demo-sp-9618-p3', subject_id: csSubject.id, paper_number: 3, code_suffix: 'P3', name: 'Advanced Theory', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
    { id: 'demo-sp-9618-p4', subject_id: csSubject.id, paper_number: 4, code_suffix: 'P4', name: 'Further Problem-solving & Programming', stage_behavior: 'fixed_a2', default_stage: 'a2', created_at: ts },
  ]
  const csSelections: SubjectPaperSelection[] = [
    { id: 'demo-sel-9618-1', user_subject_id: csEnrollment.id, stage: 'as', component_name: 'Theory Fundamentals', paper_number: 1, subject_paper_id: 'demo-sp-9618-p1', created_at: ts },
    { id: 'demo-sel-9618-2', user_subject_id: csEnrollment.id, stage: 'as', component_name: 'Fundamental Problem-solving & Programming Skills', paper_number: 2, subject_paper_id: 'demo-sp-9618-p2', created_at: ts },
    { id: 'demo-sel-9618-3', user_subject_id: csEnrollment.id, stage: 'a2', component_name: 'Advanced Theory', paper_number: 3, subject_paper_id: 'demo-sp-9618-p3', created_at: ts },
    { id: 'demo-sel-9618-4', user_subject_id: csEnrollment.id, stage: 'a2', component_name: 'Practical', paper_number: 4, subject_paper_id: 'demo-sp-9618-p4', created_at: ts },
  ]
  const csChapters: Chapter[] = [
    { id: 'demo-ch-9618-1', subject_id: csSubject.id, title: 'Information Representation & Networking', number: 1, component: 'Theory Fundamentals', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9618-2', subject_id: csSubject.id, title: 'Algorithm Design & Structured Programming', number: 9, component: 'Fundamental Problem-solving & Programming', description: null, is_global: true, is_active: true, stage: 'as', created_at: ts },
    { id: 'demo-ch-9618-3', subject_id: csSubject.id, title: 'Computational Thinking & Recursion', number: 19, component: 'Further Problem-solving & Programming', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
    { id: 'demo-ch-9618-4', subject_id: csSubject.id, title: 'Further Programming Paradigms', number: 20, component: 'Further Problem-solving & Programming', description: null, is_global: true, is_active: true, stage: 'a2', created_at: ts },
  ]
  const csChapterPaperMap: Record<string, string[]> = {
    'demo-ch-9618-1': ['demo-sp-9618-p1'],
    'demo-ch-9618-2': ['demo-sp-9618-p2'],
    'demo-ch-9618-3': ['demo-sp-9618-p3', 'demo-sp-9618-p4'],
    'demo-ch-9618-4': ['demo-sp-9618-p4'],
  }

  const resolveSelections = (
    enrollmentId: string,
    subjectPapers: SubjectPaper[],
    rawSelections: PaperSelectionInput[],
    fallbackSelections: SubjectPaperSelection[]
  ): SubjectPaperSelection[] => {
    if (!rawSelections || rawSelections.length === 0) return fallbackSelections
    return rawSelections.map((sel, idx) => {
      const sp = subjectPapers.find(
        (p) =>
          (sel.paper_number != null && p.paper_number === sel.paper_number) ||
          p.name.toLowerCase().startsWith(sel.component_name.toLowerCase()) ||
          sel.component_name.toLowerCase().startsWith(p.name.toLowerCase())
      )
      return {
        id: `demo-sel-${enrollmentId}-${idx + 1}`,
        user_subject_id: enrollmentId,
        stage: sel.stage,
        component_name: sel.component_name,
        paper_number: sel.paper_number ?? sp?.paper_number ?? null,
        subject_paper_id: sp?.id ?? null,
        created_at: ts,
      }
    })
  }

  const makeBundle = (
    subject: Subject,
    baseEnrollment: UserSubject,
    subjectPapers: SubjectPaper[],
    baseSelections: SubjectPaperSelection[],
    chapters: Chapter[],
    chapterPaperMap: Record<string, string[]>
  ): DemoSubjectBundle => {
    const override = enrollmentMap[subject.id]
    const enrollment: UserSubject = override
      ? {
          ...baseEnrollment,
          is_archived: override.is_archived,
          study_route: override.study_route,
          current_stage: override.current_stage,
          a2_unlocked_at: override.a2_unlocked_at,
          a2_unlock_method: override.a2_unlock_method,
          exam_date: override.exam_date,
        }
      : baseEnrollment
    const paperSelections = override
      ? resolveSelections(enrollment.id, subjectPapers, override.paper_selections, baseSelections)
      : baseSelections
    const routeContext: PracticeRouteContext = {
      enrollment: {
        id: enrollment.id,
        subjectId: subject.id,
        subjectCode: subject.code,
        studyRoute: enrollment.study_route,
        currentStage: enrollment.current_stage,
        isArchived: enrollment.is_archived,
      },
      selections: paperSelections.map((sel) => ({
        subjectPaperId: sel.subject_paper_id ?? null,
        componentName: sel.component_name,
        stage: sel.stage,
      })),
      chapters: chapters.map((ch) => ({
        id: ch.id,
        subjectId: subject.id,
        title: ch.title,
        number: ch.number,
        stage: ch.stage,
        component: ch.component,
        isActive: ch.is_active,
        paperIds: chapterPaperMap[ch.id] ?? [],
      })),
      papers: subjectPapers.map((sp) => ({
        id: sp.id,
        subjectId: subject.id,
        paperNumber: sp.paper_number,
        name: sp.name,
        stageBehavior: sp.stage_behavior,
        defaultStage: sp.default_stage,
      })),
    }

    return {
      subject,
      enrollment,
      subjectPapers,
      paperSelections,
      chapters,
      routeContext,
      formOption: {
        id: subject.id,
        name: subject.name,
        code: subject.code ?? '',
        context: routeContext,
      },
    }
  }

  const allDefinitions: Array<{
    subject: Subject
    baseEnrollment: UserSubject
    subjectPapers: SubjectPaper[]
    baseSelections: SubjectPaperSelection[]
    chapters: Chapter[]
    chapterPaperMap: Record<string, string[]>
  }> = [
    { subject: mathSubject, baseEnrollment: mathEnrollment, subjectPapers: mathPapers, baseSelections: mathSelections, chapters: mathChapters, chapterPaperMap: mathChapterPaperMap },
    { subject: physicsSubject, baseEnrollment: physicsEnrollment, subjectPapers: physicsPapers, baseSelections: physicsSelections, chapters: physicsChapters, chapterPaperMap: physicsChapterPaperMap },
    { subject: chemSubject, baseEnrollment: chemEnrollment, subjectPapers: chemPapers, baseSelections: chemSelections, chapters: chemChapters, chapterPaperMap: chemChapterPaperMap },
    { subject: fmSubject, baseEnrollment: fmEnrollment, subjectPapers: fmPapers, baseSelections: fmSelections, chapters: fmChapters, chapterPaperMap: fmChapterPaperMap },
    { subject: csSubject, baseEnrollment: csEnrollment, subjectPapers: csPapers, baseSelections: csSelections, chapters: csChapters, chapterPaperMap: csChapterPaperMap },
  ]

  const bundles: DemoSubjectBundle[] = []
  for (const def of allDefinitions) {
    const enrolled = Boolean(enrollmentMap[def.subject.id])
    if (!enrolled && !options?.includeUnenrolled) continue
    const bundle = makeBundle(
      def.subject,
      def.baseEnrollment,
      def.subjectPapers,
      def.baseSelections,
      def.chapters,
      def.chapterPaperMap
    )
    if (enrolled && bundle.enrollment.is_archived && !options?.includeArchived) continue
    bundles.push(bundle)
  }
  return bundles
}

export function createDemoSeedState(referenceDate = dateInTimeZone(new Date(), DEMO_TIMEZONE)): DemoState {
  const bundles = buildDemoCatalogue(referenceDate)
  const routeContextMap = new Map(bundles.map((b) => [b.subject.id, b.routeContext]))
  const totalXp = 1180
  const level = computeLevel(totalXp)

  const chapterProgress: Record<string, DemoChapterProgress> = {
    'demo-ch-9709-1': { notes_status: 'complete', confidence: 5, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-2': { notes_status: 'complete', confidence: 4, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-3': { notes_status: 'complete', confidence: 4, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-4': { notes_status: 'in_progress', confidence: 3, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-5': { notes_status: 'in_progress', confidence: 3, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-6': { notes_status: 'none', confidence: 2, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9709-7': { notes_status: 'complete', confidence: 4, updated_at: `${referenceDate}T08:00:00.000Z` },

    'demo-ch-9702-1': { notes_status: 'complete', confidence: 4, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9702-2': { notes_status: 'in_progress', confidence: 3, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9702-3': { notes_status: 'none', confidence: 2, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9702-4': { notes_status: 'none', confidence: null, updated_at: `${referenceDate}T08:00:00.000Z` },

    'demo-ch-9701-1': { notes_status: 'complete', confidence: 5, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9701-2': { notes_status: 'complete', confidence: 4, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9701-3': { notes_status: 'in_progress', confidence: 3, updated_at: `${referenceDate}T08:00:00.000Z` },
    'demo-ch-9701-4': { notes_status: 'none', confidence: 2, updated_at: `${referenceDate}T08:00:00.000Z` },
  }

  const missions: DailyMission[] = [
    {
      id: 'demo-mission-1',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'revisit_weak_topic',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9702-3',
      subject_paper_id: 'demo-sp-9702-p2',
      title: 'Revisit Physics Ch 3: Electricity & D.C. Circuits',
      description: 'Recent practice accuracy is 52% — work through 3 structured circuit questions.',
      xp_reward: 45,
      status: 'pending',
      difficulty: 'medium',
      estimated_minutes: 25,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
    {
      id: 'demo-mission-2',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'complete_notes',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9709-5',
      subject_paper_id: 'demo-sp-9709-p3',
      title: 'Finish Maths Pure 3: Differential Equations & Vectors',
      description: 'Convert in-progress notes into a concise formula & method summary.',
      xp_reward: 35,
      status: 'pending',
      difficulty: 'medium',
      estimated_minutes: 20,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
    {
      id: 'demo-mission-3',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'attempt_paper',
      target_entity_type: 'paper',
      target_entity_id: 'demo-subj-9701',
      subject_paper_id: 'demo-sp-9701-p4',
      title: 'Timed Chemistry Paper 4 practice (May/Jun 2024)',
      description: 'Complete a timed past-paper set and log your marks to update readiness.',
      xp_reward: 50,
      status: 'pending',
      difficulty: 'hard',
      estimated_minutes: 45,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
  ]

  const replacementPool: DailyMission[] = [
    {
      id: 'demo-mission-repl-1',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'review_chapter',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9709-4',
      subject_paper_id: 'demo-sp-9709-p5',
      title: 'Review Maths S1: Normal Distribution',
      description: 'Drill continuity corrections and inverse normal lookups.',
      xp_reward: 30,
      status: 'pending',
      difficulty: 'easy',
      estimated_minutes: 15,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
    {
      id: 'demo-mission-repl-2',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'confidence_check',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9701-3',
      subject_paper_id: 'demo-sp-9701-p4',
      title: 'Confidence check: Chemistry Reaction Kinetics',
      description: 'Rate your confidence on rate equations and Arrhenius plots.',
      xp_reward: 25,
      status: 'pending',
      difficulty: 'easy',
      estimated_minutes: 15,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
    {
      id: 'demo-mission-repl-3',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'review_chapter',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9702-2',
      subject_paper_id: 'demo-sp-9702-p2',
      title: 'Review Physics Ch 2: Waves & Superposition',
      description: 'Re-check diffraction grating and stationary wave node conditions.',
      xp_reward: 35,
      status: 'pending',
      difficulty: 'medium',
      estimated_minutes: 20,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
  ]

  const papers: PaperWithSubject[] = [
    {
      id: 'demo-paper-1',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9709',
      subject_paper_id: 'demo-sp-9709-p1',
      paper_code: '9709/12/M/J/24',
      year: 2024,
      session: 'may_jun',
      paper_number: 12,
      attempted_at: addDays(referenceDate, -14),
      score_raw: 61,
      score_max: 75,
      accuracy_pct: 81.3,
      time_taken_mins: 105,
      notes: 'Solid algebra; dropped 4 marks on integration limits.',
      stage: 'as',
      created_at: `${addDays(referenceDate, -14)}T16:00:00.000Z`,
      subjects: { name: 'Mathematics', color_hex: '#67c8ff', code: '9709' },
    },
    {
      id: 'demo-paper-2',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9709',
      subject_paper_id: 'demo-sp-9709-p3',
      paper_code: '9709/32/O/N/23',
      year: 2023,
      session: 'oct_nov',
      paper_number: 32,
      attempted_at: addDays(referenceDate, -6),
      score_raw: 54,
      score_max: 75,
      accuracy_pct: 72.0,
      time_taken_mins: 110,
      notes: 'Complex numbers Argand diagram needs speed.',
      stage: 'a2',
      created_at: `${addDays(referenceDate, -6)}T18:20:00.000Z`,
      subjects: { name: 'Mathematics', color_hex: '#67c8ff', code: '9709' },
    },
    {
      id: 'demo-paper-3',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9702',
      subject_paper_id: 'demo-sp-9702-p2',
      paper_code: '9702/22/M/J/24',
      year: 2024,
      session: 'may_jun',
      paper_number: 22,
      attempted_at: addDays(referenceDate, -10),
      score_raw: 38,
      score_max: 60,
      accuracy_pct: 63.3,
      time_taken_mins: 72,
      notes: 'Internal resistance & Kirchhoff questions were tricky.',
      stage: 'as',
      created_at: `${addDays(referenceDate, -10)}T15:10:00.000Z`,
      subjects: { name: 'Physics', color_hex: '#63d6ad', code: '9702' },
    },
    {
      id: 'demo-paper-4',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9701',
      subject_paper_id: 'demo-sp-9701-p2',
      paper_code: '9701/21/M/J/24',
      year: 2024,
      session: 'may_jun',
      paper_number: 21,
      attempted_at: addDays(referenceDate, -4),
      score_raw: 46,
      score_max: 60,
      accuracy_pct: 76.7,
      time_taken_mins: 70,
      notes: 'Good Hess cycle setup; watch organic mechanism arrows.',
      stage: 'as',
      created_at: `${addDays(referenceDate, -4)}T17:00:00.000Z`,
      subjects: { name: 'Chemistry', color_hex: '#ffb454', code: '9701' },
    },
  ]

  const paperQuestions: DemoPaperQuestion[] = [
    { id: 'demo-pq-1', paper_id: 'demo-paper-1', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-1', chapter_ids: ['demo-ch-9709-1'], marks_obtained: 22, marks_available: 25 },
    { id: 'demo-pq-2', paper_id: 'demo-paper-1', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-2', chapter_ids: ['demo-ch-9709-2'], marks_obtained: 39, marks_available: 50 },
    { id: 'demo-pq-3', paper_id: 'demo-paper-2', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-5', chapter_ids: ['demo-ch-9709-5'], marks_obtained: 30, marks_available: 40 },
    { id: 'demo-pq-4', paper_id: 'demo-paper-2', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-6', chapter_ids: ['demo-ch-9709-6'], marks_obtained: 24, marks_available: 35 },
    { id: 'demo-pq-5', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-1', chapter_ids: ['demo-ch-9702-1'], marks_obtained: 16, marks_available: 20 },
    { id: 'demo-pq-6', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-2', chapter_ids: ['demo-ch-9702-2'], marks_obtained: 12, marks_available: 20 },
    { id: 'demo-pq-7', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-3', chapter_ids: ['demo-ch-9702-3'], marks_obtained: 10, marks_available: 20 },
    { id: 'demo-pq-8', paper_id: 'demo-paper-4', subject_id: 'demo-subj-9701', chapter_id: 'demo-ch-9701-1', chapter_ids: ['demo-ch-9701-1'], marks_obtained: 24, marks_available: 30 },
    { id: 'demo-pq-9', paper_id: 'demo-paper-4', subject_id: 'demo-subj-9701', chapter_id: 'demo-ch-9701-2', chapter_ids: ['demo-ch-9701-2'], marks_obtained: 22, marks_available: 30 },
  ]

  const rawSessions: Omit<PracticeSessionRead, 'eligible_score_raw' | 'eligible_score_max' | 'eligible_for_readiness' | 'route_status'>[] = [
    {
      id: 'demo-ps-1',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9702',
      stage: 'as',
      session_date: addDays(referenceDate, -3),
      title: 'D.C. Circuits & Potential Dividers drill',
      duration_mins: 35,
      notes: 'Focused on multi-loop Kirchhoff setups.',
      total_score_raw: 13,
      total_score_max: 25,
      accuracy_pct: 52.0,
      subject_paper_id: 'demo-sp-9702-p2',
      paper_number: 2,
      exam_year: 2023,
      exam_series: 'oct_nov',
      exam_variant: 2,
      source_label: 'Topical worksheet',
      created_at: `${addDays(referenceDate, -3)}T19:00:00.000Z`,
      updated_at: `${addDays(referenceDate, -3)}T19:00:00.000Z`,
      items: [
        {
          id: 'demo-psi-1',
          session_id: 'demo-ps-1',
          item_order: 1,
          question_label: 'Q1–Q3 Circuits',
          marks_obtained: 13,
          marks_available: 25,
          notes: null,
          subject_paper_id: 'demo-sp-9702-p2',
          paper_number: 2,
          exam_year: 2023,
          exam_series: 'oct_nov',
          exam_variant: 2,
          source_label: 'Topical worksheet',
          provenance_mode: 'inherit',
          created_at: `${addDays(referenceDate, -3)}T19:00:00.000Z`,
          chapter_ids: ['demo-ch-9702-3'],
          eligible_for_readiness: true,
          eligibility_reason: 'eligible',
        },
      ],
    },
    {
      id: 'demo-ps-2',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9709',
      stage: 'a2',
      session_date: addDays(referenceDate, -2),
      title: 'Mechanics & Pure 3 mixed set',
      duration_mins: 40,
      notes: 'Good momentum on inclined planes.',
      total_score_raw: 24,
      total_score_max: 30,
      accuracy_pct: 80.0,
      subject_paper_id: null,
      paper_number: null,
      exam_year: null,
      exam_series: null,
      exam_variant: null,
      source_label: 'Revision workbook',
      created_at: `${addDays(referenceDate, -2)}T20:15:00.000Z`,
      updated_at: `${addDays(referenceDate, -2)}T20:15:00.000Z`,
      items: [
        {
          id: 'demo-psi-2',
          session_id: 'demo-ps-2',
          item_order: 1,
          question_label: 'Q4 Inclined plane',
          marks_obtained: 12,
          marks_available: 15,
          notes: null,
          subject_paper_id: 'demo-sp-9709-p4',
          paper_number: 4,
          exam_year: null,
          exam_series: null,
          exam_variant: null,
          source_label: 'Revision workbook',
          provenance_mode: 'override',
          created_at: `${addDays(referenceDate, -2)}T20:15:00.000Z`,
          chapter_ids: ['demo-ch-9709-7'],
          eligible_for_readiness: true,
          eligibility_reason: 'eligible',
        },
        {
          id: 'demo-psi-3',
          session_id: 'demo-ps-2',
          item_order: 2,
          question_label: 'Q7 Differential equation',
          marks_obtained: 12,
          marks_available: 15,
          notes: null,
          subject_paper_id: 'demo-sp-9709-p3',
          paper_number: 3,
          exam_year: null,
          exam_series: null,
          exam_variant: null,
          source_label: 'Revision workbook',
          provenance_mode: 'override',
          created_at: `${addDays(referenceDate, -2)}T20:15:00.000Z`,
          chapter_ids: ['demo-ch-9709-5'],
          eligible_for_readiness: true,
          eligibility_reason: 'eligible',
        },
      ],
    },
  ]

  const practiceSessions = rawSessions.map((session) => {
    const ctx = routeContextMap.get(session.subject_id)!
    return withPracticeEligibility(session, ctx)
  })

  return {
    schemaVersion: DEMO_SCHEMA_VERSION,
    seedDate: referenceDate,
    profile: {
      username: 'maya_sample',
      full_name: 'Maya Lin (Sample Student)',
      avatar_url: null,
      total_xp: totalXp,
      current_level: level,
      level_title: computeLevelTitle(level),
      timezone: DEMO_TIMEZONE,
    },
    streak: {
      current: 6,
      longest: 11,
      last_date: referenceDate,
      active_today: true,
    },
    missions,
    replacementPool,
    chapterProgress,
    papers,
    paperQuestions,
    practiceSessions,
    targetGrades: {
      'demo-subj-9709': 'A*',
      'demo-subj-9702': 'A',
      'demo-subj-9701': 'A',
    },
    subjectEnrollments: buildDefaultDemoSubjectEnrollments(referenceDate),
    stageResults: [],
    tourDismissed: false,
    tourStep: 0,
  }
}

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
  TargetGrade,
  UserSubject,
} from '@/types'
import type { PracticeRouteContext, PracticeSessionRead } from '@/types/practice-sessions'
import {
  GENERATED_DEMO_CHAPTERS,
  GENERATED_DEMO_CHAPTER_PAPERS,
  GENERATED_DEMO_PAPERS,
  GENERATED_DEMO_ROUTES,
  GENERATED_DEMO_SUBJECTS,
} from './catalogue.generated'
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
      priority: 4,
      paper_selections: [
        { component_name: 'Pure Mathematics 1', paper_number: 1, stage: 'as' },
        { component_name: 'Probability & Statistics 1', paper_number: 5, stage: 'as' },
        { component_name: 'Pure Mathematics 3', paper_number: 3, stage: 'a2' },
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
      priority: 3,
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
      priority: 2,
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

  const defaultTargetGrades: Record<string, TargetGrade> = {
    'demo-subj-9709': 'A*',
    'demo-subj-9702': 'A',
    'demo-subj-9701': 'A',
    'demo-subj-9231': 'A*',
    'demo-subj-9618': 'A',
  }

  const resolveSelections = (
    enrollmentId: string,
    subjectPapers: SubjectPaper[],
    inputs: PaperSelectionInput[],
    fallback: SubjectPaperSelection[]
  ): SubjectPaperSelection[] => {
    if (!inputs.length) return fallback
    return inputs.map((sel, index) => {
      const sp =
        subjectPapers.find((p) => p.paper_number === sel.paper_number) ??
        subjectPapers.find((p) => p.name === sel.component_name)
      return {
        id: `${enrollmentId}-sel-${index + 1}`,
        user_subject_id: enrollmentId,
        stage: sel.stage,
        component_name: sp?.name ?? sel.component_name,
        paper_number: sel.paper_number ?? sp?.paper_number ?? null,
        subject_paper_id: sp?.id ?? null,
        created_at: ts,
      }
    })
  }

  const bundles: DemoSubjectBundle[] = []

  for (const [idx, meta] of GENERATED_DEMO_SUBJECTS.entries()) {
    const enrolled = Boolean(enrollmentMap[meta.id])
    if (!enrolled && !options?.includeUnenrolled) continue

    const subject: Subject = {
      id: meta.id,
      name: meta.name,
      code: meta.code,
      color_hex: meta.color_hex,
      icon: meta.icon,
      is_global: true,
      is_available: true,
      created_by: null,
      created_at: ts,
    }

    const genPapers = GENERATED_DEMO_PAPERS[meta.code] ?? []
    const subjectPapers: SubjectPaper[] = genPapers.map((p) => ({
      id: p.id,
      subject_id: subject.id,
      paper_number: p.paper_number,
      name: p.name,
      code_suffix: p.code_suffix,
      stage_behavior: p.stage_behavior,
      default_stage: p.default_stage,
      created_at: ts,
    }))

    const genRoutes = GENERATED_DEMO_ROUTES[meta.code] ?? []
    const defaultRoute =
      genRoutes.find((r) => r.route === 'staged') ??
      genRoutes.find((r) => r.route === 'full_level') ??
      genRoutes[0]

    const enrollmentId = `demo-enr-${meta.code}`
    const override = enrollmentMap[subject.id]
    const baseSelections: SubjectPaperSelection[] = (defaultRoute?.papers ?? []).map((rp, i) => {
      const sp = subjectPapers.find((p) => p.id === rp.subject_paper_id)
      return {
        id: `${enrollmentId}-sel-${i + 1}`,
        user_subject_id: enrollmentId,
        stage: rp.stage,
        component_name: sp?.name ?? '',
        paper_number: sp?.paper_number ?? null,
        subject_paper_id: rp.subject_paper_id,
        created_at: ts,
      }
    })

    const baseEnrollment: UserSubject = {
      id: enrollmentId,
      user_id: DEMO_USER_ID,
      subject_id: subject.id,
      exam_date: addDays(referenceDate, 45 + idx * 7),
      target_grade: defaultTargetGrades[subject.id] ?? 'A',
      priority: idx + 1,
      is_archived: false,
      study_route: defaultRoute?.route ?? 'staged',
      current_stage: defaultRoute?.route === 'full_level' ? 'full' : 'as',
      a2_unlocked_at: defaultRoute?.route === 'full_level' ? ts : null,
      a2_unlock_method: defaultRoute?.route === 'full_level' ? 'normal_transition' : null,
      created_at: ts,
      updated_at: ts,
    }

    const enrollment: UserSubject = override
      ? {
          ...baseEnrollment,
          is_archived: override.is_archived,
          study_route: override.study_route,
          current_stage: override.current_stage,
          a2_unlocked_at: override.a2_unlocked_at,
          a2_unlock_method: override.a2_unlock_method,
          exam_date: override.exam_date,
          priority: override.priority ?? baseEnrollment.priority,
        }
      : baseEnrollment

    if (enrolled && enrollment.is_archived && !options?.includeArchived) continue

    const paperSelections = override
      ? resolveSelections(enrollment.id, subjectPapers, override.paper_selections, baseSelections)
      : baseSelections

    const genChapters = GENERATED_DEMO_CHAPTERS[meta.code] ?? []
    const chapters: Chapter[] = genChapters.map((c) => ({
      id: c.id,
      subject_id: c.subject_id,
      title: c.title,
      number: c.number,
      description: null,
      component: c.component,
      stage: c.stage,
      is_global: true,
      is_active: true,
      created_at: ts,
    }))

    const chapterPaperPairs = GENERATED_DEMO_CHAPTER_PAPERS[meta.code] ?? []
    const chapterPaperMap: Record<string, string[]> = {}
    for (const [chId, spId] of chapterPaperPairs) {
      if (!chapterPaperMap[chId]) chapterPaperMap[chId] = []
      chapterPaperMap[chId].push(spId)
    }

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

    bundles.push({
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
    })
  }

  return bundles
}

export function createDemoSeedState(referenceDate = dateInTimeZone(new Date(), DEMO_TIMEZONE)): DemoState {
  const bundles = buildDemoCatalogue(referenceDate)
  const routeContextMap = new Map(bundles.map((b) => [b.subject.id, b.routeContext]))
  const subjectById = new Map(bundles.map((b) => [b.subject.id, b.subject]))
  const totalXp = 1180
  const level = computeLevel(totalXp)

  // Populated progress on selected canonical chapters; remaining syllabus chapters start clean/empty.
  const chapterProgress: Record<string, DemoChapterProgress> = {
    'demo-ch-9709-pure-1-1': { notes_status: 'complete', confidence: 5, updated_at: `${addDays(referenceDate, -10)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -10)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9709-pure-1-2': { notes_status: 'complete', confidence: 4, updated_at: `${addDays(referenceDate, -8)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -8)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9709-pure-1-3': { notes_status: 'complete', confidence: 4, updated_at: `${addDays(referenceDate, -7)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -7)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9709-statistics-1-5': { notes_status: 'in_progress', confidence: 3, updated_at: `${addDays(referenceDate, -5)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -5)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9709-pure-3-8': { notes_status: 'in_progress', confidence: 3, updated_at: `${addDays(referenceDate, -4)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -4)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9709-pure-3-9': { notes_status: 'none', confidence: 2, updated_at: `${addDays(referenceDate, -6)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -6)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9709-mechanics-1': { notes_status: 'complete', confidence: 4, updated_at: `${addDays(referenceDate, -3)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -3)}T08:00:00.000Z`, revision_count: 1 },

    'demo-ch-9702-as-core-1': { notes_status: 'complete', confidence: 4, updated_at: `${addDays(referenceDate, -9)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -9)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9702-as-core-7': { notes_status: 'in_progress', confidence: 3, updated_at: `${addDays(referenceDate, -4)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -4)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9702-as-core-10': { notes_status: 'none', confidence: 2, updated_at: `${addDays(referenceDate, -2)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -2)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9702-as-core-11': { notes_status: 'none', confidence: null, updated_at: `${addDays(referenceDate, -12)}T08:00:00.000Z`, last_reviewed_at: null, revision_count: 0 },

    'demo-ch-9701-as-physical-1': { notes_status: 'complete', confidence: 5, updated_at: `${addDays(referenceDate, -11)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -11)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9701-as-physical-5': { notes_status: 'complete', confidence: 4, updated_at: `${addDays(referenceDate, -6)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -6)}T08:00:00.000Z`, revision_count: 1 },
    'demo-ch-9701-as-physical-8': { notes_status: 'in_progress', confidence: 3, updated_at: `${addDays(referenceDate, -3)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -3)}T08:00:00.000Z`, revision_count: 0 },
    'demo-ch-9701-as-organic-14': { notes_status: 'none', confidence: 2, updated_at: `${addDays(referenceDate, -5)}T08:00:00.000Z`, last_reviewed_at: `${addDays(referenceDate, -5)}T08:00:00.000Z`, revision_count: 0 },
  }

  const missions: DailyMission[] = [
    {
      id: 'demo-mission-1',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'revisit_weak_topic',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9702-as-core-10',
      subject_paper_id: 'demo-sp-9702-p2',
      title: 'Revisit Physics Ch 10: D.C. Circuits',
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
      target_entity_id: 'demo-ch-9709-pure-3-8',
      subject_paper_id: 'demo-sp-9709-p3',
      title: 'Finish Maths Pure 3: Differential Equations',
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
      target_entity_type: 'subject',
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
    ...[-1, -2, -3, -4, -5].map((offset, idx) => ({
      id: `demo-mission-hist-${idx + 1}`,
      user_id: DEMO_USER_ID,
      mission_date: addDays(referenceDate, offset),
      type: 'review_chapter' as const,
      target_entity_type: 'chapter' as const,
      target_entity_id: 'demo-ch-9709-pure-1-1',
      subject_paper_id: 'demo-sp-9709-p1',
      title: 'Historical completed revision mission',
      description: 'Prior consecutive-day study activity.',
      xp_reward: 30,
      status: 'completed' as const,
      difficulty: 'easy' as const,
      estimated_minutes: 20,
      completed_at: `${addDays(referenceDate, offset)}T18:00:00.000Z`,
      generated_at: `${addDays(referenceDate, offset)}T07:30:00.000Z`,
    })),
  ]

  const replacementPool: DailyMission[] = [
    {
      id: 'demo-mission-repl-1',
      user_id: DEMO_USER_ID,
      mission_date: referenceDate,
      type: 'review_chapter',
      target_entity_type: 'chapter',
      target_entity_id: 'demo-ch-9709-statistics-1-5',
      subject_paper_id: 'demo-sp-9709-p5',
      title: 'Review Maths S1: The Normal Distribution',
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
      target_entity_id: 'demo-ch-9701-as-physical-8',
      subject_paper_id: 'demo-sp-9701-p2',
      title: 'Confidence check: Chemistry Reaction Kinetics',
      description: 'Rate your confidence on rate equations and Boltzmann distributions.',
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
      target_entity_id: 'demo-ch-9702-as-core-7',
      subject_paper_id: 'demo-sp-9702-p2',
      title: 'Review Physics Ch 7: Waves',
      description: 'Re-check diffraction grating and stationary wave node conditions.',
      xp_reward: 35,
      status: 'pending',
      difficulty: 'medium',
      estimated_minutes: 20,
      completed_at: null,
      generated_at: `${referenceDate}T07:30:00.000Z`,
    },
  ]

  const mSubj = subjectById.get('demo-subj-9709')!
  const pSubj = subjectById.get('demo-subj-9702')!
  const cSubj = subjectById.get('demo-subj-9701')!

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
      subjects: { name: mSubj.name, color_hex: mSubj.color_hex, code: mSubj.code ?? '9709' },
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
      subjects: { name: mSubj.name, color_hex: mSubj.color_hex, code: mSubj.code ?? '9709' },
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
      subjects: { name: pSubj.name, color_hex: pSubj.color_hex, code: pSubj.code ?? '9702' },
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
      subjects: { name: cSubj.name, color_hex: cSubj.color_hex, code: cSubj.code ?? '9701' },
    },
    {
      id: 'demo-paper-5',
      user_id: DEMO_USER_ID,
      subject_id: 'demo-subj-9709',
      subject_paper_id: 'demo-sp-9709-p4',
      paper_code: '9709/42/M/J/24',
      year: 2024,
      session: 'may_jun',
      paper_number: 42,
      attempted_at: addDays(referenceDate, -18),
      score_raw: 39,
      score_max: 50,
      accuracy_pct: 78.0,
      time_taken_mins: 68,
      notes: 'Untagged route-dependent Mechanics paper — tag stage to include in AS/A2 readiness.',
      stage: null,
      created_at: `${addDays(referenceDate, -18)}T14:00:00.000Z`,
      subjects: { name: mSubj.name, color_hex: mSubj.color_hex, code: mSubj.code ?? '9709' },
    },
  ]

  const paperQuestions: DemoPaperQuestion[] = [
    { id: 'demo-pq-1', paper_id: 'demo-paper-1', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-pure-1-1', chapter_ids: ['demo-ch-9709-pure-1-1'], marks_obtained: 22, marks_available: 25 },
    { id: 'demo-pq-2', paper_id: 'demo-paper-1', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-pure-1-2', chapter_ids: ['demo-ch-9709-pure-1-2'], marks_obtained: 39, marks_available: 50 },
    { id: 'demo-pq-3', paper_id: 'demo-paper-2', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-pure-3-8', chapter_ids: ['demo-ch-9709-pure-3-8'], marks_obtained: 30, marks_available: 40 },
    { id: 'demo-pq-4', paper_id: 'demo-paper-2', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-pure-3-9', chapter_ids: ['demo-ch-9709-pure-3-9'], marks_obtained: 24, marks_available: 35 },
    { id: 'demo-pq-5', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-as-core-1', chapter_ids: ['demo-ch-9702-as-core-1'], marks_obtained: 16, marks_available: 20 },
    { id: 'demo-pq-6', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-as-core-7', chapter_ids: ['demo-ch-9702-as-core-7'], marks_obtained: 12, marks_available: 20 },
    { id: 'demo-pq-7', paper_id: 'demo-paper-3', subject_id: 'demo-subj-9702', chapter_id: 'demo-ch-9702-as-core-10', chapter_ids: ['demo-ch-9702-as-core-10'], marks_obtained: 10, marks_available: 20 },
    { id: 'demo-pq-8', paper_id: 'demo-paper-4', subject_id: 'demo-subj-9701', chapter_id: 'demo-ch-9701-as-physical-1', chapter_ids: ['demo-ch-9701-as-physical-1'], marks_obtained: 24, marks_available: 30 },
    { id: 'demo-pq-9', paper_id: 'demo-paper-4', subject_id: 'demo-subj-9701', chapter_id: 'demo-ch-9701-as-physical-5', chapter_ids: ['demo-ch-9701-as-physical-5'], marks_obtained: 22, marks_available: 30 },
    { id: 'demo-pq-10', paper_id: 'demo-paper-5', subject_id: 'demo-subj-9709', chapter_id: 'demo-ch-9709-mechanics-1', chapter_ids: ['demo-ch-9709-mechanics-1'], marks_obtained: 39, marks_available: 50 },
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
          chapter_ids: ['demo-ch-9702-as-core-10'],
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
          chapter_ids: ['demo-ch-9709-mechanics-1'],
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
          chapter_ids: ['demo-ch-9709-pure-3-8'],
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
      last_date: addDays(referenceDate, -1),
      active_today: false,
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
    xpEvents: [
      {
        id: 'demo-xp-seed-1',
        event_type: 'mission_complete',
        xp_amount: 1180,
        reference_id: 'demo-mission-hist-1',
        completion_attempt: 1,
        bonus: null,
        achievement_key: null,
        created_at: `${addDays(referenceDate, -1)}T08:00:00.000Z`,
      },
    ],
    unlockedAchievements: [
      { key: 'first_blood', unlocked_at: `${addDays(referenceDate, -10)}T08:00:00.000Z` },
      { key: 'paper_hunter', unlocked_at: `${addDays(referenceDate, -18)}T14:00:00.000Z` },
      { key: 'five_papers', unlocked_at: `${addDays(referenceDate, -4)}T16:00:00.000Z` },
      { key: 'multi_subject', unlocked_at: `${addDays(referenceDate, -30)}T08:00:00.000Z` },
      { key: 'level_5', unlocked_at: `${addDays(referenceDate, -1)}T08:00:00.000Z` },
    ],
    tourDismissed: false,
    tourStep: 0,
  }
}

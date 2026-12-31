'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  Calculator, Sigma, Zap, FlaskConical, Leaf, Code2, TrendingUp,
  BookOpen, Globe, Type, BookMarked, Brain, Users, Briefcase,
  Receipt, Scale, Film, Waves, GraduationCap, ArrowLeft,
  CheckCircle2, Clock, Circle, Star, RotateCcw,
  type LucideIcon,
} from 'lucide-react'
import ChapterGroups from '@/components/subjects/chapter-groups'
import StageReadinessPanel from '@/components/subjects/stage-readiness-panel'
import TargetGradePicker from '@/components/subjects/target-grade-picker'
import ExamDatePicker from '@/components/subjects/exam-date-picker'
import RouteSelectionBanner from '@/components/subjects/route-selection-banner'
import type { ComponentGroup } from '@/lib/subject-chapters'
import type {
  A2TransitionInput,
  NotesStatus,
  PaperSelectionInput,
  SaveManualA2PreviewAsResultInput,
  StudyRoute,
  Subject,
  SubjectPaperSelection,
  SubjectStageResult,
  UserSubject,
} from '@/types'

const ICON_MAP: Record<string, LucideIcon> = {
  Calculator, Sigma, Zap, FlaskConical, Leaf, Code2, TrendingUp,
  BookOpen, Globe, Type, BookMarked, Brain, Users, Briefcase,
  Receipt, Scale, Film, Waves,
}

export interface SubjectDetailViewData {
  subject: Subject
  enrollment: UserSubject
  groups: ComponentGroup[]
  paperSelections: SubjectPaperSelection[]
  stageResults: SubjectStageResult[]
  totalChapters: number
  completedChapters: number
  inProgressChapters: number
  avgConfidence: number | null
  as_readiness: number | null
  a2_readiness: number | null
  daysUntilExam: number | null
}

interface SubjectDetailViewProps {
  data: SubjectDetailViewData
  demoMode?: boolean
  backHref?: string
  readinessDisclosure?: string
  onUpdateTargetGradeDemo?: (
    grade: 'A*' | 'A' | 'B' | 'C' | 'D' | 'E'
  ) => Promise<{ error?: string } | void> | { error?: string } | void
  onUpdateExamDateDemo?: (
    examDate: string | null
  ) => Promise<{ error?: string }> | { error?: string }
  onConfigureRouteDemo?: (input: {
    route: StudyRoute
    paperSelections: PaperSelectionInput[]
  }) => Promise<{ success?: boolean; error?: string }> | { success?: boolean; error?: string }
  onTransitionA2Demo?: (
    input: Omit<A2TransitionInput, 'userSubjectId'>
  ) => Promise<{ success?: boolean; error?: string }> | { success?: boolean; error?: string }
  onSaveAsResultDemo?: (
    input: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'>
  ) => Promise<{ result?: SubjectStageResult; error?: string }> | { result?: SubjectStageResult; error?: string }
  onDeleteAsResultDemo?: (
    resultId: string
  ) => Promise<{ deletedId?: string; error?: string }> | { deletedId?: string; error?: string }
  onExitA2PreviewDemo?: () => Promise<{ error?: string }> | { error?: string }
  onUpdateChapterNotesDemo?: (
    chapterId: string,
    status: NotesStatus
  ) => Promise<{ error?: string } | void> | { error?: string } | void
  onUpdateChapterConfidenceDemo?: (
    chapterId: string,
    level: number | null
  ) => Promise<{ error?: string } | void> | { error?: string } | void
  onRestoreDemo?: () => Promise<{ error?: string }> | { error?: string }
}

export default function SubjectDetailView({
  data,
  demoMode = false,
  backHref = '/subjects',
  readinessDisclosure,
  onUpdateTargetGradeDemo,
  onUpdateExamDateDemo,
  onConfigureRouteDemo,
  onTransitionA2Demo,
  onSaveAsResultDemo,
  onDeleteAsResultDemo,
  onExitA2PreviewDemo,
  onUpdateChapterNotesDemo,
  onUpdateChapterConfidenceDemo,
  onRestoreDemo,
}: SubjectDetailViewProps) {
  const [restoreError, setRestoreError] = useState<string | null>(null)

  const {
    subject,
    enrollment,
    groups,
    paperSelections,
    stageResults,
    totalChapters,
    completedChapters,
    inProgressChapters,
    avgConfidence,
    as_readiness,
    a2_readiness,
    daysUntilExam,
  } = data

  const Icon = ICON_MAP[subject.icon] ?? GraduationCap

  const examLabel =
    daysUntilExam !== null
      ? daysUntilExam < 0
        ? 'Exam passed'
        : daysUntilExam === 0
          ? 'Exam today!'
          : `${daysUntilExam} days until exam`
      : null

  const examColor =
    daysUntilExam !== null && daysUntilExam <= 14
      ? 'var(--danger)'
      : daysUntilExam !== null && daysUntilExam <= 60
        ? 'var(--warning)'
        : 'var(--text-muted)'

  const handleRestore = async () => {
    if (demoMode && !onRestoreDemo) {
      setRestoreError('Demo subject restore handler is unavailable.')
      return
    }
    setRestoreError(null)
    if (onRestoreDemo) {
      const result = await onRestoreDemo()
      if (result.error) {
        setRestoreError(result.error)
      }
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, maxWidth: 780 }}>
      {/* Back link */}
      <Link
        href={backHref}
        className="touch-target-btn"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          color: 'var(--text-muted)',
          fontSize: '0.875rem',
          textDecoration: 'none',
          fontWeight: 500,
        }}
      >
        <ArrowLeft size={15} />
        All subjects
      </Link>

      {/* Archived subject notice (demo inspect mode) */}
      {enrollment.is_archived && (
        <div
          className="card"
          style={{
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            borderColor: 'var(--border-default)',
          }}
        >
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            This subject is currently archived. Restore it to resume mission generation.
            {restoreError && (
              <div role="alert" style={{ color: 'var(--error)', marginTop: 4 }}>
                {restoreError}
              </div>
            )}
          </div>
          {demoMode && (
            <button
              type="button"
              className="btn btn-primary touch-target-btn"
              onClick={() => void handleRestore()}
              style={{ minHeight: 44, fontSize: '0.82rem', gap: 6 }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Restore subject</span>
            </button>
          )}
        </div>
      )}

      {/* Unconfirmed route banner if needed */}
      {!demoMode && enrollment.study_route === 'unconfirmed' && (
        <RouteSelectionBanner
          unconfirmedSubjects={[{ enrollment, subject }]}
        />
      )}

      {/* Subject header card */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ height: 4, background: subject.color_hex }} />
        <div style={{ padding: '24px 28px' }}>
          {/* Title row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 'var(--radius-md)',
                background: `${subject.color_hex}18`,
                border: `1px solid ${subject.color_hex}30`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Icon size={24} color={subject.color_hex} strokeWidth={2} />
            </div>
            <div style={{ flex: 1 }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', margin: 0 }}>
                {subject.name}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
                {subject.code && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{subject.code}</span>}
                <TargetGradePicker
                  subjectId={subject.id}
                  currentGrade={enrollment.target_grade}
                  color={subject.color_hex}
                  demoMode={demoMode}
                  onSelectGrade={onUpdateTargetGradeDemo}
                />
                <ExamDatePicker
                  subjectId={subject.id}
                  currentDate={enrollment.exam_date}
                  countdownLabel={examLabel}
                  countdownColor={examColor}
                  demoMode={demoMode}
                  onSelectDate={onUpdateExamDateDemo}
                />
              </div>
            </div>
          </div>

          {/* Stats row */}
          <div style={{ display: 'flex', gap: 24, marginBottom: 20, flexWrap: 'wrap' }}>
            {[
              { icon: <CheckCircle2 size={14} color="var(--success)" />, label: `${completedChapters} complete`, color: 'var(--success)' },
              { icon: <Clock size={14} color="var(--warning)" />, label: `${inProgressChapters} in progress`, color: 'var(--warning)' },
              { icon: <Circle size={14} color="var(--text-muted)" />, label: `${totalChapters - completedChapters - inProgressChapters} not started`, color: 'var(--text-muted)' },
              ...(avgConfidence !== null
                ? [{ icon: <Star size={14} fill="var(--warning)" color="var(--warning)" />, label: `${avgConfidence.toFixed(1)}/5 confidence`, color: 'var(--text-secondary)' }]
                : []),
            ].map((s, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {s.icon}
                <span style={{ fontSize: '0.8rem', color: s.color, fontWeight: 500 }}>{s.label}</span>
              </div>
            ))}
          </div>

          {/* Stage readiness panel (AS / A2 separate bars & unlock actions) */}
          <StageReadinessPanel
            enrollment={enrollment}
            subject={subject}
            asReadiness={as_readiness}
            a2Readiness={a2_readiness}
            paperSelections={paperSelections}
            stageResults={stageResults}
            demoMode={demoMode}
            readinessDisclosure={readinessDisclosure}
            onConfigureRouteDemo={onConfigureRouteDemo}
            onTransitionA2Demo={onTransitionA2Demo}
            onSaveAsResultDemo={onSaveAsResultDemo}
            onDeleteAsResultDemo={onDeleteAsResultDemo}
            onExitA2PreviewDemo={onExitA2PreviewDemo}
          />
        </div>
      </div>

      {/* Chapter groups */}
      <ChapterGroups
        hasElectiveComponents={subject.code === '9709' || subject.code === '9231'}
        groups={groups}
        subjectColor={subject.color_hex}
        paperSelections={paperSelections}
        demoMode={demoMode}
        onUpdateNotesDemo={onUpdateChapterNotesDemo}
        onUpdateConfidenceDemo={onUpdateChapterConfidenceDemo}
      />
    </div>
  )
}

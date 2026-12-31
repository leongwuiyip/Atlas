'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import SubjectDetailView from '@/components/subjects/subject-detail-view'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoSubjectDetail } from '@/lib/demo/selectors'

export function DemoSubjectDetailView({ subjectId }: { subjectId: string }) {
  const {
    state,
    updateChapterNotes,
    updateChapterConfidence,
    updateTargetGrade,
    configureSubjectRoute,
    transitionToA2,
    saveManualA2PreviewAsResult,
    deleteManualA2PreviewAsResult,
    exitManualA2Preview,
    updateExamDate,
    addSubject,
  } = useDemo()
  const detail = buildDemoSubjectDetail(state, subjectId)

  if (!detail) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Link
          href="/demo/subjects"
          className="touch-target-btn"
          style={{
            color: 'var(--text-muted)',
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
          }}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>All subjects</span>
        </Link>
        <div className="card" style={{ padding: 24 }}>
          <h1 className="text-heading-2" style={{ margin: 0 }}>Subject not found in demo</h1>
          <p style={{ margin: '8px 0 0', color: 'var(--text-secondary)' }}>
            This sample student is enrolled in Mathematics (9709), Physics (9702), and Chemistry (9701).
          </p>
        </div>
      </div>
    )
  }

  return (
    <SubjectDetailView
      data={detail}
      demoMode
      backHref="/demo/subjects"
      readinessDisclosure="Demo readiness scores are browser-local estimates."
      onUpdateTargetGradeDemo={(grade) => updateTargetGrade(subjectId, grade)}
      onUpdateExamDateDemo={(examDate) => updateExamDate(subjectId, examDate)}
      onConfigureRouteDemo={(input) =>
        configureSubjectRoute(subjectId, input.route, input.paperSelections)
      }
      onTransitionA2Demo={(input) => transitionToA2(subjectId, input)}
      onSaveAsResultDemo={(input) => saveManualA2PreviewAsResult(subjectId, input)}
      onDeleteAsResultDemo={(resultId) => deleteManualA2PreviewAsResult(subjectId, resultId)}
      onExitA2PreviewDemo={() => exitManualA2Preview(subjectId)}
      onUpdateChapterNotesDemo={(chapterId, status) => updateChapterNotes(chapterId, status)}
      onUpdateChapterConfidenceDemo={(chapterId, level) => updateChapterConfidence(chapterId, level)}
      onRestoreDemo={() => addSubject(subjectId)}
    />
  )
}

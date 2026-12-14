'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PaperDetailView } from '@/components/papers/paper-detail-view'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoCatalogue } from '@/lib/demo/seed'

export function DemoPaperDetailView({ paperId }: { paperId: string }) {
  const { state } = useDemo()
  const paper = state.papers.find((p) => p.id === paperId)

  if (!paper) {
    return (
      <div className="card" style={{ padding: 'var(--space-8)', textAlign: 'center', maxWidth: 640, margin: '0 auto' }}>
        <h1 className="text-heading-2" style={{ margin: '0 0 8px' }}>Sample paper not found</h1>
        <p style={{ color: 'var(--text-muted)', margin: '0 0 16px' }}>
          This sample paper may have been deleted or reset in your browser session.
        </p>
        <Link href="/demo/logs" className="btn btn-primary" style={{ gap: 6, textDecoration: 'none' }}>
          <ArrowLeft size={16} /> Back to Logs
        </Link>
      </div>
    )
  }

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments, {
    includeArchived: true,
    includeUnenrolled: true,
  })
  const chapterById = new Map(
    bundles.flatMap((b) => b.chapters).map((ch) => [ch.id, ch])
  )

  const questions = state.paperQuestions
    .filter((q) => q.paper_id === paper.id)
    .map((q) => {
      const ch = q.chapter_id ? chapterById.get(q.chapter_id) ?? null : null
      return {
        id: q.id,
        question_number: q.question_number ?? null,
        marks_obtained: q.marks_obtained,
        marks_available: q.marks_available,
        chapters: ch
          ? { title: ch.title, component: ch.component ?? null }
          : null,
      }
    })

  return <PaperDetailView paper={paper} questions={questions} backHref="/demo/logs" />
}

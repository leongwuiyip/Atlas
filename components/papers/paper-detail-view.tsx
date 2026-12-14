import Link from 'next/link'
import { ArrowLeft, BookOpen, Calendar, Clock, FileText } from 'lucide-react'
import { formatDateOnly } from '@/lib/date'

export interface PaperDetailQuestionItem {
  id: string
  question_number: string | null
  marks_obtained: number
  marks_available: number
  chapters: {
    title: string
    component: string | null
  } | null
}

export interface PaperDetailViewProps {
  paper: {
    id: string
    paper_code: string
    score_raw: number
    score_max: number
    accuracy_pct: number
    attempted_at: string
    time_taken_mins: number | null
    notes: string | null
    stage?: 'as' | 'a2' | null
    subjects: {
      name: string
    }
  }
  questions: PaperDetailQuestionItem[]
  backHref?: string
}

export function PaperDetailView({
  paper,
  questions,
  backHref = '/logs',
}: PaperDetailViewProps) {
  const pct = Number(paper.accuracy_pct)
  const pctColor = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warning)' : 'var(--danger)'

  const sortedQuestions = [...questions].sort((a, b) =>
    (a.question_number ?? '').localeCompare(b.question_number ?? '', undefined, { numeric: true })
  )

  const date = formatDateOnly(paper.attempted_at, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const componentMap = new Map<string, { obtained: number; available: number }>()
  sortedQuestions.forEach((q) => {
    const key = q.chapters?.component ?? q.chapters?.title ?? 'Untagged'
    if (!componentMap.has(key)) componentMap.set(key, { obtained: 0, available: 0 })
    componentMap.get(key)!.obtained += q.marks_obtained
    componentMap.get(key)!.available += q.marks_available
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', maxWidth: 900, width: '100%', minWidth: 0, margin: '0 auto' }}>
      <Link href={backHref} className="btn btn-ghost touch-target-btn" style={{ alignSelf: 'flex-start', gap: 6 }}>
        <ArrowLeft size={16} /> Back to Logs
      </Link>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-4)', minWidth: 0 }}>
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 6 }}>
            <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              {paper.subjects.name}
            </span>
            {paper.stage ? (
              <span
                style={{
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '1px 5px',
                  borderRadius: 4,
                  background: paper.stage === 'a2' ? 'rgba(167, 139, 250, 0.15)' : 'rgba(91, 127, 255, 0.15)',
                  color: paper.stage === 'a2' ? 'var(--accent-secondary)' : 'var(--accent-primary)',
                }}
              >
                {paper.stage.toUpperCase()}
              </span>
            ) : (
              <span
                style={{
                  fontSize: '0.65rem',
                  fontWeight: 600,
                  padding: '1px 5px',
                  borderRadius: 4,
                  background: 'rgba(255, 171, 0, 0.12)',
                  color: 'var(--warning)',
                }}
              >
                Untagged
              </span>
            )}
          </div>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-mono)', fontSize: 'clamp(1.375rem, 5vw, 2rem)', fontWeight: 700, letterSpacing: '-0.01em', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
            {paper.paper_code}
          </h1>
        </div>

        {/* Big score */}
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.5rem', fontWeight: 800, lineHeight: 1 }}>
            {paper.score_raw}
            <span style={{ fontSize: '1.25rem', color: 'var(--text-muted)', fontWeight: 400 }}>
              /{paper.score_max}
            </span>
          </div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: pctColor, marginTop: 2 }}>
            {pct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Metadata strip */}
      <div
        className="card"
        style={{
          display: 'flex',
          gap: 'var(--space-6)',
          flexWrap: 'wrap',
          padding: 'var(--space-3) var(--space-4)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: '0.875rem' }}>
          <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
          {date}
        </div>
        {paper.time_taken_mins && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: '0.875rem' }}>
            <Clock size={14} style={{ color: 'var(--text-muted)' }} />
            {paper.time_taken_mins} minutes
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: '0.875rem' }}>
          <FileText size={14} style={{ color: 'var(--text-muted)' }} />
          {sortedQuestions.length} question{sortedQuestions.length !== 1 ? 's' : ''} logged
        </div>
      </div>

      {paper.notes && (
        <div className="card" style={{ padding: 'var(--space-4)', minWidth: 0 }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Notes</div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.9375rem' }}>{paper.notes}</p>
        </div>
      )}

      {/* Questions */}
      {sortedQuestions.length === 0 ? (
        <div className="card" style={{ padding: 'var(--space-12)', textAlign: 'center', color: 'var(--text-muted)' }}>
          <BookOpen size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
          <div style={{ fontWeight: 600, marginBottom: 4 }}>No questions logged</div>
          <div style={{ fontSize: '0.875rem' }}>Edit this paper to add question-level breakdowns.</div>
        </div>
      ) : (
        <div className={`paper-detail-grid${componentMap.size > 1 ? ' has-components' : ''}`}>
          <div className="card" role="table" aria-label="Question breakdown" style={{ overflow: 'hidden', minWidth: 0 }}>
            <div
              role="row"
              className="paper-detail-row is-header"
              style={{
                background: 'var(--bg-elevated)',
                borderBottom: '1px solid var(--border-subtle)',
                fontSize: '0.6875rem', fontWeight: 600, color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '0.06em',
              }}
            >
              <div role="columnheader">Q#</div>
              <div role="columnheader">Chapter</div>
              <div role="columnheader" style={{ textAlign: 'right' }}>Marks</div>
              <div role="columnheader" style={{ paddingLeft: 8 }}>Progress</div>
              <div role="columnheader" style={{ textAlign: 'right' }}>%</div>
            </div>

            {sortedQuestions.map((q, i) => {
              const qPct = q.marks_available > 0 ? (q.marks_obtained / q.marks_available) * 100 : 0
              const rowColor = qPct >= 80 ? 'var(--success)' : qPct >= 60 ? 'var(--warning)' : 'var(--danger)'
              const chapterLabel = q.chapters
                ? q.chapters.component
                  ? `${q.chapters.component} · ${q.chapters.title}`
                  : q.chapters.title
                : null

              return (
                <div
                  key={q.id}
                  role="row"
                  className="paper-detail-row is-item"
                  style={{
                    borderBottom: i < sortedQuestions.length - 1 ? '1px solid var(--border-subtle)' : undefined,
                    transition: 'background 100ms',
                  }}
                >
                  <div role="cell" className="paper-detail-qnum" style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.9375rem' }}>
                    {q.question_number ?? '—'}
                  </div>

                  <div role="cell" className="paper-detail-chapter-cell" style={{ minWidth: 0 }}>
                    {chapterLabel ? (
                      <div className="paper-detail-chapter">
                        {chapterLabel}
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-disabled)' }}>Unmapped</div>
                    )}
                  </div>

                  <div role="cell" className="paper-detail-marks" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                    {q.marks_obtained} / {q.marks_available}
                  </div>

                  <div role="cell" className="paper-detail-progress">
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-overlay)', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: 3,
                        width: `${qPct}%`,
                        background: rowColor,
                        transition: 'width 400ms ease',
                      }} />
                    </div>
                  </div>

                  <div role="cell" className="paper-detail-pct" style={{ textAlign: 'right', fontWeight: 700, color: rowColor, fontSize: '0.8125rem', fontVariantNumeric: 'tabular-nums' }}>
                    {qPct.toFixed(0)}%
                  </div>
                </div>
              )
            })}

            <div
              role="row"
              className="paper-detail-row is-total"
              style={{
                background: 'var(--bg-elevated)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <div className="paper-detail-total-spacer" />
              <div role="cell" style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-muted)' }}>Total</div>
              <div role="cell" style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {paper.score_raw} / {paper.score_max}
              </div>
              <div className="paper-detail-total-spacer" />
              <div role="cell" style={{ textAlign: 'right', fontWeight: 800, color: pctColor, fontSize: '0.875rem' }}>
                {pct.toFixed(1)}%
              </div>
            </div>
          </div>

          {componentMap.size > 1 && (
            <div className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', minWidth: 0 }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                By Component
              </div>
              {Array.from(componentMap.entries()).map(([comp, stats]) => {
                const cPct = stats.available > 0 ? (stats.obtained / stats.available) * 100 : 0
                const cColor = cPct >= 80 ? 'var(--success)' : cPct >= 60 ? 'var(--warning)' : 'var(--danger)'
                return (
                  <div key={comp} style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500, overflowWrap: 'anywhere', minWidth: 0 }}>{comp}</span>
                      <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: cColor, flexShrink: 0 }}>{cPct.toFixed(0)}%</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-overlay)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', borderRadius: 3, width: `${cPct}%`, background: cColor, transition: 'width 400ms ease' }} />
                    </div>
                    <div style={{ marginTop: 4, fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                      {stats.obtained} / {stats.available} marks
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

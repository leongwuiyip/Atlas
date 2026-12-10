'use client'

import Link from 'next/link'
import { Archive, Calendar, CheckCircle2, ChevronRight, RotateCcw } from 'lucide-react'
import ReadinessBar from '@/components/subjects/readiness-bar'
import SubjectManager from '@/components/subjects/subject-manager'
import { formatExamCountdown } from '@/lib/dashboard-display'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoSubjectsManagementData } from '@/lib/demo/selectors'

export function DemoSubjectsView() {
  const { state, addSubject, archiveSubject } = useDemo()
  const { activeSubjects, archivedSubjects, availableSubjects } =
    buildDemoSubjectsManagementData(state)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 className="text-heading-1" style={{ margin: 0 }}>
            Subjects
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Add or archive supported sample subjects, or open a subject to change its route, paper combination, target grade, exam date, and chapter progress. Readiness scores in demo mode are browser-local estimates.
          </p>
        </div>

        <SubjectManager
          activeSubjects={activeSubjects}
          availableSubjects={availableSubjects}
          demoMode
          onAddDemo={addSubject}
          onArchiveDemo={archiveSubject}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: 16,
        }}
      >
        {activeSubjects.map((item) => {
          const {
            subject,
            enrollment,
            totalChapters,
            completedChapters,
            avgConfidence,
            as_readiness,
            a2_readiness,
            readiness,
            daysUntilExam,
          } = item

          const countdown = daysUntilExam !== null ? formatExamCountdown(daysUntilExam) : null
          const pctCompleted = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0
          const stageLabel =
            enrollment.study_route === 'full_level'
              ? 'Full A Level'
              : enrollment.study_route === 'as_only'
                ? 'AS Level Only'
                : enrollment.current_stage === 'a2'
                  ? 'Staged · A2'
                  : 'Staged · AS (A2 locked)'

          return (
            <Link
              key={subject.id}
              href={`/demo/subjects/${subject.id}`}
              className="card card-interactive"
              style={{
                padding: 20,
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: subject.color_hex,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h2 className="text-heading-3" style={{ margin: 0, fontSize: '1.05rem' }}>
                      {subject.name}
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {subject.code} · {stageLabel}
                    </span>
                  </div>
                </div>
                <ChevronRight size={16} color="var(--text-muted)" aria-hidden="true" />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {as_readiness !== null && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: 4 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>AS Readiness</span>
                      <span style={{ fontWeight: 600 }}>{as_readiness}%</span>
                    </div>
                    <ReadinessBar value={as_readiness} />
                  </div>
                )}
                {a2_readiness !== null && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: 4 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>A2 Readiness</span>
                      <span style={{ fontWeight: 600 }}>{a2_readiness}%</span>
                    </div>
                    <ReadinessBar value={a2_readiness} />
                  </div>
                )}
                {as_readiness === null && a2_readiness === null && readiness !== null && (
                  <ReadinessBar value={readiness} />
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={13} color={subject.color_hex} aria-hidden="true" />
                  {completedChapters}/{totalChapters} chapters ({pctCompleted}%)
                </span>
                <span>
                  {avgConfidence !== null ? `Confidence ${avgConfidence.toFixed(1)}/5` : 'No confidence yet'}
                </span>
              </div>

              {(countdown || enrollment.target_grade) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {countdown && (
                    <>
                      <Calendar size={13} aria-hidden="true" />
                      <span>{countdown}</span>
                    </>
                  )}
                  {enrollment.target_grade && (
                    <span>{countdown ? '· ' : ''}Target: {enrollment.target_grade}</span>
                  )}
                </div>
              )}
            </Link>
          )
        })}
      </div>

      {archivedSubjects.length > 0 && (
        <section aria-label="Archived sample subjects" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 className="text-heading-3" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Archive size={16} aria-hidden="true" />
              Archived subjects ({archivedSubjects.length})
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Archived subjects stop generating new missions, while their chapter progress, past papers, and XP remain preserved.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {archivedSubjects.map(({ subject, completedChapters, totalChapters }) => (
              <div
                key={subject.id}
                className="card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  opacity: 0.85,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: subject.color_hex }} />
                    <strong>{subject.name}</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {subject.code} · Archived
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {completedChapters}/{totalChapters} chapters preserved
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Link
                    href={`/demo/subjects/${subject.id}`}
                    className="btn btn-ghost touch-target-btn"
                    style={{ minHeight: 44, fontSize: '0.82rem' }}
                  >
                    Inspect
                  </Link>
                  <button
                    type="button"
                    className="btn btn-primary touch-target-btn"
                    onClick={() => addSubject(subject.id)}
                    aria-label={`Restore ${subject.name}`}
                    style={{ minHeight: 44, fontSize: '0.82rem', gap: 6 }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

'use client'

import Link from 'next/link'
import { ArrowLeft, Calendar, CheckCircle2, Circle, Clock, Lock, Star } from 'lucide-react'
import ReadinessBar from '@/components/subjects/readiness-bar'
import TargetGradePicker from '@/components/subjects/target-grade-picker'
import { formatExamCountdown } from '@/lib/dashboard-display'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoSubjectDetail } from '@/lib/demo/selectors'
import { CONFIDENCE_LEVELS, STATUS_CONFIG, STATUS_CYCLE } from '@/lib/subject-controls'
import type { NotesStatus } from '@/types'

export function DemoSubjectDetailView({ subjectId }: { subjectId: string }) {
  const { state, updateChapterNotes, updateChapterConfidence, updateTargetGrade } = useDemo()
  const detail = buildDemoSubjectDetail(state, subjectId)

  if (!detail) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Link href="/demo/subjects" className="touch-target-btn" style={{ color: 'var(--text-muted)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44 }}>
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

  const {
    subject,
    enrollment,
    groups,
    totalChapters,
    completedChapters,
    inProgressChapters,
    avgConfidence,
    as_readiness,
    a2_readiness,
    daysUntilExam,
  } = detail

  const countdown = daysUntilExam !== null ? formatExamCountdown(daysUntilExam) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 820 }}>
      <Link
        href="/demo/subjects"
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
          alignSelf: 'flex-start',
        }}
      >
        <ArrowLeft size={15} aria-hidden="true" />
        <span>All subjects</span>
      </Link>

      {/* Subject Header Card */}
      <section className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 12, height: 12, borderRadius: '50%', background: subject.color_hex }} />
              <h1 className="text-heading-1" style={{ margin: 0 }}>{subject.name}</h1>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              Code {subject.code} · {enrollment.study_route === 'full_level' ? 'Full A Level' : `Staged (${enrollment.current_stage?.toUpperCase()})`}
              {enrollment.target_grade ? ` · Target grade ${enrollment.target_grade}` : ''}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <TargetGradePicker
              subjectId={subject.id}
              currentGrade={enrollment.target_grade}
              color={subject.color_hex}
              demoMode
              onSelectGrade={(g) => updateTargetGrade(subject.id, g)}
            />
            {countdown && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--bg-overlay)',
                  fontSize: '0.8rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <Calendar size={13} aria-hidden="true" />
                {countdown}
              </span>
            )}
            <span
              title="Study route and exam date edits are disabled in demo mode"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.75rem',
                color: 'var(--text-muted)',
              }}
            >
              <Lock size={12} aria-hidden="true" />
              Route &amp; exam date locked in demo
            </span>
          </div>
        </div>

        {/* Summary Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Notes complete</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 2 }}>
              {completedChapters}/{totalChapters}
            </div>
          </div>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>In progress</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 2 }}>
              {inProgressChapters}
            </div>
          </div>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Avg confidence</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 2 }}>
              {avgConfidence !== null ? `${avgConfidence.toFixed(1)} / 5` : '—'}
            </div>
          </div>
        </div>

        {/* Readiness Bars */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {as_readiness !== null && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                <span style={{ color: 'var(--text-secondary)' }}>AS Readiness</span>
                <span style={{ fontWeight: 700 }}>{as_readiness}%</span>
              </div>
              <ReadinessBar value={as_readiness} />
            </div>
          )}
          {a2_readiness !== null && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                <span style={{ color: 'var(--text-secondary)' }}>A2 Readiness</span>
                <span style={{ fontWeight: 700 }}>{a2_readiness}%</span>
              </div>
              <ReadinessBar value={a2_readiness} />
            </div>
          )}
          <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Demo readiness is a browser-local estimate (35% notes, 25% confidence, 40% practice) and is not executed against the database RPC.
          </p>
        </div>
      </section>

      {/* Component Groups */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {groups.map((group) => {
          const accessible = group.chapters.filter((c) => c.isAccessible !== false)
          const doneCount = accessible.filter((c) => c.userChapter?.notes_status === 'complete').length

          return (
            <section key={group.name} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h2 className="text-heading-3" style={{ margin: 0 }}>{group.name}</h2>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {doneCount}/{accessible.length} complete
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {group.chapters.map(({ chapter, userChapter, avgScore, isAccessible }) => {
                  const status: NotesStatus = userChapter?.notes_status ?? 'none'
                  const confidence = userChapter?.confidence_level ?? null
                  const statusCfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.none
                  const accessibleFlag = isAccessible !== false
                  const nextStatus =
                    STATUS_CYCLE[(STATUS_CYCLE.indexOf(status) + 1) % STATUS_CYCLE.length] ?? 'none'

                  return (
                    <div
                      key={chapter.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-elevated)',
                        opacity: accessibleFlag ? 1 : 0.65,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 220px' }}>
                        {accessibleFlag ? (
                          <button
                            type="button"
                            className="touch-target-btn"
                            aria-label={`${chapter.title} notes status: ${statusCfg.label}. Select to cycle.`}
                            onClick={() => updateChapterNotes(chapter.id, nextStatus)}
                            style={{
                              width: 44,
                              height: 44,
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {status === 'complete' ? (
                              <CheckCircle2 size={20} color={subject.color_hex} aria-hidden="true" />
                            ) : status === 'in_progress' ? (
                              <Clock size={20} color="var(--warning)" aria-hidden="true" />
                            ) : (
                              <Circle size={20} color="var(--text-disabled)" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          <span
                            title="Locked: A2 stage not unlocked for this staged AS subject"
                            style={{
                              width: 44,
                              height: 44,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--text-disabled)',
                              flexShrink: 0,
                            }}
                          >
                            <Lock size={16} aria-hidden="true" />
                          </span>
                        )}

                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                            Ch {chapter.number}: {chapter.title}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {accessibleFlag ? statusCfg.label : 'Locked (A2 stage)'}
                            {avgScore !== null ? ` · Practice avg ${avgScore.toFixed(1)}%` : ''}
                          </div>
                        </div>
                      </div>

                      {accessibleFlag && (
                        <div
                          role="group"
                          aria-label={`Confidence rating for ${chapter.title}`}
                          style={{ display: 'flex', alignItems: 'center' }}
                        >
                          {CONFIDENCE_LEVELS.map((item) => {
                            const selected = confidence === item.level
                            const lit = (confidence ?? 0) >= item.level
                            return (
                              <button
                                key={item.level}
                                type="button"
                                aria-pressed={selected}
                                aria-label={`Set confidence ${item.level} of 5 for ${chapter.title}`}
                                onClick={() =>
                                  updateChapterConfidence(chapter.id, selected ? null : item.level)
                                }
                                style={{
                                  width: 40,
                                  height: 44,
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Star
                                  size={16}
                                  fill={lit ? subject.color_hex : 'transparent'}
                                  color={lit ? subject.color_hex : 'var(--text-disabled)'}
                                  aria-hidden="true"
                                />
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

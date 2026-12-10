'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, Award, CheckCircle2, Circle, Clock, Compass, Lock, RotateCcw, Star, Unlock } from 'lucide-react'
import A2TransitionModal from '@/components/subjects/a2-transition-modal'
import ExamDatePicker from '@/components/subjects/exam-date-picker'
import ReadinessBar from '@/components/subjects/readiness-bar'
import RouteSetupSheet from '@/components/subjects/route-setup-sheet'
import TargetGradePicker from '@/components/subjects/target-grade-picker'
import { formatExamCountdown } from '@/lib/dashboard-display'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoSubjectDetail } from '@/lib/demo/selectors'
import { CONFIDENCE_LEVELS, STATUS_CONFIG, STATUS_CYCLE } from '@/lib/subject-controls'
import type { NotesStatus } from '@/types'

export function DemoSubjectDetailView({ subjectId }: { subjectId: string }) {
  const {
    state,
    updateChapterNotes,
    updateChapterConfidence,
    updateTargetGrade,
    configureSubjectRoute,
    transitionToA2,
    updateExamDate,
    addSubject,
  } = useDemo()
  const [routeOpen, setRouteOpen] = useState(false)
  const [a2Open, setA2Open] = useState(false)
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
    paperSelections,
    stageResults,
    totalChapters,
    completedChapters,
    inProgressChapters,
    avgConfidence,
    as_readiness,
    a2_readiness,
    daysUntilExam,
  } = detail

  const countdown = daysUntilExam !== null ? formatExamCountdown(daysUntilExam) : null
  const countdownColor =
    daysUntilExam !== null && daysUntilExam < 0
      ? 'var(--danger)'
      : daysUntilExam !== null && daysUntilExam <= 14
        ? 'var(--warning)'
        : 'var(--text-secondary)'
  const routeLabel =
    enrollment.study_route === 'full_level'
      ? 'Full A Level'
      : enrollment.study_route === 'as_only'
        ? 'AS Level Only'
        : `Staged (${enrollment.current_stage?.toUpperCase()})`
  const canUnlockA2 =
    !enrollment.is_archived &&
    (enrollment.study_route === 'as_only' ||
      (enrollment.study_route === 'staged' && enrollment.current_stage === 'as'))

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
              Code {subject.code} · {routeLabel}
              {enrollment.target_grade ? ` · Target grade ${enrollment.target_grade}` : ''}
              {enrollment.is_archived ? ' · Archived' : ''}
            </p>
            {paperSelections.length > 0 && (
              <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Papers: {paperSelections.map((s) => `P${s.paper_number ?? '?'} ${s.component_name} (${s.stage.toUpperCase()})`).join(' · ')}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            {!enrollment.is_archived ? (
              <>
                <TargetGradePicker
                  subjectId={subject.id}
                  currentGrade={enrollment.target_grade}
                  color={subject.color_hex}
                  demoMode
                  onSelectGrade={(g) => updateTargetGrade(subject.id, g)}
                />
                <ExamDatePicker
                  key={`${subject.id}-${enrollment.exam_date ?? 'none'}`}
                  subjectId={subject.id}
                  currentDate={enrollment.exam_date}
                  countdownLabel={countdown}
                  countdownColor={countdownColor}
                  demoMode
                  onSelectDate={(d) => updateExamDate(subject.id, d)}
                />
                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  onClick={() => setRouteOpen(true)}
                  style={{ minHeight: 44, fontSize: '0.8125rem', gap: 6 }}
                >
                  <Compass size={14} aria-hidden="true" />
                  <span>Route &amp; papers</span>
                </button>
                {canUnlockA2 && (
                  <button
                    type="button"
                    className="btn btn-primary touch-target-btn"
                    onClick={() => setA2Open(true)}
                    style={{ minHeight: 44, fontSize: '0.8125rem', gap: 6 }}
                  >
                    <Unlock size={14} aria-hidden="true" />
                    <span>Unlock A2</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary touch-target-btn"
                onClick={() => addSubject(subject.id)}
                style={{ minHeight: 44, fontSize: '0.8125rem', gap: 6 }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Restore subject</span>
              </button>
            )}
          </div>
        </div>

        {enrollment.is_archived && (
          <div
            role="status"
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.82rem',
              color: 'var(--text-secondary)',
            }}
          >
            This sample subject is currently archived. Progress and past papers are preserved, while new missions and route edits are paused until restored.
          </div>
        )}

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

        {(enrollment.current_stage === 'a2' || enrollment.current_stage === 'full' || stageResults.length > 0) && (() => {
          const asResult = stageResults.find((r) => r.stage === 'as')
          const seriesLabel =
            asResult?.exam_series === 'may_jun'
              ? 'May/Jun'
              : asResult?.exam_series === 'oct_nov'
                ? 'Oct/Nov'
                : asResult?.exam_series === 'feb_mar'
                  ? 'Feb/Mar'
                  : asResult?.exam_series
          return (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  AS Result Context
                </span>
                {asResult?.carry_forward && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: 'var(--success)',
                      background: 'rgba(121, 169, 139, 0.12)',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    <CheckCircle2 size={12} aria-hidden="true" />
                    Carried Forward
                  </span>
                )}
              </div>

              {asResult ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Award size={18} color={subject.color_hex} aria-hidden="true" />
                    <div>
                      <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {asResult.score_obtained} / {asResult.score_maximum}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: 6 }}>
                        ({((asResult.score_obtained / asResult.score_maximum) * 100).toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        textTransform: 'capitalize',
                        color: asResult.result_type === 'actual' ? 'var(--text-primary)' : 'var(--warning)',
                        background: 'var(--bg-overlay)',
                        padding: '2px 8px',
                        borderRadius: 4,
                      }}
                    >
                      {asResult.result_type === 'actual' ? 'Official Actual' : `${asResult.result_type} (Estimate)`}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {seriesLabel} {asResult.exam_year}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                  No AS examination result recorded yet.
                </div>
              )}

              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)', paddingTop: 6 }}>
                AS marks are stored locally for this demo session; official Cambridge grade thresholds are not computed locally.
              </div>
            </div>
          )
        })()}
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

      {routeOpen && (
        <RouteSetupSheet
          key={`route-${subject.id}-${enrollment.study_route}-${enrollment.current_stage}`}
          isOpen={routeOpen}
          onClose={() => setRouteOpen(false)}
          enrollment={enrollment}
          subject={subject}
          initialPaperSelections={paperSelections.map((s) => ({
            component_name: s.component_name,
            paper_number: s.paper_number,
            stage: s.stage,
          }))}
          demoMode
          onSubmitDemo={({ route, paperSelections: nextSelections }) =>
            configureSubjectRoute(subject.id, route, nextSelections)
          }
        />
      )}

      {a2Open && (
        <A2TransitionModal
          key={`a2-${subject.id}-${enrollment.study_route}-${enrollment.current_stage}`}
          isOpen={a2Open}
          onClose={() => setA2Open(false)}
          enrollment={enrollment}
          subject={subject}
          paperSelections={paperSelections}
          demoMode
          onSubmitDemo={(input) => transitionToA2(subject.id, input)}
        />
      )}
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useId, useMemo, useRef, useState } from 'react'
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { SubjectFilterTabs } from '@/components/papers/subject-filter-tabs'
import { attemptTabs } from '@/components/papers/logs-workspace'
import { LogPaperModal } from '@/components/papers/log-paper-modal'
import { LogQuestionsModal } from '@/components/papers/log-questions-modal'
import { formatDateOnly } from '@/lib/date'
import { useDemo } from '@/lib/demo/provider'
import {
  buildDemoLogsData,
  buildDemoPaperCode,
  buildDemoPaperModalCatalogue,
  resolveDemoPaperBreakdownEligibility,
} from '@/lib/demo/selectors'
import { buildDemoCatalogue } from '@/lib/demo/seed'
import type { PaperWithSubject } from '@/types'
import type { PracticeSessionRead } from '@/types/practice-sessions'

function formatPercent(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

interface BreakdownDraftRow {
  key: string
  questionNumber: string
  chapterId: string
  marksObtained: string
  marksAvailable: string
  wasUnmapped?: boolean
}

export function DemoLogsView() {
  const {
    state,
    logFullPaper,
    updateFullPaper,
    logQuestionPractice,
    updateQuestionPractice,
    updatePaperQuestions,
    deletePaper,
    deletePracticeSession,
  } = useDemo()
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)
  const [attemptType, setAttemptType] = useState<'full_paper' | 'practice'>('full_paper')
  const tabsId = useId()

  const paperTriggerRef = useRef<HTMLButtonElement>(null)
  const practiceTriggerRef = useRef<HTMLButtonElement>(null)

  const [paperModalOpen, setPaperModalOpen] = useState(false)
  const [editingPaper, setEditingPaper] = useState<PaperWithSubject | null>(null)
  const [practiceModalOpen, setPracticeModalOpen] = useState(false)
  const [editingSession, setEditingSession] = useState<PracticeSessionRead | null>(null)
  const [breakdownPaper, setBreakdownPaper] = useState<PaperWithSubject | null>(null)
  const [breakdownRows, setBreakdownRows] = useState<BreakdownDraftRow[]>([])
  const [breakdownError, setBreakdownError] = useState('')
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const breakdownKeyRef = useRef(1)

  const { papers, paperQuestions, sessions, formSubjects, userSubjects, catalogue, allCatalogue } =
    buildDemoLogsData(state, selectedSubjectId)
  const demoPaperCatalogue = useMemo(
    () =>
      buildDemoPaperModalCatalogue(
        buildDemoCatalogue(state.seedDate, state.subjectEnrollments),
        state.paperQuestions
      ),
    [state.seedDate, state.subjectEnrollments, state.paperQuestions]
  )

  const breakdownBundle = breakdownPaper
    ? catalogue.find((b) => b.subject.id === breakdownPaper.subject_id)
    : undefined
  const breakdownEligibility = breakdownPaper
    ? resolveDemoPaperBreakdownEligibility(breakdownBundle, breakdownPaper)
    : null
  const breakdownEligibleChapters =
    breakdownBundle && breakdownEligibility?.editable
      ? breakdownBundle.chapters.filter((ch) =>
          breakdownEligibility.eligibleChapterIds.includes(ch.id)
        )
      : []

  const openFullPaperModal = () => {
    setEditingPaper(null)
    setPaperModalOpen(true)
  }

  const openEditFullPaperModal = (paper: PaperWithSubject) => {
    setEditingPaper(paper)
    setPaperModalOpen(true)
  }

  const openCreatePracticeModal = () => {
    setEditingSession(null)
    setPracticeModalOpen(true)
  }

  const openEditPracticeModal = (session: PracticeSessionRead) => {
    setEditingSession(session)
    setPracticeModalOpen(true)
  }

  const openBreakdownModal = (paper: PaperWithSubject) => {
    const bundle = catalogue.find((b) => b.subject.id === paper.subject_id)
    const eligibility = resolveDemoPaperBreakdownEligibility(bundle, paper)
    const existing = paperQuestions.filter((q) => q.paper_id === paper.id)
    setBreakdownPaper(paper)
    setBreakdownError('')
    if (existing.length > 0) {
      setBreakdownRows(
        existing.map((q) => ({
          key: `bd-${breakdownKeyRef.current++}`,
          questionNumber: q.question_number ?? '',
          chapterId: q.chapter_id ?? '',
          marksObtained: String(q.marks_obtained),
          marksAvailable: String(q.marks_available),
          wasUnmapped: q.chapter_id === null,
        }))
      )
    } else if (eligibility.editable) {
      setBreakdownRows([
        {
          key: `bd-${breakdownKeyRef.current++}`,
          questionNumber: '',
          chapterId: '',
          marksObtained: '',
          marksAvailable: '',
        },
      ])
    } else {
      setBreakdownRows([])
    }
  }

  const handleBreakdownSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!breakdownPaper) return
    setBreakdownError('')

    const existingForPaper = paperQuestions.filter((q) => q.paper_id === breakdownPaper.id)
    if (breakdownRows.length === 0 && existingForPaper.length === 0) {
      setBreakdownError('Add at least one chapter row to record a breakdown, or Cancel.')
      return
    }

    const parsedRows: {
      questionNumber: string | null
      chapterId: string
      marksObtained: number
      marksAvailable: number
    }[] = []
    for (let i = 0; i < breakdownRows.length; i += 1) {
      const row = breakdownRows[i]
      const qNum = row.questionNumber.trim()
      if (qNum.length > 40) {
        setBreakdownError(`Question ${i + 1}: question number must be 40 characters or fewer.`)
        return
      }
      if (!row.chapterId) {
        setBreakdownError(`Question ${i + 1}: select an eligible chapter.`)
        return
      }
      const obtStr = row.marksObtained.trim()
      const availStr = row.marksAvailable.trim()
      if (obtStr === '') {
        setBreakdownError(`Question ${i + 1}: enter obtained marks (use 0 for zero marks).`)
        return
      }
      if (availStr === '') {
        setBreakdownError(`Question ${i + 1}: enter available marks.`)
        return
      }
      parsedRows.push({
        questionNumber: qNum || null,
        chapterId: row.chapterId,
        marksObtained: Number(obtStr),
        marksAvailable: Number(availStr),
      })
    }

    const outcome = updatePaperQuestions(breakdownPaper.id, parsedRows)
    if (outcome.error) {
      setBreakdownError(outcome.error)
      return
    }

    setBreakdownPaper(null)
    setActionNotice('Full-paper question breakdown updated. Chapter accuracy analytics updated.')
  }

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
            Practice Logs
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Record full past papers, question-level breakdowns, or multi-question practice sessions and inspect{' '}
            <Link href="/demo/stats" style={{ color: 'var(--accent-primary)' }}>
              Stats &amp; Analytics
            </Link>
            .
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            ref={paperTriggerRef}
            type="button"
            className="btn btn-primary touch-target-btn"
            onClick={openFullPaperModal}
            style={{ minHeight: 44, gap: 6 }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Log Full Paper</span>
          </button>
          <button
            ref={practiceTriggerRef}
            type="button"
            className="btn btn-ghost touch-target-btn"
            onClick={openCreatePracticeModal}
            style={{ minHeight: 44, gap: 6 }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Log Questions</span>
          </button>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="card"
          style={{
            padding: '10px 14px',
            borderColor: 'var(--border-accent)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <span>{actionNotice}</span>
          <Link href="/demo/stats" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            View updated analytics →
          </Link>
        </div>
      )}

      <SubjectFilterTabs
        subjects={userSubjects}
        activeId={selectedSubjectId}
        basePath="/demo/logs"
        onSelect={setSelectedSubjectId}
      />

      {/* Attempt Type Tabs */}
      <div role="tablist" aria-label="Attempt type" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {attemptTabs.map((tab) => {
          const selected = attemptType === tab.id
          return (
            <button
              key={tab.id}
              id={`${tabsId}-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`btn ${selected ? 'btn-primary' : 'btn-ghost'} touch-target-btn`}
              onClick={() => setAttemptType(tab.id)}
              style={{ minHeight: 44 }}
            >
              {tab.label} ({tab.id === 'full_paper' ? papers.length : sessions.length})
            </button>
          )
        })}
      </div>

      {/* Full Papers List */}
      {attemptType === 'full_paper' ? (
        <section aria-label="Full papers history" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {papers.length === 0 ? (
            <div className="card" style={{ padding: 24, color: 'var(--text-muted)' }}>
              No full papers logged for this filter yet.
            </div>
          ) : (
            papers.map((paper) => {
              const qCount = paperQuestions.filter((q) => q.paper_id === paper.id).length
              return (
                <article
                  key={paper.id}
                  className="card"
                  style={{
                    padding: '16px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: paper.subjects?.color_hex ?? 'var(--accent-primary)',
                        }}
                      />
                      <strong style={{ fontSize: '0.95rem' }}>{paper.paper_code}</strong>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {paper.subjects?.name} · {paper.stage?.toUpperCase() ?? 'Untagged'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      {formatDateOnly(paper.attempted_at, { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                      {paper.score_raw}/{paper.score_max} marks ({formatPercent(paper.accuracy_pct)}) ·{' '}
                      {qCount} {qCount === 1 ? 'chapter item' : 'chapter items'}
                    </div>
                    {paper.notes && (
                      <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {paper.notes}
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {(() => {
                      const subjectActive = catalogue.some((b) => b.subject.id === paper.subject_id)
                      const canEditPaper = paper.paper_number !== null && subjectActive
                      return (
                        <button
                          type="button"
                          className="btn btn-ghost touch-target-btn"
                          aria-label={`Edit paper ${paper.paper_code}`}
                          disabled={!canEditPaper}
                          title={
                            paper.paper_number === null
                              ? 'Legacy papers without paper identity cannot be edited'
                              : !subjectActive
                                ? 'Restore this subject to edit its paper'
                                : 'Edit full paper'
                          }
                          onClick={() => openEditFullPaperModal(paper)}
                          style={{ minHeight: 44, fontSize: '0.8rem', gap: 6, opacity: canEditPaper ? 1 : 0.45 }}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      )
                    })()}
                    <button
                      type="button"
                      className="btn btn-ghost touch-target-btn"
                      aria-label={`Question breakdown for ${paper.paper_code}`}
                      onClick={() => openBreakdownModal(paper)}
                      style={{ minHeight: 44, fontSize: '0.8rem', gap: 6 }}
                    >
                      <Layers size={14} aria-hidden="true" />
                      <span>Breakdown ({qCount})</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost touch-target-btn"
                      aria-label={`Delete paper ${paper.paper_code}`}
                      onClick={() => deletePaper(paper.id)}
                      style={{ minHeight: 44, color: 'var(--text-muted)' }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              )
            })
          )}
        </section>
      ) : (
        <section aria-label="Question practice history" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sessions.length === 0 ? (
            <div className="card" style={{ padding: 24, color: 'var(--text-muted)' }}>
              No question-practice sessions logged for this filter yet.
            </div>
          ) : (
            sessions.map((session) => {
              const bundle = allCatalogue.find((b) => b.subject.id === session.subject_id)
              const subjName = bundle?.subject.name ?? 'Subject'
              const isHistorical = session.route_status === 'historical'
              const isPartial =
                !isHistorical &&
                session.eligible_for_readiness &&
                session.eligible_score_max < session.total_score_max
              return (
                <article
                  key={session.id}
                  className="card"
                  style={{
                    padding: '16px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.95rem' }}>
                        {session.title || 'Question practice'}
                      </strong>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {subjName} · {session.stage.toUpperCase()}
                      </span>
                      {isHistorical && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          Historical · off-route
                        </span>
                      )}
                      {isPartial && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Partial eligibility ({session.eligible_score_raw}/{session.eligible_score_max} marks)
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      {formatDateOnly(session.session_date, { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                      {session.total_score_raw}/{session.total_score_max} marks ({formatPercent(session.accuracy_pct)}) ·{' '}
                      {session.items.length} {session.items.length === 1 ? 'item' : 'items'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-ghost touch-target-btn"
                      aria-label={`Edit practice session ${session.title || session.session_date}`}
                      onClick={() => openEditPracticeModal(session)}
                      style={{ minHeight: 44, fontSize: '0.8rem', gap: 6 }}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost touch-target-btn"
                      aria-label={`Delete practice session ${session.title || session.session_date}`}
                      onClick={() => deletePracticeSession(session.id)}
                      style={{ minHeight: 44, color: 'var(--text-muted)' }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              )
            })
          )}
        </section>
      )}

      {/* Full Paper Create / Edit Modal (reuses signed-in LogPaperModal with explicit demo adapter) */}
      {paperModalOpen && (() => {
        const parsedEditingPaper = editingPaper && editingPaper.paper_number !== null
          ? (() => {
              const encoded = editingPaper.paper_number >= 11 && editingPaper.paper_number <= 99
              const paperNumber = encoded ? Math.floor(editingPaper.paper_number / 10) : editingPaper.paper_number
              const codeSeg = editingPaper.paper_code.split('/')[1]
              const variantFromCode = codeSeg && /^\d{2}$/.test(codeSeg) ? Number(codeSeg[1]) : 1
              const variant = encoded ? editingPaper.paper_number % 10 : variantFromCode
              return {
                subjectId: editingPaper.subject_id,
                subjectPaperId: editingPaper.subject_paper_id ?? undefined,
                year: editingPaper.year,
                session: editingPaper.session,
                paperNumber,
                variant,
                stage: (editingPaper.stage ?? 'as') as 'as' | 'a2',
                attemptedAt: editingPaper.attempted_at,
                timeTakenMins: editingPaper.time_taken_mins ?? undefined,
                notes: editingPaper.notes ?? undefined,
              }
            })()
          : undefined

        return (
          <LogPaperModal
            timeZone={state.profile.timezone}
            preferredSubjectId={selectedSubjectId}
            existingPaperId={editingPaper?.id}
            existingPaper={parsedEditingPaper}
            demoMode
            demoCatalogue={demoPaperCatalogue}
            onSubmitDemo={(input) => {
              const bundle = catalogue.find((b) => b.subject.id === input.subjectId)
              const scoreRaw = input.questions.reduce((sum, q) => sum + q.marksObtained, 0)
              const scoreMax = input.questions.reduce((sum, q) => sum + q.marksAvailable, 0)
              const paperCode = buildDemoPaperCode(
                bundle?.subject.code,
                input.paperNumber,
                input.variant,
                input.year,
                input.session
              )
              const payload = {
                subjectId: input.subjectId,
                stage: input.stage,
                subjectPaperId: input.subjectPaperId ?? null,
                paperNumber: input.paperNumber,
                variant: input.variant,
                paperCode,
                year: input.year,
                session: input.session,
                attemptedAt: input.attemptedAt,
                scoreRaw,
                scoreMax,
                timeTakenMins: input.timeTakenMins ?? null,
                notes: input.notes ?? null,
                questions: input.questions,
              }
              const outcome = editingPaper
                ? updateFullPaper(editingPaper.id, payload)
                : logFullPaper(payload)
              if (outcome.error) return { error: outcome.error }
              return {}
            }}
            onClose={() => {
              setPaperModalOpen(false)
              setEditingPaper(null)
            }}
            onSuccess={() => {
              const wasEdit = Boolean(editingPaper)
              setPaperModalOpen(false)
              setEditingPaper(null)
              setAttemptType('full_paper')
              setActionNotice(
                wasEdit
                  ? 'Full paper updated in demo session. Analytics recomputed.'
                  : 'Full paper logged to demo session (+25 XP). Analytics updated.'
              )
            }}
          />
        )
      })()}

      {/* Multi-Question Create / Edit Modal (reuses signed-in LogQuestionsModal) */}
      {practiceModalOpen && (
        <LogQuestionsModal
          subjects={formSubjects}
          timeZone={state.profile.timezone}
          preferredSubjectId={selectedSubjectId}
          existing={editingSession ?? undefined}
          demoMode
          onSubmitDemo={(payload) => {
            if (payload.mode === 'edit') {
              return updateQuestionPractice(payload.input)
            }
            return logQuestionPractice(payload.input)
          }}
          onClose={() => {
            setPracticeModalOpen(false)
            setEditingSession(null)
          }}
          onSuccess={() => {
            const wasEdit = Boolean(editingSession)
            setPracticeModalOpen(false)
            setEditingSession(null)
            setAttemptType('practice')
            setActionNotice(
              wasEdit
                ? 'Question practice session updated. Analytics recomputed.'
                : 'Question practice logged to demo session (+15 XP). Analytics updated.'
            )
          }}
        />
      )}

      {/* Full-Paper Question Breakdown Dialog */}
      <Dialog
        isOpen={Boolean(breakdownPaper)}
        onClose={() => setBreakdownPaper(null)}
        titleId="demo-breakdown-title"
        showCloseButton
        closeButtonAriaLabel="Close paper breakdown dialog"
        maxWidth={600}
      >
        {breakdownPaper && (
          <form onSubmit={handleBreakdownSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 'clamp(18px, 4vw, 24px)' }}>
            <div style={{ paddingRight: 40 }}>
              <h2 id="demo-breakdown-title" className="text-heading-2" style={{ margin: 0 }}>
                Question Breakdown · {breakdownPaper.paper_code}
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Paper total: {breakdownPaper.score_raw}/{breakdownPaper.score_max} marks ({formatPercent(breakdownPaper.accuracy_pct)}). Partial breakdowns are supported as long as the unmapped remainder stays valid; complete breakdowns must match the paper total.
              </p>
            </div>

            {breakdownEligibility && !breakdownEligibility.editable && (
              <div
                role="status"
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {breakdownEligibility.reason}
              </div>
            )}

            {breakdownError && (
              <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontSize: '0.85rem' }}>
                {breakdownError}
              </p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {breakdownRows.map((row, idx) => {
                const isIneligibleSaved =
                  Boolean(row.chapterId) &&
                  Boolean(breakdownEligibility?.editable) &&
                  !breakdownEligibility?.eligibleChapterIds.includes(row.chapterId)
                const ineligibleSavedChapter = isIneligibleSaved
                  ? breakdownBundle?.chapters.find((ch) => ch.id === row.chapterId)
                  : undefined

                return (
                <div
                  key={row.key}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 12,
                    alignItems: 'flex-end',
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.78rem', flex: '0 1 88px', minWidth: 72 }}>
                    Q#
                    <input
                      className="input"
                      type="text"
                      maxLength={40}
                      disabled={!breakdownEligibility?.editable}
                      aria-label={`Breakdown row ${idx + 1} question number`}
                      placeholder="Unlabeled"
                      value={row.questionNumber}
                      onChange={(e) => {
                        const val = e.target.value
                        setBreakdownRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, questionNumber: val } : r))
                        )
                      }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.78rem', flex: '1 1 200px', minWidth: 0 }}>
                    Chapter {idx + 1}
                    <select
                      className="input"
                      aria-label={`Breakdown row ${idx + 1} chapter`}
                      disabled={!breakdownEligibility?.editable}
                      value={row.chapterId}
                      onChange={(e) => {
                        const val = e.target.value
                        setBreakdownRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, chapterId: val } : r))
                        )
                      }}
                    >
                      {(breakdownEligibility?.editable || row.wasUnmapped) && (
                        <option value="">
                          {row.wasUnmapped ? 'Unmapped (select eligible chapter…)' : 'Select chapter…'}
                        </option>
                      )}
                      {isIneligibleSaved && (
                        <option value={row.chapterId} disabled>
                          {ineligibleSavedChapter
                            ? `Ch ${ineligibleSavedChapter.number}: ${ineligibleSavedChapter.title} · no longer eligible`
                            : `Saved chapter (${row.chapterId}) · no longer eligible`}
                        </option>
                      )}
                      {(breakdownEligibility?.editable
                        ? breakdownEligibleChapters
                        : breakdownBundle?.chapters ?? []
                      ).map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          Ch {ch.number}: {ch.title}
                        </option>
                      ))}
                    </select>
                    {row.wasUnmapped && row.chapterId === '' && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Currently unmapped — select an eligible chapter before saving.
                      </span>
                    )}
                    {isIneligibleSaved && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        No longer eligible for this paper — select an eligible chapter or remove this row.
                      </span>
                    )}
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.78rem', flex: '1 1 88px', minWidth: 76 }}>
                    Obtained
                    <input
                      className="input"
                      type="number"
                      min={0}
                      step="0.5"
                      disabled={!breakdownEligibility?.editable}
                      aria-label={`Breakdown row ${idx + 1} obtained marks`}
                      value={row.marksObtained}
                      onChange={(e) => {
                        const val = e.target.value
                        setBreakdownRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, marksObtained: val } : r))
                        )
                      }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.78rem', flex: '1 1 88px', minWidth: 76 }}>
                    Available
                    <input
                      className="input"
                      type="number"
                      min={1}
                      step="0.5"
                      disabled={!breakdownEligibility?.editable}
                      aria-label={`Breakdown row ${idx + 1} available marks`}
                      value={row.marksAvailable}
                      onChange={(e) => {
                        const val = e.target.value
                        setBreakdownRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, marksAvailable: val } : r))
                        )
                      }}
                    />
                  </label>

                  {breakdownEligibility?.editable && (
                    <button
                      type="button"
                      className="btn btn-ghost touch-target-btn"
                      aria-label={`Remove breakdown row ${idx + 1}`}
                      onClick={() =>
                        setBreakdownRows((prev) => prev.filter((r) => r.key !== row.key))
                      }
                      style={{ minHeight: 44, color: 'var(--text-muted)' }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                )
              })}
            </div>

            {breakdownEligibility?.editable && (
              <div>
                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  onClick={() =>
                    setBreakdownRows((prev) => [
                      ...prev,
                      {
                        key: `bd-${breakdownKeyRef.current++}`,
                        questionNumber: '',
                        chapterId: '',
                        marksObtained: '',
                        marksAvailable: '',
                      },
                    ])
                  }
                  style={{ minHeight: 44, fontSize: '0.82rem', gap: 6 }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add chapter row</span>
                </button>
              </div>
            )}

            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Full-paper header editing, paper stage re-tagging, and standalone paper-detail routes are disabled in demo mode.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn-ghost touch-target-btn"
                onClick={() => setBreakdownPaper(null)}
                style={{ minHeight: 44 }}
              >
                {breakdownEligibility?.editable ? 'Cancel' : 'Close'}
              </button>
              {breakdownEligibility?.editable && (
                <button type="submit" className="btn btn-primary touch-target-btn" style={{ minHeight: 44 }}>
                  Save breakdown
                </button>
              )}
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}

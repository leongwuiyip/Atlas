'use client'

import Link from 'next/link'
import { useId, useRef, useState } from 'react'
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { SubjectFilterTabs } from '@/components/papers/subject-filter-tabs'
import { attemptTabs } from '@/components/papers/logs-workspace'
import { LogQuestionsModal } from '@/components/papers/log-questions-modal'
import { formatDateOnly, dateInTimeZone } from '@/lib/date'
import { useDemo } from '@/lib/demo/provider'
import {
  buildDemoLogsData,
  buildDemoPaperCode,
  DEMO_PAPER_VARIANTS,
  getDemoEligiblePapersForStage,
  getDemoOpenStages,
  resolveDemoPaperBreakdownEligibility,
  type DemoPaperVariant,
} from '@/lib/demo/selectors'
import { eligiblePracticeChapterIds } from '@/lib/practice-analytics'
import type { PaperWithSubject } from '@/types'
import type { PaperSession, PaperStage } from '@/types/database'
import type { PracticeSessionRead } from '@/types/practice-sessions'

function formatPercent(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

interface BreakdownDraftRow {
  key: string
  chapterId: string
  marksObtained: string
  marksAvailable: string
  wasUnmapped?: boolean
}

export function DemoLogsView() {
  const {
    state,
    logFullPaper,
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
  const [practiceModalOpen, setPracticeModalOpen] = useState(false)
  const [editingSession, setEditingSession] = useState<PracticeSessionRead | null>(null)
  const [breakdownPaper, setBreakdownPaper] = useState<PaperWithSubject | null>(null)
  const [breakdownRows, setBreakdownRows] = useState<BreakdownDraftRow[]>([])
  const [breakdownError, setBreakdownError] = useState('')
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const breakdownKeyRef = useRef(1)

  const { papers, paperQuestions, sessions, formSubjects, userSubjects, catalogue } =
    buildDemoLogsData(state, selectedSubjectId)
  const today = dateInTimeZone(new Date(), state.profile.timezone)

  // ── Full Paper Form State ────────────────────────────────────────────────
  const defaultPaperSubj = selectedSubjectId ?? catalogue[0]?.subject.id ?? ''
  const [fpSubjectId, setFpSubjectId] = useState(defaultPaperSubj)
  const [fpStage, setFpStage] = useState<PaperStage>('as')
  const [fpPaperId, setFpPaperId] = useState('')
  const [fpVariant, setFpVariant] = useState<DemoPaperVariant>(2)
  const [fpYear, setFpYear] = useState(2025)
  const [fpSession, setFpSession] = useState<PaperSession>('may_jun')
  const [fpDate, setFpDate] = useState(today)
  const [fpScoreRaw, setFpScoreRaw] = useState('58')
  const [fpScoreMax, setFpScoreMax] = useState('75')
  const [fpChapterId, setFpChapterId] = useState('')
  const [fpNotes, setFpNotes] = useState('')
  const [fpError, setFpError] = useState('')

  const fpBundle = catalogue.find((b) => b.subject.id === fpSubjectId) ?? catalogue[0]
  const fpOpenStages = getDemoOpenStages(fpBundle)
  const fpEligiblePapers = getDemoEligiblePapersForStage(fpBundle, fpStage)
  const selectedFpPaper = fpEligiblePapers.find((sp) => sp.id === fpPaperId) ?? fpEligiblePapers[0] ?? null
  const derivedFpCode = buildDemoPaperCode(
    fpBundle?.subject.code,
    selectedFpPaper?.paper_number,
    fpVariant,
    fpYear,
    fpSession
  )
  const fpEligibleChapterIds = new Set(
    fpBundle && fpPaperId
      ? eligiblePracticeChapterIds(fpBundle.routeContext, fpStage, fpPaperId)
      : []
  )
  const fpEligibleChapters = (fpBundle?.chapters ?? []).filter((ch) =>
    fpEligibleChapterIds.has(ch.id)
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
    const subjId = selectedSubjectId ?? catalogue[0]?.subject.id ?? ''
    const bundle = catalogue.find((b) => b.subject.id === subjId) ?? catalogue[0]
    const openStages = getDemoOpenStages(bundle)
    const preferredStage: PaperStage = bundle?.enrollment.current_stage === 'a2' ? 'a2' : 'as'
    const nextStage: PaperStage = openStages.includes(preferredStage)
      ? preferredStage
      : openStages[0] ?? 'as'
    const eligiblePapers = getDemoEligiblePapersForStage(bundle, nextStage)
    const nextPaper = eligiblePapers[0]
    const nextPaperId = nextPaper?.id ?? ''
    const nextEligible =
      bundle && nextPaperId
        ? eligiblePracticeChapterIds(bundle.routeContext, nextStage, nextPaperId)
        : []
    setFpSubjectId(subjId)
    setFpStage(nextStage)
    setFpPaperId(nextPaperId)
    setFpVariant(2)
    setFpYear(2025)
    setFpSession('may_jun')
    setFpChapterId(nextEligible[0] ?? '')
    setFpError('')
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
          chapterId: '',
          marksObtained: '',
          marksAvailable: '',
        },
      ])
    } else {
      setBreakdownRows([])
    }
  }

  const handleFullPaperSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFpError('')
    const raw = Number(fpScoreRaw)
    const max = Number(fpScoreMax)
    if (!Number.isInteger(fpYear) || fpYear < 1990 || fpYear > 2100) {
      setFpError('Enter a valid exam year between 1990 and 2100.')
      return
    }
    if (!Number.isFinite(max) || max <= 0) {
      setFpError('Maximum marks must be greater than 0.')
      return
    }
    if (!Number.isFinite(raw) || raw < 0 || raw > max) {
      setFpError('Obtained marks must be between 0 and maximum marks.')
      return
    }

    const outcome = logFullPaper({
      subjectId: fpSubjectId,
      stage: fpStage,
      subjectPaperId: selectedFpPaper?.id ?? null,
      paperNumber: selectedFpPaper?.paper_number ?? null,
      variant: fpVariant,
      paperCode: derivedFpCode,
      year: fpYear,
      session: fpSession,
      attemptedAt: fpDate,
      scoreRaw: raw,
      scoreMax: max,
      timeTakenMins: 75,
      notes: fpNotes,
      questions: fpChapterId
        ? [
            {
              questionNumber: 'All',
              chapterId: fpChapterId,
              marksObtained: raw,
              marksAvailable: max,
            },
          ]
        : [],
    })

    if (outcome.error) {
      setFpError(outcome.error)
      return
    }

    setPaperModalOpen(false)
    setAttemptType('full_paper')
    setActionNotice('Full paper logged to demo session (+25 XP). Analytics updated.')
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

    const parsedRows: { chapterId: string; marksObtained: number; marksAvailable: number }[] = []
    for (let i = 0; i < breakdownRows.length; i += 1) {
      const row = breakdownRows[i]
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
              const subj = formSubjects.find((s) => s.id === session.subject_id)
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
                        {subj?.name ?? 'Subject'} · {session.stage.toUpperCase()}
                      </span>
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

      {/* Log Full Paper Dialog */}
      <Dialog
        isOpen={paperModalOpen}
        onClose={() => setPaperModalOpen(false)}
        titleId="demo-log-paper-title"
        returnFocusRef={paperTriggerRef}
        showCloseButton
        closeButtonAriaLabel="Close log full paper dialog"
        maxWidth={520}
      >
        <form onSubmit={handleFullPaperSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 'clamp(18px, 4vw, 24px)' }}>
          <h2 id="demo-log-paper-title" className="text-heading-2" style={{ margin: 0, paddingRight: 40 }}>
            Log Full Paper (Demo)
          </h2>

          {fpError && (
            <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontSize: '0.85rem' }}>
              {fpError}
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Subject
              <select
                className="input"
                value={fpSubjectId}
                onChange={(e) => {
                  const nextId = e.target.value
                  const nextBundle = catalogue.find((b) => b.subject.id === nextId)
                  const openStages = getDemoOpenStages(nextBundle)
                  const preferredStage: PaperStage =
                    nextBundle?.enrollment.current_stage === 'a2' ? 'a2' : 'as'
                  const nextStage: PaperStage = openStages.includes(preferredStage)
                    ? preferredStage
                    : openStages[0] ?? 'as'
                  const nextEligiblePapers = getDemoEligiblePapersForStage(nextBundle, nextStage)
                  const nextPaper = nextEligiblePapers[0]
                  const nextPaperId = nextPaper?.id ?? ''
                  const nextEligible =
                    nextBundle && nextPaperId
                      ? eligiblePracticeChapterIds(nextBundle.routeContext, nextStage, nextPaperId)
                      : []
                  setFpSubjectId(nextId)
                  setFpStage(nextStage)
                  setFpPaperId(nextPaperId)
                  setFpChapterId(nextEligible[0] ?? '')
                }}
              >
                {catalogue.map((b) => (
                  <option key={b.subject.id} value={b.subject.id}>
                    {b.subject.name} ({b.subject.code})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Stage
              <select
                className="input"
                value={fpStage}
                onChange={(e) => {
                  const nextStage = e.target.value as PaperStage
                  const nextEligiblePapers = getDemoEligiblePapersForStage(fpBundle, nextStage)
                  const nextPaper =
                    nextEligiblePapers.find((p) => p.id === fpPaperId) ?? nextEligiblePapers[0]
                  const nextPaperId = nextPaper?.id ?? ''
                  setFpStage(nextStage)
                  setFpPaperId(nextPaperId)
                  if (fpBundle && nextPaperId) {
                    const nextEligible = eligiblePracticeChapterIds(
                      fpBundle.routeContext,
                      nextStage,
                      nextPaperId
                    )
                    if (fpChapterId && !nextEligible.includes(fpChapterId)) {
                      setFpChapterId(nextEligible[0] ?? '')
                    } else if (!fpChapterId) {
                      setFpChapterId(nextEligible[0] ?? '')
                    }
                  } else {
                    setFpChapterId('')
                  }
                }}
              >
                {fpOpenStages.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage.toUpperCase()}
                  </option>
                ))}
              </select>
              {fpOpenStages.length === 1 && fpBundle && (
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  A2 is locked for {fpBundle.subject.name} (staged AS route).
                </span>
              )}
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Paper component
              <select
                className="input"
                value={fpPaperId}
                onChange={(e) => {
                  const nextPaperId = e.target.value
                  setFpPaperId(nextPaperId)
                  if (fpBundle && nextPaperId) {
                    const nextEligible = eligiblePracticeChapterIds(
                      fpBundle.routeContext,
                      fpStage,
                      nextPaperId
                    )
                    if (fpChapterId && !nextEligible.includes(fpChapterId)) {
                      setFpChapterId(nextEligible[0] ?? '')
                    } else if (!fpChapterId) {
                      setFpChapterId(nextEligible[0] ?? '')
                    }
                  }
                }}
              >
                {fpEligiblePapers.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Paper {sp.paper_number} · {sp.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Variant
              <select
                className="input"
                value={fpVariant}
                onChange={(e) => setFpVariant(Number(e.target.value) as DemoPaperVariant)}
              >
                {DEMO_PAPER_VARIANTS.map((v) => (
                  <option key={v} value={v}>
                    Variant {v}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
            Paper code (derived)
            <input
              className="input"
              aria-label="Paper code"
              value={derivedFpCode}
              readOnly
              style={{ color: 'var(--text-secondary)', cursor: 'default' }}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Year
              <input
                className="input"
                type="number"
                min={2000}
                max={2030}
                value={fpYear}
                onChange={(e) => setFpYear(Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Session
              <select className="input" value={fpSession} onChange={(e) => setFpSession(e.target.value as PaperSession)}>
                <option value="feb_mar">Feb/Mar</option>
                <option value="may_jun">May/Jun</option>
                <option value="oct_nov">Oct/Nov</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Attempt date
              <input className="input" type="date" value={fpDate} onChange={(e) => setFpDate(e.target.value)} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Score obtained
              <input
                className="input"
                type="number"
                min={0}
                step="0.5"
                value={fpScoreRaw}
                onChange={(e) => setFpScoreRaw(e.target.value)}
                required
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Max marks
              <input
                className="input"
                type="number"
                min={1}
                step="0.5"
                value={fpScoreMax}
                onChange={(e) => setFpScoreMax(e.target.value)}
                required
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
            Primary chapter focus (updates chapter accuracy)
            <select className="input" value={fpChapterId} onChange={(e) => setFpChapterId(e.target.value)}>
              <option value="">None</option>
              {fpEligibleChapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  Ch {ch.number}: {ch.title}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
            Notes (optional)
            <input
              className="input"
              value={fpNotes}
              onChange={(e) => setFpNotes(e.target.value)}
              placeholder="e.g. Timed run; check integration signs"
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
            <button
              type="button"
              className="btn btn-ghost touch-target-btn"
              onClick={() => setPaperModalOpen(false)}
              style={{ minHeight: 44 }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary touch-target-btn" style={{ minHeight: 44 }}>
              Save paper to demo
            </button>
          </div>
        </form>
      </Dialog>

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
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.78rem', flex: '1 1 220px', minWidth: 0 }}>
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

'use client'

import Link from 'next/link'
import { useId, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { SubjectFilterTabs } from '@/components/papers/subject-filter-tabs'
import { attemptTabs } from '@/components/papers/logs-workspace'
import { formatDateOnly, dateInTimeZone } from '@/lib/date'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoLogsData } from '@/lib/demo/selectors'
import { eligiblePracticeLoggingChapterIds } from '@/lib/practice-analytics'
import type { PaperSession, PaperStage } from '@/types/database'

function formatPercent(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

export function DemoLogsView() {
  const { state, logFullPaper, logQuestionPractice, deletePaper, deletePracticeSession } = useDemo()
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)
  const [attemptType, setAttemptType] = useState<'full_paper' | 'practice'>('full_paper')
  const tabsId = useId()

  const paperTriggerRef = useRef<HTMLButtonElement>(null)
  const practiceTriggerRef = useRef<HTMLButtonElement>(null)

  const [paperModalOpen, setPaperModalOpen] = useState(false)
  const [practiceModalOpen, setPracticeModalOpen] = useState(false)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  const { papers, sessions, formSubjects, userSubjects, catalogue } = buildDemoLogsData(
    state,
    selectedSubjectId
  )
  const today = dateInTimeZone(new Date(), state.profile.timezone)

  // ── Full Paper Form State ────────────────────────────────────────────────
  const defaultPaperSubj = selectedSubjectId ?? catalogue[0]?.subject.id ?? ''
  const [fpSubjectId, setFpSubjectId] = useState(defaultPaperSubj)
  const [fpStage, setFpStage] = useState<PaperStage>('as')
  const [fpPaperId, setFpPaperId] = useState('')
  const [fpCode, setFpCode] = useState('9709/12/M/J/25')
  const [fpYear, setFpYear] = useState(2025)
  const [fpSession, setFpSession] = useState<PaperSession>('may_jun')
  const [fpDate, setFpDate] = useState(today)
  const [fpScoreRaw, setFpScoreRaw] = useState('58')
  const [fpScoreMax, setFpScoreMax] = useState('75')
  const [fpChapterId, setFpChapterId] = useState('')
  const [fpNotes, setFpNotes] = useState('')
  const [fpError, setFpError] = useState('')

  // ── Question Practice Form State ─────────────────────────────────────────
  const [qpSubjectId, setQpSubjectId] = useState(defaultPaperSubj)
  const [qpStage, setQpStage] = useState<PaperStage>('as')
  const [qpDate, setQpDate] = useState(today)
  const [qpTitle, setQpTitle] = useState('')
  const [qpPaperId, setQpPaperId] = useState('')
  const [qpChapterId, setQpChapterId] = useState('')
  const [qpQuestionLabel, setQpQuestionLabel] = useState('Q1–Q3')
  const [qpMarksObtained, setQpMarksObtained] = useState('16')
  const [qpMarksAvailable, setQpMarksAvailable] = useState('20')
  const [qpError, setQpError] = useState('')

  const fpBundle = catalogue.find((b) => b.subject.id === fpSubjectId) ?? catalogue[0]
  const qpBundle = catalogue.find((b) => b.subject.id === qpSubjectId) ?? catalogue[0]

  const eligibleQpChapterIds = qpBundle
    ? new Set(eligiblePracticeLoggingChapterIds(qpBundle.routeContext, qpStage, qpPaperId || null))
    : new Set<string>()
  const eligibleQpChapters = (qpBundle?.chapters ?? []).filter((ch) =>
    eligibleQpChapterIds.has(ch.id)
  )

  const openFullPaperModal = () => {
    const subjId = selectedSubjectId ?? catalogue[0]?.subject.id ?? ''
    const bundle = catalogue.find((b) => b.subject.id === subjId) ?? catalogue[0]
    setFpSubjectId(subjId)
    setFpStage(bundle?.enrollment.current_stage === 'a2' ? 'a2' : 'as')
    setFpPaperId(bundle?.subjectPapers[0]?.id ?? '')
    setFpCode(`${bundle?.subject.code ?? '9709'}/12/M/J/25`)
    setFpChapterId(bundle?.chapters[0]?.id ?? '')
    setFpError('')
    setPaperModalOpen(true)
  }

  const openPracticeModal = () => {
    const subjId = selectedSubjectId ?? catalogue[0]?.subject.id ?? ''
    const bundle = catalogue.find((b) => b.subject.id === subjId) ?? catalogue[0]
    const stage: PaperStage = bundle?.enrollment.current_stage === 'a2' ? 'a2' : 'as'
    setQpSubjectId(subjId)
    setQpStage(stage)
    setQpPaperId('')
    const eligible = bundle
      ? eligiblePracticeLoggingChapterIds(bundle.routeContext, stage, null)
      : []
    setQpChapterId(eligible[0] ?? bundle?.chapters[0]?.id ?? '')
    setQpTitle('Targeted topical drill')
    setQpError('')
    setPracticeModalOpen(true)
  }

  const handleFullPaperSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFpError('')
    const raw = Number(fpScoreRaw)
    const max = Number(fpScoreMax)
    if (!fpCode.trim()) {
      setFpError('Enter a paper code (e.g. 9709/12/M/J/25).')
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

    const selectedSp = fpBundle?.subjectPapers.find((sp) => sp.id === fpPaperId) ?? null
    const outcome = logFullPaper({
      subjectId: fpSubjectId,
      stage: fpStage,
      subjectPaperId: selectedSp?.id ?? null,
      paperNumber: selectedSp?.paper_number ?? null,
      paperCode: fpCode.trim(),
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

  const handlePracticeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setQpError('')
    const obtained = Number(qpMarksObtained)
    const available = Number(qpMarksAvailable)
    if (!Number.isFinite(available) || available <= 0) {
      setQpError('Marks available must be greater than 0.')
      return
    }
    if (!Number.isFinite(obtained) || obtained < 0 || obtained > available) {
      setQpError('Marks obtained must be between 0 and marks available.')
      return
    }
    if (!qpChapterId) {
      setQpError('Select a syllabus chapter for this practice item.')
      return
    }

    const selectedSp = qpBundle?.subjectPapers.find((sp) => sp.id === qpPaperId) ?? null
    const outcome = logQuestionPractice({
      subjectId: qpSubjectId,
      stage: qpStage,
      sessionDate: qpDate,
      title: qpTitle.trim() || 'Question practice session',
      durationMins: 30,
      notes: null,
      provenance: selectedSp
        ? {
            subjectPaperId: selectedSp.id,
            paperNumber: selectedSp.paper_number,
            sourceLabel: 'Demo practice',
          }
        : { sourceLabel: 'Demo topical practice' },
      items: [
        {
          itemOrder: 1,
          questionLabel: qpQuestionLabel.trim() || 'Q1',
          marksObtained: obtained,
          marksAvailable: available,
          chapterIds: [qpChapterId],
          provenanceMode: selectedSp ? 'inherit' : 'none',
        },
      ],
    })

    if (outcome.error) {
      setQpError(outcome.error)
      return
    }

    setPracticeModalOpen(false)
    setAttemptType('practice')
    setActionNotice('Question practice logged to demo session (+15 XP). Analytics updated.')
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
            Record full past papers or question-practice sessions and inspect the updated{' '}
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
            onClick={openPracticeModal}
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
            papers.map((paper) => (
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
                <div style={{ minWidth: 0 }}>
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
                    {paper.score_raw}/{paper.score_max} marks ({formatPercent(paper.accuracy_pct)})
                  </div>
                  {paper.notes && (
                    <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {paper.notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  aria-label={`Delete paper ${paper.paper_code}`}
                  onClick={() => deletePaper(paper.id)}
                  style={{ minHeight: 44, color: 'var(--text-muted)' }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </article>
            ))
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
                  <div style={{ minWidth: 0 }}>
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

                  <button
                    type="button"
                    className="btn btn-ghost touch-target-btn"
                    aria-label={`Delete practice session ${session.title || session.session_date}`}
                    onClick={() => deletePracticeSession(session.id)}
                    style={{ minHeight: 44, color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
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
        <form onSubmit={handleFullPaperSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 id="demo-log-paper-title" className="text-heading-2" style={{ margin: 0, paddingRight: 36 }}>
            Log Full Paper (Demo)
          </h2>

          {fpError && (
            <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontSize: '0.85rem' }}>
              {fpError}
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Subject
              <select
                className="input"
                value={fpSubjectId}
                onChange={(e) => {
                  const nextId = e.target.value
                  const nextBundle = catalogue.find((b) => b.subject.id === nextId)
                  setFpSubjectId(nextId)
                  setFpPaperId(nextBundle?.subjectPapers[0]?.id ?? '')
                  setFpChapterId(nextBundle?.chapters[0]?.id ?? '')
                  setFpCode(`${nextBundle?.subject.code ?? '9709'}/12/M/J/25`)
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
              <select className="input" value={fpStage} onChange={(e) => setFpStage(e.target.value as PaperStage)}>
                <option value="as">AS</option>
                <option value="a2">A2</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Paper component
              <select className="input" value={fpPaperId} onChange={(e) => setFpPaperId(e.target.value)}>
                {(fpBundle?.subjectPapers ?? []).map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Paper {sp.paper_number} · {sp.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Paper code
              <input className="input" value={fpCode} onChange={(e) => setFpCode(e.target.value)} required />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
              {(fpBundle?.chapters ?? []).map((ch) => (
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

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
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

      {/* Log Question Practice Dialog */}
      <Dialog
        isOpen={practiceModalOpen}
        onClose={() => setPracticeModalOpen(false)}
        titleId="demo-log-questions-title"
        returnFocusRef={practiceTriggerRef}
        showCloseButton
        closeButtonAriaLabel="Close log questions dialog"
        maxWidth={520}
      >
        <form onSubmit={handlePracticeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 id="demo-log-questions-title" className="text-heading-2" style={{ margin: 0, paddingRight: 36 }}>
            Log Question Practice (Demo)
          </h2>

          {qpError && (
            <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontSize: '0.85rem' }}>
              {qpError}
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Subject
              <select
                className="input"
                value={qpSubjectId}
                onChange={(e) => {
                  const nextId = e.target.value
                  const nextBundle = catalogue.find((b) => b.subject.id === nextId)
                  setQpSubjectId(nextId)
                  setQpPaperId('')
                  const nextIds = nextBundle
                    ? eligiblePracticeLoggingChapterIds(nextBundle.routeContext, qpStage, null)
                    : []
                  setQpChapterId(nextIds[0] ?? nextBundle?.chapters[0]?.id ?? '')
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
                value={qpStage}
                onChange={(e) => {
                  const nextStage = e.target.value as PaperStage
                  setQpStage(nextStage)
                  const nextIds = qpBundle
                    ? eligiblePracticeLoggingChapterIds(qpBundle.routeContext, nextStage, qpPaperId || null)
                    : []
                  setQpChapterId(nextIds[0] ?? '')
                }}
              >
                <option value="as">AS</option>
                <option value="a2">A2</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Session title
              <input className="input" value={qpTitle} onChange={(e) => setQpTitle(e.target.value)} />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Session date
              <input className="input" type="date" value={qpDate} onChange={(e) => setQpDate(e.target.value)} />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
            Syllabus chapter
            <select className="input" value={qpChapterId} onChange={(e) => setQpChapterId(e.target.value)} required>
              {eligibleQpChapters.length === 0 ? (
                <option value="">No eligible chapters for this stage</option>
              ) : (
                eligibleQpChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    Ch {ch.number}: {ch.title}
                  </option>
                ))
              )}
            </select>
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Question label
              <input
                className="input"
                value={qpQuestionLabel}
                onChange={(e) => setQpQuestionLabel(e.target.value)}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Marks obtained
              <input
                className="input"
                type="number"
                min={0}
                step="0.5"
                value={qpMarksObtained}
                onChange={(e) => setQpMarksObtained(e.target.value)}
                required
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
              Marks available
              <input
                className="input"
                type="number"
                min={1}
                step="0.5"
                value={qpMarksAvailable}
                onChange={(e) => setQpMarksAvailable(e.target.value)}
                required
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-ghost touch-target-btn"
              onClick={() => setPracticeModalOpen(false)}
              style={{ minHeight: 44 }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary touch-target-btn" style={{ minHeight: 44 }}>
              Save practice to demo
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}

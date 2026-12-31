'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Unlock, AlertTriangle, ChevronRight } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { transitionToA2 } from '@/lib/actions/route'
import {
  findMatchingCarryForwardSitting,
  pickDeterministicEligibleSitting,
  resolveOfficialMaximumState,
} from '@/lib/subjects/carry-forward-maximum'
import { invalidateSessionCache } from '@/lib/session-cache'
import {
  getFixedSubjectCombinations,
  getCompatibleA2StagedCombinations,
  isElectiveSubject,
  matchSavedCombination,
} from './paper-selection-panel'
import type {
  A2TransitionInput,
  EligibleCarryForwardSitting,
  Subject,
  SubjectStageResult,
  UserSubject,
  ResultType,
  PaperSession,
  PaperSelectionInput,
} from '@/types'

interface Props {
  isOpen: boolean
  onClose: () => void
  enrollment: UserSubject
  subject: Subject
  paperSelections?: Array<{
    component_name: string
    paper_number?: number | null
    stage: 'as' | 'a2'
  }>
  eligibleCarryForwardSittings?: readonly EligibleCarryForwardSitting[]
  eligibleCarryForwardSittingsByRoute?: Readonly<Record<string, readonly EligibleCarryForwardSitting[]>>
  onTransitioned?: (enrollment: UserSubject, provisionalResult?: SubjectStageResult) => void
  demoMode?: boolean
  onSubmitDemo?: (
    input: Omit<A2TransitionInput, 'userSubjectId'>
  ) => Promise<{ success?: boolean; error?: string }> | { success?: boolean; error?: string }
}

export default function A2TransitionModal({
  isOpen,
  onClose,
  enrollment,
  subject,
  paperSelections = [],
  eligibleCarryForwardSittings = [],
  eligibleCarryForwardSittingsByRoute = {},
  onTransitioned,
  demoMode = false,
  onSubmitDemo,
}: Props) {
  const router = useRouter()
  const [mode, setMode] = useState<'select' | 'normal' | 'manual'>('select')
  const [includeResultInManual, setIncludeResultInManual] = useState(false)
  const resultType: ResultType = 'actual'
  const [carryForward, setCarryForward] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const isAsOnly = enrollment.study_route === 'as_only'
  const isElective = isElectiveSubject(subject.code)
  const currentAsMatch = isElective
    ? matchSavedCombination(subject.code, 'as_only', (paperSelections ?? []) as PaperSelectionInput[])
    : null
  const compatibleCombinations = isElective
    ? getCompatibleA2StagedCombinations(subject.code, currentAsMatch?.id)
    : []

  const getInitialStagedComboId = (): string | null => {
    if (!isElective) return 'standard'
    if (subject.code === '9709') {
      if (currentAsMatch?.id === 'p1_m1') return 'mech_stats'
      if (currentAsMatch?.id === 'p1_s1') return 'stats_mech'
      if (currentAsMatch?.id === 'p1_p2') return null // Must be explicitly selected by the user
    }
    if (subject.code === '9231') {
      if (currentAsMatch?.id === 'fp1_fm') return 'fm_fps'
      if (currentAsMatch?.id === 'fp1_fps') return 'fps_fm'
    }
    return null
  }

  const [selectedComboId, setSelectedComboId] = useState<string | null>(getInitialStagedComboId)

  const activeSittings: readonly EligibleCarryForwardSitting[] = isAsOnly
    ? (eligibleCarryForwardSittingsByRoute[selectedComboId ?? ''] ?? [])
    : eligibleCarryForwardSittings

  const defaultSitting = pickDeterministicEligibleSitting(activeSittings)
  const [examSeries, setExamSeries] = useState<PaperSession>(
    defaultSitting?.examSeries ?? 'may_jun'
  )
  const [examYear, setExamYear] = useState<number>(
    defaultSitting?.examYear ?? new Date().getFullYear()
  )

  const initialResolution = resolveOfficialMaximumState(
    activeSittings,
    examSeries,
    examYear,
    carryForward
  )
  const [scoreObtained, setScoreObtained] = useState<string>('')
  const [scoreMaximum, setScoreMaximum] = useState<string>(
    initialResolution.isMaximumLocked && initialResolution.publishedMaximum !== null
      ? String(initialResolution.publishedMaximum)
      : '100'
  )

  const { matchingSitting, isMaximumLocked } = resolveOfficialMaximumState(
    activeSittings,
    examSeries,
    examYear,
    carryForward
  )

  const syncMaximum = (
    sittings: readonly EligibleCarryForwardSitting[],
    nextSeries: PaperSession,
    nextYear: number,
    nextCarryForward: boolean
  ) => {
    if (!nextCarryForward) return
    const matched = findMatchingCarryForwardSitting(sittings, nextSeries, nextYear)
    if (matched) setScoreMaximum(String(matched.maximumMark))
  }

  const resolveTargetPaperSelections = (): PaperSelectionInput[] | undefined => {
    if (!isAsOnly) return undefined

    if (!isElective) {
      const fixedCombos = subject.code ? getFixedSubjectCombinations(subject.code, 'staged') : []
      return fixedCombos[0]?.selections
    }

    const matchedCombo = compatibleCombinations.find((c) => c.id === selectedComboId)
    return matchedCombo?.selections
  }

  const handleNormalSubmit = () => {
    setError(null)
    const obtained = parseInt(scoreObtained, 10)
    const maximum = parseInt(scoreMaximum, 10)

    if (isNaN(obtained) || isNaN(maximum) || obtained < 0 || maximum <= 0) {
      setError('Please enter valid scores')
      return
    }
    if (obtained > maximum) {
      setError('Score obtained cannot exceed maximum score')
      return
    }

    if (isAsOnly && isElective && !selectedComboId) {
      setError(
        subject.code === '9709' && currentAsMatch?.id === 'p1_p2'
          ? 'Mathematics p1_p2 must select a valid staged paper combination before transitioning to A2'
          : 'Please select a valid staged paper combination'
      )
      return
    }

    const resolvedPapers = resolveTargetPaperSelections()
    if (isAsOnly && (!resolvedPapers || resolvedPapers.length === 0)) {
      setError('Failed to resolve valid staged paper combination')
      return
    }

    if (demoMode && !onSubmitDemo) {
      setError('Demo A2 transition handler is unavailable.')
      return
    }

    const payload: Omit<A2TransitionInput, 'userSubjectId'> = {
      unlockMethod: 'normal_transition',
      resultType: 'actual',
      scoreObtained: obtained,
      scoreMaximum: maximum,
      examSeries,
      examYear,
      carryForward,
      paperSelections: resolvedPapers,
    }

    startTransition(async () => {
      try {
        const res = demoMode
          ? await onSubmitDemo!(payload)
          : await transitionToA2({
              userSubjectId: enrollment.id,
              ...payload,
            })

        if (res.error) {
          setError(res.error)
        } else {
          onTransitioned?.(
            {
              ...enrollment,
              study_route: 'staged',
              current_stage: 'a2',
              a2_unlock_method: 'normal_transition',
              a2_unlocked_at: enrollment.a2_unlocked_at,
            },
            {
              id: `provisional-${enrollment.id}`,
              user_subject_id: enrollment.id,
              stage: 'as',
              result_type: 'actual',
              score_obtained: obtained,
              score_maximum: maximum,
              exam_series: examSeries,
              exam_year: examYear,
              carry_forward: carryForward,
              created_at: '',
              updated_at: '',
            }
          )
          if (!demoMode) {
            invalidateSessionCache(enrollment.subject_id)
            router.refresh()
          }
          onClose()
        }
      } catch {
        setError('Unable to unlock A2 in demo mode right now.')
      }
    })
  }

  const handleManualSubmit = (withResult: boolean) => {
    setError(null)
    let obtained: number | undefined
    let maximum: number | undefined

    if (withResult) {
      obtained = parseInt(scoreObtained, 10)
      maximum = parseInt(scoreMaximum, 10)
      if (isNaN(obtained) || isNaN(maximum) || obtained < 0 || maximum <= 0) {
        setError('Please enter valid scores')
        return
      }
      if (obtained > maximum) {
        setError('Score obtained cannot exceed maximum score')
        return
      }
    }

    if (isAsOnly && isElective && !selectedComboId) {
      setError(
        subject.code === '9709' && currentAsMatch?.id === 'p1_p2'
          ? 'Mathematics p1_p2 must select a valid staged paper combination before transitioning to A2'
          : 'Please select a valid staged paper combination'
      )
      return
    }

    const resolvedPapers = resolveTargetPaperSelections()
    if (isAsOnly && (!resolvedPapers || resolvedPapers.length === 0)) {
      setError('Failed to resolve valid staged paper combination')
      return
    }

    if (demoMode && !onSubmitDemo) {
      setError('Demo A2 transition handler is unavailable.')
      return
    }

    const payload: Omit<A2TransitionInput, 'userSubjectId'> = {
      unlockMethod: 'manual',
      resultType: withResult ? resultType : undefined,
      scoreObtained: withResult ? obtained : undefined,
      scoreMaximum: withResult ? maximum : undefined,
      examSeries: withResult ? examSeries : undefined,
      examYear: withResult ? examYear : undefined,
      carryForward: withResult && resultType === 'actual' ? carryForward : false,
      paperSelections: resolvedPapers,
    }

    startTransition(async () => {
      try {
        const res = demoMode
          ? await onSubmitDemo!(payload)
          : await transitionToA2({
              userSubjectId: enrollment.id,
              ...payload,
            })

        if (res.error) {
          setError(res.error)
        } else {
          onTransitioned?.(
            {
              ...enrollment,
              study_route: 'staged',
              current_stage: 'a2',
              a2_unlock_method: 'manual',
              a2_unlocked_at: enrollment.a2_unlocked_at,
            },
            withResult && obtained !== undefined && maximum !== undefined
              ? {
                  id: `provisional-${enrollment.id}`,
                  user_subject_id: enrollment.id,
                  stage: 'as',
                  result_type: resultType,
                  score_obtained: obtained,
                  score_maximum: maximum,
                  exam_series: examSeries,
                  exam_year: examYear,
                  carry_forward: resultType === 'actual' ? carryForward : false,
                  created_at: '',
                  updated_at: '',
                }
              : undefined
          )
          if (!demoMode) {
            invalidateSessionCache(enrollment.subject_id)
            router.refresh()
          }
          onClose()
        }
      } catch {
        setError('Unable to unlock A2 in demo mode right now.')
      }
    })
  }

  const renderResultFields = () => (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label htmlFor="score-obtained-input" style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            Score Obtained
          </label>
          <input
            id="score-obtained-input"
            type="number"
            value={scoreObtained}
            onChange={(e) => setScoreObtained(e.target.value)}
            placeholder="e.g. 85"
            className="input"
            style={{ width: '100%', marginTop: 4, minHeight: 44 }}
          />
        </div>
        <div>
          <label htmlFor="score-max-input" style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            Total Available
          </label>
          <input
            id="score-max-input"
            type="number"
            value={scoreMaximum}
            readOnly={isMaximumLocked}
            aria-readonly={isMaximumLocked ? 'true' : 'false'}
            aria-describedby={isMaximumLocked ? 'transition-score-max-hint' : undefined}
            onChange={(e) => {
              if (!isMaximumLocked) setScoreMaximum(e.target.value)
            }}
            placeholder="e.g. 125"
            className="input"
            style={{
              width: '100%',
              marginTop: 4,
              minHeight: 44,
              background: isMaximumLocked ? 'var(--bg-overlay)' : undefined,
              color: isMaximumLocked ? 'var(--text-secondary)' : undefined,
              cursor: isMaximumLocked ? 'not-allowed' : undefined,
            }}
          />
          {isMaximumLocked && matchingSitting && (
            <p
              id="transition-score-max-hint"
              style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '4px 0 0' }}
            >
              Fixed to published carry-forward maximum ({matchingSitting.maximumMark} marks).
            </p>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label htmlFor="exam-series-select" style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            Exam Series
          </label>
          <select
            id="exam-series-select"
            value={examSeries}
            onChange={(e) => {
              const nextSeries = e.target.value as PaperSession
              setExamSeries(nextSeries)
              syncMaximum(activeSittings, nextSeries, examYear, carryForward)
            }}
            className="input"
            style={{ width: '100%', marginTop: 4, minHeight: 44 }}
          >
            <option value="may_jun">May/June</option>
            <option value="oct_nov">Oct/Nov</option>
            <option value="feb_mar">Feb/March</option>
          </select>
        </div>
        <div>
          <label htmlFor="exam-year-input" style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            Exam Year
          </label>
          <input
            id="exam-year-input"
            type="number"
            value={examYear}
            onChange={(e) => {
              const nextYear = parseInt(e.target.value, 10)
              setExamYear(nextYear)
              syncMaximum(activeSittings, examSeries, nextYear, carryForward)
            }}
            className="input"
            style={{ width: '100%', marginTop: 4, minHeight: 44 }}
          />
        </div>
      </div>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: '0.8125rem',
          color: 'var(--text-primary)',
          cursor: 'pointer',
          marginTop: 4,
          minHeight: 44,
        }}
      >
        <input
          type="checkbox"
          checked={carryForward}
          onChange={(e) => {
            const nextChecked = e.target.checked
            setCarryForward(nextChecked)
            syncMaximum(activeSittings, examSeries, examYear, nextChecked)
          }}
        />
        Carry forward this AS result to final A Level grade
      </label>

      {!demoMode && carryForward && !matchingSitting && (
        <div
          id="transition-cf-unavailable-hint"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(196, 160, 93, 0.1)',
            border: '1px solid rgba(196, 160, 93, 0.25)',
            fontSize: '0.78rem',
            color: 'var(--warning)',
            lineHeight: 1.45,
          }}
        >
          {activeSittings.length > 0
            ? `No published carry-forward sitting matches the selected series and year (${activeSittings
                .map((s) => `${s.examSeries === 'may_jun' ? 'May/June' : s.examSeries === 'oct_nov' ? 'Oct/Nov' : 'Feb/Mar'} ${s.examYear}`)
                .join(', ')} available). Choose an eligible sitting or uncheck carry-forward.`
            : 'No published carry-forward evidence exists for this staged route yet. Uncheck carry-forward to record this mark without carry-forward.'}
        </div>
      )}
    </>
  )

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="a2-modal-title"
      descriptionId="a2-modal-desc"
      maxWidth={520}
      showCloseButton
      closeButtonAriaLabel="Close A2 transition modal"
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            paddingRight: 48,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--radius-md)',
              background: `${subject.color_hex}20`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: subject.color_hex,
              flexShrink: 0,
            }}
          >
            <Unlock size={18} />
          </div>
          <div>
            <h2 id="a2-modal-title" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Unlock A2 Content
            </h2>
            <p id="a2-modal-desc" style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {subject.name}
            </p>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(199, 123, 123, 0.1)',
                border: '1px solid rgba(199, 123, 123, 0.25)',
                color: 'var(--danger)',
                fontSize: '0.82rem',
              }}
            >
              {error}
            </div>
          )}

          {mode === 'select' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {isAsOnly && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'rgba(196, 160, 93, 0.08)',
                    border: '1px solid rgba(196, 160, 93, 0.2)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <AlertTriangle size={18} color="var(--warning)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                    Your current route is <strong>AS Level Only</strong>. Unlocking A2 content will convert your route to <strong>Staged A Level</strong>.
                    {subject.code === '9709' && currentAsMatch?.id === 'p1_p2' && (
                      <span style={{ display: 'block', marginTop: 4, color: 'var(--warning)' }}>
                        Notice: Pure 2 is terminal at AS Level. Unlocking A2 requires an explicit replacement: your selected staged route will replace Pure 2 in your stored route.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {!isAsOnly && (
                <button
                  type="button"
                  onClick={() => setMode('normal')}
                  className="touch-target-btn"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '16px',
                    borderRadius: 'var(--radius-md)',
                    border: '1.5px solid var(--border-subtle)',
                    background: 'var(--bg-elevated)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    minHeight: 44,
                    transition: 'border-color 150ms ease',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Completed AS Exams (Standard Transition)
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      Record your official AS results and carry forward your score to A2.
                    </div>
                  </div>
                  <ChevronRight size={18} color="var(--text-muted)" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setMode('manual')}
                className="touch-target-btn"
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1.5px solid var(--border-subtle)',
                  background: 'var(--bg-elevated)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  minHeight: 44,
                  transition: 'border-color 150ms ease',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {isAsOnly ? 'Continue to A2 (Switch to Staged)' : 'Early Unlock / Preview A2'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    Start revising A2 chapters immediately without official results.
                  </div>
                </div>
                <ChevronRight size={18} color="var(--text-muted)" />
              </button>
            </div>
          )}

          {mode === 'normal' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Enter your official AS result
              </div>

              {renderResultFields()}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  onClick={() => setMode('select')}
                  style={{ minHeight: 44 }}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="btn btn-primary touch-target-btn"
                  onClick={handleNormalSubmit}
                  disabled={
                    isPending ||
                    (isAsOnly && isElective && !selectedComboId) ||
                    (!demoMode && carryForward && !matchingSitting)
                  }
                  aria-describedby={
                    !demoMode && carryForward && !matchingSitting
                      ? 'transition-cf-unavailable-hint'
                      : undefined
                  }
                  style={{ background: subject.color_hex || 'var(--accent-primary)', minHeight: 44 }}
                >
                  {isPending ? 'Unlocking...' : 'Unlock A2'}
                </button>
              </div>
            </div>
          )}

          {mode === 'manual' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--border-accent)',
                  fontSize: '0.8125rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.4,
                }}
              >
                Manual unlock grants immediate access to all A2 chapters and past papers.
              </div>

              {isAsOnly && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {isElective ? (
                    <div>
                      <div id="staged-combo-label" style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
                        {subject.code === '9709' && currentAsMatch?.id === 'p1_p2'
                          ? 'Pure 2 has no A2 continuation. Select your Staged A Level combination:'
                          : 'Staged A Level Paper Combination:'}
                      </div>

                      {subject.code === '9709' && currentAsMatch?.id === 'p1_p2' && (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: 'var(--radius-md)',
                            background: 'rgba(196, 160, 93, 0.1)',
                            border: '1px solid rgba(196, 160, 93, 0.3)',
                            fontSize: '0.78rem',
                            color: 'var(--warning)',
                            marginBottom: 8,
                          }}
                        >
                          Mathematics Pure 2 (Paper 2) is terminal at AS Level and cannot be continued into A2. Unlocking A2 requires an explicit replacement: your selected staged route will replace Pure 2 in your stored route.
                        </div>
                      )}

                      <div role="radiogroup" aria-labelledby="staged-combo-label" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {compatibleCombinations.map((combo) => {
                          const isSelected = selectedComboId === combo.id
                          return (
                            <label
                              key={combo.id}
                              className="touch-target-btn"
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '12px 14px',
                                borderRadius: 'var(--radius-md)',
                                border: isSelected
                                  ? `2px solid ${subject.color_hex}`
                                  : '1.5px solid var(--border-subtle)',
                                background: isSelected ? `${subject.color_hex}10` : 'var(--bg-elevated)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 12,
                                minHeight: 44,
                              }}
                            >
                              <input
                                type="radio"
                                name="staged-combination"
                                value={combo.id}
                                checked={isSelected}
                                onChange={() => {
                                  setSelectedComboId(combo.id)
                                  setError(null)
                                  const nextSittings = eligibleCarryForwardSittingsByRoute[combo.id] ?? []
                                  if (carryForward) {
                                    const kept = findMatchingCarryForwardSitting(nextSittings, examSeries, examYear)
                                    const chosen = kept ?? pickDeterministicEligibleSitting(nextSittings)
                                    if (chosen) {
                                      setExamSeries(chosen.examSeries)
                                      setExamYear(chosen.examYear)
                                      setScoreMaximum(String(chosen.maximumMark))
                                    } else {
                                      setScoreMaximum('100')
                                    }
                                  }
                                }}
                                style={{ marginTop: 3 }}
                              />
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                                  {combo.label}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                  {combo.description}
                                </div>
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Your paper selections will automatically update to the canonical Staged A Level curriculum for {subject.name}.
                    </div>
                  )}
                </div>
              )}

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: '0.8125rem',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  minHeight: 44,
                }}
              >
                <input
                  type="checkbox"
                  checked={includeResultInManual}
                  onChange={(e) => setIncludeResultInManual(e.target.checked)}
                />
                Record actual AS result now
              </label>

              {includeResultInManual && renderResultFields()}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  onClick={() => setMode('select')}
                  style={{ minHeight: 44 }}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="btn btn-primary touch-target-btn"
                  onClick={() => handleManualSubmit(includeResultInManual)}
                  disabled={
                    isPending ||
                    (isAsOnly && isElective && !selectedComboId) ||
                    (includeResultInManual && !demoMode && carryForward && !matchingSitting)
                  }
                  aria-describedby={
                    includeResultInManual && !demoMode && carryForward && !matchingSitting
                      ? 'transition-cf-unavailable-hint'
                      : undefined
                  }
                  style={{ background: subject.color_hex || 'var(--accent-primary)', minHeight: 44 }}
                >
                  {isPending ? 'Unlocking...' : 'Unlock Now'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}

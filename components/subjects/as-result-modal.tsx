'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Award } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { saveManualA2PreviewAsResult } from '@/lib/actions/route'
import {
  findMatchingCarryForwardSitting,
  pickDeterministicEligibleSitting,
  resolveOfficialMaximumState,
} from '@/lib/subjects/carry-forward-maximum'
import { invalidateSessionCache } from '@/lib/session-cache'
import type {
  EligibleCarryForwardSitting,
  PaperSession,
  SaveManualA2PreviewAsResultInput,
  Subject,
  SubjectStageResult,
  UserSubject,
} from '@/types'

const SERIES_LABEL: Record<PaperSession, string> = {
  may_jun: 'May / June',
  oct_nov: 'Oct / Nov',
  feb_mar: 'Feb / Mar',
}

interface Props {
  isOpen: boolean
  onClose: () => void
  enrollment: UserSubject
  subject: Subject
  editingResult?: SubjectStageResult | null
  eligibleCarryForwardSittings?: readonly EligibleCarryForwardSitting[]
  onSaved?: (savedResult: SubjectStageResult) => void
  returnFocusRef?: React.RefObject<HTMLElement | null>
  demoMode?: boolean
  onSubmitDemo?: (
    input: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'>
  ) => Promise<{ result?: SubjectStageResult; error?: string }> | { result?: SubjectStageResult; error?: string }
}

export default function AsResultModal({
  isOpen,
  onClose,
  enrollment,
  subject,
  editingResult = null,
  eligibleCarryForwardSittings = [],
  onSaved,
  returnFocusRef,
  demoMode = false,
  onSubmitDemo,
}: Props) {
  const router = useRouter()
  const isEditing = Boolean(editingResult)

  const defaultSitting = !editingResult
    ? pickDeterministicEligibleSitting(eligibleCarryForwardSittings)
    : null
  const initialSeries: PaperSession =
    editingResult?.exam_series ?? defaultSitting?.examSeries ?? 'may_jun'
  const initialYear = String(
    editingResult?.exam_year ?? defaultSitting?.examYear ?? new Date().getFullYear()
  )
  const initialCarryForward = editingResult
    ? editingResult.carry_forward
    : Boolean(defaultSitting)
  const initialResolution = resolveOfficialMaximumState(
    eligibleCarryForwardSittings,
    initialSeries,
    initialYear,
    initialCarryForward
  )

  const [scoreObtained, setScoreObtained] = useState<string>(
    editingResult ? String(editingResult.score_obtained) : ''
  )
  const [scoreMaximum, setScoreMaximum] = useState<string>(
    initialResolution.isMaximumLocked && initialResolution.publishedMaximum !== null
      ? String(initialResolution.publishedMaximum)
      : editingResult
      ? String(editingResult.score_maximum)
      : '100'
  )
  const [examSeries, setExamSeries] = useState<PaperSession>(initialSeries)
  const [examYear, setExamYear] = useState<string>(initialYear)
  const [carryForward, setCarryForward] = useState<boolean>(initialCarryForward)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const { matchingSitting, isMaximumLocked } = resolveOfficialMaximumState(
    eligibleCarryForwardSittings,
    examSeries,
    examYear,
    carryForward
  )
  const parsedMax = Number(scoreMaximum)
  const isCarryForwardEligible =
    Boolean(matchingSitting) &&
    Number.isInteger(parsedMax) &&
    parsedMax === matchingSitting?.maximumMark

  const handleExamSeriesChange = (nextSeries: PaperSession) => {
    setExamSeries(nextSeries)
    if (carryForward) {
      const matched = findMatchingCarryForwardSitting(eligibleCarryForwardSittings, nextSeries, examYear)
      if (matched) setScoreMaximum(String(matched.maximumMark))
    }
  }

  const handleExamYearChange = (nextYear: string) => {
    setExamYear(nextYear)
    if (carryForward) {
      const matched = findMatchingCarryForwardSitting(eligibleCarryForwardSittings, examSeries, nextYear)
      if (matched) setScoreMaximum(String(matched.maximumMark))
    }
  }

  const handleCarryForwardChange = (nextChecked: boolean) => {
    setCarryForward(nextChecked)
    if (nextChecked) {
      const matched = findMatchingCarryForwardSitting(eligibleCarryForwardSittings, examSeries, examYear)
      if (matched) setScoreMaximum(String(matched.maximumMark))
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const obtained = Number(scoreObtained)
    const maximum = Number(scoreMaximum)
    const year = Number(examYear)

    if (
      scoreObtained.trim() === '' ||
      scoreMaximum.trim() === '' ||
      examYear.trim() === '' ||
      !Number.isInteger(obtained) ||
      !Number.isInteger(maximum) ||
      !Number.isInteger(year)
    ) {
      setError('Enter whole-number marks and a valid examination year.')
      return
    }
    if (obtained < 0 || maximum <= 0 || maximum > 32767) {
      setError('Maximum mark must be at least 1 and obtained mark cannot be negative.')
      return
    }
    if (obtained > maximum) {
      setError('Obtained score cannot exceed maximum score.')
      return
    }
    if (year < 1990 || year > 2100) {
      setError('Exam year must be between 1990 and 2100.')
      return
    }

    if (demoMode && !onSubmitDemo) {
      setError('Demo AS result handler is unavailable.')
      return
    }

    startTransition(async () => {
      const payload: Omit<SaveManualA2PreviewAsResultInput, 'userSubjectId'> = {
        resultId: editingResult?.id ?? null,
        scoreObtained: obtained,
        scoreMaximum: maximum,
        examSeries,
        examYear: year,
        carryForward,
      }
      const res = demoMode
        ? await onSubmitDemo!(payload)
        : await saveManualA2PreviewAsResult({
            userSubjectId: enrollment.id,
            ...payload,
          })

      if (res.error) {
        setError(res.error)
      } else {
        if (res.result) {
          onSaved?.(res.result)
        }
        if (!demoMode) {
          invalidateSessionCache(enrollment.subject_id)
          router.refresh()
        }
        onClose()
      }
    })
  }

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      titleId="as-result-modal-title"
      descriptionId="as-result-modal-desc"
      returnFocusRef={returnFocusRef}
      maxWidth={480}
      showCloseButton
      closeButtonAriaLabel="Close actual AS result modal"
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            paddingRight: 52,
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
            <Award size={18} aria-hidden="true" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2
              id="as-result-modal-title"
              style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}
            >
              {isEditing ? 'Edit actual AS result' : 'Record actual AS result'}
            </h2>
            <p
              id="as-result-modal-desc"
              style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', margin: '2px 0 0' }}
            >
              {subject.name} · User-recorded mark
            </p>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            Self-reported AS mark — used for your staged planner calculations. Atlas does not independently verify results with Cambridge.
          </div>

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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
            <div>
              <label
                htmlFor="as-score-obtained"
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}
              >
                Score Obtained
              </label>
              <input
                id="as-score-obtained"
                type="number"
                min={0}
                max={32767}
                step={1}
                value={scoreObtained}
                onChange={(e) => setScoreObtained(e.target.value)}
                placeholder="e.g. 95"
                disabled={isPending}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="as-score-maximum"
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}
              >
                Score Maximum
              </label>
              <input
                id="as-score-maximum"
                type="number"
                min={1}
                max={32767}
                step={1}
                value={scoreMaximum}
                onChange={(e) => {
                  if (!isMaximumLocked) setScoreMaximum(e.target.value)
                }}
                readOnly={isMaximumLocked}
                aria-readonly={isMaximumLocked}
                aria-describedby={isMaximumLocked && matchingSitting ? 'as-score-maximum-hint' : undefined}
                placeholder="e.g. 125"
                disabled={isPending}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: isMaximumLocked ? 'var(--text-secondary)' : 'var(--text-primary)',
                  opacity: isMaximumLocked ? 0.85 : 1,
                  fontSize: '0.875rem',
                }}
              />
              {isMaximumLocked && matchingSitting && (
                <p
                  id="as-score-maximum-hint"
                  style={{ margin: '4px 0 0', fontSize: '0.72rem', color: 'var(--text-muted)' }}
                >
                  Fixed to published carry-forward maximum ({matchingSitting.maximumMark} marks).
                </p>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
            <div>
              <label
                htmlFor="as-exam-series"
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}
              >
                Exam Series
              </label>
              <select
                id="as-exam-series"
                value={examSeries}
                onChange={(e) => handleExamSeriesChange(e.target.value as PaperSession)}
                disabled={isPending}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                }}
              >
                <option value="may_jun">May / June</option>
                <option value="oct_nov">Oct / Nov</option>
                <option value="feb_mar">Feb / Mar</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="as-exam-year"
                style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}
              >
                Exam Year
              </label>
              <input
                id="as-exam-year"
                type="number"
                min={1990}
                max={2100}
                step={1}
                value={examYear}
                onChange={(e) => handleExamYearChange(e.target.value)}
                disabled={isPending}
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label
              htmlFor="as-carry-forward"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minHeight: 44,
                cursor: isPending ? 'not-allowed' : 'pointer',
                fontSize: '0.84rem',
                color: 'var(--text-primary)',
              }}
            >
              <input
                id="as-carry-forward"
                type="checkbox"
                checked={carryForward}
                onChange={(e) => handleCarryForwardChange(e.target.checked)}
                disabled={isPending}
                style={{ width: 18, height: 18, flexShrink: 0 }}
              />
              <span>Carry forward this AS mark to A2</span>
            </label>
            <p
              id="as-carry-forward-hint"
              style={{
                margin: 0,
                fontSize: '0.75rem',
                color: isCarryForwardEligible ? 'var(--success)' : 'var(--text-muted)',
                lineHeight: 1.45,
              }}
            >
              {demoMode
                ? 'Browser-local demo mode: AS result changes are saved to your local demo session only.'
                : eligibleCarryForwardSittings.length === 0
                ? 'No published carry-forward evidence is available for this staged route. Leave unchecked unless an eligible sitting is published.'
                : !matchingSitting
                ? `No published carry-forward evidence exists for ${SERIES_LABEL[examSeries]} ${examYear || 'this year'} on this route (eligible: ${eligibleCarryForwardSittings
                    .map((s) => `${SERIES_LABEL[s.examSeries]} ${s.examYear}`)
                    .join(', ')}).`
                : parsedMax !== matchingSitting.maximumMark
                ? `Official carry-forward maximum for ${SERIES_LABEL[examSeries]} ${examYear} is ${matchingSitting.maximumMark} marks.`
                : `Published carry-forward evidence matches ${SERIES_LABEL[examSeries]} ${examYear} (max ${matchingSitting.maximumMark} marks).`}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="btn btn-ghost touch-target-btn"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '0 16px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.875rem',
              fontWeight: 500,
              cursor: isPending ? 'not-allowed' : 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="btn btn-primary touch-target-btn"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '0 18px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: isPending ? 'not-allowed' : 'pointer',
            }}
          >
            {isPending ? 'Saving...' : isEditing ? 'Save changes' : 'Save AS result'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

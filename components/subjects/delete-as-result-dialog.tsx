'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { deleteManualA2PreviewAsResult } from '@/lib/actions/route'
import { invalidateSessionCache } from '@/lib/session-cache'
import type { PaperSession, Subject, SubjectStageResult, UserSubject } from '@/types'

const SERIES_LABEL: Record<PaperSession, string> = {
  may_jun: 'May/Jun',
  oct_nov: 'Oct/Nov',
  feb_mar: 'Feb/Mar',
}

interface Props {
  isOpen: boolean
  onClose: () => void
  enrollment: UserSubject
  subject: Subject
  result: SubjectStageResult
  isFinalActualResult: boolean
  onDeleted?: (deletedId: string) => void
  returnFocusRef?: React.RefObject<HTMLElement | null>
  demoMode?: boolean
  onConfirmDemo?: (
    resultId: string
  ) => Promise<{ deletedId?: string; error?: string }> | { deletedId?: string; error?: string }
}

export default function DeleteAsResultDialog({
  isOpen,
  onClose,
  enrollment,
  subject,
  result,
  isFinalActualResult,
  onDeleted,
  returnFocusRef,
  demoMode = false,
  onConfirmDemo,
}: Props) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const sittingLabel = `${SERIES_LABEL[result.exam_series] ?? result.exam_series} ${result.exam_year} (${result.score_obtained} / ${result.score_maximum})`

  const handleConfirm = () => {
    if (isPending) return
    setError(null)
    if (demoMode && !onConfirmDemo) {
      setError('Demo delete AS result handler is unavailable.')
      return
    }
    startTransition(async () => {
      const res = demoMode
        ? await onConfirmDemo!(result.id)
        : await deleteManualA2PreviewAsResult({
            userSubjectId: enrollment.id,
            resultId: result.id,
          })

      if (res.error) {
        setError(res.error)
      } else {
        if (!demoMode) {
          invalidateSessionCache(enrollment.subject_id)
        }
        onDeleted?.(res.deletedId ?? result.id)
        if (!demoMode) {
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
      titleId="delete-as-result-title"
      descriptionId="delete-as-result-desc"
      returnFocusRef={returnFocusRef}
      maxWidth={460}
      showCloseButton
      closeButtonAriaLabel="Close delete actual AS result dialog"
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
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
              background: 'rgba(199, 123, 123, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--danger)',
              flexShrink: 0,
            }}
          >
            <Trash2 size={18} aria-hidden="true" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2
              id="delete-as-result-title"
              style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}
            >
              Delete actual AS result?
            </h2>
            <p
              id="delete-as-result-desc"
              style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', margin: '2px 0 0' }}
            >
              {subject.name} · {sittingLabel}
            </p>
          </div>
        </div>

        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            {isFinalActualResult
              ? `Deleting ${sittingLabel} removes your only recorded actual AS result. The Threshold Planner will return to provisional or unavailable estimates, and Exit A2 preview will become available again without exiting A2 preview automatically.`
              : `Deleting ${sittingLabel} removes only this sitting. Your other recorded AS sittings will remain intact and the Threshold Planner will recompute from them.`}
          </p>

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
        </div>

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
            type="button"
            onClick={handleConfirm}
            disabled={isPending}
            className="btn btn-primary touch-target-btn"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '0 18px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--danger)',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: isPending ? 'not-allowed' : 'pointer',
            }}
          >
            {isPending ? 'Deleting...' : 'Delete result'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

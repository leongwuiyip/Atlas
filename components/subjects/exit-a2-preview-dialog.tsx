'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { exitManualA2Preview } from '@/lib/actions/route'
import { invalidateSessionCache } from '@/lib/session-cache'
import type { Subject, UserSubject } from '@/types'

interface Props {
  isOpen: boolean
  onClose: () => void
  enrollment: UserSubject
  subject: Subject
  onExited?: () => void
  returnFocusRef?: React.RefObject<HTMLElement | null>
  demoMode?: boolean
  onConfirmDemo?: () => Promise<{ error?: string }> | { error?: string }
}

export default function ExitA2PreviewDialog({
  isOpen,
  onClose,
  enrollment,
  subject,
  onExited,
  returnFocusRef,
  demoMode = false,
  onConfirmDemo,
}: Props) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const handleConfirm = () => {
    setError(null)
    if (demoMode && !onConfirmDemo) {
      setError('Demo exit A2 preview handler is unavailable.')
      return
    }
    startTransition(async () => {
      const res = demoMode
        ? await onConfirmDemo!()
        : await exitManualA2Preview(enrollment.id)
      if (res.error) {
        setError(res.error)
      } else {
        onExited?.()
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
      titleId="exit-a2-preview-title"
      descriptionId="exit-a2-preview-desc"
      returnFocusRef={returnFocusRef}
      maxWidth={460}
      showCloseButton
      closeButtonAriaLabel="Close exit A2 preview dialog"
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
              background: 'rgba(234, 179, 8, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--warning)',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={18} aria-hidden="true" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2
              id="exit-a2-preview-title"
              style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}
            >
              Exit A2 preview?
            </h2>
            <p
              id="exit-a2-preview-desc"
              style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', margin: '2px 0 0' }}
            >
              {subject.name}
            </p>
          </div>
        </div>

        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Returning to AS stage will hide A2 chapters, A2 readiness, and A2 planner cards. All of your A2 work, notes, past papers, practice sessions, and history are retained and will reappear if you enable A2 preview again.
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
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: isPending ? 'not-allowed' : 'pointer',
            }}
          >
            {isPending ? 'Exiting...' : 'Confirm exit'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

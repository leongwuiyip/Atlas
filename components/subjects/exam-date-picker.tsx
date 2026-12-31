'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, Check, X } from 'lucide-react'
import { updateExamDate } from '@/lib/actions/subjects'

interface Props {
  subjectId: string
  currentDate: string | null
  countdownLabel: string | null
  countdownColor: string
  demoMode?: boolean
  onSelectDate?: (examDate: string | null) => Promise<{ error?: string }> | { error?: string }
}

function formatDate(value: string | null): string {
  if (!value) return 'Set exam date'

  return new Intl.DateTimeFormat('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`))
}

export default function ExamDatePicker({
  subjectId,
  currentDate,
  countdownLabel,
  countdownColor,
  demoMode = false,
  onSelectDate,
}: Props) {
  const router = useRouter()
  const [savedDate, setSavedDate] = useState(currentDate)
  const [prevCurrentDate, setPrevCurrentDate] = useState(currentDate)
  const [date, setDate] = useState(currentDate ?? '')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [placement, setPlacement] = useState<{ left: number | 'auto'; right: number | 'auto'; width: number }>({
    left: 0,
    right: 'auto',
    width: 270,
  })
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const prefersReduced = useReducedMotion()

  if (prevCurrentDate !== currentDate) {
    setPrevCurrentDate(currentDate)
    setSavedDate(currentDate)
    if (!open) {
      setDate(currentDate ?? '')
    }
  }

  useEffect(() => {
    if (!open) return

    function computePlacement() {
      if (!ref.current) return
      const rect = ref.current.getBoundingClientRect()
      const viewportWidth = window.innerWidth || 1280
      const safeLeft = 8
      const safeRight = viewportWidth - 8
      const availableWidth = Math.max(220, safeRight - safeLeft)
      const popoverWidth = Math.min(270, availableWidth)

      if (rect.left + popoverWidth <= safeRight) {
        setPlacement({ left: 0, right: 'auto', width: popoverWidth })
      } else if (rect.right - popoverWidth >= safeLeft) {
        setPlacement({ left: 'auto', right: 0, width: popoverWidth })
      } else {
        setPlacement({
          left: Math.round(safeLeft - rect.left),
          right: 'auto',
          width: popoverWidth,
        })
      }
    }

    computePlacement()
    window.addEventListener('resize', computePlacement)
    return () => window.removeEventListener('resize', computePlacement)
  }, [open])

  useEffect(() => {
    if (!open) return

    inputRef.current?.focus()

    function closeOnOutsideClick(event: MouseEvent) {
      if (isPending) return
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setDate(savedDate ?? '')
        setError(null)
        setOpen(false)
      }
    }

    function handleDocumentKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (isPending) return
        event.preventDefault()
        event.stopPropagation()
        setDate(savedDate ?? '')
        setError(null)
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', handleDocumentKeyDown)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', handleDocumentKeyDown)
    }
  }, [open, isPending, savedDate])

  const close = (restoreFocus = false) => {
    if (isPending) return
    setDate(savedDate ?? '')
    setError(null)
    setOpen(false)
    if (restoreFocus) {
      triggerRef.current?.focus()
    }
  }

  const save = () => {
    if (isPending || !date || date === savedDate) return
    if (demoMode && !onSelectDate) {
      setError('Demo exam-date handler is unavailable.')
      return
    }

    setError(null)
    startTransition(async () => {
      try {
        const result = demoMode
          ? await onSelectDate!(date)
          : await updateExamDate(subjectId, date)
        if (result.error) {
          setError(result.error)
          return
        }

        setSavedDate(date)
        setOpen(false)
        triggerRef.current?.focus()
        if (!demoMode) {
          router.refresh()
        }
      } catch {
        setError('Unable to update exam date right now.')
      }
    })
  }

  const clear = () => {
    if (!demoMode || isPending) return
    if (!onSelectDate) {
      setError('Demo exam-date handler is unavailable.')
      return
    }

    setError(null)
    startTransition(async () => {
      try {
        const result = await onSelectDate(null)
        if (result.error) {
          setError(result.error)
          return
        }
        setSavedDate(null)
        setDate('')
        setOpen(false)
        triggerRef.current?.focus()
      } catch {
        setError('Unable to clear demo exam date right now.')
      }
    })
  }

  const handlePopoverKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }

    if (event.key === 'Tab' && popoverRef.current) {
      const focusables = Array.from(
        popoverRef.current.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (focusables.length === 0) return

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement as HTMLElement | null

      if (!active || !popoverRef.current.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }

      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return (
    <div
      ref={ref}
      style={{ position: 'relative' }}
      onKeyDown={handlePopoverKeyDown}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(value => !value)}
        title="Change exam date"
        aria-label={`Exam date: ${countdownLabel ?? formatDate(savedDate)}. Click to change.`}
        aria-expanded={open}
        className="touch-target-btn"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 12px',
          minHeight: 44,
          minWidth: 44,
          borderRadius: 99,
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-overlay)',
          color: countdownColor,
          fontFamily: 'var(--font-sans)',
          fontSize: '0.8125rem',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <CalendarDays size={14} />
        <span>{countdownLabel ?? formatDate(savedDate)}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-label="Change exam date"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: prefersReduced ? 0 : 0.15 }}
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: placement.left,
              right: placement.right,
              zIndex: 100,
              width: placement.width,
              maxWidth: 'calc(100vw - 16px)',
              boxSizing: 'border-box',
              padding: 14,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault()
                save()
              }}
            >
              <label
                htmlFor={`exam-date-${subjectId}`}
                style={{
                  display: 'block',
                  marginBottom: 7,
                  color: 'var(--text-secondary)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                }}
              >
                Exam date
              </label>
              <input
                ref={inputRef}
                id={`exam-date-${subjectId}`}
                type="date"
                value={date}
                onChange={event => setDate(event.target.value)}
                disabled={isPending}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  height: 44,
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-muted)',
                  background: 'var(--bg-base)',
                  color: 'var(--text-primary)',
                  colorScheme: 'dark',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '0.875rem',
                }}
              />

              {error && (
                <p role="alert" style={{ margin: '7px 0 0', color: 'var(--danger)', fontSize: '0.75rem' }}>
                  {error}
                </p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                {demoMode && savedDate && (
                  <button
                    type="button"
                    onClick={clear}
                    disabled={isPending}
                    aria-label="Clear exam date"
                    className="btn btn-ghost touch-target-btn"
                    style={{ height: 44, minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', color: 'var(--text-muted)', marginRight: 'auto' }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => close(true)}
                  disabled={isPending}
                  className="btn btn-ghost touch-target-btn"
                  style={{ height: 44, minHeight: 44, padding: '0 14px', fontSize: '0.8125rem' }}
                >
                  <X size={14} />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !date || date === savedDate}
                  className="btn btn-primary touch-target-btn"
                  style={{ height: 44, minHeight: 44, padding: '0 14px', fontSize: '0.8125rem' }}
                >
                  <Check size={14} />
                  {isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

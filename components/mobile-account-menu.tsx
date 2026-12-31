'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { UserRound } from 'lucide-react'

interface Props {
  readonly displayName: string | null | undefined
  readonly signOutAction: () => void | Promise<void>
}

/**
 * Compact mobile-only account menu with Escape and outside-pointer dismissal
 * plus focus restoration to the trigger button on Escape.
 */
export default function MobileAccountMenu({ displayName, signOutAction }: Props) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className="app-mobile-account-menu"
      data-open={open ? 'true' : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label="Open account menu"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((prev) => !prev)}
        className="app-mobile-account-summary"
        style={{
          background: open ? 'var(--bg-active)' : 'transparent',
          border: 'none',
        }}
      >
        <UserRound size={20} aria-hidden="true" />
        <span>Account</span>
      </button>

      {open && (
        <div
          id={popoverId}
          role="region"
          aria-label="Account menu"
          className="app-mobile-account-popover"
        >
          <span className="app-mobile-account-name">{displayName || 'Account'}</span>
          <form action={signOutAction}>
            <button type="submit" className="btn btn-ghost app-mobile-sign-out">
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

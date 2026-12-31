import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent, waitFor, cleanup } from '@testing-library/react'
import WhatsNewModal from '@/components/whats-new-modal'
import {
  STORAGE_KEY_LAST_SEEN_RELEASE,
  resetInMemoryReleaseState,
} from '@/lib/release-state'
import { CURRENT_RELEASE } from '@/lib/version'

const store = new Map<string, string>()
const mockLocalStorage: Storage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, String(value))
  },
  removeItem: (key: string) => {
    store.delete(key)
  },
  clear: () => {
    store.clear()
  },
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size
  },
}

Object.defineProperty(window, 'localStorage', {
  value: mockLocalStorage,
  configurable: true,
  writable: true,
})

describe('Release Notification UI Component', () => {
  beforeEach(() => {
    vi.useRealTimers()
    resetInMemoryReleaseState()
    store.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    resetInMemoryReleaseState()
    store.clear()
  })

  it('renders v1.4.0 notice for user upgrading from v1.3.4 and records dismissal', async () => {
    // 1. Set atlas_last_seen_release_version to 1.3.4
    window.localStorage.setItem(STORAGE_KEY_LAST_SEEN_RELEASE, '1.3.4')
    expect(window.localStorage.getItem(STORAGE_KEY_LAST_SEEN_RELEASE)).toBe('1.3.4')

    // 2. Render WhatsNewModal
    render(<WhatsNewModal />)

    // 3. Wait for the dialog to open (opened via setTimeout 0 in useEffect)
    const dialog = await waitFor(() => {
      const el = screen.getByRole('dialog')
      expect(el).toBeDefined()
      return el
    })
    expect(dialog).toBeDefined()

    // 4. Verify Badge v1.4.0
    const badge = screen.getByText(`v${CURRENT_RELEASE.version}`)
    expect(badge).toBeDefined()
    expect(badge.textContent).toBe('v1.4.0')

    // 5. Verify Title Target-Grade Marks Planner
    const title = screen.getByText(CURRENT_RELEASE.title)
    expect(title).toBeDefined()
    expect(title.textContent).toBe('Target-Grade Marks Planner')

    // 6. Verify all expected highlights
    const expectedHighlights = [
      'Paper-by-paper target marks derived from verified official Cambridge threshold and weighting evidence.',
      'Exact-variant targets for known papers, alongside clearly disclosed Atlas variant estimates.',
      'Full-paper performance comparisons, recency-weighted planning, safety margins, and staged A* contribution handling.',
      'Fail-closed reliability: unavailable routes, unweighted combinations, or missing threshold data fail safe without guessing.',
      'Predicted grades isolate verified full-paper attempts and strictly exclude standalone question practice.',
      'Manual A2 Preview actual-AS result recording, editing, and explicit preview exit workflow.',
      'Fixed official Score Maximum for matched carry-forward sittings.',
      'Combined-mark and rolling-grade estimates derived from user-recorded carried AS results.',
      'Full-paper logger support for variants 1–9, including Zone 5 component codes 35 and 65.',
    ]

    for (const highlight of expectedHighlights) {
      expect(screen.getByText(highlight)).toBeDefined()
    }

    // 7. Dismiss the notice
    const dismissButton = screen.getByRole('button', { name: /got it/i })
    await act(async () => {
      fireEvent.click(dismissButton)
    })

    // 8. Confirm that 1.4.0 is stored as the last-seen release
    expect(window.localStorage.getItem(STORAGE_KEY_LAST_SEEN_RELEASE)).toBe('1.4.0')

    // 9. Confirm dialog is dismissed
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('does not open dialog when user has already dismissed v1.4.0', async () => {
    window.localStorage.setItem(STORAGE_KEY_LAST_SEEN_RELEASE, '1.4.0')
    render(<WhatsNewModal />)

    // Wait short period to ensure setTimeout(0) resolves
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('focuses the pinned footer and keeps the highlights independently scrollable with keyboard dismissal', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    try {
      render(<WhatsNewModal />)
      const dialog = await screen.findByRole('dialog')
      const highlights = screen.getByRole('region', { name: 'Release highlights' })
      const close = screen.getByRole('button', { name: 'Close release notification' })
      const confirm = screen.getByRole('button', { name: 'Got it' })
      expect(dialog.style.overflow).toBe('hidden')
      expect(highlights.style.overflowY).toBe('auto')
      expect(highlights.style.minHeight).toBe('0px')
      expect(highlights.tabIndex).toBe(0)
      expect(close.parentElement?.style.flexShrink).toBe('0')
      expect(confirm.parentElement?.style.flexShrink).toBe('0')
      await waitFor(() => expect(document.activeElement).toBe(confirm))
      fireEvent.keyDown(window, { key: 'Tab' })
      expect(document.activeElement).toBe(close)
      fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
      expect(document.activeElement).toBe(confirm)
      fireEvent.keyDown(window, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(document.activeElement).toBe(opener)
      expect(document.body.style.overflow).not.toBe('hidden')
      expect(window.localStorage.getItem(STORAGE_KEY_LAST_SEEN_RELEASE)).toBe('1.4.0')
    } finally {
      opener.remove()
    }
  })
})

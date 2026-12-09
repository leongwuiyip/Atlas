// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

vi.mock('next/navigation', () => ({
  usePathname: () => '/demo',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}))

vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/lib/supabase/actions', () => ({
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
}))

import LoginPage from '@/app/(auth)/login/page'
import SubjectReadinessList from '@/components/dashboard/subject-readiness-list'
import { DemoShell } from '@/components/demo/demo-shell'
import { DemoDashboardView } from '@/components/demo/demo-dashboard-view'
import { DemoLogsView } from '@/components/demo/demo-logs-view'
import { DemoStatsView } from '@/components/demo/demo-stats-view'
import { DemoProvider } from '@/lib/demo/provider'

describe('Recruiter Demo UI & Workflows', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders Explore demo link beside Google sign-in on /login', () => {
    render(<LoginPage />)
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeTruthy()
    const demoLink = screen.getByRole('link', { name: /explore demo/i })
    expect(demoLink.getAttribute('href')).toBe('/demo')
  })

  it('preserves default /subjects links in SubjectReadinessList and supports /demo/subjects', () => {
    const sampleSubject = [
      {
        subject_id: 'subj-1',
        subject_name: 'Mathematics',
        color_hex: '#67c8ff',
        exam_date: null,
        days_until: null,
        study_route: 'staged' as const,
        current_stage: 'a2' as const,
        as_readiness: 80,
        a2_readiness: 65,
        readiness: 73,
      },
    ]

    const { rerender } = render(<SubjectReadinessList subjects={sampleSubject} />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/subjects/subj-1')

    rerender(<SubjectReadinessList subjects={sampleSubject} basePath="/demo/subjects" />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/demo/subjects/subj-1')
  })

  it('renders persistent demo banner, 3-step tour, project overview, and reset in DemoShell', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-09">
        <DemoShell>
          <DemoDashboardView />
        </DemoShell>
      </DemoProvider>
    )

    expect(screen.getByText('Demo — sample data')).toBeTruthy()
    expect(screen.getByRole('link', { name: /sign in/i }).getAttribute('href')).toBe('/login')

    // Tour opens automatically on first visit and steps through 1 -> 2 -> 3
    await waitFor(() => {
      expect(screen.getByText('1. Plan today')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
    expect(screen.getByText('2. Record practice')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
    expect(screen.getByText('3. Understand progress')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /start exploring/i }))

    await waitFor(() => {
      expect(screen.queryByText('3. Understand progress')).toBeNull()
    })

    // Project overview opens and discloses Milestone 5 as planned
    fireEvent.click(screen.getByRole('button', { name: /project overview/i }))
    expect(screen.getByText(/About A-Level Atlas/i)).toBeTruthy()
    expect(screen.getAllByText(/Target-Grade Marks Planner \(Milestone 5\)/i).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }))

    // Mission complete, undo, and reset
    const completeBtn = screen.getByRole('button', {
      name: /Complete mission: Revisit Physics Ch 3/i,
    })
    fireEvent.click(completeBtn)
    expect(
      screen.getByRole('button', { name: /Undo mission: Revisit Physics Ch 3/i })
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /reset demo/i }))
    expect(
      screen.getByRole('button', { name: /Complete mission: Revisit Physics Ch 3/i })
    ).toBeTruthy()
  })

  it('logs full paper and question practice and updates DemoStatsView', async () => {
    render(
      <DemoProvider initialSeedDate="2026-12-09">
        <DemoLogsView />
        <DemoStatsView />
      </DemoProvider>
    )

    // Initial seeded papers count = 4
    expect(screen.getByText('Full papers (4)')).toBeTruthy()

    // Log a full paper
    fireEvent.click(screen.getByRole('button', { name: /log full paper/i }))
    fireEvent.click(screen.getByRole('button', { name: /save paper to demo/i }))

    await waitFor(() => {
      expect(screen.getByText('Full papers (5)')).toBeTruthy()
    })

    // Log question practice
    fireEvent.click(screen.getByRole('button', { name: /log questions/i }))
    fireEvent.click(screen.getByRole('button', { name: /save practice to demo/i }))

    await waitFor(() => {
      expect(screen.getByText('Question practice (3)')).toBeTruthy()
    })
  })
})

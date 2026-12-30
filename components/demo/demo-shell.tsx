'use client'

import Link from 'next/link'
import { useRef, useState, type ReactNode } from 'react'
import { RotateCcw, Compass, Info, LogIn, X, ArrowRight, ArrowLeft, Sparkles } from 'lucide-react'
import NavLink from '@/components/nav-link'
import MotionProvider from '@/components/motion-provider'
import WhatsNewModal from '@/components/whats-new-modal'
import { Dialog } from '@/components/ui/dialog'
import { CURRENT_RELEASE } from '@/lib/version'
import { useDemo } from '@/lib/demo/provider'

const DEMO_NAV_ITEMS = [
  { href: '/demo', label: 'Dashboard' },
  { href: '/demo/subjects', label: 'Subjects' },
  { href: '/demo/stats', label: 'Stats' },
  { href: '/demo/logs', label: 'Logs' },
]

const TOUR_STEPS = [
  {
    title: '1. Plan today',
    routeLabel: 'Dashboard',
    routeHref: '/demo',
    body: 'Start on the Dashboard to see Maya’s daily study missions, XP level, streak, and AS/A2 subject readiness. Complete, undo, or replace a mission — all changes stay in this browser session.',
  },
  {
    title: '2. Record practice',
    routeLabel: 'Logs',
    routeHref: '/demo/logs',
    body: 'Open Logs to record a timed full past paper or a standalone question-practice session linked to specific syllabus chapters.',
  },
  {
    title: '3. Understand progress',
    routeLabel: 'Stats & Subjects',
    routeHref: '/demo/stats',
    body: 'Visit Stats for mark-weighted score trends, chapter accuracy, and study indicators, or open Subjects to update chapter notes and confidence.',
  },
] as const

export function DemoShell({ children }: { children: ReactNode }) {
  const {
    hydrated,
    state,
    statusMessage,
    clearStatusMessage,
    overviewOpen,
    setOverviewOpen,
    resetDemo,
    dismissTour,
    openTour,
    setTourStep,
  } = useDemo()

  const tourTriggerRef = useRef<HTMLButtonElement>(null)
  const overviewTriggerRef = useRef<HTMLButtonElement>(null)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)

  const tourOpen = hydrated && !state.tourDismissed
  const currentTourStep = TOUR_STEPS[state.tourStep] ?? TOUR_STEPS[0]

  return (
    <MotionProvider>
      <div className="app-root-shell">
        {/* ── Sticky Header ─────────────────────────────────────────────── */}
        <header className="app-header">
          <div className="app-header-logo">
            <Link
              href="/demo"
              aria-label="A-Level Atlas Demo Dashboard"
              className="touch-target-btn"
              style={{
                fontWeight: 800,
                fontSize: '1.125rem',
                letterSpacing: '-0.03em',
                textDecoration: 'none',
                minHeight: 44,
                display: 'inline-flex',
                alignItems: 'center',
                padding: '0 4px',
                flexShrink: 0,
              }}
            >
              <span style={{ color: 'var(--text-primary)' }}>Atlas</span>
            </Link>
          </div>

          <nav className="app-header-nav" aria-label="Demo Navigation">
            {DEMO_NAV_ITEMS.map((item) => (
              <NavLink key={item.href} href={item.href}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="app-header-user">
            <span
              style={{
                fontSize: '0.8125rem',
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap',
                maxWidth: 'min(140px, 32vw)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
              }}
            >
              @{state.profile.username}
            </span>
            <Link
              href="/login"
              className="btn btn-ghost touch-target-btn"
              style={{
                padding: '0 12px',
                fontSize: '0.8rem',
                minHeight: 44,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <LogIn size={14} aria-hidden="true" />
              <span>Sign in</span>
            </Link>
          </div>
        </header>

        {/* ── Persistent Demo Banner ────────────────────────────────────── */}
        <div
          role="region"
          aria-label="Demo mode controls"
          style={{
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-subtle)',
            padding: '10px 16px',
          }}
        >
          <div
            style={{
              maxWidth: 1120,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '3px 10px',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--border-accent)',
                  color: 'var(--accent-primary)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  whiteSpace: 'nowrap',
                }}
              >
                Demo — sample data
              </span>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                Fictional student (Maya Lin). Changes stay in this browser session only.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <button
                ref={tourTriggerRef}
                type="button"
                className="btn btn-ghost touch-target-btn"
                onClick={openTour}
                style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
              >
                <Compass size={14} aria-hidden="true" />
                <span>3-step tour</span>
              </button>
              <button
                ref={overviewTriggerRef}
                type="button"
                className="btn btn-ghost touch-target-btn"
                onClick={() => setOverviewOpen(true)}
                style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
              >
                <Info size={14} aria-hidden="true" />
                <span>Project overview</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost touch-target-btn"
                onClick={() => setWhatsNewOpen(true)}
                style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>What&apos;s new</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost touch-target-btn"
                onClick={resetDemo}
                style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset demo</span>
              </button>
            </div>
          </div>

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              style={{
                maxWidth: 1120,
                margin: '8px auto 0',
                padding: '8px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: '0.8125rem',
                color: 'var(--text-primary)',
              }}
            >
              <span>{statusMessage}</span>
              <button
                type="button"
                aria-label="Dismiss demo status message"
                onClick={clearStatusMessage}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  minWidth: 36,
                  minHeight: 36,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* ── Main Content ──────────────────────────────────────────────── */}
        <main className="app-main-layout">{children}</main>

        {/* ── Footer ────────────────────────────────────────────────────── */}
        <footer
          style={{
            borderTop: '1px solid var(--border-subtle)',
            padding: '16px 24px',
            textAlign: 'center',
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Atlas v{CURRENT_RELEASE.version} · Recruiter Demo (Sample Data)</span>
        </footer>

        {/* ── 3-Step Tour Dialog ────────────────────────────────────────── */}
        <Dialog
          isOpen={tourOpen}
          onClose={dismissTour}
          titleId="demo-tour-title"
          descriptionId="demo-tour-desc"
          returnFocusRef={tourTriggerRef}
          showCloseButton
          closeButtonAriaLabel="Dismiss 3-step tour"
          maxWidth={480}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 'clamp(18px, 4vw, 24px)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 40 }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--accent-primary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Quick Tour · Step {state.tourStep + 1} of {TOUR_STEPS.length}
              </span>
            </div>

            <h2 id="demo-tour-title" className="text-heading-2" style={{ margin: 0 }}>
              {currentTourStep.title}
            </h2>
            <p id="demo-tour-desc" style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.55 }}>
              {currentTourStep.body}
            </p>

            <div style={{ display: 'flex', gap: 6 }} aria-label="Tour progress">
              {TOUR_STEPS.map((step, index) => (
                <button
                  key={step.title}
                  type="button"
                  aria-label={`Go to step ${index + 1}: ${step.title}`}
                  aria-current={state.tourStep === index ? 'step' : undefined}
                  onClick={() => setTourStep(index)}
                  style={{
                    flex: 1,
                    height: 8,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: state.tourStep === index ? 'var(--accent-primary)' : 'var(--border-muted)',
                  }}
                />
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {state.tourStep > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost touch-target-btn"
                    onClick={() => setTourStep(state.tourStep - 1)}
                    style={{ minHeight: 44 }}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Back</span>
                  </button>
                )}
                <Link
                  href={currentTourStep.routeHref}
                  onClick={dismissTour}
                  className="btn btn-ghost touch-target-btn"
                  style={{ minHeight: 44, textDecoration: 'none' }}
                >
                  Open {currentTourStep.routeLabel}
                </Link>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost touch-target-btn"
                  onClick={dismissTour}
                  style={{ minHeight: 44 }}
                >
                  Skip tour
                </button>
                {state.tourStep < TOUR_STEPS.length - 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary touch-target-btn"
                    onClick={() => setTourStep(state.tourStep + 1)}
                    style={{ minHeight: 44 }}
                  >
                    <span>Next</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary touch-target-btn"
                    onClick={dismissTour}
                    style={{ minHeight: 44 }}
                  >
                    Start exploring
                  </button>
                )}
              </div>
            </div>
          </div>
        </Dialog>

        {/* ── Project Overview Dialog ───────────────────────────────────── */}
        <Dialog
          isOpen={overviewOpen}
          onClose={() => setOverviewOpen(false)}
          titleId="demo-overview-title"
          returnFocusRef={overviewTriggerRef}
          showCloseButton
          closeButtonAriaLabel="Close project overview"
          maxWidth={640}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 'clamp(18px, 4vw, 24px)' }}>
            <h2 id="demo-overview-title" className="text-heading-2" style={{ margin: 0, paddingRight: 40 }}>
              About A-Level Atlas (v{CURRENT_RELEASE.version})
            </h2>

            <section>
              <h3 className="text-heading-3" style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Problem</h3>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.55 }}>
                Cambridge International AS &amp; A Level students juggle syllabus chapters, route-specific paper combinations, past-paper marks, and weak-topic revision across disconnected spreadsheets and folders. Atlas unifies daily revision planning, syllabus tracking, and mark-weighted practice analytics in one workspace.
              </p>
            </section>

            <section>
              <h3 className="text-heading-3" style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Implemented Features (on this baseline)</h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.6 }}>
                <li><strong>Daily Missions &amp; Gamification</strong>: XP, levels, streaks, 10-minute mission undo, and mission replacement.</li>
                <li><strong>AS / A2 / Full-Level Syllabus Tracking</strong>: Route-aware chapter accessibility, notes status, and 1–5 confidence ratings.</li>
                <li><strong>Past-Paper &amp; Question-Practice Logging</strong>: Full-paper scores and item-level practice sessions with mark-weighted trends, chapter accuracy, and study indicators.</li>
                <li><strong>Authenticated Backend (live app)</strong>: Supabase Auth (Google OAuth), onboarding, PostgreSQL + RLS, and automated Cambridge grade-threshold publication discovery cron.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-heading-3" style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Planned Features (excluded from demo)</h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-muted)', fontSize: '0.875rem', lineHeight: 1.6 }}>
                <li><strong>Target-Grade Marks Planner (Milestone 5)</strong>: Planned on this baseline; excluded rather than simulated.</li>
                <li><strong>Google Docs Notes Integration</strong>: Not started.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-heading-3" style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Architecture &amp; Owner’s Contribution</h3>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.55 }}>
                Built with Next.js 16 App Router, React 19, TypeScript, Supabase (PostgreSQL, RLS, RPCs), and Vitest. Owned end-to-end by Leong Wui Yip — including schema/RLS migrations, AS/A2 route domain logic, analytics calculations, accessibility hardening, and release verification. This recruiter demo runs on an isolated browser-local <code>sessionStorage</code> adapter with Zod validation and zero database writes.
              </p>
            </section>

            <section>
              <h3 className="text-heading-3" style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Verified Links &amp; Omissions</h3>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.55 }}>
                Repository:{' '}
                <a
                  href="https://github.com/SWEATChamp/Atlas"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  github.com/SWEATChamp/Atlas
                </a>
                . External portfolio links not verified in repository metadata are omitted.
              </p>
            </section>

            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
              <Link
                href="/login"
                className="btn btn-ghost touch-target-btn"
                style={{ minHeight: 44, textDecoration: 'none' }}
              >
                Go to Sign in
              </Link>
              <button
                type="button"
                className="btn btn-primary touch-target-btn"
                onClick={() => setOverviewOpen(false)}
                style={{ minHeight: 44 }}
              >
                Close
              </button>
            </div>
          </div>
        </Dialog>

        <WhatsNewModal
          controlledOpen={whatsNewOpen}
          onControlledClose={() => setWhatsNewOpen(false)}
        />
      </div>
    </MotionProvider>
  )
}

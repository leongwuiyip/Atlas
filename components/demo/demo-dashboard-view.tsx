'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  FileSearch,
  Flame,
  RefreshCw,
  RotateCcw,
  Star,
  TrendingUp,
  Zap,
} from 'lucide-react'
import XpLevelBar from '@/components/dashboard/xp-level-bar'
import SubjectReadinessList from '@/components/dashboard/subject-readiness-list'
import {
  calculateCompletionTotalXp,
  formatCompletionBreakdown,
  formatUndoBreakdown,
} from '@/components/dashboard/dashboard-view'
import type { DailyMission } from '@/lib/actions/dashboard'
import { getExamDateCoverage } from '@/lib/dashboard-display'
import { dateInTimeZone, hourInTimeZone } from '@/lib/date'
import { useDemo } from '@/lib/demo/provider'
import { buildDemoDashboardData } from '@/lib/demo/selectors'
import { isMissionUndoAvailable } from '@/lib/mission-undo'

const MISSION_META: Record<
  DailyMission['type'],
  { icon: React.ReactNode; color: string; bg: string; label: string }
> = {
  complete_notes: {
    icon: <BookOpen size={16} aria-hidden="true" />,
    color: 'var(--accent-primary)',
    bg: 'var(--accent-soft)',
    label: 'Notes',
  },
  review_chapter: {
    icon: <RefreshCw size={16} aria-hidden="true" />,
    color: 'var(--accent-primary)',
    bg: 'var(--accent-soft)',
    label: 'Review',
  },
  attempt_paper: {
    icon: <FileSearch size={16} aria-hidden="true" />,
    color: 'var(--info)',
    bg: 'var(--accent-soft)',
    label: 'Past Paper',
  },
  revisit_weak_topic: {
    icon: <AlertTriangle size={16} aria-hidden="true" />,
    color: 'var(--danger)',
    bg: 'rgba(199, 123, 123, 0.12)',
    label: 'Weak Topic',
  },
  confidence_check: {
    icon: <Star size={16} aria-hidden="true" />,
    color: 'var(--warning)',
    bg: 'rgba(196, 160, 93, 0.12)',
    label: 'Confidence',
  },
}

interface ToastItem {
  id: string
  text: string
  type: 'success' | 'reversal' | 'error'
}

export function DemoDashboardView() {
  const { state, completeMission, undoMission, replaceMission } = useDemo()
  const data = buildDemoDashboardData(state)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [missionError, setMissionError] = useState<string | null>(null)

  const { profile, streak, today_missions: missions, subject_readiness } = data
  const completedToday = missions.filter((m) => m.status === 'completed').length
  const totalMissions = missions.length
  const localToday = dateInTimeZone(new Date(), profile.timezone)
  const streakActive = streak.active_today ?? streak.last_date === localToday
  const hour = hourInTimeZone(new Date(), profile.timezone)
  const greetingText =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
        ? 'Good afternoon'
        : hour >= 17 && hour < 21
          ? 'Good evening'
          : 'Hey'

  const examCoverage = getExamDateCoverage(subject_readiness.map((s) => s.exam_date))

  const pushToast = (text: string, type: ToastItem['type']) => {
    const id = crypto.randomUUID()
    setToasts((prev) => [...prev, { id, text, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3500)
  }

  const handleComplete = (id: string) => {
    setMissionError(null)
    const { result, error } = completeMission(id)
    if (error || !result) {
      setMissionError(error ?? 'Unable to complete mission.')
      return
    }
    const text = formatCompletionBreakdown(result)
    pushToast(result.levelled_up ? `${text} · Level Up: ${result.level_title}!` : text, 'success')
    void calculateCompletionTotalXp(result)
  }

  const handleUndo = (id: string) => {
    setMissionError(null)
    const { result, error } = undoMission(id)
    if (error || !result) {
      setMissionError(error ?? 'Unable to undo mission.')
      return
    }
    pushToast(formatUndoBreakdown(result), 'reversal')
  }

  const handleReplace = (id: string) => {
    setMissionError(null)
    const { error } = replaceMission(id)
    if (error) {
      setMissionError(error)
      return
    }
    pushToast('Mission replaced with a fresh revision task', 'success')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Live XP Toasts */}
      <div
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 60,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 16px',
              borderRadius: 'var(--radius-md)',
              background:
                t.type === 'reversal'
                  ? 'rgba(196, 160, 93, 0.16)'
                  : t.type === 'error'
                    ? 'rgba(199, 123, 123, 0.16)'
                    : 'var(--bg-elevated)',
              border: '1px solid var(--border-accent)',
              boxShadow: 'var(--shadow-md)',
              color: 'var(--text-primary)',
              fontSize: '0.875rem',
              fontWeight: 600,
            }}
          >
            {t.type === 'reversal' ? (
              <RotateCcw size={15} color="var(--warning)" aria-hidden="true" />
            ) : (
              <Zap size={15} color="var(--accent-primary)" aria-hidden="true" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      {/* Greeting + Streak */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <h1 className="text-heading-1" style={{ margin: 0 }}>
            {greetingText}, {profile.full_name}
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.9375rem' }}>
            {completedToday === totalMissions && totalMissions > 0
              ? 'All demo missions complete! Great session.'
              : `${totalMissions - completedToday} study ${totalMissions - completedToday === 1 ? 'mission' : 'missions'} remaining today`}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            className="card"
            style={{
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              borderRadius: 'var(--radius-md)',
            }}
          >
            <Flame
              size={18}
              color={streakActive ? 'var(--warning)' : 'var(--text-disabled)'}
              aria-hidden="true"
            />
            <div>
              <div style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {streak.current} day streak
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                Best: {streak.longest} days
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* XP & Level Bar */}
      <XpLevelBar
        totalXp={profile.total_xp}
        level={profile.current_level}
        levelTitle={profile.level_title}
      />

      {/* Main 2-column grid */}
      <div className="dashboard-main-grid">
        {/* Missions Column */}
        <section aria-labelledby="demo-missions-heading" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 id="demo-missions-heading" className="text-heading-3" style={{ margin: 0 }}>
              Today’s Missions ({completedToday}/{totalMissions})
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Browser-local demo state
            </span>
          </div>

          {missionError && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(199, 123, 123, 0.12)',
                border: '1px solid rgba(199, 123, 123, 0.3)',
                color: 'var(--danger)',
                fontSize: '0.8125rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertCircle size={15} aria-hidden="true" />
              <span>{missionError}</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {missions.map((mission) => {
              const meta = MISSION_META[mission.type]
              const done = mission.status === 'completed'
              const canUndo = done && isMissionUndoAvailable(mission.completed_at)

              return (
                <article
                  key={mission.id}
                  className="card"
                  style={{
                    padding: '16px 18px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 14,
                    flexWrap: 'wrap',
                    opacity: done ? 0.78 : 1,
                    borderColor: done ? 'var(--border-accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: '1 1 240px', minWidth: 0 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 'var(--radius-sm)',
                        background: meta.bg,
                        color: meta.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      {meta.icon}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            color: meta.color,
                          }}
                        >
                          {meta.label}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Clock size={12} aria-hidden="true" />
                          {mission.estimated_minutes} min
                        </span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-primary)' }}>
                          +{mission.xp_reward} XP
                        </span>
                      </div>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: '0.95rem',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          textDecoration: done ? 'line-through' : 'none',
                        }}
                      >
                        {mission.title}
                      </h3>
                      {mission.description && (
                        <p style={{ margin: '4px 0 0', fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          {mission.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {!done ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary touch-target-btn"
                          onClick={() => handleComplete(mission.id)}
                          aria-label={`Complete mission: ${mission.title}`}
                          style={{ minHeight: 44, padding: '0 14px', fontSize: '0.8125rem', gap: 6 }}
                        >
                          <Check size={15} aria-hidden="true" />
                          <span>Complete</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost touch-target-btn"
                          onClick={() => handleReplace(mission.id)}
                          aria-label={`Replace mission: ${mission.title}`}
                          style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
                        >
                          <RefreshCw size={14} aria-hidden="true" />
                          <span>Replace</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost touch-target-btn"
                        disabled={!canUndo}
                        onClick={() => handleUndo(mission.id)}
                        aria-label={`Undo mission: ${mission.title}`}
                        style={{ minHeight: 44, padding: '0 12px', fontSize: '0.8125rem', gap: 6 }}
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        {/* Right Sidebar: Subject Readiness & Planned Feature Disclosure */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section aria-labelledby="demo-readiness-heading" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 id="demo-readiness-heading" className="text-heading-3" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={16} color="var(--accent-primary)" aria-hidden="true" />
                <span>Subject Readiness</span>
              </h2>
              <Link href="/demo/subjects" style={{ fontSize: '0.8rem', color: 'var(--accent-primary)', textDecoration: 'none' }}>
                All subjects
              </Link>
            </div>
            <SubjectReadinessList subjects={subject_readiness} basePath="/demo/subjects" />
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Demo readiness is a browser-local estimate (not computed by the database RPC).
            </p>
            {examCoverage === 'some' && (
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Some subjects have upcoming exam dates set.
              </p>
            )}
          </section>

          <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="text-heading-3" style={{ margin: 0, fontSize: '0.95rem' }}>
              Continue the workflow
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/demo/logs" className="btn btn-primary touch-target-btn" style={{ minHeight: 44, textDecoration: 'none', fontSize: '0.8125rem' }}>
                Log practice
              </Link>
              <Link href="/demo/stats" className="btn btn-ghost touch-target-btn" style={{ minHeight: 44, textDecoration: 'none', fontSize: '0.8125rem' }}>
                View analytics
              </Link>
            </div>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              <strong>Planned (not on this baseline):</strong> Target-Grade Marks Planner (Milestone 5) is intentionally excluded and no Cambridge grade thresholds are simulated.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useState } from 'react'
import { PracticeTrend } from '@/components/papers/practice-workspace'
import { SubjectFilterTabs } from '@/components/papers/subject-filter-tabs'
import { LazyChapterAccuracyChart } from '@/components/papers/paper-charts'
import { StudyIndicators } from '@/components/papers/study-indicators'
import { useDemo } from '@/lib/demo/provider'
import {
  buildDemoStatsChapterAccuracy,
  buildDemoStatsOverview,
  buildDemoStatsStudyIndicators,
} from '@/lib/demo/selectors'
import { buildDemoCatalogue } from '@/lib/demo/seed'

export function DemoStatsView() {
  const { state } = useDemo()
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)

  const bundles = buildDemoCatalogue(state.seedDate)
  const subjects = bundles.map((b) => ({
    id: b.subject.id,
    name: b.subject.name,
    color_hex: b.subject.color_hex,
    code: b.subject.code,
  }))

  const overview = buildDemoStatsOverview(state, selectedSubjectId)
  const chapterAccuracy = buildDemoStatsChapterAccuracy(state, selectedSubjectId)
  const studyIndicators = buildDemoStatsStudyIndicators(state, selectedSubjectId)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 className="text-heading-1" style={{ margin: 0 }}>
            Stats &amp; Analytics
          </h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Mark-weighted trends, chapter accuracy, and practice-informed study indicators.
          </p>
        </div>

        <Link
          href="/demo/logs"
          className="btn btn-primary touch-target-btn"
          style={{ minHeight: 44, textDecoration: 'none' }}
        >
          Log practice
        </Link>
      </div>

      <SubjectFilterTabs
        subjects={subjects}
        activeId={selectedSubjectId}
        basePath="/demo/stats"
        onSelect={setSelectedSubjectId}
      />

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        {overview.summaryStats.map((stat) => (
          <div key={stat.label} className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{stat.label}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4, color: 'var(--text-primary)' }}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Score Trend */}
      <PracticeTrend
        points={overview.trend}
        subjects={overview.trendSubjects}
        preferredSubjectId={selectedSubjectId}
      />

      {/* Component Breakdown (when a subject is selected) */}
      {selectedSubjectId && overview.componentStats.length > 0 && (
        <section className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="text-heading-3" style={{ margin: 0 }}>
            Component Breakdown · {overview.activeSubjectName}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {overview.componentStats.map((comp) => (
              <div
                key={comp.label}
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: '0.875rem', fontWeight: 600 }}>{comp.label}</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: 4 }}>
                  {comp.markWeightedAccuracyPct !== null ? `${comp.markWeightedAccuracyPct.toFixed(1)}%` : '—'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {comp.count} {comp.count === 1 ? 'paper' : 'papers'}
                  {comp.ranking ? ` · ${comp.ranking}` : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Chapter Accuracy */}
      {selectedSubjectId ? (
        <section
          aria-labelledby="demo-chapter-accuracy-title"
          className="card"
          style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-3)' }}
        >
          <div>
            <h2 id="demo-chapter-accuracy-title" className="text-heading-3" style={{ margin: 0 }}>
              Chapter &amp; Topic Accuracy (Current Route)
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              Includes eligible past-paper questions and standalone practice for the active study route. Off-route and archived attempts remain preserved in Logs and Lifetime History.
            </p>
          </div>
          {chapterAccuracy.length > 0 ? (
            <LazyChapterAccuracyChart data={chapterAccuracy} />
          ) : (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              No current-route chapter evidence for this subject. Switch back to an active route or restore the subject to restore eligible chapter analytics.
            </p>
          )}
        </section>
      ) : (
        <div className="card" style={{ padding: 18, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
          Select a subject tab above to inspect per-chapter accuracy breakdown.
        </div>
      )}

      {/* Study Indicators */}
      <StudyIndicators
        indicators={studyIndicators}
        activeSubjectName={overview.activeSubjectName}
      />
    </div>
  )
}

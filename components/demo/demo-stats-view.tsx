'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { StatsWorkspace } from '@/components/papers/stats-workspace'
import { useDemo } from '@/lib/demo/provider'
import {
  buildDemoStatsChapterAccuracy,
  buildDemoStatsOverview,
  buildDemoStatsStudyIndicators,
} from '@/lib/demo/selectors'
import { buildDemoCatalogue } from '@/lib/demo/seed'

export function DemoStatsView() {
  const { state } = useDemo()

  const bundles = buildDemoCatalogue(state.seedDate, state.subjectEnrollments)
  const subjects = useMemo(
    () =>
      bundles.map((b) => ({
        id: b.subject.id,
        name: b.subject.name,
        color_hex: b.subject.color_hex,
        code: b.subject.code,
        stage: b.enrollment.current_stage,
        study_route: b.enrollment.study_route,
      })),
    [bundles]
  )

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)

  useEffect(() => {
    const syncFromUrl = () => {
      const param = new URLSearchParams(window.location.search).get('subject')
      setSelectedSubjectId(param && subjects.some((s) => s.id === param) ? param : null)
    }
    syncFromUrl()
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [subjects])

  const handleSelectSubject = useCallback((nextId: string | null) => {
    setSelectedSubjectId(nextId)
    if (typeof window !== 'undefined') {
      const url = nextId ? `/demo/stats?subject=${encodeURIComponent(nextId)}` : '/demo/stats'
      if (`${window.location.pathname}${window.location.search}` !== url) {
        window.history.pushState(null, '', url)
      }
    }
  }, [])

  const overview = buildDemoStatsOverview(state, selectedSubjectId)
  const chapterAccuracy = buildDemoStatsChapterAccuracy(state, selectedSubjectId)
  const studyIndicators = buildDemoStatsStudyIndicators(state, selectedSubjectId)

  return (
    <StatsWorkspace
      userId="demo-student"
      subjects={subjects}
      initialSubjectId={selectedSubjectId}
      initialOverview={overview}
      initialChapterAccuracy={chapterAccuracy}
      initialStudyIndicators={studyIndicators}
      demoMode
      readinessDisclosure="Demo readiness and analytics are browser-local estimates."
      headerAction={
        <Link
          href="/demo/logs"
          className="btn btn-primary touch-target-btn"
          style={{ minHeight: 44, textDecoration: 'none' }}
        >
          Log practice
        </Link>
      }
      onSelectSubjectDemo={handleSelectSubject}
    />
  )
}

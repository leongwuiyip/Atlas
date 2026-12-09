import { describe, it, expect } from 'vitest'
import { buildDemoCatalogue, createDemoSeedState } from '@/lib/demo/seed'
import { buildDemoDashboardData, computeDemoStageReadiness } from '@/lib/demo/selectors'

import { withPracticeEligibility } from '@/lib/practice-analytics'

describe('Demo Readiness Calculation & Boundary Cases', () => {
  it('computes exact 35% notes + 25% confidence + 40% practice formula', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const mathBundle = bundles.find((b) => b.subject.id === 'demo-subj-9709')!

    // Maths AS accessible chapters: ch-1 (complete, 5), ch-2 (complete, 4), ch-3 (complete, 4), ch-4 (in_progress, 3)
    // v_chapters = 4
    // v_notes = 3 (only 'complete' counts; 'in_progress' counts as 0)
    // v_conf = (5 + 4 + 4 + 3) / 5 = 16 / 5 = 3.2
    // AS practice evidence: demo-paper-1 (61/75)
    // Expected = round((0.35 * 3/4 + 0.25 * 3.2/4 + 0.40 * (61/75)) * 100, 2)
    //          = round((0.2625 + 0.20 + 0.32533333...) * 100, 2) = 78.78
    const asScore = computeDemoStageReadiness(mathBundle, seed, 'as')
    expect(asScore).toBe(78.78)
  })

  it('counts missing confidence and in_progress notes as 0 over total accessible chapters', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const physicsBundle = bundles.find((b) => b.subject.id === 'demo-subj-9702')!

    // Clear all papers/sessions and set ch-1 complete (no conf), ch-2 in_progress (conf 5), ch-3 none (null)
    const modified = {
      ...seed,
      papers: [],
      practiceSessions: [],
      chapterProgress: {
        'demo-ch-9702-1': { notes_status: 'complete' as const, confidence: null, updated_at: '2026-12-09T08:00:00.000Z' },
        'demo-ch-9702-2': { notes_status: 'in_progress' as const, confidence: 5, updated_at: '2026-12-09T08:00:00.000Z' },
        'demo-ch-9702-3': { notes_status: 'none' as const, confidence: null, updated_at: '2026-12-09T08:00:00.000Z' },
      },
    }

    // v_chapters = 3, v_notes = 1, v_conf = 5/5 = 1, practiceRatio = 0 (v_max = 0)
    // Expected = round((0.35 * 1/3 + 0.25 * 1/3 + 0.40 * 0) * 100, 2) = 20.00
    expect(computeDemoStageReadiness(physicsBundle, modified, 'as')).toBe(20)
  })

  it('enforces route and stage eligibility (locks A2 on staged AS, sets full_level readiness null)', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const physicsBundle = bundles.find((b) => b.subject.id === 'demo-subj-9702')!
    const chemBundle = bundles.find((b) => b.subject.id === 'demo-subj-9701')!

    // Physics is staged at AS -> A2 readiness is null
    expect(computeDemoStageReadiness(physicsBundle, seed, 'a2')).toBeNull()

    // Chemistry is full_level -> dashboard `readiness` is null while `as_readiness` and `a2_readiness` are populated
    const dash = buildDemoDashboardData(seed)
    const chemRow = dash.subject_readiness.find((s) => s.subject_id === chemBundle.subject.id)!
    expect(chemRow.readiness).toBeNull()
    expect(chemRow.as_readiness).not.toBeNull()
    expect(chemRow.a2_readiness).not.toBeNull()
  })

  it('returns 0 when accessible chapter set is empty and null when route is unconfirmed', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const mathBundle = bundles[0]

    const emptyChaptersBundle = {
      ...mathBundle,
      routeContext: { ...mathBundle.routeContext, chapters: [] },
    }
    expect(computeDemoStageReadiness(emptyChaptersBundle, seed, 'as')).toBe(0)

    const unconfirmedBundle = {
      ...mathBundle,
      enrollment: { ...mathBundle.enrollment, study_route: 'unconfirmed' as const, current_stage: null },
    }
    expect(computeDemoStageReadiness(unconfirmedBundle, seed, 'as')).toBeNull()
  })

  it('handles selected vs unselected papers, legacy paper identity, and mapped vs unmapped practice items', () => {
    const seed = createDemoSeedState('2026-12-09')
    const bundles = buildDemoCatalogue('2026-12-09')
    const mathBundle = bundles.find((b) => b.subject.id === 'demo-subj-9709')!

    // Baseline: only notes/conf, 0 practice
    const baseState = {
      ...seed,
      papers: [],
      practiceSessions: [],
    }
    const baseScore = computeDemoStageReadiness(mathBundle, baseState, 'as')!

    // 1. Unselected / off-route paper (Paper 4 Mechanics is selected for A2, NOT AS; Paper 2 isn't selected)
    const offRoutePaperState = {
      ...baseState,
      papers: [
        {
          ...seed.papers[0],
          id: 'off-route-paper',
          stage: 'as' as const,
          subject_paper_id: null,
          paper_number: 22, // Paper 2 is NOT in mathBundle AS selections (P1, P5)
          score_raw: 75,
          score_max: 75,
          accuracy_pct: 100,
        },
      ],
    }
    expect(computeDemoStageReadiness(mathBundle, offRoutePaperState, 'as')).toBe(baseScore)

    // 2. Legacy paper identity (subject_paper_id: null, paper_number: 12 -> maps to Paper 1 which IS selected for AS)
    const legacySelectedPaperState = {
      ...baseState,
      papers: [
        {
          ...seed.papers[0],
          id: 'legacy-p1',
          stage: 'as' as const,
          subject_paper_id: null,
          paper_number: 12,
          score_raw: 75,
          score_max: 75,
          accuracy_pct: 100,
        },
      ],
    }
    expect(computeDemoStageReadiness(mathBundle, legacySelectedPaperState, 'as')).toBeGreaterThan(baseScore)

    // 3. Unmapped topical practice item (subject_paper_id: null) for accessible AS chapter counts,
    //    while item mapped to an inaccessible A2 chapter is excluded from AS readiness.
    const unmappedSession = withPracticeEligibility(
      {
        ...seed.practiceSessions[0],
        id: 'unmapped-as',
        subject_id: mathBundle.subject.id,
        stage: 'as',
        subject_paper_id: null,
        paper_number: null,
        items: [
          {
            ...seed.practiceSessions[0].items[0],
            id: 'item-eligible',
            session_id: 'unmapped-as',
            subject_paper_id: null,
            paper_number: null,
            marks_obtained: 20,
            marks_available: 20,
            chapter_ids: ['demo-ch-9709-1'], // AS chapter -> eligible
          },
          {
            ...seed.practiceSessions[0].items[0],
            id: 'item-inaccessible',
            session_id: 'unmapped-as',
            subject_paper_id: null,
            paper_number: null,
            marks_obtained: 0,
            marks_available: 100,
            chapter_ids: ['demo-ch-9709-5'], // A2 chapter -> ineligible for AS
          },
        ],
      },
      mathBundle.routeContext
    )

    const practiceState = {
      ...baseState,
      practiceSessions: [unmappedSession],
    }
    // Only the 20/20 eligible item contributes (100% practice ratio -> +40.00 points over baseScore)
    expect(computeDemoStageReadiness(mathBundle, practiceState, 'as')).toBe(
      Math.round((baseScore + 40) * 100) / 100
    )
  })
})

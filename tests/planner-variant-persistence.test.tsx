import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rawMark, weightedMark, weightingFactor } from '@/lib/planner'
import type { PaperPlanResult, PlannerResult, SubjectLevelPlanSummary } from '@/lib/planner'

const mockGetTargetGradePlan = vi.fn()

vi.mock('@/lib/actions/target-planner', () => ({
  getTargetGradePlan: (...args: unknown[]) => mockGetTargetGradePlan(...args),
}))

import TargetGradePlanner from '@/components/subjects/target-grade-planner'

function makePaperPlan(
  paperId: string,
  paperNumber: number,
  paperName: string,
  availableVariants: string[],
  targetVariantChoice: string | null = null
): PaperPlanResult {
  return {
    subjectPaperId: paperId,
    componentPaperNumber: paperNumber,
    componentName: paperName,
    stage: 'as',
    targetVariantChoice: targetVariantChoice ?? 'unknown',
    sourceKind: targetVariantChoice ? 'official_exact' : 'atlas_estimate_ceiling_average',
    rawMaximumMark: rawMark(75),
    benchmarkFloorMark: rawMark(59),
    requiredMark: rawMark(59),
    requiredMarkWithSafetyMargin: rawMark(59),
    isAllocationAvailable: true,
    officialWeightingFactor: weightingFactor(1),
    evidence: {
      attemptCount: 0,
      latestRawScore: null,
      latestRawMax: null,
      officialMax: rawMark(75),
      latestNormalizedScore: null,
      latestAttemptDate: null,
      latestHistoricalGrade: null,
      unweightedLifetimeAverage: null,
      recencyWeightedBaseline: null,
      variability: null,
      trend: 'stable',
      trendDelta: 0,
      hasSufficientSample: false,
      rollingPredictedScore: null,
    },
    latestGap: null,
    lifetimeAverageGap: null,
    baselineGap: null,
    includedVariants: availableVariants,
    availableVariants: availableVariants.map((code) => ({
      variantCode: code,
      label: `Variant ${code}`,
    })),
    hasApprovedAverage: true,
    isAStarEstimate: false,
  }
}

function makeSummary(
  subjectId: string,
  targetGrade: 'A*' | 'A' | 'B' | 'C' | 'D' | 'E' = 'A*',
  officialCombinedTarget = 102
): SubjectLevelPlanSummary {
  return {
    subjectId,
    subjectCode: '9709',
    subjectName: 'Mathematics',
    colorHex: '#3b82f6',
    studyRoute: 'staged',
    currentStage: 'as',
    targetGrade,
    officialCombinedTarget: weightedMark(officialCombinedTarget),
    combinedMaximumMark: weightedMark(125),
    estimatedCombinedMark: null,
    marksStillNeeded: null,
    latestComparableGrade: null,
    rollingPredictedGrade: null,
    isOptionResolved: true,
    resolvedOptionCode: 'AX',
    perPaperAllocationEligible: true,
    stagedBreakdown: null,
    safetyMargin: { type: 'none' },
    adjustedCombinedTarget: weightedMark(officialCombinedTarget),
    safetyMarginImpossible: false,
    provenance: {
      publicationId: 'pub-2026',
      examSeries: 'june',
      examYear: 2026,
      intendedSeries: 'june',
      intendedYear: 2026,
      isFallback: false,
      officialPdfUrl: 'https://www.cambridgeinternational.org/example.pdf',
      officialIndexUrl: 'https://www.cambridgeinternational.org/',
      officialPublishedOn: '2026-08-10',
      publishedAt: '2026-08-10',
    },
  }
}

function makeAvailableResult(
  subjectId: string,
  paperPlans: PaperPlanResult[],
  targetGrade: 'A*' | 'A' | 'B' | 'C' | 'D' | 'E' = 'A*',
  officialCombinedTarget = 102
): PlannerResult {
  return {
    status: 'available',
    summary: makeSummary(subjectId, targetGrade, officialCombinedTarget),
    paperPlans,
  }
}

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

describe('TargetGradePlanner variant persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(window, 'localStorage', {
      value: mockLocalStorage,
      configurable: true,
      writable: true,
    })
    store.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('restores persisted variants across remount/reload and recalculates the plan from restored variants', async () => {
    const initialP1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const initialP4 = makePaperPlan('p4', 4, 'Mechanics', ['41', '42', '43'], null)
    const initial = makeAvailableResult('subj-9709', [initialP1, initialP4])

    const resolved = makeAvailableResult('subj-9709', [
      makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11'),
      makePaperPlan('p4', 4, 'Mechanics', ['41', '42', '43'], null),
    ])

    mockGetTargetGradePlan.mockResolvedValue(resolved)

    const { unmount } = render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Variant 11' }))
    await waitFor(() => {
      expect(mockGetTargetGradePlan).toHaveBeenCalledWith(
        'subj-9709',
        expect.objectContaining({ selectedVariants: { p1: '11' } })
      )
    })

    unmount()
    mockGetTargetGradePlan.mockClear()

    // Remount simulates page reload with fresh un-selected initialResult
    mockGetTargetGradePlan.mockResolvedValue(resolved)
    render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )

    await waitFor(() => {
      expect(mockGetTargetGradePlan).toHaveBeenCalledWith(
        'subj-9709',
        expect.objectContaining({ selectedVariants: { p1: '11' } })
      )
    })
    expect(screen.getByRole('button', { name: 'Variant 11' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('preserves compatible variants across parent initialResult refreshes and A*–E target changes', async () => {
    const p1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const p4 = makePaperPlan('p4', 4, 'Mechanics', ['41', '42', '43'], null)
    const initial = makeAvailableResult('subj-9709', [p1, p4], 'A*', 102)

    mockGetTargetGradePlan.mockResolvedValue(
      makeAvailableResult(
        'subj-9709',
        [
          makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11'),
          makePaperPlan('p4', 4, 'Mechanics', ['41', '42', '43'], null),
        ],
        'A*',
        102
      )
    )

    const { rerender } = render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Variant 11' }))
    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(1))

    mockGetTargetGradePlan.mockClear()
    const gradeBInitial = makeAvailableResult('subj-9709', [p1, p4], 'B', 85)
    const gradeBResolved = makeAvailableResult(
      'subj-9709',
      [
        makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11'),
        makePaperPlan('p4', 4, 'Mechanics', ['41', '42', '43'], null),
      ],
      'B',
      85
    )
    mockGetTargetGradePlan.mockResolvedValue(gradeBResolved)

    rerender(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeBInitial}
      />
    )

    await waitFor(() => {
      expect(mockGetTargetGradePlan).toHaveBeenCalledWith(
        'subj-9709',
        expect.objectContaining({ selectedVariants: { p1: '11' } })
      )
    })
    expect(screen.getByRole('button', { name: 'Variant 11' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('85')).toBeTruthy()
  })

  it('isolates persisted variants by subjectId and accountScope', async () => {
    window.localStorage.setItem(
      'atlas_planner_variants_v1:acct-a:subj-9709',
      JSON.stringify({ version: 1, variants: { p1: '11' } })
    )

    const csP1 = makePaperPlan('p1', 1, 'Theory Fundamentals', ['11', '12', '13'], null)
    const csInitial = makeAvailableResult('subj-9618', [csP1], 'A', 99)

    // Different subjectId must not inherit subj-9709 variants
    const { rerender } = render(
      <TargetGradePlanner
        subjectId="subj-9618"
        subjectColor="#10b981"
        accountScope="acct-a"
        initialResult={csInitial}
      />
    )
    expect(mockGetTargetGradePlan).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Variant 11' }).getAttribute('aria-pressed')).toBe('false')

    // Different accountScope on same subjectId must not inherit acct-a variants
    const mathP1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const mathInitial = makeAvailableResult('subj-9709', [mathP1], 'A*', 102)
    rerender(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-b"
        initialResult={mathInitial}
      />
    )
    expect(mockGetTargetGradePlan).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Variant 11' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('prunes route-incompatible variants while retaining compatible ones', async () => {
    window.localStorage.setItem(
      'atlas_planner_variants_v1:acct-a:subj-9709',
      JSON.stringify({ version: 1, variants: { p1: '11', p4: '41' } })
    )

    // Route switched from P1+P4 to P1+P5: p4 is no longer present
    const p1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const p5 = makePaperPlan('p5', 5, 'Probability & Statistics 1', ['51', '52', '53'], null)
    const initial = makeAvailableResult('subj-9709', [p1, p5], 'A*', 98)

    mockGetTargetGradePlan.mockResolvedValue(
      makeAvailableResult(
        'subj-9709',
        [
          makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11'),
          p5,
        ],
        'A*',
        98
      )
    )

    render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )

    await waitFor(() => {
      expect(mockGetTargetGradePlan).toHaveBeenCalledWith(
        'subj-9709',
        expect.objectContaining({ selectedVariants: { p1: '11' } })
      )
    })
    const stored = JSON.parse(
      window.localStorage.getItem('atlas_planner_variants_v1:acct-a:subj-9709') ?? '{}'
    )
    expect(stored.variants).toEqual({ p1: '11' })
  })

  it('ignores malformed persisted JSON and handles unavailable storage safely', () => {
    window.localStorage.setItem('atlas_planner_variants_v1:acct-a:subj-9709', '{bad json')
    const p1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const initial = makeAvailableResult('subj-9709', [p1], 'A*', 102)

    render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )
    expect(mockGetTargetGradePlan).not.toHaveBeenCalled()
    expect(window.localStorage.getItem('atlas_planner_variants_v1:acct-a:subj-9709')).toBeNull()

    cleanup()
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )
    expect(screen.getByRole('heading', { name: /target-grade marks planner/i })).toBeTruthy()
  })

  it('discards stale restoration async responses when user selects a newer variant', async () => {
    window.localStorage.setItem(
      'atlas_planner_variants_v1:acct-a:subj-9709',
      JSON.stringify({ version: 1, variants: { p1: '11' } })
    )

    let resolveRestore!: (val: PlannerResult) => void
    let resolveUserClick!: (val: PlannerResult) => void

    mockGetTargetGradePlan
      .mockImplementationOnce(
        () => new Promise<PlannerResult>((resolve) => { resolveRestore = resolve })
      )
      .mockImplementationOnce(
        () => new Promise<PlannerResult>((resolve) => { resolveUserClick = resolve })
      )

    const initial = makeAvailableResult(
      'subj-9709',
      [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)],
      'A*',
      102
    )

    render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={initial}
      />
    )

    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(1))

    // User clicks Variant 12 before restoration finishes
    fireEvent.click(screen.getByRole('button', { name: 'Variant 12' }))
    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(2))

    // Resolve user's newer request first with target 105
    await act(async () => {
      resolveUserClick(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '12')],
          'A*',
          105
        )
      )
    })
    expect(screen.getByText('105')).toBeTruthy()

    // Now resolve the stale restoration request with 102 — must be ignored
    await act(async () => {
      resolveRestore(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11')],
          'A*',
          102
        )
      )
    })
    expect(screen.getByText('105')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Variant 12' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('prevents an old variant request from overwriting a parent refresh even when storage is active', async () => {
    let resolveStaleVariant!: (val: PlannerResult) => void
    const stalePromise = new Promise<PlannerResult>((resolve) => {
      resolveStaleVariant = resolve
    })
    mockGetTargetGradePlan.mockImplementation(() => stalePromise)

    const gradeA = makeAvailableResult(
      'subj-9709',
      [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)],
      'A',
      100
    )
    const gradeB = makeAvailableResult(
      'subj-9709',
      [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)],
      'B',
      85
    )

    const { rerender } = render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeA}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Variant 11' }))
    rerender(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeB}
      />
    )

    expect(screen.getByText('85')).toBeTruthy()

    // Even if the mock resolves with stale Grade A and 999, generation + grade guard rejects it
    await act(async () => {
      resolveStaleVariant(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11')],
          'A',
          999
        )
      )
    })

    expect(screen.getByText('85')).toBeTruthy()
    expect(screen.queryByText('999')).toBeNull()
  })

  it('discards an old persisted-variant restoration resolving after a second parent refresh and handles out-of-order refreshes', async () => {
    window.localStorage.setItem(
      'atlas_planner_variants_v1:acct-a:subj-9709',
      JSON.stringify({ version: 1, variants: { p1: '11' } })
    )

    let resolveFirstRestore!: (val: PlannerResult) => void
    let resolveSecondRestore!: (val: PlannerResult) => void

    mockGetTargetGradePlan
      .mockImplementationOnce(
        () => new Promise<PlannerResult>((resolve) => { resolveFirstRestore = resolve })
      )
      .mockImplementationOnce(
        () => new Promise<PlannerResult>((resolve) => { resolveSecondRestore = resolve })
      )

    const p1 = makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], null)
    const gradeA = makeAvailableResult('subj-9709', [p1], 'A', 100)
    const gradeB = makeAvailableResult('subj-9709', [p1], 'B', 85)
    const gradeC = makeAvailableResult('subj-9709', [p1], 'C', 70)

    const { rerender } = render(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeA}
      />
    )
    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(1))

    // Second refresh (Grade B) starts a second restoration
    rerender(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeB}
      />
    )
    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(2))

    // Third refresh (Grade C, no further call mocked or resolve second before first)
    // First resolve second restoration (Grade B, 88)
    await act(async () => {
      resolveSecondRestore(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11')],
          'B',
          88
        )
      )
    })
    expect(screen.getByText('88')).toBeTruthy()

    // Now resolve the first restoration out-of-order (Grade A, 102) — must be ignored
    await act(async () => {
      resolveFirstRestore(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11')],
          'A',
          102
        )
      )
    })
    expect(screen.getByText('88')).toBeTruthy()
    expect(screen.queryByText('102')).toBeNull()

    // Now trigger a third refresh to Grade C and verify out-of-order Grade B cannot overwrite Grade C
    let resolveThirdRestore!: (val: PlannerResult) => void
    mockGetTargetGradePlan.mockImplementationOnce(
      () => new Promise<PlannerResult>((resolve) => { resolveThirdRestore = resolve })
    )
    rerender(
      <TargetGradePlanner
        subjectId="subj-9709"
        subjectColor="#3b82f6"
        accountScope="acct-a"
        initialResult={gradeC}
      />
    )
    await waitFor(() => expect(mockGetTargetGradePlan).toHaveBeenCalledTimes(3))
    expect(screen.getByText('70')).toBeTruthy()

    await act(async () => {
      resolveThirdRestore(
        makeAvailableResult(
          'subj-9709',
          [makePaperPlan('p1', 1, 'Pure Mathematics 1', ['11', '12', '13'], '11')],
          'C',
          72
        )
      )
    })
    expect(screen.getByText('72')).toBeTruthy()
  })
})

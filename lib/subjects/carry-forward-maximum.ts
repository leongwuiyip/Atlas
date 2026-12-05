import type { EligibleCarryForwardSitting, PaperSession } from '@/types'

export interface OfficialMaximumResolution {
  matchingSitting: EligibleCarryForwardSitting | null
  isMaximumLocked: boolean
  publishedMaximum: number | null
}

const SERIES_SORT_ORDER: Record<PaperSession, number> = {
  oct_nov: 3,
  may_jun: 2,
  feb_mar: 1,
}

/**
 * Pick a deterministic default eligible carry-forward sitting
 * (newest eligible year, then Oct/Nov > May/Jun > Feb/Mar).
 */
export function pickDeterministicEligibleSitting(
  sittings: readonly EligibleCarryForwardSitting[]
): EligibleCarryForwardSitting | null {
  if (sittings.length === 0) return null
  return [...sittings].sort((a, b) => {
    if (b.examYear !== a.examYear) return b.examYear - a.examYear
    return (SERIES_SORT_ORDER[b.examSeries] ?? 0) - (SERIES_SORT_ORDER[a.examSeries] ?? 0)
  })[0]
}

/**
 * Find the published carry-forward sitting matching a given exam series and year.
 */
export function findMatchingCarryForwardSitting(
  sittings: readonly EligibleCarryForwardSitting[],
  examSeries: PaperSession,
  examYearInput: string | number
): EligibleCarryForwardSitting | null {
  const yearStr = String(examYearInput).trim()
  if (yearStr === '') return null
  const yr = Number(yearStr)
  if (!Number.isInteger(yr)) return null
  return (
    sittings.find((s) => s.examSeries === examSeries && s.examYear === yr) ?? null
  )
}

/**
 * Resolve whether the AS Score Maximum field must be locked to a published
 * carry-forward maximum for the selected sitting.
 */
export function resolveOfficialMaximumState(
  sittings: readonly EligibleCarryForwardSitting[],
  examSeries: PaperSession,
  examYearInput: string | number,
  carryForward: boolean
): OfficialMaximumResolution {
  const matchingSitting = findMatchingCarryForwardSitting(
    sittings,
    examSeries,
    examYearInput
  )
  const isMaximumLocked = carryForward && matchingSitting !== null
  return {
    matchingSitting,
    isMaximumLocked,
    publishedMaximum: matchingSitting?.maximumMark ?? null,
  }
}

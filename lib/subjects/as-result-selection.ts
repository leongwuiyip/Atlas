import type { PaperSession, SubjectStageResult } from '@/types'

const SERIES_ORDER: Record<PaperSession, number> = {
  oct_nov: 3,
  may_jun: 2,
  feb_mar: 1,
}

function compareStageResults(a: SubjectStageResult, b: SubjectStageResult): number {
  if (a.carry_forward !== b.carry_forward) {
    return a.carry_forward ? -1 : 1
  }
  if (a.exam_year !== b.exam_year) {
    return b.exam_year - a.exam_year
  }
  const seriesDiff = (SERIES_ORDER[b.exam_series] ?? 0) - (SERIES_ORDER[a.exam_series] ?? 0)
  if (seriesDiff !== 0) {
    return seriesDiff
  }
  const updatedDiff = b.updated_at.localeCompare(a.updated_at)
  if (updatedDiff !== 0) {
    return updatedDiff
  }
  const createdDiff = b.created_at.localeCompare(a.created_at)
  if (createdDiff !== 0) {
    return createdDiff
  }
  return a.id.localeCompare(b.id)
}

export interface AsStageResultSelection {
  /** All actual AS sittings sorted deterministically (carry-forward first, then newest sitting). */
  readonly actualResults: readonly SubjectStageResult[]
  /** All non-actual AS estimate sittings sorted deterministically. */
  readonly estimateResults: readonly SubjectStageResult[]
  /** The primary AS result to display when no explicit sitting is selected. */
  readonly primaryResult: SubjectStageResult | null
}

/**
 * Deterministically selects AS stage results without relying on arbitrary array order.
 * Preserves all distinct historical actual sittings.
 */
export function selectAsStageResults(
  stageResults: readonly SubjectStageResult[],
  selectedResultId?: string | null
): AsStageResultSelection {
  const asOnly = stageResults.filter((r) => r.stage === 'as')
  const actualResults = asOnly.filter((r) => r.result_type === 'actual').sort(compareStageResults)
  const estimateResults = asOnly.filter((r) => r.result_type !== 'actual').sort(compareStageResults)

  const explicitlySelected = selectedResultId
    ? actualResults.find((r) => r.id === selectedResultId) ?? null
    : null

  const primaryResult = explicitlySelected ?? actualResults[0] ?? estimateResults[0] ?? null

  return {
    actualResults,
    estimateResults,
    primaryResult,
  }
}

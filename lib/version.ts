export interface ReleaseInfo {
  version: string
  title: string
  releaseDate: string
  changes: string[]
}

/**
 * Authoritative user-facing application release metadata.
 * releaseDate records the intended merge/release date, while deployment
 * and smoke-verification evidence are tracked separately.
 */
export const CURRENT_RELEASE: ReleaseInfo = {
  version: '1.5.0',
  title: 'Target-Grade Marks Planner',
  releaseDate: '2026-12-05',
  changes: [
    'Paper-by-paper target marks derived from verified official Cambridge threshold and weighting evidence.',
    'Exact-variant targets for known papers, alongside clearly disclosed Atlas variant estimates.',
    'Full-paper performance comparisons, recency-weighted planning, safety margins, and staged A* contribution handling.',
    'Fail-closed reliability: unavailable routes, unweighted combinations, or missing threshold data fail safe without guessing.',
    'Predicted grades isolate verified full-paper attempts and strictly exclude standalone question practice.',
    'Manual A2 Preview actual-AS result recording, editing, and explicit preview exit workflow.',
    'Fixed official Score Maximum for matched carry-forward sittings.',
    'Combined-mark and rolling-grade estimates derived from user-recorded carried AS results.',
    'Full-paper logger support for variants 1–9, including Zone 5 component codes 35 and 65.',
  ],
}

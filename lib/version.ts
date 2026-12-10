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
  version: '1.3.6',
  title: 'Richer Guest Demo Workflows',
  releaseDate: '2026-12-10',
  changes: [
    'Demo subjects now let visitors change target grades (separate from the still-planned Target-Grade Marks Planner).',
    'Question-practice logging in demo mode now supports multi-question sessions and editing existing sessions.',
    'Full past papers in the demo now include an editable question-level chapter breakdown.',
  ],
}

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
  version: '1.3.5',
  title: 'Recruiter Guest Demo',
  releaseDate: '2026-12-09',
  changes: [
    'Visitors can now explore Atlas without signing in via a clearly labelled sample-student demo.',
    'All demo missions, chapter updates, and practice logs stay isolated in browser session storage and never touch real accounts.',
    'Includes a dismissible three-step tour, project overview, and one-click demo reset.',
  ],
}

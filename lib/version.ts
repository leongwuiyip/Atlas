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
  version: '1.3.7',
  title: 'Study Routes, Subject Setup & Paper Editing in Demo',
  releaseDate: '2026-12-10',
  changes: [
    'Demo subjects now support switching study routes (AS Only, Staged, Full Level), unlocking A2, and selecting valid paper combinations using the shared setup controls.',
    'Visitors can add supported sample subjects, archive or restore subjects while preserving history, and set, change, or clear sample exam dates.',
    'Logged demo full papers can now be reopened and edited with question numbers, chapter mappings, and validation, while keeping the Target-Grade Marks Planner planned.',
  ],
}

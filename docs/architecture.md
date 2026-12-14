# Architecture Overview

## System Overview
Atlas is an early private-pilot application designed as a revision operating system for Cambridge International AS & A Level students. It combines syllabus progress, paper performance, route-aware readiness, and daily study missions in one dashboard.

## Tech Stack
- **Framework**: Next.js 16 App Router
- **Language**: TypeScript
- **Styling**: Tailwind CSS import, project CSS tokens, and Framer Motion
- **UI Components**: Lucide icons and Recharts
- **State Management**: React component state, Server Components, and Server Actions
- **Validation**: Zod at application boundaries and PostgreSQL constraints at the database boundary
- **Backend as a Service (BaaS)**: Supabase
- **Database**: PostgreSQL (managed by Supabase)
- **Deployment**: Vercel

## Interface Direction

Atlas uses a restrained, academic visual system: neutral dark surfaces (`#121417`, `#181b20`, `#1f2329`), one muted slate-blue action accent (`#7f9fbe` / `#9bb5ce`), solid fills, and Lucide icons. Subject colours are reserved for subject identity dots and data visualisation. Cards are used for independently actionable or grouped content, not as a nested wrapper for every text block. Decorative gradients, glow effects, emoji icons, multicoloured navigation, and unlabeled status dots are excluded from the current interface.

## Accessible Overlay & Dialog Primitive Architecture (v1.2.0)

Atlas provides a lightweight, dependency-free `Dialog` component (`components/ui/dialog.tsx`) to unify modal and overlay behaviors across the application:
- **Accessible Name & Description**: Enforces `role="dialog"` and `aria-modal="true"`, wired to `titleId` (`aria-labelledby`) and optional `descriptionId` (`aria-describedby`).
- **Focus Management & Trap**: Automatically focuses `initialFocusRef` (or the dialog container) upon opening, and traps keyboard focus within the modal via circular Tab / Shift+Tab cycling across all tabbable elements.
- **Escape & Backdrop Handling**: Closes immediately on `Escape` keypress or clicking the backdrop surface.
- **Focus Restoration**: Caches `document.activeElement` when opened and automatically restores focus to the trigger button when closed.
- **Scroll Locking**: Disables background document scroll via `document.body.style.overflow = 'hidden'` while the dialog is open and restores original overflow styles on unmount.
- **Touch Target & Viewport Compliance**: Minimum 44×44px touch targets on close and action buttons, with responsive `max-height: min(90vh, calc(100dvh - 32px))` and internal scroll containment to prevent viewport overflow on 320px screens.

## Subject Controls & Guide Architecture (v1.2.0)

Atlas implements a two-step Subject controls guide (`components/subjects/subject-controls-guide.tsx`) and canonical shared mappings:
- **Canonical Mappings (`lib/subject-controls.ts`)**: Defines single source of truth for notes status cycle (`none → in_progress → complete`), status labels ("Not started", "In progress", "Complete"), and 1–5 confidence rating descriptions.
- **Versioned State Persistence (`lib/subject-guide-state.ts`)**: Manages dismissal tracking under key `atlas_subject_controls_guide_v1`. Wraps `localStorage` access safely in `try/catch` and maintains an in-memory session cache so private browsing restrictions or quota errors do not cause runtime errors or repeated interruptions.
- **Launcher Island (`components/subjects/subject-guide-launcher.tsx`)**: Minimal client launcher embedded beside the Chapters section header. Automatically opens on first unseen visit, and provides a permanently visible text-labeled "Guide" button for manual reopening at any time.
- **Lazy Dialog Bundle**: Dynamically imports the guide modal (`LazySubjectControlsGuide`) to ensure zero impact on the initial subject page bundle.

## Data Flow
The current data flow is:
Server or Client Component → Next.js Server Action or authenticated Supabase client → PostgreSQL with Row Level Security and guarded RPCs. Mutations revalidate affected routes; the current application does not depend on React Query caching.

## Timezone Handling

The app detects the browser's IANA timezone during onboarding and when a signed-in user opens the app. PostgreSQL uses that saved timezone to decide the user's current calendar date. Daily missions, streaks, daily achievements, exam countdowns, and automatic exam archiving therefore change at the user's midnight rather than the database server's midnight. Invalid or missing values fall back to UTC.

## Authentication Flow & Proxy Route Guarding (Phase 2.10 — Deployed)

Atlas uses Supabase Auth with Google OAuth. Email/password UI and Google Docs synchronisation are not part of the current MVP flow.

- **Proxy (`proxy.ts`)**:
  - Validates request identity using `supabase.auth.getClaims()` and explicit JWT claims validation (`claims.sub`).
  - Removes the per-request PostgREST lookup of `profiles.onboarding_completed` from proxy routing. Depending on token, key-cache, and refresh conditions, `getClaims()` may still use Supabase Auth infrastructure.
  - Automatically preserves and pipes modified Supabase cookies across all internal rewrites and redirects.
  - Excludes static assets and `/api/auth/callback` from route gating.
- **Server-side Onboarding Guard (`app/(auth)/onboarding/layout.tsx`)**:
  - Enforces onboarding status on the server: redirects unauthenticated users to `/login?next=/onboarding` and already-onboarded users directly to `/dashboard`.
  - Preserves `app/(auth)/onboarding/page.tsx` as a pure Client Component.

## Dashboard Architecture & State Reconciliation (Phase 2.10 — Deployed)

Atlas employs a single-source-of-truth client-side state model on the dashboard (`components/dashboard/dashboard-view.tsx`):

- **Immediate Feedback & State Reconciliation**:
  - `MissionCard` manages immediate optimistic interaction feedback while calling Server Actions.
  - Upon RPC completion (`complete_mission`, `undo_mission_completion`, `replace_mission`), `DashboardView` atomically updates missions, user XP, level, level title, and current streak simultaneously.
  - On mission undo, if other completed missions remain today, `active_today` remains `true` and `last_date` remains today; if no other completed missions remain, `active_today` reverts to `false` and `last_date` reverts to yesterday (for `streak > 0`) or `null` (for `streak = 0`).
  - Longest streak history is strictly preserved against decrease during undo operations.
  - Temporary limitation: Non-mission activity on the same calendar day (e.g. a past paper attempt logged prior to mission undo) is reconciled asynchronously via the subsequent background `router.refresh()` without requiring an unreviewed database migration.
  - In the event of an RPC error, `MissionCard` and `DashboardView` display inline and toast errors and immediately roll back local visual state, preventing UI/database desynchronization.
  - `router.refresh()` executes non-blockingly in the background for eventual consistency.
- **XP Progression & Levelling (`lib/xp.ts`)**:
  - TypeScript `computeLevel()` mirrors PostgreSQL `compute_level(p_total_xp)` piecewise across all 15 level thresholds (100 to 25,000 XP).
  - Level 15 title `Mythic` matches PostgreSQL `compute_level_title`.
  - `completeMission` derives level-up status purely in TypeScript using atomic `total_xp_awarded` and `new_total_xp`, removing the redundant post-completion profile query.

## Performance & Real-User Monitoring
- Next.js Turbopack compiler.
- Core Web Vitals telemetry captured via `@vercel/speed-insights` in `app/layout.tsx`.
- Heavy visual elements (e.g. Recharts in Past Papers) loaded lazily with loading skeletons.
- Navigation links in Past Papers filters use Next.js `Link` elements with automatic prefetching and `aria-current="page"`.

## Past Papers Optimistic State & Responsive Island (Phase 2.11 — Deployed)
Atlas uses a focused client state island on Past Papers (`components/papers/paper-stage-provider.tsx`) with pure state reduction (`lib/papers-state.ts`):
- **Immediate Visual Feedback & In-Flight Guard**: Clicking "Tag AS" or "Tag A2" is protected by a synchronous `inFlightRef` guard that prevents double-clicks, conflicting stage clicks, and concurrent actions. The row enters a pending "Saving AS…" state and updates the matching `PaperCard` badge synchronously in the Attempts list.
- **Hardened Server Action Validation**: `assignPaperStage` runtime-validates input with Zod (`UUID` and `'as' | 'a2'`), executes Supabase update with row-count verification (`.select('id')`), and rejects missing/unauthorized papers.
- **Card Interactive Locking**: While a paper stage is saving, navigation, editing, and deletion on that paper card are locked. The edit modal receives `effectiveStage ?? 'as'`.
- **Server Confirmation & Error Rollback**: Server Actions execute asynchronously with strict `getUser()` and user ownership validation. On failure, state automatically rolls back and displays an accessible error notice. On success, the untagged row smoothly clears and the Server Action revalidates server caches in a single round trip.
- **Minimal Client Boundary**: Keeps page shell, statistics, and charts server-rendered; only attempts list and tagger prompt subscribe to client state.
- **Global Untagged Query Integrity**: On filtered subject views, retains global untagged query to ensure untagged papers across all subjects remain visible.

## Responsive Layout System (Phase 2.11, v1.1.0 & v1.2.0)
- **Responsive Navigation Header**: Uses explicit CSS Grid areas:
  - Desktop: `logo nav user` (logo → navigation → user controls)
  - Mobile (<640px): `logo user` on row 1, full-width `nav nav` on row 2
- **Container-Responsive Daily Missions**:
  - Each mission card is an inline-size query container, so its layout follows the card's actual dashboard-column width rather than the browser viewport alone.
  - Card width `≤640px`: flexible 2-tier layout (Row 1: complete button/status indicator, icon, wrapped title & description; Row 2: estimated time, action button, XP badge).
  - Card width `>640px`: compact single-row layout (`completion control + icon + text + actions + badge`). This keeps cards fluid while resizing desktop and split-screen windows as well as on tablets and phones.
- **Mobile Touch Targets**: All interactive elements (navigation links, sign out, filter tabs, tagging buttons, paper action icons, inputs, status toggles, mission actions, route selection buttons) enforce ≥44×44px touch targets on mobile and tablet (≤768px).
- **Zero Horizontal Overflow**: Responsive layout system (`.dashboard-main-grid`, `.subjects-grid`, `.past-papers-2col`, `.paper-card-responsive`, `.chapter-row-responsive`, `.mission-card-inner`) verified at 320px, 375px, 390px, 768px, and desktop widths.

## Release Versioning & Update Notification Architecture
- **Authoritative Semantic Versioning (`lib/version.ts`)**:
  - `CURRENT_RELEASE` maintains product version, title, release date, and change highlights, synchronized with `package.json` and verified by `tests/version-sync.test.ts` (currently `1.3.7`, `2026-12-14`).
- **Latest-Only "What's New" Dialog (`components/whats-new-modal.tsx`)**:
  - Built on the shared `Dialog` component primitive.
  - Tracks the last seen release version using `localStorage` key `atlas_last_seen_release_version` in authenticated views, and also supports controlled opening from `DemoShell`'s **What's new** button in `/demo`.
  - Automatically displays when an upgraded release version is detected, coordinated with the Subject controls guide to prevent simultaneous auto-opening.

## Mission Engine
A core component of Atlas is the Mission Engine. It generates up to 3 daily missions per user by calculating a weighted score across multiple dimensions:
- Notes Gap (25%)
- Confidence Gap (30%)
- Accuracy Gap (30%)
- Recency Penalty (15%)

## Readiness Score
The Readiness Score evaluates a student's preparedness based strictly on database calculations:
`Readiness Score = (Notes Completion % * 35%) + (Paper Accuracy % * 40%) + (Confidence Level % * 25%)`

### Exact Formula Rules:
1. **Notes Completion %**:
   - `complete`: 100% (1.0).
   - `in_progress`: 0% (0.0).
   - `none` or untouched: 0% (0.0).
   - Denominator = total accessible syllabus chapters for that stage/route.
2. **Confidence Level %**:
   - `SUM(COALESCE(confidence_level, 0) / 5.0) / total_accessible_chapters * 100`.
   - Untouched chapters contribute 0 to the numerator and are included in the denominator.
3. **Paper Accuracy %**:
   - Average percentage scored across attempted past papers classified into the evaluated stage (`stage = p_stage`).
   - Untagged papers (`stage IS NULL`) are excluded from stage readiness.
   - If no papers have been attempted for the stage, Paper Accuracy evaluates to 0.

### Study Routes & Stage Display
Study route is configured per enrolled subject:
- **AS only**: AS chapters and past papers only. A2 content is hidden. Dashboard shows AS readiness.
- **Staged A Level**:
  - AS Stage (`current_stage = 'as'`): AS chapters and papers only. Dashboard shows AS readiness.
  - A2 Stage (`current_stage = 'a2'`): A2 chapters and papers unlocked. Dashboard displays AS and A2 readiness separately (never averaged).
- **Full A Level (Linear)**:
  - Both AS and A2 chapters and papers are unlocked immediately. Dashboard displays AS and A2 readiness separately. Legacy readiness field is NULL.
- **Unconfirmed**:
  - Route setup banner prompts user; stage-sensitive features remain inactive.

### Mission Engine & Undo Flow
- **Daily Missions**:
  - Generated daily based on accessible chapters only.
  - Excludes unconfirmed subjects and locked A2 content.
  - Skipped missions do not consume active daily budget, permitting replenishment.
- **Mission Completion**:
  - Atomic RPC (`complete_mission`) validates the user's local calendar day, increments `completion_attempt`, awards mission XP, updates streak, checks achievements, and awards all-missions-completed bonus.
  - Associates all generated XP events and achievement unlocks with the mission ID and attempt index.
  - Returns a detailed breakdown: `mission_xp`, `daily_bonus_xp`, `achievement_xp`, `total_xp_awarded`, and `new_total_xp`.
- **Mission Undo**:
  - Atomic RPC (`undo_mission_completion`) allows undoing completion within 10 minutes on the same local calendar day.
  - Reverses mission XP with a `mission_undo` negative ledger event.
  - Reverses all-missions-complete bonus linked to that attempt.
  - Reverses attempt-linked achievements unlocked during that completion and deletes their `user_achievements` row so the badges can be re-earned.
  - Supports multiple `complete → undo → complete → undo` cycles cleanly.
  - Preserves the ledger invariant: `profiles.total_xp = SUM(xp_events.xp_amount)`.
  - Recalculates the current streak from remaining activity after undo; review timestamps remain unchanged in the MVP.

## Five-Subject MVP Syllabus Architecture (Migration 024)
> **Status**: Migrations 024–026 and their matching application changes were released on 2026-08-27. Hosted migration history is synchronized through 026, and the catalogue, data-preservation, dashboard-countdown, and subject-management boundaries were verified.

1. **Gated Subject Availability**:
   - Exactly 5 subjects are available for new onboarding and selection:
     - Mathematics (9709)
     - Further Mathematics (9231)
     - Physics (9702)
     - Chemistry (9701)
     - Computer Science (9618)
   - Pre-existing enrollments in unsupported subjects remain preserved in the database (grandfathered).
2. **Normalized Paper Components & Assessment Links**:
   - `subject_papers` catalogues official components.
   - `subject_valid_routes` defines valid combinations for each subject (e.g. Pure 1 + Mechanics for AS Mathematics; Staged sequences; Linear routes).
   - `chapter_papers` maps chapters directly to their assessing paper components.
   - For science practical papers (Papers 3 & 5), zero direct chapter links are registered (reflecting cross-cutting experimental skills).
3. **Active Syllabus Filtering**:
   - Deprecated non-syllabus chapters (e.g., Vectors in Pure 1, Electromagnetic Induction in Physics) are marked `is_active = FALSE` and filtered out of progress tracking and mission generation.

## Dashboard Statistics Boundary (Migration 025)

- `get_user_dashboard_stats` remains the single server-side dashboard aggregate.
- Subject countdowns are calculated from `exam_date` and the user's local date inside PostgreSQL.
- The dashboard's effective current streak is zero when the last recorded activity predates yesterday; the longest streak remains historical and unchanged.
- The client treats missing or non-numeric countdowns as absent rather than rendering invalid text.

## Subject Enrollment Management Boundary (Migration 026)

- New enrollment adds are restricted to global subjects with `is_available = TRUE` and a maximum of five active subjects.
- Removal archives `user_subjects` instead of deleting it. Chapter progress, route selections, past papers, completed missions, XP events, and profile XP remain intact.
- Archiving skips pending missions tied to the removed subject and immediately removes its chapter access.
- The final active subject cannot be archived. Re-adding a supported archived subject restores the same enrollment ID and any existing configuration.
- The Subjects page requires a second explicit confirmation step before removal and explains the preservation behavior.

## Request and Client-Loading Performance

- Server Components share request-scoped authenticated user and profile reads, avoiding repeated token validation and profile queries within the same render.
- The Subjects page reads readiness from the existing dashboard aggregate rather than issuing separate readiness calls for every enrolled subject.
- Dynamic Past Papers charts, paper-entry forms, and subject controls guide dialogs are split from the initial client bundle and loaded when rendered or opened.
- The shared app route provides an immediate loading skeleton during server-rendered navigation.
- Typography uses a system-font stack so page rendering and production builds do not depend on third-party font requests.

## Data Refresh

The current application uses Server Action revalidation and router refreshes after mutations. Supabase Realtime subscriptions are not currently implemented.

## Milestone 4: Practice Logging, Stats & Session Caching Architecture (v1.3.0 Prepared)

### 1. Data Model & Atomic RPC Write Contracts
- **Practice Schema Isolation**: Standalone question practice is modeled as `practice_sessions` (parent session metadata, date, duration, stage, optional session-level provenance), `practice_session_items` (1–200 scored questions, marks obtained/available, optional question-level provenance), and `practice_session_chapters` (normalized chapter mappings). Full-paper identities in `past_papers` remain completely unchanged.
- **Strict Least-Privilege Grants**: Migration 031 enables RLS on all practice tables and grants `authenticated` clients table-level `SELECT` ONLY (`auth.uid() = user_id`). Direct table writes (`INSERT, UPDATE, DELETE`) are denied to `authenticated`. `service_role` has `GRANT ALL` on practice tables.
- **Atomic Mutation RPCs**: `log_practice_session_atomic`, `update_practice_session_atomic`, and `delete_practice_session` perform parent, item, and chapter writes within a single PostgreSQL transaction. Granted `EXECUTE` to `authenticated` and `service_role`.
- **Private Helper Lockdown**: Internal helpers (`m4_stage_open`, `m4_chapter_eligible`, `m4_resolve_provenance`, `resolve_practice_payload`, `m4_write_items`, `m4_logging_stage_open`, `m4_logging_chapter_eligible`) have all execution privileges revoked (`REVOKE ALL FROM PUBLIC, anon, authenticated, service_role`).
- **Validation Guardrails (Migration 032 & 033)**: Direct RPC writes require 1–200 valid chapter UUIDs per item (`resolve_practice_payload`). Helper `m4_logging_stage_open` allows confirmed AS learners to log A2 practice history while isolating AS readiness calculations.

### 2. Workspaces & Navigation Structure
- **Decoupled Workspaces**: Navigation separates `/dashboard`, `/subjects`, `/stats`, and `/logs`. The legacy `/past-papers` route performs a server-side redirect (`RedirectType.replace`, HTTP 307) to `/logs`, preserving all query parameters.
- **Logs Workspace (`/logs`)**: Manages full-paper and question-practice attempt streams, separate creation/edit modal workflows, and URL-driven pagination (`?page=N`) with page-scoped evidence disclosure.
- **Stats Workspace (`/stats`)**: Displays analytical charts, score trends across practice modes, chapter accuracy breakdowns, and dual study indicators.

### 3. Dual Study Indicators & Readiness Function Replacement
- **Predicted Exam Mark**: Calculated strictly per subject/stage as the mark-weighted average of practice performance (`total_marks_obtained / total_marks_available`). Labeled explicitly as a non-official estimate and accompanied by sample size and total marks.
- **Readiness Replacement**: Migrations 031 and 032 replace `compute_readiness_score(UUID, UUID, TEXT)` and `compute_readiness_score(UUID, UUID)` (consumed by Dashboard and Subjects) to compute mark-weighted combined assessment accuracy: `(full_paper_raw + question_raw) / (full_paper_max + question_max)`, while preserving the 35% notes / 40% practice / 25% confidence weights. Locked A2 readiness is isolated as null until the stage is unlocked.

### 4. Authenticated Stats Endpoint (`GET /api/stats`)
- **Route Handler (`app/api/stats/route.ts`)**: Serves statistics data without loading modal catalogues or pagination data.
- **Server Verification**: Calls `getAuthenticatedContext()`. Returns 401 Unauthorized for unauthenticated requests.
- **Cache-Control**: `Cache-Control: private, no-store, max-age=0` ensures private student performance metrics are never stored in shared intermediate, edge, or proxy caches.
- **Section Querying**: Supports querying specific sections (`section=overview`, `section=chapters`, `section=indicators`, or `section=all`) to enable streaming or targeted re-fetching.

### 5. Client Session Caching & Race Mitigation
- **Bounded In-Memory Cache (`lib/session-cache.ts` & `lib/stats-client.ts`)**: Caches fetched statistics, indicators, and logs in an in-memory `Map` structure with FIFO eviction at `MAX_CACHE_ENTRIES = 20` and a 5-minute TTL (`CACHE_TTL_MS = 300_000`). Does not use `sessionStorage`.
- **Actual Cache Keys**: Keys are strictly `subjectId ?? 'all'` for stats and `${subjectId ?? 'all'}:${page}` for logs (no stage exists in cache keys).
- **Account Isolation**: Tracks active `userId` via `setSessionUserId`. A change in authenticated user immediately wipes all in-memory caches. Cache writes and reads verify that `ownerUserId` matches `currentSessionUserId`.
- **Monotonic Request Sequencing**: Uses monotonically incrementing request counters and abort controllers. Stale responses from superseding tab switches are discarded.
- **Mutation Invalidation**: All practice mutations (create, update, delete) trigger cache eviction for affected subjects and aggregate stats, ensuring immediate consistency across subsequent views.

## Recruiter Demo: Shared Presentation & Browser-Local Adapters (v1.3.5–v1.3.7)

### 1. Demo Route Tree
The public `/demo` route tree mirrors the signed-in student workspaces without requiring authentication:
- `/demo` (`app/demo/page.tsx`) — Dashboard
- `/demo/subjects` (`app/demo/subjects/page.tsx`) — Subjects list & subject management
- `/demo/subjects/[subjectId]` (`app/demo/subjects/[subjectId]/page.tsx`) — Subject detail, study routes, paper combinations, A2 unlock, exam date, target grade, and chapters
- `/demo/logs` (`app/demo/logs/page.tsx`) — Full-paper and question-practice logs, stage tagging, and edit/breakdown dialogs
- `/demo/past-papers` (`app/demo/past-papers/page.tsx`) — Redirects (`307`) to `/demo/logs`, matching `/past-papers` → `/logs`
- `/demo/past-papers/[paperId]` (`app/demo/past-papers/[paperId]/page.tsx`) — Full-paper detail view
- `/demo/stats` (`app/demo/stats/page.tsx`) — Accuracy trends, current-route chapter accuracy, and study indicators with `?subject=` URL history synchronization

### 2. Shared Presentation Components
To keep authenticated and recruiter-demo layouts aligned from a single UI implementation, the `/demo` routes reuse the authenticated application's principal presentation components:
- **Navigation (`components/nav-link.tsx`)**: `NavLink` maps `/demo`, `/demo/subjects`, `/demo/stats`, and `/demo/logs` alongside `/dashboard`, `/subjects`, `/stats`, and `/logs`, treats `/demo` and `/dashboard` as exact root matches, and sets `aria-current="page"`.
- **Dashboard (`components/dashboard/dashboard-view.tsx`, `mission-list.tsx`, `mission-card.tsx`, `subject-readiness-list.tsx`)**: `DemoDashboardView` renders `DashboardView` with `demoMode`, `subjectsHrefPrefix="/demo/subjects"`, `readinessDisclosure`, and browser-local mission complete/undo/replace callbacks.
- **Subjects List (`components/subjects/subjects-view.tsx`, `subject-card.tsx`, `subject-manager.tsx`)**: `SubjectsPage` and `DemoSubjectsView` both render `SubjectsView`, with `hrefPrefix="/demo/subjects"`, `onAddDemo`, `onArchiveDemo`, and `onRestoreDemo` supplied in demo mode.
- **Subject Detail (`components/subjects/subject-detail-view.tsx`, `target-grade-picker.tsx`, `exam-date-picker.tsx`, `stage-readiness-panel.tsx`, `route-setup-sheet.tsx`, `paper-selection-panel.tsx`, `a2-transition-modal.tsx`, `chapter-groups.tsx`, `chapter-row.tsx`)**: `SubjectDetailPage` and `DemoSubjectDetailView` both render `SubjectDetailView`, routing target-grade, exam-date, route/paper, A2-unlock, and chapter notes/confidence changes through demo callbacks.
- **Logs & Paper Detail (`components/papers/logs-workspace.tsx`, `log-paper-modal.tsx`, `log-questions-modal.tsx`, `paper-card.tsx`, `paper-stage-tagger.tsx`, `paper-detail-view.tsx`)**: `DemoLogsView` renders `LogsWorkspace`, `LogPaperModal`, `LogQuestionsModal`, `PaperCard`, and `PaperStageTagger` in `demoMode`; `DemoPaperDetailView` renders the shared `PaperDetailView` for `/demo/past-papers/[paperId]`.
- **Stats (`components/papers/stats-workspace.tsx`, `practice-workspace.tsx`, `chapter-accuracy-chart.tsx`, `study-indicators.tsx`)**: `DemoStatsView` renders `StatsWorkspace` in `demoMode` with browser-local `initialOverview`, `initialChapterAccuracy`, and `initialStudyIndicators`.
- **Release Notice (`components/whats-new-modal.tsx`)**: `DemoShell` exposes **What's new** using controlled `WhatsNewModal` state.

### 3. Generated Complete MVP Syllabus Catalogue
- `lib/demo/catalogue.generated.ts` is generated by `scripts/generate-demo-catalogue.mjs` strictly from two explicitly supported source migrations—`supabase/migrations/20260704000011_seed_subjects.sql` and `supabase/migrations/20260826000024_mvp_syllabus_content.sql`—using the generator's encoded transformations.
- Coverage: all 5 supported MVP subjects (`9709` Mathematics: 38 chapters, `9231` Further Mathematics: 24, `9702` Physics: 25, `9701` Chemistry: 37, `9618` Computer Science: 20 — **144 chapters total**), all **24 papers**, all **22 valid route combinations**, `chapter_papers` mappings, and practical-paper rules.
- Maintenance & commands: `node scripts/generate-demo-catalogue.mjs` regenerates the module from those two supported sources, and `node scripts/generate-demo-catalogue.mjs --check` checks for drift between `lib/demo/catalogue.generated.ts` and that generator—not automatic coverage of later migrations. When a future migration changes syllabus content, papers, routes, or mappings, maintainers must review and update `scripts/generate-demo-catalogue.mjs` and independent expectations/tests before regenerating and validating.

### 4. Browser-Local Mission Engine, XP Accounting, Streaks & Achievements
- `lib/demo/missions.ts`, `lib/demo/achievements.ts`, and `lib/demo/reducer.ts` mirror the implemented signed-in rules in browser-local TypeScript:
  - **Mission generation & scoring**: 5 candidate types (`complete_notes`, `revisit_weak_topic`, `review_chapter`, `confidence_check`, `attempt_paper`) scored using subject `priority`, `last_reviewed_at`, and `revision_count`, respecting active-subject bounds, route/stage chapter accessibility, and per-subject diversity caps. Archiving a subject skips its pending missions (`subject_archived`) so they do not reappear upon restore.
  - **XP-event ledger & streaks**: Tracks `xpEvents` and `unlockedAchievements`, awarding `+25` all-missions bonus, `+150/+500/+2000` streak milestones, `+75` full-paper logging, `+50/+10` notes updates, and `+5` confidence updates (standalone question practice awards `0` XP, matching the signed-in rule). Streak updates and recalculations mirror `update_streak` / `recalculate_streak` using the browser-synced IANA timezone.
  - **Achievements & undo**: Includes all 20 achievement definitions from `20260704000012_seed_achievements.sql` (excluding Google Docs triggers `docs_connected` and `linked_notes`, which remain unimplemented). Attempt-scoped 10-minute undo reverses mission XP, daily bonuses, and attempt-linked achievements and recalculates the streak while preserving `last_reviewed_at`.
- **SQL-Backed vs. Directly Executed Verification**: Demo readiness, mission scoring, XP, streaks, and achievements are modeled from the authoritative SQL migrations and verified via unit/integration tests and local browser harnesses, but direct PostgreSQL equivalence was not executed for demo reducers.

### 5. State Schema, Validation, Limits & Isolation Boundaries
- **Storage & Schema (`lib/demo/storage.ts`, `lib/demo/types.ts`, `lib/demo/provider.tsx`)**:
  - Persists under `sessionStorage` key `atlas_demo_state_v1` at `DEMO_SCHEMA_VERSION = 6`.
  - Enforces strict Zod and relationship validation on load and before every persisted commit: `MAX_SAVED_STATE_BYTES = 512_000`, `MAX_JSON_DEPTH = 32`, `MAX_VISITED_NODES = 25_000`, prototype-pollution key rejection (`__proto__`, `constructor`, `prototype`), valid subject/route/stage/paper combinations, and ledger invariants.
  - Legacy `v1`–`v5` sessions perform a clean one-time reset to schema `v6` rather than fabricating historical XP/achievement ledgers.
  - When browser `sessionStorage` is unavailable or throws, `DemoProvider` falls back cleanly to in-memory `memory_fallback` state while keeping rejected validation distinct from storage errors.
- **Auth, Mutation & Cache Isolation**:
  - Global authentication guards (`proxy.ts`, `lib/auth/route-guard.ts`, `app/(app)/layout.tsx`) and protected Server Actions remain untouched.
  - Demo adapters (`components/demo/demo-*-view.tsx`) never import Supabase clients or invoke protected student-data mutations.
  - Shared components enforce fail-closed `demoMode` guards: missing or failing demo handlers return inline/toast errors and never fall through to Server Actions or Supabase clients.
  - `LogsWorkspace` and `StatsWorkspace` return early in `demoMode` from `lib/session-cache.ts` reads/writes, `/api/stats` fetches, and authenticated `router.refresh()` calls, keeping authenticated caches strictly isolated from demo activity.

### 6. Remaining Separate Demo Presentation
- **`DemoShell` (`components/demo/demo-shell.tsx`)**: Provides demo-only chrome around the shared views — the `Demo — sample data` banner, 3-step Quick Tour dialog, Project Overview dialog, **What's new** trigger, **Reset demo** control, and **Sign in** link — rather than sharing `app/(app)/layout.tsx`.
- **Demo Full-Paper List & Breakdown (`components/demo/demo-logs-view.tsx`)**: Renders the demo full-paper list (reusing `PaperCard` and `PaperStageTagger` with links to `/demo/past-papers/[paperId]`) and a demo `Question Breakdown` dialog as `children` inside `LogsWorkspace`, preserving browser-local question-level breakdown editing without invoking server paper actions.
- **Explicit Exclusions**: Onboarding (`/onboarding`) is excluded by product decision; Google Docs integration/achievements, live Google OAuth, and Milestone 5 (Target-Grade Marks Planner) remain excluded.

### 7. Example Future UI Change
If you adjust card spacing, badge layout, or typography in `components/subjects/subject-card.tsx`, `components/subjects/stage-readiness-panel.tsx`, or `components/papers/paper-detail-view.tsx`, both authenticated and `/demo` routes inherit the change from that single edit. If the change adds a new interactive control, wire it through an optional `demoMode` callback prop on the shared component (returning an inline error if `demoMode` is true and the callback is omitted) and pass the corresponding `DemoProvider` handler from the demo adapter.

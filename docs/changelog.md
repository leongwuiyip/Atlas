# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — PR #46 Hotfix Candidate (UI Commits on Preview; Complete OAuth Candidate Not Deployed, PR #46 Not Merged)

> **Release & Version Status:** Application version remains `1.4.0` (`lib/version.ts` and `package.json`, historical intended release date `2026-12-28`). UI commits `a73a99f` and `48c019b` are deployed to Preview (`8982643034` / `dpl_GV443jq8ocGDQGSiHLgKfnWuMRt7`), the complete OAuth candidate is not yet deployed to Preview, and PR #46 (`codex/diag-edit-paper-dialog`) is neither merged nor deployed to Production. **A version decision (e.g. patch bump to `v1.4.1` vs keeping `v1.4.0` metadata) is required before merging** rather than silently assigning a new version.

### UI Commits Deployed to Preview (`8982643034` / `dpl_GV443jq8ocGDQGSiHLgKfnWuMRt7` at `48c019b3a4c1e5b55d26aa2b64306382f3ae7c38`)
- **Paper Edit Loading & Release Dialog Scrolling** (`a73a99fc3571990ad54e6f585550aaaed26f66d6`, `48c019b3a4c1e5b55d26aa2b64306382f3ae7c38`):
  - Coordinates `LogPaperModal` enrollment/options/questions loading with recoverable error/retry handling and keeps `Next` disabled without flashing `"No papers available"`.
  - Preserves saved A2 papers (and question breakdowns) when editing an attempt on a `Staged (AS)` enrollment while keeping new-paper creation and unrelated locked A2 papers restricted to eligible AS papers.
  - Pins `WhatsNewModal` header/footer controls while allowing the highlights list to scroll cleanly on short viewports.

### OAuth Callback Origin & Date-Controlled Tests (Prepared Locally, Audited `2027-01-01`; Not Deployed to Preview)
- **Trusted OAuth Callback Origin & Safe Redirects** (`lib/auth/oauth-origin.ts`, `lib/supabase/actions.ts`, `app/api/auth/callback/route.ts`, `tests/oauth-redirect.test.ts`):
  - Resolves Google OAuth `redirectTo` callbacks through a fail-closed trusted-origin resolver so Preview deployments return to their own `/api/auth/callback` instead of a stale shared `NEXT_PUBLIC_APP_URL`.
  - On Vercel Preview, accepts only bare HTTPS hostnames matching `atlas-(?:[a-z0-9]+|git-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)-atlas-726e.vercel.app` from `VERCEL_BRANCH_URL` / `VERCEL_URL`; rejects invalid/empty/unrelated supplied deployment metadata (including mixed valid + invalid pairs) and permits a validated `NEXT_PUBLIC_APP_URL` fallback **only** when both deployment-origin variables are strictly `undefined`.
  - Preserves HTTPS Production and loopback localhost behavior, treats request headers as untrusted, and sanitizes callback `next` parameters to same-origin relative paths only.
- **Deterministic Date-Controlled Logger Tests** (`tests/demo-ui.test.tsx`, `tests/full-paper-marks-ui.test.tsx`, `tests/log-paper-variant.test.tsx`):
  - Uses scoped `vi.useFakeTimers({ toFake: ['Date'] })` pinned to `2026-12-10T12:00:00.000Z` (always restored with `vi.useRealTimers()`) to isolate year-rollover failures confirmed on unchanged `48c019b` under `2027-01-01`, and adds a Jan 1 / Mar 1 year-boundary test for `LogPaperModal`.

### Evidence & Remaining Verification (As of Audit `2027-01-01`)
- **Automated (local OAuth/test candidate)**: Independent audit (`2027-01-01`) passed `91/91` tests across OAuth, route-guard, and the three affected UI suites; agent-reported full suite passed `1098` tests (`7` intentional skips), `npx tsc --noEmit`, `npm run lint`, `npm run build -- --webpack`, and `git diff --check`.
- **Live Preview**: On `48c019b` (Deployment `8982643034` / `dpl_GV443jq8ocGDQGSiHLgKfnWuMRt7`), live demo checks passed for preserving an existing A2 P3 attempt on a Staged AS enrollment, AS-only new-paper creation, and `WhatsNewModal` scrolling at `390×500`. **Live Google OAuth success and authenticated read-only PR #46 Preview smoke testing are NOT yet established/run.**

## [1.4.0] - 2026-12-28 (Historical Intended Release Date; PR #41 Merged, Production Smoke & Release Tag Pending)

### Added
- **Target-Grade Marks Planner**:
  - Interactive target-grade planner summary component (`components/subjects/target-grade-planner-summary.tsx`) on subject detail views with paper-by-paper target breakdowns, student performance comparisons, and clear disclosures.
  - Robust server action (`lib/actions/target-planner.ts`) reading student route, stage, target grade, full-paper attempt history, and official Cambridge threshold/weighting data.
  - Staged A* search solver (`lib/planner/staged-a-star.ts`) allocating component target marks that strictly satisfy combined threshold targets while honoring component maxima and boundary constraints.
  - Type definitions and domain contracts (`lib/planner/types.ts`) guaranteeing type-safe interaction across planner actions and UI components.
- **Official Cambridge Threshold and Weighting Evidence**:
  - Paper-by-paper target marks derived from verified official Cambridge threshold and component weighting evidence.
  - Support for exact-variant targets when the student's paper variant is known, alongside clearly disclosed Atlas variant estimates (`(estimated)` badge and footnote disclosure) when the variant is unknown.
  - Staged A* contribution handling for A-Level qualifications, computing required A2 marks from official combined target and weighted AS contribution, with early warning for impossible targets exceeding available A2 maxima.
  - Safety-margin target recommendations providing a structured buffer against exam-day variance.
  - Performance comparisons contrasting required targets against recent and lifetime full-paper practice averages.
- **Full-Paper Isolation & Fail-Closed Guarantees**:
  - Predicted grades and paper performance baselines strictly isolate verified full-paper attempts and exclude standalone question practice at the data-query boundary.
  - Fail-closed operational reliability: unconfigured routes, unweighted combinations, or missing threshold data return clear, non-guessing statuses without fabricating targets.
- **Database Migrations and Catalogue Foundation**:
  - Migration 034 (`supabase/migrations/20261114000034_staged_component_stage_correction.sql`): controlled forward-only stage correction for staged 9709/9231 component tokens; safe no-op on an empty target catalogue, and fail-closed on inconsistent populated catalogues.
  - Migration 035 (`supabase/migrations/20261115000035_carry_forward_evidence_contracts.sql`): adds carry-forward evidence documents, normalized mappings, bridge links, lifecycle rules, immutability protections, least-privilege access, and published views.
  - Migration 036 (`supabase/migrations/20261116000036_seed_china_zone5_carry_forward_evidence.sql`): idempotently seeds one inactive, unreviewed China Zone 5 evidence document and ten unreviewed 9709/9231 mappings; creates no bridge links and grants no planner eligibility.
  - Migration 037 (`supabase/migrations/20261127000037_seed_zone5_remaining_carry_forward_evidence.sql`): idempotently seeds the remaining ten unreviewed, unauthorized China Zone 5 mappings for Chemistry `9701` (`BC`: `44,54,62`/`63`; `CC`: `44,54,72`/`73`), Physics `9702` (`BC`: `44,54,62`/`63`; `CC`: `44,54,72`/`73`), and Computer Science `9618` (`BZ`: `33,43,89`; `CU`: `33,43,98`), covering all eight Atlas staged routes across 20 authoritative Zone 5 combinations while leaving non-Zone-5 variants fail-closed.
  - Migration 038 (`supabase/migrations/20261127000038_seed_june_2026_m5_catalogue.sql`): ledger-managed idempotent installation of the 2,674-row June 2026 five-subject catalogue with exact bidirectional material-column and relationship validation across all 2,674 rows and 11 catalogue tables (no-op on Test/Preview where already seeded and validated; reconciles and validates Production's legacy June 2026 catalogue prior to Migration 039, resulting in `2,691` physical rows on Production).
  - Migration 039 (`supabase/migrations/20261127000039_activate_zone5_june2026_carry_forward_evidence.sql`): atomic, fail-closed activation of the Zone 5 June 2026 evidence document, 20 mappings, 20 bridge links, and 20 staged combinations across all 8 Atlas staged routes (verifies the 5-subject June 2026 catalogue and all 20 targets before any lifecycle mutation). Applied to both Test/Preview (`eiyrzzcmljhrucazgxpm`) and Production (`uvprmojmscndtwgkvjbi`).
  - Migration 040 (`supabase/migrations/20261203000040_a2_preview_result_and_exit.sql`): adds the manual A2 Preview actual-AS result save/edit workflow with strict ownership and stage enforcement, valid carry-forward sitting and official maximum validation, and explicit A2 Preview exit behavior with safe state transition. Applied once to both Test/Preview (`eiyrzzcmljhrucazgxpm`) and Production (`uvprmojmscndtwgkvjbi`).
  - Migration 041 (`supabase/migrations/20261205000041_a2_relock_guard_delete_and_transition_max.sql`): prevents invalid A2 relocking when an actual AS result exists, adds manual AS result deletion, and enforces official carry-forward maxima in `transition_to_a2`. Applied once to both Test/Preview (`eiyrzzcmljhrucazgxpm`) and Production (`uvprmojmscndtwgkvjbi`); zero pending migrations on both environments.
  - **Shared Stage Synchronization & UX Remediation**: updated `components/subjects/subject-detail-client.tsx` (`SubjectDetailClientShell`), `components/subjects/stage-readiness-panel.tsx`, `app/(app)/subjects/[subjectId]/page.tsx`, `components/subjects/target-grade-planner-paper-card.tsx`, `components/papers/log-paper-modal.tsx`, and `lib/actions/target-planner.ts` so `Exit A2 preview` and AS result save/edit/delete immediately reconcile both the readiness panel and sibling chapter accessibility/stats without requiring a reload, impossible-target rich evidence is preserved with accurate `Gap unavailable` / `None` safety-margin behavior, and `Log Past Paper` preserves `Got` drafts while validating `Got <= Max`.
  - **Manual A2 Preview & Zone 5 Remediation**:
    - Manual A2 Preview actual-AS result recording/editing (`components/subjects/as-result-modal.tsx`) and explicit A2 Preview exit workflow.
    - Fixed official `Score Maximum` (`readOnly`, `aria-readonly="true"`, and `aria-describedby="as-score-maximum-hint"` rendered only when matched) for carry-forward sittings with a published official maximum.
    - Combined-mark, marks-still-needed, and rolling-grade estimates from user-recorded carried AS results (`lib/actions/target-planner.ts`, `components/subjects/target-grade-planner-summary.tsx`) with `verified_official` staged breakdown and zero AS double-counting.
    - Full-paper logger support (`components/papers/log-paper-modal.tsx`) for variants `1–9` (including Zone 5 component codes `35` and `65`) with an accessible `Variant` programmatic label.
  - Staged `A*`–`E` planner estimates, carry-forward sitting selection, server-side AS lookup & subject navigation split: generalized `lib/planner/staged-a-star.ts`, `lib/actions/target-planner.ts`, `components/subjects/carry-forward-sitting-selector.tsx`, `components/subjects/target-grade-planner.tsx`, `components/subjects/target-grade-planner-empty-states.tsx`, and `components/subjects/target-grade-planner-summary.tsx` so staged learners still completing AS receive minimum targets for every selected AS paper from the matching official AS qualification threshold (including Grade A as the AS milestone toward an A* goal), while learners already in A2 retain accessible June/November carry-forward sitting selection (`carry-forward-selection-required`), server-side owned `subject_stage_results` lookup (rejecting client-forged verified marks), provisional `Atlas Estimate (Provisional AS Benchmark)` shares strictly from official combination weighting without any assumed `0.5` fallback across `A*`–`E`, and exact inferred A2 variants from the uniquely resolved staged Cambridge option. Subject detail content is split into accessible `?view=chapters` (default) and `?view=planner` (`Threshold Planner`) views via `components/subjects/subject-view-tabs.tsx`. Automatic future-threshold updates / detection email alerts remain deferred to `v1.5.0`.
  - Durable June 2026 catalogue seed (`supabase/seeds/catalogue/june_2026_m5_catalogue.sql`): **2,674 rows across 11 catalogue tables** covering all **five MVP subjects** (Mathematics `9709`, Further Mathematics `9231`, Physics `9702`, Chemistry `9701`, and Computer Science `9618`), preserving all 131 existing deterministic row IDs (`1` import run, `5` published active publications, `5` approved weighting sources, `190` weighting entries, `114` component variants, `570` component marks, `1` benchmark group, `3` benchmark members, `184` combinations [`66` AS/linear `eligible` + `1` preserved gated Option `DC` = `67` `planner_eligibility='eligible'`, `95` `unreviewed` staged, `22` `unsupported`], `542` combination tokens, and `1,059` combination marks). Non-standard components (`50/51/58/59/60/61/68/69`, `16` variants) remain `subject_paper_id = NULL`, and Migration 036 carry-forward evidence remains inactive and unreviewed (`1` document, `0` bridge links).
  - Hardened reviewed-update monitoring, fail-closed batch publication, and source-to-seed reconciliation (`lib/grade-thresholds/completeness-report.ts`, `weighting-source.ts`, `import-pipeline.ts`, `scheduled-import.ts`, `supabase-persistence.ts`, `reconciliation.ts`, `scripts/reconcile-june-2026-catalogue.ts` via `tsx` for Node `>=20.9.0`): defaults to all five `CAMBRIDGE_THRESHOLD_SOURCES`, enforces strict non-empty session-aware weighting (`june-2026` 190-row expectations only; rejects missing/empty/unidentified session metadata), leaves multi-source batches staged (`0` sequentially auto-published, `multi-source-review-required`), reports single-source activation failures without false `published` counts, guards non-standard components against false `subject_paper_id` links, reports expected vs observed section/table completeness (surfacing `review_required` when future-session weighting is unavailable), and reconciles local official PDFs directly against both seed SQL and validator SQL in non-mutating `--check` mode.
  - Gate 4 Preview smoke remediation: updated `components/subjects/target-grade-picker.tsx`, `components/subjects/exam-date-picker.tsx`, `components/subjects/route-setup-sheet.tsx`, `components/subjects/target-grade-planner*.tsx`, and `lib/actions/route.ts` so null target grades present cleanly as unset until chosen, successful route/exam-date/target-grade mutations immediately refresh server-rendered subject details and the planner via `router.refresh()` and `/subjects/[subjectId]` revalidation, failed mutations preserve prior state without closing or retaining unsuccessful optimistic selections, `TargetGradePlanner` persists compatible variant selections per account/subject across reloads and target-grade/exam-date refreshes (pruning route-incompatible choices and guarding against stale async responses), and `ExamDatePicker` traps `Tab`/`Shift+Tab` focus (including when `Save` is disabled) and restores trigger focus on `Cancel` and `Escape`.
  - Responsive application navigation: retains the persistent top navigation and user controls on desktop (`>= 640px`, restoring `display: flex` on `.app-header-nav` and `.app-header-user`) while using a client-controlled mobile account menu (`components/mobile-account-menu.tsx` with `Escape` focus restoration and outside-pointer dismissal) and fixed, safe-area-aware bottom navigation on mobile (`< 640px`) so all four primary destinations remain one tap away without overlapping the account name or sign-out control at 320px.
  - Local-only pgTAP test suites: `supabase/tests/database/milestone_5_planner_preflight.test.sql` and `supabase/tests/database/milestone_5_catalogue_and_smoke.test.sql`.
  - Catalogue validator fixture: `supabase/tests/fixtures/catalogue/milestone_5_catalogue_validator.sql`.
  - Hosted-safe reversible operator fixtures: `supabase/tests/fixtures/milestone_5_hosted_smoke/bootstrap.sql`, `supabase/tests/fixtures/milestone_5_hosted_smoke/assertions.sql`, `supabase/tests/fixtures/milestone_5_hosted_smoke/teardown.sql`, and `supabase/tests/fixtures/milestone_5_hosted_smoke/verify_post_teardown.sql`.

### Verification Evidence
- **Database Test Suites**: `milestone_5_planner_preflight.test.sql` (65/65), `milestone_5_catalogue_and_smoke.test.sql` (83/83), and `milestone_5_zone5_staged_evidence.test.sql` (15/15, verifying Migration 039 activation, 20 bridge links, June/November 2025 carried sittings, conflict rejection, and all 8 staged routes) executed cleanly against disposable fresh PostgreSQL (`163/163` `ok`, `0` `not ok` lines).
- **Offline Source-to-Seed Reconciliation**: `npm run reconcile:m5 -- --check --pdf-dir <local-pdf-dir>` verified all 2,674 rows across all 11 tables and 5 subjects (`manifestSha256 = e4b867f08544eb44f098ca123d08fd673963362d1e262760c3eea0005b1b1ecc`, `0` issues).
- **Application Test Suite**: 979 tests passing, 7 intentional skips across 71 test files (`npm test`), including 286 passing focused planner/A2 tests.
- **Code Hygiene**:
  - TypeScript type check passed cleanly with zero errors (`npx tsc --noEmit`).
  - ESLint passed cleanly with zero errors or warnings (`npm run lint`).
  - Next.js Webpack production build succeeded with all routes compiled (`npm run build -- --webpack`).
  - Whitespace check passed cleanly (`git diff --check`).

### Recovery and Rollback Considerations
- Migration 034 is a controlled forward-only data correction modifying existing staged component tokens.
- Migration 035 adds schema contracts.
- Migration 036 persists inactive evidence records but is idempotent and fail-closed.
- Migration 040 adds manual A2 Preview actual-AS result RPC/transition enforcement.
- Migration 041 adds relock protection when an actual AS result exists, manual AS result deletion, and official carry-forward maximum enforcement in `transition_to_a2`.
- Reversibility of the hosted smoke workflow (`supabase/tests/fixtures/milestone_5_hosted_smoke/teardown.sql`) confirms zero persistent student test artifacts, but does not make schema migrations automatically reversible.
- A verified off-site logical backup is strictly required prior to any hosted database mutation (note: logical backups cover public-data scope only, do not include Storage objects, carry no PITR guarantee, and have not undergone a restore test).

### Operational Limitations and Boundaries
- **Test/Preview (`eiyrzzcmljhrucazgxpm`) and Production (`uvprmojmscndtwgkvjbi`) both have Migrations `034–041` applied (`0` pending), and PR #41 was merged to `main` on `2026-12-31T09:26:51Z` (merge commit `99e653c02343ca13633e36c3c3df9d38325a2355`, Vercel Production deployment `8981459055` `success` at `https://atlas-n4m9zpwxj-atlas-726e.vercel.app`); full Production smoke verification, `v1.4.0` Git tag creation, and GitHub Release publication remain pending (latest published release/tag remains `v1.3.4`).**
  - Test/Preview holds Migrations `034–041` with Migration `041` applied once, postflight ledger containing `041` once, dry-run reporting zero pending migrations, and checksum-verified protected logical backups taken before mutation (public-data scope, no Storage objects, no PITR guarantee, no restore test).
  - Historical Preview smoke verification passed on earlier candidate `5bdc6dfa09088eb5f81d44898301e9d8b1b80dae`, followed by remediation commits `5062be1e5ecd0e78cad7cecaa1bb17fe545a3470`, `d2ad8d4f21e40bcdb4d31690bf12205e4ea5f6e4`, `5d260044b2d3a39d11c850edafc8fee7490ed064`, `779c8ab081b4d5f38d8a07e73d2494d62a451097` (historical Preview deployment `34nw41xKv96vdDrRwTQHQ1v1rgCb`), `6212a8e01dfb1a9ce9977e02c8faab1de77ac332`, `a8835eefedb9f225eab6ca31d0278ced0d450264`, and functional baseline `127c272cccc0a57febdb822a34ba93077b0c1193`.
  - Authenticated functional Preview smoke baseline `127c272cccc0a57febdb822a34ba93077b0c1193` (Deployment `8707039765`, tested on branch alias resolving to `8707039765`) passed: immediate planner reconciliation for early unlock, save (`90/125`), edit (`95/125`), delete, and exit with zero stale AS/A2 split state; official `Score Maximum` locking; resolved variants `35` and `45` excluding unrelated variants; recency-weighted baselines `64.0 / 75` and `42.7 / 50`; recorded AS contribution `90` included once; Estimated Combined Mark `196.7 / 250`; A* marks still needed `29.3`; Rolling Predicted Grade `B`; `0` console errors and `0` HTTP `4xx`/`5xx` responses; and UI teardown restoring Staged AS, no result, 8 baseline attempts, `0` temporary attempts, and original paper selections.
  - Release-notification attribution & post-baseline descendants: footer `v1.4.0` was observed live on Deployment `8707039765`, while the What's New dialog was not redisplayed because branch-origin local storage already contained its dismissal (automated release-notification tests passed). PR #41 was subsequently merged to `main` (`99e653c02343ca13633e36c3c3df9d38325a2355`); post-merge Production release-notification and authenticated read-only smoke verification remain tracked separately in `docs/deployment.md`.
- June 2026 remains the only reviewed threshold dataset; automatic future-threshold updates and detection email alerts remain deferred (`v1.5.0`).
- Production database (`uvprmojmscndtwgkvjbi`) has Migrations `034–041` applied (`0` pending, `2,691` physical catalogue rows, `20` confirmed Zone 5 mappings and bridge links across `8` routes, local + user-verified iCloud backup preserved). PR #41 application merge and automatic Production deployment (`8981459055`) completed on `2026-12-31`; Production smoke verification, `v1.4.0` tag creation, and GitHub Release publication remain pending.

## [1.3.7] - 2026-12-14

### Added
- **Complete Verified MVP Syllabus Catalogue (144 Chapters)**: Generated `lib/demo/catalogue.generated.ts` (`scripts/generate-demo-catalogue.mjs`) directly from `20260704000011_seed_subjects.sql` and `20260826000024_mvp_syllabus_content.sql`, covering all 5 supported MVP subjects (`9709` Mathematics: 38 chapters, `9231` Further Mathematics: 24, `9702` Physics: 25, `9701` Chemistry: 37, `9618` Computer Science: 20), all 24 papers, all 22 valid route combinations, `chapter_papers` linkages, and practical-paper eligibility rules.
- **Study-Route, Stage & Paper-Combination Switching (Demo)**: `/demo/subjects/[subjectId]` reuses `RouteSetupSheet`, `PaperSelectionPanel`, and `A2TransitionModal` in explicit fail-closed demo mode so visitors can switch among supported routes (`as_only`, `staged`, `full_level`), unlock A2 with validated AS stage-result persistence (`AS Result Context`, without computing official Cambridge thresholds locally), and select valid paper combinations. Chapter accessibility, paper logging options, readiness estimates, `withPracticeEligibility`, and current-route chapter accuracy (`Chapter & Topic Accuracy (Current Route)`) update coherently, while off-route practice and papers remain preserved as history and regain eligibility if switched back.
- **Add, Archive & Restore Sample Subjects**: `/demo/subjects` reuses `SubjectManager` in demo mode across all 5 supported MVP demo subjects, enforcing the 1–5 active-subject bounds, skipping pending missions for archived subjects (`subject_archived`) so they do not reappear on restore, and preserving completed missions, chapter progress, papers, practice, and XP.
- **Browser-Local Mission Engine, Streaks, Achievements & Scoring**: `lib/demo/missions.ts`, `lib/demo/achievements.ts`, and `lib/demo/reducer.ts` mirror the implemented signed-in rules locally: 5 candidate types (`complete_notes`, `revisit_weak_topic`, `review_chapter`, `confidence_check`, `attempt_paper`), `priority` + `last_reviewed_at` + `revision_count` scoring, attempt-scoped XP accounting (`+25` all-missions bonus, `+150/+500/+2000` streak milestones, `+75` paper logging, `+50/+10` notes, `+5` confidence), `update_streak` / `recalculate_streak` progression, 20 achievement definitions (`speed_run`, `streak_7`, `night_owl`, `ace`, `perfect_score`, etc. — excluding Google Docs achievements `docs_connected`/`linked_notes`), and attempt-scoped 10-minute undo (reversing XP/unlocked achievements and recalculating streak while preserving `last_reviewed_at`). `DemoShell` exposes **What's new** (`WhatsNewModal`) and syncs browser timezone into demo profile state locally.
- **Editable Sample Exam Dates, Full-Paper Editing, Stage Tagging & Paper Detail**: `/demo/subjects/[subjectId]` reuses `ExamDatePicker`; `/demo/logs` enables `PaperStageTagger` for tagging untagged papers, editing papers via `LogPaperModal`, and navigating via `PaperCard` to the shared `/demo/past-papers/[paperId]` detail view (`PaperDetailView`); `/demo/stats` synchronizes `?subject=` URL history.
- **Saved-State Compatibility & Relationship Validation**: `parseDemoState` (`DEMO_SCHEMA_VERSION = 6`) validates XP event ledgers, achievement unlocks, chapter review timestamps/revision counts, subject priorities, and canonical chapter IDs, and performs a clean one-time reset for legacy `v1`–`v5` sessions rather than fabricating historical award ledgers.
- **Shared Presentation Components & Demo Adapters**: Re-engineered `/demo`, `/demo/subjects`, `/demo/subjects/[subjectId]`, `/demo/logs`, `/demo/past-papers/[paperId]`, and `/demo/stats` to render the authenticated application's shared UI components (`NavLink`, `DashboardView`, `SubjectsView`, `SubjectCard`, `SubjectDetailView`, `StageReadinessPanel`, `ChapterGroups`, `ChapterRow`, `LogsWorkspace`, `PaperCard`, `PaperDetailView`, `StatsWorkspace`) backed by explicit fail-closed browser-local demo adapters.

### Release status & verification
- Merged to `main` via PR #44 (reviewed feature head `28c05bfc34cefb0431b8397cec65cb39e64d250d`, merge commit `6768059b3c5d01eb4c0c60e670a1faa4aa10784a`, 2026-12-14) and automatically deployed to Vercel Production (GitHub deployment `8531859578`, Vercel deployment `AP5MCrvpb3T4Wcq732yJc6Tmsq7d`, canonical demo `https://atlas-alpha-vert.vercel.app/demo`). Requires no database migrations or Production configuration changes. No Git tag or GitHub Release has been created for v1.3.7.
- Pre-merge local verification on `28c05bf` (2026-12-14): 689 unit tests passed (6 intentional offline live-network skips), TypeScript, ESLint, Next.js production build, whitespace checks, and local headless Chrome demo and synthetic-auth comparisons passed.
- Post-deployment bounded unauthenticated Production demo smoke testing on `https://atlas-alpha-vert.vercel.app` (2026-12-14; see [`docs/deployment.md`](deployment.md) for full evidence provenance and execution record) exercised entry, v1.3.7 display, catalogue/Physics A2 availability, responsive layouts, paper creation/detail, Stats, practice XP invariance, mission completion/undo, and reset with zero console errors or protected student-data requests.

### Limitations and boundaries
- Onboarding (`/onboarding`) is excluded from the guest demo by explicit product decision; Google Docs achievements (`docs_connected`, `linked_notes`), live Google OAuth, hosted student-data operations, and Target-Grade Marks Planner (Milestone 5) remain excluded.
- Demo readiness and mission scoring run in browser-local TypeScript modeled on SQL rules without direct PostgreSQL execution; authenticated UI parity used synthetic local Supabase fixtures rather than live Google OAuth; unauthenticated Production demo testing does not establish live signed-in Production mutation, pagination, or cross-user isolation coverage.

## [1.3.6] - 2026-12-10

### Added
- **Demo Target-Grade Selection**: Visitors can change sample target grades (`A*`–`E`) per subject on `/demo/subjects/[subjectId]` using `TargetGradePicker` in isolated demo mode, persisted in `sessionStorage` and restored on **Reset demo**.
- **Multi-Question Practice Logging & Editing**: `/demo/logs` now reuses `LogQuestionsModal` in explicit demo mode to add/remove multiple questions, validate chapters and source details, and reopen/edit existing demo question-practice sessions (with cancellation leaving state untouched).
- **Full-Paper Question Breakdown & Shared Full-Paper Form**: Reused `LogPaperModal` in explicit demo mode and added an accessible **Question Breakdown** dialog on `/demo/logs` full-paper cards to inspect and edit chapter-level mark breakdowns (preserving question labels such as `2(a)`) validated against the paper's score, updating `/demo/stats` chapter accuracy immediately.
- **v1.3.5 Session Compatibility**: `parseDemoState` (`DEMO_SCHEMA_VERSION = 2`) upgrades valid v1 (`v1.3.5`) saved browser sessions seamlessly without losing progress.

### Release status & verification
- Merged to `main` via PR #43 (merge commit `3ed8e1c99de91928b08136be4b6469cb6062af00`, 2026-12-10) and automatically deployed to Vercel Production (GitHub deployment `8442178040`). Requires no database migrations or Production configuration changes. No Git tag or GitHub Release has been created for v1.3.6.

### Limitations and boundaries
- Editable target grades in demo mode do not simulate the planned **Target-Grade Marks Planner** (Milestone 5), which remains excluded with zero invented Cambridge thresholds.
- At v1.3.6, subject enrollment, study-route and paper-combination changes, exam-date editing, full-paper header editing, paper stage re-tagging, and standalone `/demo/past-papers/[paperId]` routes remained unavailable in demo mode (subsequently added in v1.3.7).
- Demo readiness remains a browser-local estimate modeled on the 35/25/40 weighting without direct PostgreSQL `compute_readiness_score` execution.

## [1.3.5] - 2026-12-09

### Added
- Public `/demo` route tree (`/demo`, `/demo/subjects`, `/demo/subjects/[subjectId]`, `/demo/stats`, `/demo/logs`) and an **Explore demo** entry beside Google sign-in on `/login`.
- Fictional sample student (`Maya Lin`) with three Cambridge International A-Level subjects (Mathematics 9709, Physics 9702, Chemistry 9701), chapter progress, daily missions, full-paper logs, and question-practice sessions.
- Persistent **Demo — sample data** banner with one-click **Reset demo**, dismissible 3-step tour (**Plan today**, **Record practice**, **Understand progress**), **Project overview** dialog, and direct **Sign in** link.
- Interactive mission completion, 10-minute undo, mission replacement, chapter notes/confidence updates, and full-paper / question-practice logging with live analytics recomputation via existing pure domain modules (`lib/xp.ts`, `lib/dashboard-state.ts`, `lib/practice-analytics.ts`, `lib/practice-trend.ts`, `lib/subject-chapters.ts`) and a browser-local readiness estimate modeled on the 35/25/40 weighting.

### Security and isolation guarantees
- Global authentication guards (`proxy.ts`, `lib/auth/route-guard.ts`, `app/(app)/layout.tsx`) and protected server actions remain untouched and are never bypassed.
- Demo state is stored exclusively under `atlas_demo_state_v1` in browser `sessionStorage` (separate from authenticated `session-cache.ts` and Supabase cookies), validated with Zod (rejecting malformed, oversized, incompatible-schema, or prototype-pollution payloads), and falls back gracefully to in-memory state when storage is unavailable.
- Demo components never import or invoke Supabase clients or production student-data mutations, and no demo records are transferred into real accounts.

### Limitations and boundaries
- Merged to `main` via PR #42 (merge commit `851395b53dfa68b6f3324218b4afb1ce055b9767`, 2026-12-09) and automatically deployed to Vercel Production (GitHub deployment `8404085708`); requires no database migrations or Production configuration changes. No Git tag or GitHub Release has been created for v1.3.5.
- Milestone 5 (Target-Grade Marks Planner) is planned on this baseline and intentionally excluded; no Cambridge grade thresholds are simulated.
- At v1.3.5, subject enrollment, route/exam-date/target-grade editing, and Google Docs integration were disabled in demo mode (target-grade selection was added in v1.3.6; subject enrollment, route/paper setup, and exam-date editing were added in v1.3.7; Google Docs integration remains unstarted).
- Demo readiness is a browser-local estimate without direct PostgreSQL `compute_readiness_score` execution.
- Live Google OAuth authenticated-to-demo browser transitions require a hosted Supabase Auth session; local browser verification used a synthetic local auth stub and automated tests verify cache/state namespace isolation.

## [1.3.4] - 2026-11-11

### Added
- Protected read-only endpoint `/api/cron/supabase-keepalive` for generating genuine application database activity during otherwise quiet periods.
- One Hobby-compatible Vercel invocation per day (`0 1 * * *`, UTC) that performs three minimal sequential reads, matching Supabase guidance that a few daily user queries are typically enough to avoid inactivity pausing.
- Sanitized structured success/failure logs for operational monitoring without logging credentials, upstream error details, or database rows.

### Security and data safety
- Reuses the existing Production-only `CRON_SECRET` bearer authentication and fails closed when the secret is missing, weak, or incorrect.
- Uses only the existing public Supabase URL and anon key; no service-role credential is required.
- Performs three `GET` requests against the anon-readable `subject_papers` catalogue with a one-row limit. It does not insert, update, delete, or expose returned row data.
- Returns explicit `503` configuration and `502` query-failure responses with `no-store` and `noindex` headers.

### Verification Evidence
- Focused keep-alive, schedule, version, release-state, and rendered-notice suites passed: 23 tests across 5 files.
- Full application suite passed with six intentional live-network skips: 612 passed, 6 skipped across 54 test files (`npm test`).
- ESLint and TypeScript passed cleanly (`npm run lint`, `npx tsc --noEmit`).
- Next.js Webpack production build passed and emitted the dynamic `/api/cron/supabase-keepalive` route (`npm run build -- --webpack`).
- This release requires no database migration and no new environment variable.

### Operational boundaries
- Local verification did not invoke the hosted Supabase project or change any hosted data.
- Supabase states that a few daily requests are typically sufficient to avoid Free Plan inactivity pausing, but does not guarantee exclusion from pausing. A paid plan remains the guaranteed option.
- Production cron registration, the first authorized hosted invocation, and subsequent schedule health require post-deployment verification.

## [1.3.3] - 2026-11-04

### Fixed
- Native keyboard-accessible Maths and Further Maths paper-combination controls.
- Dialog focus recovery and containment after dynamic step changes.
- Target-grade menu containment at 320px and restored single-row layout at wide viewports.
- Programmatic selected-state exposure for confidence ratings.
- Regression coverage for keyboard controls, focus containment, responsive geometry, confidence semantics, and release metadata.

### Verification Evidence
- Milestone 2 accessibility regression tests passed: 7 of 7 focused accessibility tests passed (`tests/milestone-2-accessibility.test.tsx`).
- Release-notification and version-sync tests passed: 14 tests across unit, state lifecycle, and rendered UI suites (`tests/version-sync.test.ts`, `tests/release-notification.test.ts`, `tests/release-notification-ui.test.tsx`).
- Full application suite passed with six intentional skips: 604 passed, 6 skipped across 53 test files (`npm test`).
- ESLint and TypeScript passed cleanly with zero errors or warnings (`npm run lint`, `npx tsc --noEmit`).
- Next.js Webpack production build passed with all 13 routes compiled and static pages generated (`npx next build --webpack`).
- Local Chrome harness verified the target-grade menu at 320px (3×2 wrapped layout fully visible and contained) and 1024px (single 1×6 row at 308px width with matching top coordinates at 942px), as well as release notification dialog and footer presentation.
- This release requires no database migrations.

### Production deployment
- PR #38
- PR head: `9c079572cbdbb94f9a33b57b9cd95b95dea9a001`
- Merge commit: `93fb20aae43a876cb6d68ef5060a4ecd5ccc9087`
- Merged on `2026-11-04` at `10:25:41 AM` Singapore time
- Automatic Vercel Production deployment
- GitHub deployment record: `7536211733`
- Deployment URL: `https://atlas-cqa07407e-atlas-726e.vercel.app`
- Canonical URL: `https://atlas-alpha-vert.vercel.app`
- Inspector: `https://vercel.com/atlas-726e/atlas/5rucunhpngErYA4R3RD21tA3aSzC`
- Status: `Ready` / `success`
- Serving region: `sin1`

### Authenticated read-only Production smoke verification
The primary orchestrator verified on `2026-11-04`:
- v1.3.3 release notice, title `Accessible Setup & Controls`, all four highlights, footer, and dismissal remaining closed after reload.
- Mathematics paper-combination radios were reached by Tab and changed with Arrow keys; changes were cancelled.
- Further Mathematics paper-combination radios were reached by Tab and changed with Space; changes were cancelled.
- Dynamic guide progression moved focus to “Got it” inside step 2.
- Tab and Shift+Tab wrapped inside the dialog.
- Escape closed the dialog and returned focus to the Guide opener.
- At a 320px requested viewport, all six grade buttons were fully visible as a 3×2 grid of 44px controls with no horizontal document overflow.
- At 1024px, all six grade buttons formed one fully visible horizontal row.
- Confidence controls exposed the labelled `Confidence rating` group, five `aria-pressed` buttons, and the existing 3/5 selection as pressed.
- Dashboard, Subjects, Mathematics, Further Mathematics, Stats, and Logs loaded on the canonical hostname without error boundaries.
- Zero browser console warnings or errors were captured.
- No data-changing controls were submitted and no server-side records were changed.

### Limitations and boundaries
- No route, paper combination, grade, confidence, notes status, exam date, mission, paper, or practice-record mutation was tested in Production.
- Cross-user isolation was not tested.
- Full automated authentication-flow E2E remains outstanding.
- The in-app browser did not expose the browser-local storage value directly; dismissal persistence was observed through reload behavior and exact storage behavior remains covered by automated tests.
- v1.3.3 introduced no database migrations.

## [1.3.2] - 2026-10-28

### Fixed
- **Route- and Stage-Aware Subject Progress Totals**:
  - Scoped subject progress summaries, headline totals, completed chapter counts, in-progress chapter counts, and average confidence levels to chapters accessible under the learner’s configured route, current stage, and normalized paper selections.
  - Component header badges (`completed/total`) in `ChapterGroups` now evaluate only accessible chapters (`isAccessible !== false`), preventing locked or unselected historical chapters from inflating totals.
- **Robust Subject Data Loading & Error Presentation**:
  - Clear separation between query failures and legitimate empty enrollment/progress states across `getSubjectsWithProgress` and `getSubjectDetail`.
  - Added dedicated `/subjects` error boundary (`app/(app)/subjects/error.tsx`) with retry support (`unstable_retry`) and accessible failure presentation, avoiding misleading empty progress or missing enrollment displays during database or RPC outages.
- **Reliable Optimistic Notes-Status & Confidence Updates**:
  - Serialized single-flight mutation queues in `ChapterRow` with strict request ordering, rollback to the last confirmed server value upon failure, and accessible error banners.
  - Reconciles refreshed server props only when idle, preventing late or stale prop refreshes from overwriting in-flight optimistic state or rollback baselines.
  - Maintained independent mutation queues and error states for notes-status and confidence levels.
  - Ensured stable `ChapterRow` component identity across prop revalidations.
- **Readiness Test Fixture Repair**:
  - Repaired synthetic `subject_papers` fixture rows in `supabase/tests/database/as_a2_readiness.test.sql` to include canonical attributes (`name`, `code_suffix`, `stage_behavior`, `default_stage`) and normalized paper selections, resolving legacy fixture failures in tests 3, 4, and 5.
- **Expanded Regression Coverage**:
  - Added `tests/chapter-row-mutation.test.tsx` exercising rapid status/confidence cycling, queue serialization, late stale prop arrival, rollback baseline preservation, and failure alerts through the real `ChapterGroups` parent.
  - Added `tests/chapter-summary-accuracy.test.ts` asserting route-aware summary counts and error boundary propagation.

### Verification Evidence
- Complete integrated application test suite: 594 tests passed with six intentional live-network skips (`npm test`).
- Database verification: All nine TAP suites passed (600 planned assertions, 600 passed, 0 failed) in a uniquely isolated disposable local container (`public.ecr.aws/supabase/postgres:17.6.1.140`).
- AS/A2 readiness verification: 27/27 assertions passed against both Migration 032 and Migration 033 schemas.
- Authenticated read-only browser smoke testing passed on the final integrated v1.3.2 PR Preview at application commit `65f4500daa856dd97ba0182da8e887ff632e98aa`: the v1.3.2 release notice and footer rendered correctly; Dashboard, Subjects, Mathematics route-aware chapter totals, Stats, and Logs loaded without error boundaries or browser console warnings/errors. No data-changing controls were exercised.

### Production Deployment & Scoped Smoke Verification
- **Production Deployment (2026-10-28)**:
  - Merged PR #35 into `main` at merge commit `020b374335850e0544d8549b1d65043c98c3a5c8` (PR head `cc17e5b0a61c36e40f01a3526f697cd94efae2eb`) on 2026-10-28 at 10:43:44 AM Singapore time.
  - Automatic Vercel Production deployment reached `Ready` in Singapore (`sin1`) on 2026-10-28 at deployment URL `https://atlas-a47e6z3in-atlas-726e.vercel.app` (GitHub Deployment record: `7375775851`; canonical: `https://atlas-alpha-vert.vercel.app`; inspector: `https://vercel.com/atlas-726e/atlas/6QRpoU3rd6VY1PSiMo81fE4SMd2z`).
- **Authenticated Read-Only Production Smoke Verification (2026-10-29)**:
  - Completed on 2026-10-29 (Singapore time) by the primary orchestrator:
    - Version/footer and release notification banner display `1.3.2`, title `Progress Reliability & Recovery`, and all three user-facing bullets.
    - Dashboard and Subject Readiness loaded cleanly.
    - Subjects list loaded without error boundaries.
    - Mathematics route-aware totals verified: 13 accessible chapters, Pure 1 `0/8`, Statistics 1 `0/5`, locked Pure 3 and Mechanics `0/0`.
    - Stats workspace loaded cleanly.
    - Full Papers and Question Practice Logs workspaces loaded cleanly.
    - Existing paper detail loaded cleanly.
    - Canonical hostname retention verified.
    - Zero captured browser console warnings or errors.
    - No data-changing controls were exercised.

### Limitations & Verification Boundaries
- **Unverified Scopes in Production**:
  - No mission, enrollment, route, target-grade, exam-date, notes-status, confidence, paper, or practice-record mutation was tested in Production.
  - Cross-user data isolation was not tested in Production.
  - Full automated authentication-flow E2E and optional live Cambridge verification remain outstanding.
  - This release introduced no database migrations.
  - The release notice was restored by resetting only the browser-local dismissal key; no server state changed.

## [1.3.1] - 2026-10-25

### Fixed
- **Stats Workspace Loading Stability**:
  - Improved Stats loading-layout stability. Aligned loading skeleton and loaded summary geometry contracts using container-driven inline-size sizing across compact, mobile, and wide viewports.
  - Corrected trend legend item line-height from fixed pixels to font-relative (`1.6em`), eliminating subpixel discrepancy with rendered badge typography.
  - Measured Preview results on commit `5fcd07d`: 0px movement for both target headings (Score trend and Chapter & Topic Accuracy) and no horizontal document overflow at 313, 460, and 1154px.
- **Narrow-Screen Layout & UI Consistency**:
  - Improved narrow-screen statistics-card layout, preventing text and metric overflow on constrained screens while preserving complete numerical evidence.
  - Full-paper logging defaults to the selected subject.
  - Corrected single-attempt evidence-disclosure wording.

### Production Deployment & Scoped Smoke Verification
- **Production Deployment (2026-10-25)**:
  - Merged PR #34 into `main` at merge commit `5526fbf4f0590a183fcf1bfa63a70fa6391fadd8`.
  - Automatic Vercel Production deployment `dpl_3NVYwUMWRomp6ESfA8RrK43JVBuo` reached `Ready` in Singapore (`sin1`) on 2026-10-25 (Singapore time) at canonical URL `https://atlas-alpha-vert.vercel.app`.
- **Authenticated Read-Only Production Smoke Verification (2026-10-26)**:
  - Verified by the primary orchestrator:
    - Version/footer and release notification banner display `1.3.1`.
    - Release notification dismissal persists across subsequent page visits and navigations.
    - Navigation between `/stats` and `/logs` passed without console errors.
    - The legacy `/past-papers` listing redirect cleanly preserved the selected subject.
    - Subject switching operates cleanly across repeated visits.
    - Both logging dialogs open cleanly without form submission.
    - Full-paper logging dialog defaults to the selected subject (Mathematics).
    - Zero captured browser console warnings or errors.
    - At 313 CSS pixels, cold Mathematics subject switch measured 0px movement for both target headings (Score trend and Chapter & Topic Accuracy) and 0px horizontal document overflow.

### Limitations & Verification Boundaries
- **Unverified Scopes in Production**:
  - No record creation, editing, deletion, or tagging workflows were exercised in Production.
  - No populated question-history or pagination testing was performed in Production.
  - Cross-user data isolation was not tested in Production.
  - Wider Production viewport widths (e.g. 320px, 375px, 394px, 460px, 640px, 641px, 1154px) were not explicitly measured on Production.
  - Exact intermediate viewport widths (320px, 375px, 394px, 640px, 641px) were not measured on Preview; earlier multi-viewport Preview measurements (313px, 460px, 1154px) retain their specific commit attribution to Preview commit `5fcd07d`.
  - Long-content sets exceeding container capacity expand naturally without clipping; layout shifts are not universally guaranteed to be zero for arbitrary text lengths.
  - Multi-subject legend series badges in All view expand dynamically with recorded subject data.
  - Transitioning to subjects with zero attempts collapses from the skeleton to the compact empty message card.
  - This release required zero database migrations.

## [1.3.0] - 2026-10-21

### Added
- **Question Practice & Paper Logging (Milestone 4)**:
  - Separate full-paper and standalone question-practice logging with distinct history tracking and attempt trends.
  - Required multi-chapter mapping (1–200 valid chapters) for question practice with support for single or grouped topical, past-year, or mixed items.
  - Optional question provenance (year, series, paper, variant, question number, duration, notes).
  - Dedicated Stats workspace (`/stats`) with subject-level analytics, score trends, and chapter accuracy breakdowns.
  - Dedicated Logs workspace (`/logs`) with separate full-paper and question practice attempt streams, modal workflows, and URL-driven pagination (`page` query parameter) for question-practice history.
  - Navigation redesign: Updated topbar and sidebar navigation to feature Subjects, Stats, and Logs; the `/past-papers` listing now cleanly redirects (`RedirectType.replace`, HTTP 307) to `/logs`, while existing paper-detail pages remain accessible.
  - Dual performance indicators on `/stats`: Predicted Exam Mark (mark-weighted average strictly per subject/stage with factual evidence volumes, explicitly non-official estimate) and Canonical Readiness Score (35% notes, 40% papers/practice, 25% confidence, with locked A2 readiness isolated as null).
  - Authenticated Stats API endpoint (`GET /api/stats`): Serves chapter accuracy breakdowns and subject indicators with `Cache-Control: private, no-store, max-age=0`.
  - Bounded in-memory client session caching with user-isolation safeguards, request sequence counters, and mutation-driven cache invalidation to improve subject-switching responsiveness across repeated tab visits.
  - Database Migrations 031 (`20261014000031_practice_sessions_foundation.sql`), 032 (`20261016000032_practice_mapping_validation.sql`), and 033 (`20261017000033_a2_practice_logging_and_indicators.sql`) creating separate practice sessions schema, strict `SELECT` only table grants for authenticated clients, RPC contracts, chapter validation, and A2 logging support (applied in Preview project `eiyrzzcmljhrucazgxpm` and applied to Production Singapore Supabase `uvprmojmscndtwgkvjbi` on 2026-10-21 under Gate 3; PR #32 merged at `d277d40` and deployed to Production on 2026-10-21).

### Fixed
- Improved subject switching responsiveness on Stats and Logs via optimistic active-tab selection, parallelized server-side reads, and client session caching.
- Resolved race conditions on rapid tab switching using monotonic request counters and active subject validation.
- Fixed loading skeleton persistence bug where overview prop reconciliation superseded pending requests without restarting lower sections.
- Repaired session cache ownership initialization so cache is properly scoped to the authenticated user on fresh component mounts.
- Corrected route remapping and stage preservation edge cases during practice logging.

### Deferred
- Minor cosmetic tweaks on Stats and Logs (non-blocking visual refinements) are deferred to patch release v1.3.1.

## [Operational] - 2026-10-01

### Added
- **Milestone 3 Production Cron Activation (PR #30)**:
  - Activated daily Cambridge grade-threshold discovery schedule on Vercel (`0 7 * * *` UTC) targeting `/api/cron/grade-threshold-discovery`.
  - Added `tests/vercel-cron-config.test.ts` to enforce the single discovery cron configuration and assert that mutating route `/api/cron/grade-thresholds` remains unscheduled and dormant.
  - Executed and verified first authorized Production invocation via Vercel native cron Run control (`dpl_5x3V5hGMkf8vbRwYgtyMjqsiVhg4` on `sin1`, CLI trigger initiated at 06:23:19.351Z, serverless runtime log event recorded at 06:23:19.625Z UTC / `1790835799625`), emitting exactly one sanitized `grade_threshold_discovery_executed` structured runtime log with healthy outcome `no_change` across all 5 MVP subjects (HTTP 200, 4612ms). The discovery route is designed and structurally tested to avoid Supabase and mutating modules, and no elevated Supabase server credential is configured for the discovery job (the function log was not a database audit).

## [1.2.1] - 2026-09-30

### Fixed
- **Bug Fix: Subject Route Display**:
  - Selected Mathematics papers now map to the correct Subject Route chapter groups.
  - Statistics 1 remains available during staged AS study, while Pure 3 and Mechanics stay locked until A2.
  - Selected papers now appear before unselected components, with AS papers listed ahead of A2 papers.
- **Least-Privilege Database Grants (Migration 029, PR #25)**:
  - Removed effective `TRUNCATE`, `TRIGGER`, `REFERENCES`, and PostgreSQL 17+ `MAINTAIN` privileges from `PUBLIC`, `anon`, and `authenticated` across public relations.
  - Removed all anonymous and `PUBLIC` writes, reduced authenticated table-level writes to the six approved operation pairs, and retained only the approved `user_subjects` column updates.
  - Locked sensitive internal, import-audit, ledger, RPC-managed, and catalogue relations to their reviewed client boundaries while preserving required `service_role` administration.
  - Hardened default privileges for future `postgres`-owned public relations and reloaded the PostgREST schema cache after the hosted migration.
  - Verified the hosted Singapore rollout with 23/23 rollback-only pgTAP assertions, unchanged critical row counts, synchronized migration history through 029, and a successful Production deployment from merge commit `d89e9a2441d5792959d8f786701ff46788da5a6e`.
- **Route Remapping Integrity & Stage Preservation (Migration 028, PR #22)**:
  - Fixed `configure_subject_route` to preserve `current_stage = 'a2'` and A2 unlock metadata when an already-staged student re-saves or switches paper combinations within the staged route.
  - Hardened `transition_to_a2` with canonical continuation mapping, explicit paper selection support (`p_paper_selections`), Continuation Preservation Rule enforcement, and atomic rollback on invalid route transitions.
  - Added explicit handling for Mathematics Pure 2 (`p1_p2`), blocking automatic transition without valid staged paper selections and requiring explicit valid selection.
  - Preserved existing paper selections for custom/unsupported subjects transitioning without replacement selections.
  - Verified with 23/23 hosted pgTAP database tests and 78 client/server unit and integration tests.

---

## [1.2.0] - 2026-09-02

UI foundation and accessibility release merged via PR #12 at merge commit `abed20ba325e99113813a8860be7f4a22c1fc39c` (with release-closeout merge commit `a4ea17993e0f9250eb1c50a41d930a8c4f5a4d2c`, annotated tag object `1c4524fcd1f747a7e00674d7c0aa8551f2180d94`, and published [GitHub Release](https://github.com/SWEATChamp/Atlas/releases/tag/v1.2.0)), deployed to Vercel production (`9RCwZ6xAY7ohAqxNn2msJzcCXcUi` and documentation deployment `8shqSC2QMjNVMsVn6ABoc36xWvm4` on `https://atlas-alpha-vert.vercel.app` via Singapore `sin1`), and verified through authenticated production smoke testing. This release involved zero database migrations.

### Added
- Accessible dependency-free `Dialog` primitive (`components/ui/dialog.tsx`) supporting accessible name/description associations (`titleId`, `descriptionId`), initial focus management, circular focus trapping (Tab/Shift+Tab), Escape key dismissal, universal focus restoration on every closure path/unmount (`previousActiveElementRef`), body scroll locking, and 44×44px touch targets.
- Two-step Subject controls guide dialog (`components/subjects/subject-controls-guide.tsx`, `components/subjects/subject-guide-launcher.tsx`) lazy-loaded on Subject detail views. Features versioned dismissal persistence (`atlas_subject_controls_guide_v1`), safe storage accessor (`lib/storage.ts`), coordination with What's New modal to prevent competing auto-opens, exact copy for confidence ratings and notes status tracking, visual 5-star example representations, "Step 1 of 2" / "Step 2 of 2" indicators, and a permanently visible "Guide" button beside Chapters.
- Canonical shared mappings for chapter controls (`lib/subject-controls.ts`, `lib/subject-guide-state.ts`) ensuring status cycle (`none → in_progress → complete`), labels ("Not started", "In progress", "Complete"), and 1–5 confidence levels remain synchronized across UI and guide.
- Semantic one-way complete action `<button type="button" aria-label="Complete mission: ...">` with minimum 44×44px touch targets for `MissionCard` completion, and separate `Undo` button.
- Keyboard-operable `PaperCard` with accessible semantic link (`<Link href="...">`) and independent edit and delete buttons.
- Native radio semantics and connected form labels on `RouteSetupSheet` (`<input type="radio">` with `<label>`) and `A2TransitionModal`.
- Request caching via `React.cache()` on `getPaperDetail()` and `getSubjectDetail()` to deduplicate server reads during metadata generation and page rendering.
- Accessible progress attributes (`role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, `aria-valuetext`) across `XpLevelBar`, `SubjectReadinessList`, and readiness progress bars.
- Universal Framer Motion reduced-motion support via `<MotionProvider>` wrapping the app in `<MotionConfig reducedMotion="user">` and `useReducedMotion()` hooks.
- Live region toast announcements (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`) on `DashboardView`.
- Comprehensive unit test suites in `tests/subject-controls-guide.test.ts`, `tests/accessibility-semantics.test.ts`, `tests/release-notification.test.ts`, and `tests/version-sync.test.ts` verifying auto-opening, dismissal, versioning, safe/throwing storage fallback, modal auto-open coordination, rendered HTML structure, canonical status order, confidence levels, touch targets, and accessible radio/action semantics (134 tests across 17 files passing).
- Established `goal.md` as the tracked, authoritative master product plan for product direction, milestone objectives, calculation rules, and verification standards.

### Changed
- Refactored `WhatsNewModal`, `LogPaperModal`, `SubjectManager`, `A2TransitionModal`, and `RouteSetupSheet` to use the accessible `Dialog` primitive.
- Global design system cleanup (`app/globals.css`): unified `--border-accent`, `.btn-icon` min 44×44px touch target, deduplicated skeleton styles, and comprehensive `@media (prefers-reduced-motion: reduce)` rules for animations, transitions, and loading shimmers.
- Flattened Dashboard and Subject sections: removed redundant nested cards, replaced decorative emoji interface elements with Lucide icons (e.g. Star, CheckCircle2), and aligned colors to restrained neutral-dark with muted slate-blue accents.
- Responsive app header and 320px viewport resilience: prevented user display name truncation overflow on narrow viewports while maintaining 44px mobile touch targets.
- Verified through Preview deployments (`ApihahfPteHbQwYg5je6dVa8AymT`, `7qSYmzFZLnK8nKioamjB7kDgEhtF`, `ESWA1crtAKir5rpNbeAUYdSvGK1n`) and authenticated Production smoke testing on Vercel (`9RCwZ6xAY7ohAqxNn2msJzcCXcUi`):
  - Verified returning-user release update dialog displayed version `1.2.0`, title `Accessible UI Foundation & Subject Controls Guide`, and all four approved highlights.
  - Verified upgrade notification appears for returning users upgrading from `1.1.1`.
  - Verified release notification dismissal persists across page reload.
  - Verified visible `Atlas v1.2.0` in the authenticated application footer.
  - Verified Sign In followed by authenticated Dashboard, Subjects, Subject details, Past Papers, and paper details loading correctly.
  - Verified Subject controls guide first-visit auto-open, Next/Back navigation, Escape key dismissal, return focus to the Guide launcher, manual reopen via "Guide" button beside Chapters, and dismissal persistence across reload.
  - Verified zero horizontal overflow across 320px, 375px, 390px, 768px, and 1280px viewports on Dashboard, Subjects, and Past Papers.
  - Verified Past Paper detail view loaded correctly and separately passed the 320px overflow and touch-target check.
  - Verified minimum 44×44px touch targets across touch-oriented layouts from 320px through 768px.
  - Verified zero browser console warnings or errors and zero study-record modifications.

---

## [1.1.1] - 2026-09-01

Operational patch release deployed to Vercel production at merge commit `7b2203f` and verified through production smoke testing. Migrated Atlas database, authentication, and backend services from Sydney (`ap-southeast-2`) to Singapore (`ap-southeast-1`). This release involved no new database migration: all 27 canonical migration records (000–026) were restored, verified, and audited during the project migration.

### Changed
- Migrated production database, Auth, and Storage infrastructure to Singapore (`ap-southeast-1`), placing services closer to the primary user base.
- Updated application release metadata in `lib/version.ts`, `package.json`, and `package-lock.json` to version `1.1.1` (`Singapore Infrastructure Migration`).
- Updated release metadata displayed by the existing release notification dialog to present Singapore Infrastructure Migration highlights to returning users.
- Updated semantic version synchronization and release-state lifecycle unit tests for version `1.1.1` and date `2026-09-01`.

---

## [1.1.0] - 2026-08-28

Application-only release deployed to Vercel production at merge commit `7071fa0` and verified through production smoke testing. The release-closeout and tagged production commit is `5a8d69e6ee96cdcfb3c4e71e5c499222421164f8`. The `v1.1.0` Git tag is present, while the GitHub Release object is currently absent. No Supabase migration was required.

### Added
- Authoritative user-facing release metadata module (`lib/version.ts`) synchronised with `package.json` at version `1.1.0`.
- Visible, accessible semantic version display in the authenticated application shell footer (`Atlas v1.1.0`).
- Accessible, latest-only "What's New" release update notification dialog (`components/whats-new-modal.tsx`) with client-safe `localStorage` dismissal persistence, focus trap, Escape key handling, and background scroll locking.
- Pure release state helpers (`lib/release-state.ts`) for safe storage access and version comparison.
- Agent workflow and version-control discipline rules added to `AGENTS.md`.
- Meaningful component structural tests in `tests/mission-layout.test.ts` verifying responsive 2-tier layout markup, long title/description rendering, Replace, and Undo controls.
- 14 new unit tests covering version synchronization, release notification state and safe storage access, and mission layout component structure (112 unit tests total).

### Fixed
- Fixed Dashboard mission cards failing to reflow while a desktop or split-screen window was resized. Cards now query their own available inline size, switch to a flexible 2-tier layout at ≤640px, and retain the existing mobile overflow protections.
- Allowed long mission titles and descriptions to wrap cleanly (`overflow-wrap: break-word`) without overflowing the document.
- Wrapped the Daily Missions header and "Generate / Refresh" controls cleanly on narrow viewports.
- Enforced ≥44px touch height on the header Atlas logo link.
- Enforced ≥44×44px touch target on the "Configure {subject}" route selection button in `RouteSelectionBanner`.

---

## [1.0.0] - 2026-08-27

### Added
- **Production Performance & Mobile Responsiveness (Phase 2.11 — commit `39427dd`):**
  - Implemented optimistic AS/A2 paper-stage tagging with synchronous in-flight duplicate prevention (`inFlightRef`), per-paper pending saving state, double-click and conflicting stage click prevention, and automatic error rollback.
  - Hardened `assignPaperStage` Server Action with runtime Zod schema validation (UUID and `'as' | 'a2'`), row-count update verification (`.select('id')`), untagged row restriction (`.is('stage', null)`), and safe user-facing error messages.
  - Locked paper card actions (navigation, edit, delete) while a stage update is saving, and populated edit modals with `effectiveStage ?? 'as'`.
  - Created lightweight client state island (`PaperStageProvider` & `lib/papers-state.ts`) synchronising tagging prompt and attempts list while keeping charts and page shell server-rendered.
  - Established a single current-page reconciliation path using Server Action cache revalidation without redundant client-side `router.refresh()` calls.
  - Streamlined Past Papers data fetching on the "All" view by deriving untagged papers directly from the full paper query, saving a database round trip during page loads while preserving global untagged queries on filtered views.
  - Redesigned navigation header with explicit CSS Grid areas to ensure exact desktop order (`logo` → `nav` → `user`) and mobile 2-tier layout (`logo` + `user` on row 1, `nav` on row 2).
  - Enforced mobile touch target compliance (≥44×44px) across navigation links, sign-out, filter tabs, tagging buttons, paper action icons, form inputs, and chapter status/confidence toggles.
  - Resolved mobile horizontal page overflow (`scrollWidth <= clientWidth`) across 320px, 375px, 390px, 768px, and desktop widths on Dashboard, Subjects, Subject Details, and Past Papers.
- **Application Performance Round 2 & State Reconciliation (Phase 2.10):**
  - Single-source-of-truth client-side dashboard state management (`DashboardView`) with immediate atomic mission feedback and state reconciliation across missions, XP, levels, and streaks.
  - Replaced `getUser()` in the proxy with `getClaims()` and explicit JWT claims validation, preserving Supabase cookies across redirects.
  - Server-side onboarding layout guard (`app/(auth)/onboarding/layout.tsx`), preserving Client Component architecture for `app/(auth)/onboarding/page.tsx`.
  - Added pure piecewise `computeLevel()` and Level 15 title `Mythic` in `lib/xp.ts` matching PostgreSQL definitions.
  - Converted Past Papers subject filter tabs to Next.js `Link` components with automatic prefetching and `aria-current`.
  - Added `@vercel/speed-insights` for real-user Core Web Vitals performance telemetry.
- **Subject Enrollment Management (Migration 026 — Applied to Hosted Supabase):**
  - Added an “Add or remove” subject manager that offers only the five supported MVP subjects for new enrollment.
  - Added a required removal confirmation describing the exact preservation behavior.
  - Archived removals rather than deleting enrollments, preserving chapter progress, paper history, completed missions, route configuration, and XP.
  - Enforced a maximum of five active subjects and prevented removal of the final active subject at both application and database boundaries.
  - Skipped pending missions for archived subjects and restored the same enrollment ID when a supported subject is re-added.
  - Restricted direct enrollment membership mutations so add/archive changes must pass through the guarded RPCs while exam-date, target-grade, and priority edits remain available.
  - Added 21 pgTAP regression tests and 3 unit tests.
- **Dashboard Statistics Hotfix (Migration 025 — Applied to Hosted Supabase):**
  - Restored user-local `days_until` values in `get_user_dashboard_stats` after Migration 024 omitted the field.
  - Returned an effective current streak of zero when the stored last-activity date is older than yesterday, without changing the historical longest streak.
  - Added defensive countdown formatting so missing or invalid values never render as `undefinedd`.
  - Added 7 pgTAP regression tests and 2 unit tests.
- **Application Performance & Dashboard Polish (Phase 2.9):**
  - Reused authenticated user and profile reads within each server render instead of repeating the same Supabase validation across layouts and page loaders.
  - Used the dashboard aggregate for Subjects-page readiness, removing per-subject readiness network round trips.
  - Removed the redundant dashboard chapter-count query now that Migration 025 returns `has_chapter_data`.
  - Added immediate route-level loading skeletons and deferred Past Papers charts and paper-entry forms from the initial client bundle.
  - Removed render-blocking third-party font requests in favour of a deterministic system-font stack.
  - Added clock-skew tolerance to the mission Undo control while leaving PostgreSQL as the authority for the 10-minute rule.
  - Distinguished “some subjects are missing exam dates” from the true no-dates state.
- **Five-Subject MVP Syllabus Content & Subject Availability (Migration 024 — Applied and Hosted-Verified):**
  - Gated syllabus onboarding and selection to exactly 5 MVP subjects via `subjects.is_available`: Mathematics 9709, Further Mathematics 9231, Physics 9702, Chemistry 9701, and Computer Science 9618.
  - Preserved grandfathered user enrollments in non-MVP subjects while isolating modern onboarding routes.
  - Added normalized catalogue tables: `subject_papers`, `subject_valid_routes`, `subject_route_papers`, and `chapter_papers`.
  - Deprecated non-syllabus chapters with `chapters.is_active = FALSE` (Mathematics Pure 1 Vectors `number = 99`, Physics Electromagnetic Induction `number = 99`).
  - Implemented scoped positive-number collision-safe staging (`+1000`) for legacy Mathematics, Physics, and Chemistry chapters during migration.
  - Seeded complete official 37-topic Chemistry 9701 (topics 1–22 AS, 23–37 A2; Group 2 as topic 27, Transition Elements as topic 28).
  - Seeded Physics 9702 chapter splits (Topic 8 Superposition, Topic 15 Ideal Gases).
  - Seeded 24 Further Mathematics 9231 and 20 Computer Science 9618 official chapters with paper linkages.
  - Added FK `subject_paper_id` on `daily_missions` (indexed), `subject_paper_selections`, and `past_papers`.
  - Added database triggers: `validate_chapter_paper_subject`, `validate_subject_paper_selection`, and `validate_past_paper_entry` (with narrow legacy exception for unchanged legacy rows).
  - Authored comprehensive pgTAP database tests in `mvp_syllabus_content.test.sql` and unit tests in `tests/mvp-syllabus.test.ts` and `tests/as-a2-flow.test.ts`.
- **Mission Quality, Workload & Variety Balancing (Migration 023 — Applied to Hosted Supabase):**
  - Added `estimated_minutes` column to `daily_missions` (CHECK 5–120 mins) and backfilled existing missions with sensible duration estimates (10–60 mins).
  - Constrained `user_settings.max_missions_per_day` to 1..3 (default 3) and backfilled existing settings > 3 to 3.
  - Overhauled `generate_daily_missions` algorithm: max 2 missions per subject across active budget, no duplicate target entities on the same date, balanced category rotation, and bite-sized action titles.
  - Added atomic, pre-validated `replace_mission` RPC with row locking (`FOR UPDATE`) and candidate availability validation.
  - Added quiet UI duration display with `<Clock /> ~X min` and secondary "Replace" button with specific loading state and propagation isolation.
- **AS/A2 Database Foundation & Flow (Migrations 020–022 — Applied to Hosted Supabase):**
  - Applied and verified Migration 020 with `study_route`, `current_stage`, `a2_unlocked_at`, and `a2_unlock_method` columns on `user_subjects`; `stage` on `chapters` and `past_papers`; `subject_paper_selections` and `subject_stage_results` tables with RLS; enum types and indexes.
  - Added route selection UI (`RouteSelectionBanner`, `RouteSetupSheet`) and Onboarding Step 4 for choosing AS only, Staged A Level, or Full A Level per subject.
  - Added paper combination selection (`PaperSelectionPanel`) for Mathematics (Pure 1/Pure 3/Mechanics/Statistics).
  - Implemented stage-aware readiness calculation via PostgreSQL `compute_readiness_score(user_id, subject_id, stage)` RPC.
  - Added separate AS and A2 readiness displays across dashboard and subject pages; removed averaged readiness hero chip.
  - Added A2 transition modal supporting standard AS result entry with carry-forward validation and early manual unlock.
  - Tracked mission completion attempts via `daily_missions.completion_attempt` and returned detailed XP breakdowns (`mission_xp`, `daily_bonus_xp`, `achievement_xp`, `total_xp_awarded`, `new_total_xp`).
  - Added atomic mission undo reversing mission XP, daily completion bonus, and attempt-linked achievements.
  - Added atomic onboarding subject selection via `set_onboarding_subjects` RPC.

### Fixed
- Replaced inconsistent application-side readiness calculation with database-level single source of truth.
- Prevented unconfirmed and inaccessible subject chapters from generating daily missions.
- Tightened `carry_forward = TRUE` constraint to require both `stage = 'as'` and `result_type = 'actual'`.
- Corrected onboarding and subject settings so Further Mathematics requires a valid paper route and fixed-route subjects receive their canonical paper selections.
- Replaced decorative gradients, glows, emoji icons, colour dots, and unnecessary card groups with a restrained neutral interface and one shared action accent.
- Reconciled Migration 024 acceptance counts to 68 migration-specific and 173 total database tests.
- Corrected expired streaks being displayed as active until the next mission action recalculated them.
- Corrected dashboard subject-readiness cards rendering `undefinedd` when `days_until` was absent.
- Corrected the mission Undo control being hidden until refresh when the hosted database clock was slightly ahead of the browser clock.
- Corrected the dashboard claiming that no exam dates were set when only one enrolled subject lacked a date.

### Known Issues & MVP Limitations
- One transient failure was observed on the first production Google sign-in attempt; subsequent sign-ins succeeded and no browser console errors were recorded. Continue monitoring authentication logs.
- Non-MVP subjects (such as Biology 9700) are flagged as unavailable (`is_available = FALSE`) for new onboarding while preserving grandfathered enrolments.
- Migrations 025–026 and their matching application changes are deployed. The production subject manager has been checked through the non-destructive confirmation/cancel path; a live remove-and-re-add preservation exercise has not been performed.

---

## [0.1.0] - 2026-08-26

### Added
- Project folder structure initialization.
- Complete Database Schema via Supabase migrations (000 to 012).
- Tables created: profiles, subjects, user_subjects, chapters, user_chapters, past_papers, paper_question_attempts, daily_missions, xp_events, streaks, user_achievements, google_docs_tokens, notifications, user_settings.
- Future stub tables: friendships, friend_requests, study_pets, pvp_challenges, challenge_progress, ai_coach_conversations, ai_coach_messages, user_currencies, shop_items, user_inventory.
- Full suite of Row Level Security (RLS) policies.
- Initial seed data for CAIE A-Level subjects and 20 achievement definitions.
- PostgreSQL Functions for XP management, daily mission generation, and readiness score calculation.
- System design documentation (`docs/` directory).

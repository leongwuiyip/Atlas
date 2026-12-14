# A-Level Atlas

A-Level Atlas is a mission-driven revision dashboard for Cambridge International AS & A Level students. It brings syllabus progress, confidence, past-paper results, daily study missions, readiness, XP, and study streaks into one place.

## Explore demo (no sign-in required)

Try the live recruiter and visitor demo at **[https://atlas-alpha-vert.vercel.app/demo](https://atlas-alpha-vert.vercel.app/demo)** (or click **Explore demo** on `/login`).

- **Shared application UI**: `/demo` renders the same principal Dashboard, Subjects, Subject Detail, Logs, Paper Detail, and Stats components as the signed-in app, backed by explicit browser-local adapters.
- **Supported demo workflows**: Complete, undo, and replace daily missions (with local XP, streak, and achievement accounting); browse the full 5-subject Cambridge MVP catalogue (144 chapters); add, archive, and restore subjects; switch study routes (`AS Only`, `Staged`, `Full A Level`), paper combinations, target grades, and exam dates; unlock A2 with sample AS result context; update chapter notes and confidence; log, edit, stage-tag, and inspect full papers and question-level breakdowns; log and edit multi-question practice; and inspect live readiness estimates and accuracy trends.
- **Isolation & reset**: All demo records belong to a fictional student (`Maya Lin`) stored only in your browser's `sessionStorage` (`atlas_demo_state_v1`, with an in-memory fallback when storage is unavailable). Demo activity never reads or mutates hosted student accounts, and **Reset demo** restores the initial sample dataset at any time. Use **Sign in** in the header to switch to real Google authentication.
- **Scope boundaries**: Onboarding (`/onboarding`), real Google OAuth/hosted student-data mutations, Google Docs integration/achievements, and the planned Milestone 5 Target-Grade Marks Planner are excluded from the guest demo. Demo readiness and mission scoring run in browser-local TypeScript without direct PostgreSQL execution.

### 2-minute recruiter walkthrough

1. Open [https://atlas-alpha-vert.vercel.app/demo](https://atlas-alpha-vert.vercel.app/demo) (or `/login` → **Explore demo**) and confirm the **Demo — sample data** banner and **What's new** (`v1.3.7`).
2. Complete and undo a daily mission on **Dashboard** to see XP, streak, and achievement updates.
3. Open **Subjects** → **Add or remove** to view all five Cambridge subjects, then open **Physics (9702)** to inspect **Unlock A2**, study-route/paper setup, target-grade, exam-date, and chapter controls.
4. Open **Logs** to create or edit a full paper (with question numbers and chapter mappings), inspect its **Paper Detail** page, or log multi-question practice, then review updated analytics on **Stats**.
5. Click **Reset demo** to restore the initial sample state.

## Project status

This project is an early MVP intended for a small private pilot.

Available now:

- Google sign-in and guided onboarding
- Subject enrolment, target grades, editable exam dates, and AS/A2 study routes
- Chapter notes, confidence tracking, and route-aware chapter access
- Component-aware past-paper and question-level result logging
- Separate AS/A2 readiness, XP, levels, streaks, mission completion, and undo
- Realistic daily mission generation with workload and variety limits
- Credential-free **Explore demo** (`/demo`) sharing the authenticated application's principal UI with browser-local sample data (v1.3.5–v1.3.7)

Release status and known limitations:

- Migrations 020–026 are applied to hosted Supabase and recorded in remote migration history.
- Migration 024 was backed up, applied, and verified on 2026-08-27; all 18 hosted catalogue and data-preservation checks passed. The matching application release was deployed to Vercel on 2026-08-27. Production smoke testing confirmed authentication, preserved enrolments, route-aware chapter access, paper-form component filtering, and mission completion/undo XP accounting.
- Migrations 025–026 were backed up, applied, recorded, and verified on hosted Supabase on 2026-08-27; all eight hosted boundary checks returned `true`. The matching dashboard and subject-management application changes are deployed. Production smoke testing confirmed valid readiness countdowns, the five active MVP subjects, and the required removal confirmation flow.
- Phase 2.10 (Application Performance Round 2 & Speed Insights) is deployed to production with active Speed Insights telemetry.
- v1.1.0 (Dashboard Mobile Compatibility & Update Notifications) was deployed and production-verified on 2026-08-28 at merge commit `7071fa0`, with annotated tag `v1.1.0` published from release-closeout commit `5a8d69e`. Daily Mission cards respond to their own available width across desktop, split-screen, tablet, and phone layouts; the release also includes mobile overflow fixes, 44×44px touch targets, visible semantic versioning (`Atlas v1.1.0`), and an accessible latest-only "What's New" dialog. All 112 unit tests passed.
- v1.1.1 (Singapore Infrastructure Migration) was deployed to Vercel production and verified on 2026-09-01 at merge commit `7b2203f` (with release-closeout merge commit `8448e18c531dfc77c211f31d67c6fa5c1be8a333`, annotated tag object `3e734da62b94247a098318f505204c4f0a8d6ea6`, and [GitHub Release](https://github.com/SWEATChamp/Atlas/releases/tag/v1.1.1)). Database, authentication, and backend services were migrated from Sydney to Singapore (`ap-southeast-1`). All 27 existing migration records were restored, verified, and audited during project migration; accounts, subjects, progress, missions, past papers, and XP were preserved intact.
- v1.2.0 (Accessible UI Foundation & Subject Controls Guide) was deployed to Vercel production and verified on 2026-09-02 at merge commit `abed20ba325e99113813a8860be7f4a22c1fc39c` (with release-closeout merge commit `a4ea17993e0f9250eb1c50a41d930a8c4f5a4d2c`, annotated tag object `1c4524fcd1f747a7e00674d7c0aa8551f2180d94`, and [GitHub Release](https://github.com/SWEATChamp/Atlas/releases/tag/v1.2.0)). It establishes an accessible dependency-free `Dialog` primitive, restrained dark design system, two-step Subject controls guide (`atlas_subject_controls_guide_v1`), responsive 320px–1280px layouts with zero horizontal overflow, compliant touch targets (≥44×44px) across 320px–768px touch-oriented viewports, returning-user `v1.2.0` release notification with upgrade detection from v1.1.1 and dismissal persistence, visible `Atlas v1.2.0` footer, and canonical status/confidence mappings.
- Recruiter Demo & Shared UI Extension (`v1.3.5`–`v1.3.7`, standalone extension alongside core milestones): delivered across PR #42 (`851395b`, 2026-12-09), PR #43 (`3ed8e1c`, 2026-12-10), and PR #44 (`6768059`, 2026-12-14; GitHub Production deployment `8531859578`, Vercel `AP5MCrvpb3T4Wcq732yJc6Tmsq7d`) with zero database migrations. See [docs/changelog.md](docs/changelog.md) and [docs/roadmap.md](docs/roadmap.md) for release details, remaining Milestone 4 signed-in Production verification gates, and Milestone 5 (planned). Git tags and GitHub Releases for `v1.3.5`–`v1.3.7` have not yet been published (latest published tag/release is `v1.3.4`).
- Mission undo reverses attempt-linked XP and recalculates the streak from remaining activity; chapter review timestamps remain unchanged in the MVP.
- Google Docs integration has not started.

See the master product plan in [goal.md](goal.md) and the implementation roadmap in [docs/roadmap.md](docs/roadmap.md) for current planning and execution status.

## Current study structure

Each supported subject uses one of three routes:

- AS only
- Staged A Level: AS followed by A2
- Full A Level in one examination session

Atlas shows separate AS and A2 readiness values. The current five-subject MVP catalogue is Mathematics 9709, Further Mathematics 9231, Physics 9702, Chemistry 9701, and Computer Science 9618. In this platform, “Additional Mathematics” means Further Mathematics 9231, never IGCSE 0606 or O Level 4037.

## Technology

- Next.js 16 and React 19
- TypeScript and Tailwind CSS
- Supabase Authentication and PostgreSQL
- Framer Motion and Recharts
- Vercel deployment target

## Local setup

### Requirements

- Node.js 20.9 or newer
- npm
- A Supabase project
- Supabase CLI for database migrations
- Google OAuth credentials for Google sign-in

### Installation

```bash
git clone <repository-url>
cd "A-Level Atlas"
npm install
cp .env.local.example .env.local
```

Add your local credentials to `.env.local`, then start and initialise the local database:

```bash
npx supabase start
npx supabase db reset
```

`db reset` deletes and recreates the local database. Production releases follow the reviewed database-first process in [the deployment guide](docs/deployment.md); do not point local setup commands at hosted Supabase.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or [http://localhost:3000/demo](http://localhost:3000/demo) for the credential-free browser-local recruiter demo).

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase browser key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase administration key |
| `CRON_SECRET` | Server-only bearer token for authenticated Vercel cron routes |
| `GRADE_THRESHOLD_IMPORT_SECRET` | Separate server-only token for the dormant mutating threshold import route |
| `NEXT_PUBLIC_APP_URL` | Application URL, such as `http://localhost:3000` |
| `NEXT_PUBLIC_APP_NAME` | Display name for the application |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback URL |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Key used to encrypt stored Google tokens |

Never commit `.env.local` or any real credentials.

## Commands

```bash
npm run dev    # Start local development
npm run build  # Create and check a production build
npm run lint   # Run code checks
npm test       # Run unit tests
npm run test:db # Run local database tests
npm run start  # Run the production build locally
```

## Documentation

- [Master Product Plan](goal.md)
- [Architecture](docs/architecture.md)
- [Database](docs/database.md)
- [API](docs/api.md)
- [Setup](docs/setup.md)
- [Deployment](docs/deployment.md)
- [Roadmap](docs/roadmap.md)
- [Changelog](docs/changelog.md)
- [UI Guidelines](docs/ui-guidelines.md)
- [Contributing](docs/contributing.md)

## Repository safety

Database migrations belong in `supabase/migrations` and should be committed. Local environment files, build output, Supabase temporary files, editor settings, logs, and credentials are excluded by `.gitignore`.

# ORAEL — Make time feel intentional.

ORAEL is a full-stack **personal productivity, structured routine, and goal analytics platform**. Built for people who want more than a checklist, ORAEL combines time-blocked calendar scheduling, bounded recurrence rules, **immutable routine versioning**, milestone-attributed goal progress, real timestamp-based punctuality tracking, and browser + background Web Push notifications inside an Apple-inspired **Liquid Glass** interface with true pure-OLED dark mode (`#000000`).

---

## Core Capabilities

- **Overview Workspace** (`src/views/OverviewView.tsx`)
  - Time-of-day greeting anchored to the user's IANA timezone, radial SVG daily completion ring, punctuality metric, 7-day cadence overview, chronological **Today's Schedule**, **Upcoming Activities**, and quick actions.
- **Interactive Time-Blocked Calendar** (`src/views/CalendarView.tsx`)
  - **Day**, **Week**, **Month**, and **Agenda** views with smooth transitions and date navigation.
  - Click empty time slots to schedule activities, click events to edit, **drag and drop** across times/days, and **resize** durations directly on the 24-hour grid.
  - Overlapping event column layout and automatic conflict warnings (`src/domain/conflicts.ts`).
- **Advanced Recurrence Engine** (`src/domain/recurrence.ts`)
  - Supports **Does not repeat**, **Every day**, **Every weekday**, **Every week**, **Selected weekdays**, **Every month** (clamped cleanly for shorter months), and custom intervals.
  - Supports explicit start/end dates, fixed counts (**for N days / weeks / months**), or indefinite schedules.
  - Supports editing a **single occurrence**, **this & future occurrences**, or the **entire series** without corrupting past records.
- **Immutable Routine Versioning & Comparison** (`src/views/RoutinesView.tsx`, `server/workspaceRepo.ts`)
  - Updating a routine creates a **new routine version** (`v1`, `v2`, ...) while preserving completed historical occurrences and punctuality records on earlier versions.
  - Includes pause, resume, archive, delete controls, and a side-by-side **Routine Performance Comparison** view across versions or separate routines.
- **Meaningful Goal & Milestone Management** (`src/views/GoalsView.tsx`, `src/domain/analytics.ts`)
  - Long-term and short-term goals with target dates, priorities, milestones, linked routines/tasks, and real progress computed from completed milestones and invested vs. scheduled hours.
- **Task Lifecycle Management** (`src/views/TasksView.tsx`)
  - Distinguishes **scheduled time** from **actual completion timestamp**, supporting `upcoming`, `in_progress`, `completed`, `skipped`, `missed`, and `rescheduled` states with search and category/priority/goal/status filtering.
- **Productivity & Punctuality Analytics** (`src/views/AnalyticsView.tsx`, `src/domain/analytics.ts`)
  - Measures on-time vs. early/late completions against the user's configurable grace period (`grace_period_minutes`).
  - Daily/weekly/monthly metrics, Recharts completion & punctuality trend graphs, 30-day consistency heatmap, time-of-day consistency breakdown, category distribution, and strict isolation between **Personal** data and optional **Sample Preview** data.
- **Smart Notifications & Background Web Push** (`src/services/notifications.ts`, `server/push.ts`, `public/sw.js`, `supabase/functions/send-reminders/index.ts`)
  - Configurable reminder lead times (at start, 5m, 10m, 15m, 30m, or custom), in-app Notification Center slide-over, browser `Notification` API (requested only upon explicit user action), and VAPID Web Push support when tabs are closed.
- **DST-Safe Timezone Engine & Appearance** (`src/domain/temporal.ts`, `src/styles/tokens.css`, `src/index.css`)
  - Built on `Temporal` (`temporal-polyfill` loaded cleanly when native `Temporal` is absent) for DST transitions and IANA timezones.
  - **Liquid Glass** UI with translucent frosted panels, pointer-reactive 3D `PerspectiveCard` tilt, `motion/react` spring transitions respecting `prefers-reduced-motion`, and 3-state **System / Light / Dark (`#000000` OLED)** theme switching.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Motion (`motion/react`), Recharts, Lucide React, `@fontsource-variable/inter`, `temporal-polyfill`
- **Local Full-Stack Backend (Default Zero-Config Mode):** Node.js HTTP server (`server/index.ts`) + built-in SQLite (`node:sqlite`, `server/db.ts`), `scrypt` password hashing + session auth (`server/auth.ts`), `web-push` VAPID delivery (`server/push.ts`)
- **Cloud Backend Option:** Supabase PostgreSQL with Row Level Security (`supabase/migrations/001_initial_schema.sql`), Supabase Auth, and Deno Edge Function for reminder dispatch (`supabase/functions/send-reminders/index.ts`)
- **Testing:** Vitest, Testing Library (`@testing-library/react`, `@testing-library/jest-dom`), JSDOM

---

## Project Structure

```text
├── public/
│   ├── orael-icon.svg             # App mark
│   └── sw.js                      # Service worker for Web Push & notification clicks
├── server/
│   ├── auth.ts                    # scrypt hashing & bearer token sessions
│   ├── db.ts                      # SQLite schema & connection bootstrap
│   ├── index.ts                   # HTTP API + production static dist/ server
│   ├── push.ts                    # VAPID Web Push & due reminder scheduler
│   ├── workspaceRepo.ts           # Relational queries, recurrence & routine versioning
│   └── __tests__/api.test.ts      # Full-stack HTTP + SQLite integration tests
├── src/
│   ├── components/
│   │   ├── auth/AuthPage.tsx      # Sign in, Sign up, Password recovery, Demo entry
│   │   ├── layout/AppShell.tsx    # Floating Liquid Glass sidebar, mobile dock, drawer, notifications
│   │   ├── modals/                # TaskEventModal, GoalModal, RoutineModal, RescheduleModal
│   │   ├── onboarding/            # 4-step workspace onboarding flow
│   │   └── ui/                    # PerspectiveCard, AmbientGlassBackground, Dialog, ThemeToggle, ToastRegion
│   ├── context/OraelContext.tsx   # Workspace state & backend synchronization
│   ├── domain/                    # Pure domain logic (temporal, recurrence, conflicts, analytics, sampleData)
│   ├── services/                  # Dual-mode backend adapter (Local SQLite vs Supabase) & notifications
│   ├── styles/tokens.css          # Light & pure OLED Dark Liquid Glass design tokens
│   ├── views/                     # Overview, Calendar, Goals, Routines, Tasks, Analytics, Settings
│   └── __tests__/app.test.tsx     # End-to-end UI + SQLite integration test suite
└── supabase/
    ├── migrations/001_initial_schema.sql
    └── functions/send-reminders/index.ts
```

---

## Getting Started

### Prerequisites

- **Node.js 22+** (uses Node's built-in `node:sqlite` module in local full-stack mode)
- **npm**

### 1. Run Locally (Zero-Config SQLite Mode)

No external database setup is required out of the box. Install dependencies and start both the API server and Vite frontend:

```bash
npm install
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **API Server:** `http://localhost:4310`
- **Local database file:** automatically created at `./data/orael.sqlite`

You can register a new account, sign in, or click **Explore live workspace** to launch the pre-seeded interactive demo.

### 2. Production Build & Start

Build the client bundle (`dist/`) and start the Node server (which serves both `/api/*` and the production SPA):

```bash
npm run build
npm start
```

### 3. Optional: Connect Supabase (PostgreSQL + Auth + Edge Push)

1. Copy `.env.example` to `.env`.
2. Create a Supabase project and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the SQL Editor.
3. Set your project URL and **anon** key in `.env`:

   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

   *(Never place `service_role` keys inside `VITE_*` variables.)*

4. Optional background Web Push when browser tabs are closed:
   - Generate VAPID keys with `npx web-push generate-vapid-keys`
   - Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (and `VITE_VAPID_PUBLIC_KEY` for client subscription)
   - Deploy `supabase/functions/send-reminders/index.ts` and schedule it via Supabase Cron (`pg_cron`)
   - Note: Browser notifications require explicit user permission and HTTPS (or `localhost`).

---

## Scripts & Testing

| Script | Description |
| --- | --- |
| `npm run dev` | Run local Node/SQLite API (`4310`) and Vite client (`5173`) concurrently |
| `npm run build` | Type-check (`tsc --noEmit`) and build production frontend (`dist/`) |
| `npm run build:server` | Type-check & compile server TypeScript (`tsconfig.server.json`) |
| `npm start` | Start Node production server serving API & built `dist/` |
| `npm test` | Run Vitest suites (domain logic, SQLite HTTP API, end-to-end UI flows) |
| `npm run typecheck` | Run TypeScript static type checks |

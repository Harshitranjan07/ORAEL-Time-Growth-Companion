<div align="center">

  <img src="public/orael-icon.svg" width="128" height="128" alt="ORAEL Brand Logo" style="border-radius: 28px; box-shadow: 0 16px 36px rgba(0, 0, 0, 0.4);" />

  # ORAEL
  ### *Make time feel intentional.*

  **A Premium Personal Productivity, Routine Architecture & Goal Analytics Platform**

  [![Live Web App](https://img.shields.io/badge/Live_Web_App-Explore_Online-6366F1?style=for-the-badge&logo=googlechrome&logoColor=white)](https://harshitranjan07.github.io/ORAEL-Time-Growth-Companion/)
  [![GitHub License](https://img.shields.io/badge/License-MIT-00F5D4?style=for-the-badge)](LICENSE)
  [![React 19](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
  [![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4.0-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
  [![Motion](https://img.shields.io/badge/Motion-12.0-EA4C89?style=flat-square&logo=framer&logoColor=white)](https://motion.dev)
  [![Tests](https://img.shields.io/badge/Tests-15%2F15_Passed-success?style=flat-square)](#verification--test-coverage)

  <br />

  👉 **[Open Live Web Application](https://harshitranjan07.github.io/ORAEL-Time-Growth-Companion/)** • **[About ORAEL](#-about-orael)** • **[Explore Features](#-key-features)** • **[Why ORAEL?](#-why-orael--key-advantages)** • **[Architecture](#-architecture--design-system)** • **[Getting Started](#-getting-started)**

</div>

---

## 📖 About ORAEL

### *The Philosophy of Intentional Time*

**ORAEL** was created out of a simple observation: modern productivity tools often cause more anxiety than clarity. When schedules are treated as endless checklists, tasks feel transactional and time slips away. 

ORAEL is anchored in the Latin concept of *ora* (hour, boundary, time) and *el* (elevation). Our mission is to **make time feel intentional** — turning amorphous blocks of hours into structured, tranquil pathways that align daily actions with lifelong ambitions.

### Core Principles

1. **Intention Over Reaction**: Instead of frantically managing to-dos as they emerge, ORAEL prompts you to architect predictable, nourishing routines that safeguard focus before the day begins.
2. **Historical Integrity**: Your personal growth journey is a timeline of experiments. When routines evolve, past milestones and punctuality records must remain permanently preserved as proof of effort and adaptation.
3. **Objective Reality Over Flattery**: Rather than inflating progress with artificial streak counts and arbitrary percentages, ORAEL grounds goal accomplishment in verified milestone completion and actual time invested.
4. **Sensory Serenity**: Software for focus should never yell with saturated red badges or flashy animations. ORAEL’s Apple-grade Liquid Glass materials and pure `#000000` OLED contrast create a sanctuary where attention naturally deepens.

### Who is ORAEL For?

- **Software Engineers & Builders**: Time-block deep coding sessions, track recurring learning routines (e.g. distributed systems, AI paper readings), and analyze commit-to-completion punctuality.
- **Researchers & Creators**: Structure multi-month creative endeavors with concrete milestone markers without losing historical focus data.
- **High-Focus Professionals & Students**: Replace fragmented calendar notifications with a unified, calm personal headquarters that runs identically on desktop, tablet, and mobile.

---

## 🌟 Overview & Live Link

**ORAEL** is an intelligent personal time-management and goal-analysis workspace that combines time-blocked calendar scheduling, bounded recurrence rules, immutable routine versioning, milestone-attributed goal progress, and real timestamp punctuality tracking. 

Designed with an **Apple Liquid Glass** aesthetic, subtle 3D perspective elevation, and a pure `#000000` OLED dark mode, ORAEL delivers a calm, distraction-free environment for deep work and intentional living.

🔗 **Live Application URL:**  
**[https://harshitranjan07.github.io/ORAEL-Time-Growth-Companion/](https://harshitranjan07.github.io/ORAEL-Time-Growth-Companion/)**  
*(Click **"Explore Demo Workspace"** on the home screen to instantly experience the pre-seeded interactive workspace with zero registration required!)*

---

## 💡 Why ORAEL? — Key Advantages

Traditional productivity applications suffer from recurring flaws: to-do lists lose the context of time, ordinary calendars treat routines as disposable events, and generic habit trackers arbitrarily increment percentages without measuring reality.

ORAEL was engineered from the ground up to solve these fundamental problems:

| Dimension | Generic To-Do / Calendars | ORAEL Platform |
| :--- | :--- | :--- |
| **Routine Evolution** | Editing a recurring series overwrites or deletes historical entries. | **Immutable Routine Versioning (`v1`, `v2`, ...)**: preserves past punctuality and task history forever while cleanly transitioning future occurrences. |
| **Punctuality Scoring** | Either checked or unchecked; ignores execution timing. | **Timestamp-Engineered Punctuality**: measures exact completion delay against a user-configurable grace period (`early`, `on_time`, `late`). |
| **Goal Attribution** | Arbitrary manual percentage sliders. | **Milestone & Time Invested Tracking**: goal progress is mathematically derived from verified milestone completions and scheduled vs. invested hours. |
| **Timezone & DST Safety** | Prone to standard `Date` DST shift bugs. | **DST-Safe Engine**: powered by the modern ECMAScript `Temporal` specification for disambiguated timezone transitions. |
| **Visual Architecture** | Cluttered dashboards with loud gradients. | **Apple Liquid Glass**: frosted translucent panels, subtle 3D card tilt micro-interactions, and true pure OLED `#000000` dark mode. |
| **Offline Resilience** | Completely breaks if the server drops. | **Hybrid Local / Offline Engine**: runs seamlessly with Node.js/SQLite locally, connects to Supabase in the cloud, or operates 100% offline in browser `localStorage`. |

---

## ⚡ Key Features

### 1. Interactive Time-Blocked Calendar Grid
- **Multi-View Modes**: Switch fluidly between **Day**, **Week**, **Month**, and **Agenda** views.
- **Direct Manipulation**: Click any open slot to schedule, drag and drop across time slots and days, and resize tasks to adjust duration dynamically.
- **Conflict & Overlap Intelligence**: Detects overlapping events, calculates visual sub-column layouts, and warns against accidental double-booking.

### 2. Recurrence & Routine Versioning Engine
- **Flexible Recurrence Patterns**: Does not repeat, daily, weekdays (Mon–Fri), weekly, selected weekdays, monthly (with safe end-of-month date clamping), and custom recurrence rules.
- **Duration Boundaries**: Set schedules to run for a specific number of days, weeks, or months, or repeat indefinitely until archived.
- **Immutable Version History**: When routine schedules are adjusted, previous versions are preserved with their historical completed tasks and punctuality scores intact.
- **Scoped Series Edits**: Choose to update only a **Single occurrence**, **This and future occurrences**, or the **Entire series**.
- **Version Performance Comparison**: Compare attendance, adherence, and completion consistency side-by-side between Routine A and Routine B.

### 3. Objective Goal & Milestone Tracker
- **Long-Term & Short-Term Structuring**: Organize goals by category, priority, start date, and target deadline.
- **Milestone Checkpoints**: Break high-level aspirations into tangible sequential milestones.
- **Two-Way Relationship**: Link multiple routines and standalone tasks to specific goals to evaluate real invested time.

### 4. Comprehensive Task Lifecycle Management
- **State Machine**: Tracks tasks across `upcoming`, `in_progress`, `completed`, `skipped`, `missed`, and `rescheduled`.
- **Scheduled vs. Actual Times**: Distinguishes between planned start/end and the exact instant a task was started or completed.
- **Smart Filtering & Search**: Instant full-text search and filtering by Category, Priority, Goal, and Lifecycle Status.

### 5. Deep Productivity & Punctuality Analytics
- **Punctuality Analysis**: Real-time breakdown of on-time, early, and late completions with average delay minutes.
- **Visual Trends**: Weekly completion curves, 30-day consistency heatmaps, most productive days of the week, and missed slot analysis via Recharts.
- **Data Isolation**: Switch between your **Personal Workspace** and **Sample Preview Data** to inspect historical graphs without polluting personal records.

### 6. Smart Notifications & Web Push
- **Adaptive Lead Times**: Alerts at task start, or 5m, 10m, 15m, 30m prior.
- **In-App Notification Center**: Sliding notification drawer with read, unread, and clear controls.
- **Web Push Ready**: Integrated Service Worker (`public/sw.js`) with VAPID key support for background alerts even when browser tabs are closed.

---

## 🎨 Apple Liquid Glass & OLED Design System

ORAEL delivers a refined sensory experience that minimizes cognitive fatigue:

- **Liquid Glass Materials**: Translucent backdrop blur (`backdrop-blur-xl`), soft specular highlights, and thin border outlines (`rgba(255, 255, 255, 0.12)`).
- **Pure OLED Dark Mode (`#000000`)**: Unlike conventional grayish dark themes, ORAEL's OLED dark mode turns black pixels completely off on OLED/AMOLED displays, providing deep contrast and high energy efficiency.
- **Subtle 3D Physics**: Card elevation with real-time pointer perspective tilt (`src/components/ui/PerspectiveCard.tsx`) and an interactive 3D logo (`src/components/ui/OraelLogo3D.tsx`).
- **Accessibility & Reduced Motion**: Automatically queries `prefers-reduced-motion` and replaces spring physics with gentle crossfades.

---

## 🛠️ Architecture & Tech Stack

```text
┌───────────────────────────────────────────────────────────────┐
│                      ORAEL Web Client                         │
│   React 19 • Tailwind CSS v4 • Motion • Recharts • Temporal   │
└──────────────┬────────────────────────────────┬───────────────┘
               │                                │
    (Static / Offline Mode)          (Local Full-Stack Mode)
               │                                │
               ▼                                ▼
┌──────────────────────────────┐ ┌──────────────────────────────┐
│  Browser Local Workspace     │ │  Node.js Full-Stack API      │
│  • Client-side recurrence    │ │  • Native node:sqlite        │
│  • Pure domain analytics     │ │  • Scrypt password hashing   │
│  • LocalStorage snapshot     │ │  • VAPID Push Notification   │
└──────────────────────────────┘ └──────────────────────────────┘
```

- **Frontend Core:** React 19, TypeScript, Vite, Tailwind CSS v4, Motion (`motion/react`), Recharts, Lucide React, `temporal-polyfill`.
- **Domain Logic:** Zero-dependency pure functions (`src/domain/`) handling temporal math, recurrence generation, collision detection, and statistical analytics.
- **Backend Option A (Zero-Config Local SQLite):** Node.js HTTP server (`server/index.ts`) using built-in `node:sqlite`, `scrypt` hashing, and `web-push`.
- **Backend Option B (Cloud Supabase):** PostgreSQL with Row Level Security, Supabase Auth, and Deno Edge Functions for background reminder dispatch.
- **Backend Option C (Static GitHub Pages):** Browser-native local workspace engine (`src/services/localWorkspace.ts`) enabling 100% offline usage.

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 22+** (required for native `node:sqlite` in local server mode)
- **npm**

### 1. Clone & Install
```bash
git clone https://github.com/Harshitranjan07/ORAEL-Time-Growth-Companion.git
cd ORAEL-Time-Growth-Companion
npm install
```

### 2. Run in Development Mode
Starts both the Node/SQLite backend API (`port 4310`) and the Vite client (`port 5173`) concurrently:
```bash
npm run dev
```
Open **`http://localhost:5173`** in your browser. You can register an account or click **"Explore Demo Workspace"** to load the complete interactive experience immediately.

### 3. Run Production Build
```bash
npm run build
npm start
```

---

## 🧪 Verification & Test Coverage

The project includes unit, domain, and full-stack integration suites:

```bash
npm test
```

- **Domain Engine Tests** (`src/domain/__tests__/domain.test.ts`): Validates recurrence expansion, DST boundaries, conflict layouts, and punctuality scoring.
- **Backend API Integration Tests** (`server/__tests__/api.test.ts`): Tests registration, scrypt hashing, routine version creation, occurrence rescheduling, and data export on SQLite.
- **End-to-End Application UI Tests** (`src/__tests__/app.test.tsx`): Verifies onboarding flows, routine creation, occurrence lifecycle, and theme toggling.

---

## 📄 License

This project is licensed under the **MIT License**.

Designed and built with intention for high-focus individuals and teams.  
For issues, contributions, or feature requests, feel free to open an issue or pull request!

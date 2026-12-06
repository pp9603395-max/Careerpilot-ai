# Dashboard Page Design Override (`dashboard.md`)

> Inherits all tokens, typography, accessibility, and anti-slop rules from `MASTER.md`.

## 1. Page Dials

- **Density**: **7 / 10** — Scannable, structured Bento Grid optimized for desktop (`1440px`) and responsive mobile (`375px+`).
- **Variance**: **5 / 10** — Predictable 12-column Bento grid with clear dominant focal anchor (Next Action + Career Readiness Index) followed by modular analytical and operational widgets.

## 2. Bento Grid Information Hierarchy (10 Connected Sections)

1. **Career Overview Header & Student Journey Strip**: Active target career, study pace, timeline, and 6-step connected preparation tracker linked to real routes.
2. **Hero Bento Row (12 cols)**:
   - **Recommended Next Action** (`lg:col-span-7`): Dynamic contextual action computed from real Firestore profile, gap analysis, roadmap, and task state.
   - **Career Readiness Indicators** (`lg:col-span-5`): Transparent Career Preparation Index (`0–100`) with weighted breakdown (35% Skill Coverage, 25% Assessments, 25% Roadmap Tasks, 15% Projects).
3. **Core KPI Strip (4 cols)**: Skill Coverage %, Roadmap Completion %, Logged Learning Hours & Active Streak, Portfolio Projects Completed — all `tabular-nums`.
4. **Analytics Bento Row (12 cols)**:
   - **Current Skill Proficiency Chart** (`lg:col-span-6`): Recharts bar comparison of current verified proficiency vs. target role requirements (semantic indigo & emerald fills, dark-mode-aware grid/tooltips).
   - **Learning Progress Chart** (`lg:col-span-6`): 7-day real logged study hours area chart + completed vs. pending task summary.
5. **Skill-Gap Analysis Overview & Active Roadmap Milestones (12 cols)**:
   - **Skill-Gap Overview** (`lg:col-span-5`): Acquired (emerald) vs. Remaining Gaps (amber/crimson) with estimated study hours and quick link to full analysis.
   - **Active Roadmap Milestones Timeline** (`lg:col-span-7`): Stage-by-stage milestone progress bars with deliverable outcomes and pending task quick-access.
6. **Recommended Career Projects & Project Completion Tracking (12 cols)**:
   - Displays real career-specific project recommendations for the student's target career alongside persisted `userProjects` status tracking (`Not Started`, `In Progress`, `Completed`) with inline status switching saved directly to Firestore.
7. **Job Application Tracker & Application Status Funnel (12 cols)**:
   - **Application Status Summary & Funnel Visualization**: Real counts and horizontal funnel bars across `Saved`, `Applied`, `Interviewing`, `Offer`, `Rejected` computed strictly from Firestore `jobApplications`.
   - **Interactive Tracker**: Search, status filter tabs, Board (Kanban) / List view toggle, Add/Edit/Delete modal, pointer drag-and-drop AND full keyboard status transitions (`<select>` + Move Left/Right buttons) on every card.

## 3. Data Honesty Rules

- Zero fabricated statistics, fake streaks, or mock job applications.
- Empty states provide a clear 1-sentence explanation and a single primary action button (e.g., `Add First Application`, `Generate Learning Roadmap`).

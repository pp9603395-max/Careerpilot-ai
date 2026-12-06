# Roadmap Page Design Override (`roadmap.md`)

> Inherits all tokens, typography, accessibility, and anti-slop rules from `MASTER.md`.

## 1. Page Dials

- **Density**: **6 / 10** — Structured timeline workspace balancing multi-week curriculum detail with focused task execution.
- **Visual Language**: Vertical milestone spine with clean 1px hairline borders, emerald completion states, amber in-progress states, and deep indigo active stage controls.

## 2. Layout Architecture

1. **Career Selector & Generation Controls**: Clean single-surface configuration bar supporting all 24 local catalog careers plus live ESCO/O*NET dynamic career resolution, weekly study hours, and target timeline.
2. **Saved Career Roadmaps Switcher**: Horizontal selectable strip allowing instant switching between independent roadmaps for different career paths without cross-contamination.
3. **Milestone Timeline & Weekly Tasks**:
   - Stage headers showing week range, completion ratio (`tabular-nums`), deliverable summary, and emerald/indigo progress bar.
   - Expandable task rows with status controls (`Not Started` / `In Progress` / `Completed`), study hour logging, markdown-free clean study notes, practical exercise guidance, and verified external documentation links.
   - Filter tabs (`All`, `Pending`, `Completed`) accessible via keyboard.
4. **Integrated Practical Projects & Capstone**:
   - Stage-linked projects and final career-readiness capstone synced directly with Firestore `userProjects` and aggregated `progress/{uid}`.
5. **Theme & Accessibility**:
   - Complete light and dark mode token usage.
   - Inline delete confirmation (never `window.confirm`).
   - Clear loading indicators during Gemini generation and honest error messages with retry actions on API failure.

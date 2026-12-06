# Landing Page Design Override (`landing.md`)

> Inherits all tokens, typography, accessibility, and anti-slop rules from `MASTER.md`.

## 1. Page Dials

- **Density**: **4 / 10** — Generous breathing room, clear focal hierarchy, editorial storytelling rhythm.
- **Motion**: **3 / 10** — Subtle entrance settle (`<= 250ms`), zero layout-shift animations, respects `prefers-reduced-motion`.
- **Flow**: `Proposition -> Core Pillars -> Connected Student Workflow -> Interactive Roadmap Preview -> Career Discovery -> Official Provenance -> Quiet Footer`.

## 2. Top Bar Contract (Strict 3 Zones)

1. **Brand Zone**: Single `BrandLogo` wordmark (`CareerPilot AI`), `whitespace-nowrap shrink-0`, no attached subtitle chips or version badges.
2. **Navigation Zone**: 4 concise single-line links (`Core Features`, `Student Journey`, `Explore Careers`, `Roadmap Preview`) with clean hover underlines.
3. **Action Zone**: Theme switcher + 1 primary CTA (`Get Started` / `Open Dashboard`).

## 3. Hero & Section Rules

- **Hero Split**: 12-column grid (`lg:col-span-6` narrative + `lg:col-span-6` interactive `CareerOrbitCanvas`), `items-stretch` alignment.
- **Headline**: `clamp(2.25rem, 4vw, 3.5rem)` (`Manrope` ExtraBold, `text-wrap: balance`), paired with concrete value proposition (no generic SaaS buzzwords).
- **Primary Action**: Single primary CTA (`Start Career Planning`) + secondary browse button (`Browse 24 Tech Careers`).
- **Metrics Strip**: Grounded strictly in real platform scope (`3 Core Pillars`, `24 Verified Career Roles`, `Live Firestore Sync`) using `font-mono tabular-nums`.
- **Dark Contrast Band**: Core Pillars and Interactive Roadmap Preview use deep slate structural framing in Light mode and elevated obsidian slate in Dark mode, maintaining >= 4.5:1 text contrast in both themes.
- **No Fake Testimonials or Fabricated Numbers**: Example roadmaps are explicitly labeled as illustrative previews.

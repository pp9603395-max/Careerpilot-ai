# CareerPilot AI — Master Design System (`MASTER.md`)

> **Architecture**: Master + Page Overrides (`landing.md`, `dashboard.md`, `roadmap.md`)
> **Product Type**: Hybrid Productivity + EdTech SaaS (Desktop Web & Mobile Web)
> **Style Direction**: Clean Modern Minimalism with Structured Bento Grid Dashboard
> **Theme Mode**: Light-Mode-First with Complete Dark-Mode Parity (`@custom-variant dark`)

---

## 1. Design Dials

| Dial | Value | Specification |
| :--- | :--- | :--- |
| **Variance** | **5 / 10** | Balanced, structured, trustworthy. Predictable spatial grids with deliberate asymmetric Bento focal cards rather than chaotic layouts. |
| **Motion** | **3 / 10** | Subtle, fast micro-interactions (120–180ms, `cubic-bezier(0.16, 1, 0.3, 1)`). Compositor-only (`transform`, `opacity`). Strictly respects `prefers-reduced-motion: reduce`. |
| **Density (Landing)** | **4 / 10** | Generous vertical rhythm (`py-16` to `py-24`), clear focal anchors, uncrowded editorial storytelling. |
| **Density (Dashboard & Job Tracker)** | **7 / 10** | Compact, scannable Bento grid (`gap-4` / `gap-5`), dense tabular metrics (`tabular-nums`), concise action bars without nested card clutter. |

---

## 2. Semantic Design Tokens (Zero Hardcoded Per-Screen Hex Colors)

All UI surfaces, borders, text, and semantic states MUST consume semantic CSS variables defined in `src/index.css` and mapped via Tailwind v4 `@theme inline`. Hardcoded per-screen hexadecimal colors are prohibited.

### 2.1 Light Mode (`:root` — Default)

| Token | CSS Variable | Value | Usage | Contrast Target |
| :--- | :--- | :--- | :--- | :--- |
| Canvas | `--cp-canvas` | `#F8FAFC` | Application & page backdrop (60% neutral canvas) | — |
| Surface | `--cp-surface` | `#FFFFFF` | Primary cards, forms, modals, top bar | — |
| Surface Subtle | `--cp-surface-subtle` | `#F1F5F9` | Inset metric wells, table headers, segmented track | — |
| Surface Elevated | `--cp-surface-elevated` | `#FFFFFF` | Popovers, dropdowns, dialogs | — |
| Ink Primary | `--cp-ink` | `#0F172A` | Primary headings, body copy, high-emphasis labels | 15.8:1 on `#FFFFFF` |
| Ink Secondary | `--cp-ink-secondary` | `#334155` | Supporting prose, list content | 9.4:1 on `#FFFFFF` |
| Ink Muted | `--cp-ink-muted` | `#475569` | Captions, metadata, timestamps, placeholders | 7.1:1 on `#FFFFFF` |
| Line Subtle | `--cp-line` | `#E2E8F0` | 1px card hairlines, section dividers | — |
| Line Strong | `--cp-line-strong` | `#CBD5E1` | Input borders, dashed empty states, active borders | — |
| Primary Accent | `--cp-primary` | `#3730A3` | Primary CTAs, active indicators, focus rings (deep indigo) | 9.3:1 with `#FFFFFF` |
| Primary Hover | `--cp-primary-hover` | `#312E81` | Primary button hover | 10.6:1 with `#FFFFFF` |
| Primary Subtle | `--cp-primary-subtle` | `#EEF2FF` | Active tinted backgrounds, selected option surfaces | — |
| Primary Foreground | `--cp-primary-fg` | `#FFFFFF` | Text on primary accent fills | — |
| Primary Text | `--cp-primary-text` | `#3730A3` | Interactive links and accent labels on light surfaces | 9.3:1 on `#FFFFFF` |
| Success (Completed) | `--cp-success` | `#047857` | Completed skills, verified accounts, achieved milestones | 5.5:1 on `#FFFFFF` |
| Success Surface | `--cp-success-bg` | `#ECFDF5` | Completed status banner / inline well | — |
| Success Border | `--cp-success-border` | `#A7F3D0` | Completed status hairline | — |
| Warning (In-Progress) | `--cp-warning` | `#B45309` | In-progress tasks, partial skills, pending verification | 5.0:1 on `#FFFFFF` |
| Warning Surface | `--cp-warning-bg` | `#FFFBEB` | In-progress / verification callout background | — |
| Warning Border | `--cp-warning-border` | `#FDE68A` | In-progress hairline | — |
| Danger (Error / Gap) | `--cp-danger` | `#B91C1C` | Form errors, destructive actions, critical skill gaps | 6.5:1 on `#FFFFFF` |
| Danger Surface | `--cp-danger-bg` | `#FEF2F2` | Error banners and validation summaries | — |
| Danger Border | `--cp-danger-border` | `#FECACA` | Error container border | — |
| Sidebar Surface | `--cp-sidebar` | `#0F172A` | Workspace navigation rail | — |
| Sidebar Elevated | `--cp-sidebar-elevated` | `#1E293B` | Active nav item background / avatar well | — |

### 2.2 Dark Mode (`.dark` — Complete Parity)

| Token | CSS Variable | Value | Usage | Contrast Target |
| :--- | :--- | :--- | :--- | :--- |
| Canvas | `--cp-canvas` | `#0B1120` | Deep cool slate canvas | — |
| Surface | `--cp-surface` | `#111827` | Primary cards and panels (`<= 12%` brightness delta) | — |
| Surface Subtle | `--cp-surface-subtle` | `#1E293B` | Metric wells, table headers, segmented track | — |
| Surface Elevated | `--cp-surface-elevated` | `#1F2937` | Modals and overlays | — |
| Ink Primary | `--cp-ink` | `#F8FAFC` | Primary headings & body text (`+0.01em` optical compensation) | 16.2:1 on `#111827` |
| Ink Secondary | `--cp-ink-secondary` | `#CBD5E1` | Secondary prose | 10.7:1 on `#111827` |
| Ink Muted | `--cp-ink-muted` | `#94A3B8` | Metadata, captions, axis ticks | 6.2:1 on `#111827` |
| Line Subtle | `--cp-line` | `#1F2937` | 1px card hairlines | — |
| Line Strong | `--cp-line-strong` | `#334155` | Input borders, hover outlines | — |
| Primary Accent | `--cp-primary` | `#6366F1` | Primary CTAs, active tabs | 5.2:1 with `#FFFFFF` |
| Primary Hover | `--cp-primary-hover` | `#4F46E5` | Primary CTA hover | 6.3:1 with `#FFFFFF` |
| Primary Subtle | `--cp-primary-subtle` | `#1E1B4B` | Active tinted wells | — |
| Primary Foreground | `--cp-primary-fg` | `#FFFFFF` | Text on primary accent fills | — |
| Primary Text | `--cp-primary-text` | `#A5B4FC` | Interactive links and accent labels on dark surfaces | 8.9:1 on `#111827` |
| Success (Completed) | `--cp-success` | `#34D399` | Completed skills, verified accounts | 9.5:1 on `#111827` |
| Success Surface | `--cp-success-bg` | `#064E3B` | Completed status banner | — |
| Success Border | `--cp-success-border` | `#065F46` | Completed status hairline | — |
| Warning (In-Progress) | `--cp-warning` | `#FBBF24` | In-progress tasks, partial skills | 11.2:1 on `#111827` |
| Warning Surface | `--cp-warning-bg` | `#451A03` | In-progress callout background | — |
| Warning Border | `--cp-warning-border` | `#78350F` | In-progress hairline | — |
| Danger (Error / Gap) | `--cp-danger` | `#F87171` | Form errors, critical gaps | 7.1:1 on `#111827` |
| Danger Surface | `--cp-danger-bg` | `#450A0A` | Error alert surface | — |
| Danger Border | `--cp-danger-border` | `#7F1D1D` | Error container border | — |
| Sidebar Surface | `--cp-sidebar` | `#090F1C` | Workspace navigation rail | — |
| Sidebar Elevated | `--cp-sidebar-elevated` | `#1E293B` | Active nav item / hover surface | — |

---

## 3. Typography System (2+1 Font Rule)

- **Display / Headings**: `Manrope` (weights 600, 700, 800; tight tracking `-0.02em`, `text-wrap: balance`).
- **Body / UI Controls**: `Plus Jakarta Sans` (weights 400, 500, 600, 700; body `14px–16px`, line-height `1.5–1.65`, prose max-width `65–75ch`).
- **Numeric / Tabular / Telemetry**: `JetBrains Mono` paired with `font-variant-numeric: tabular-nums` (`tabular-nums`) for all percentages, hours, streaks, application counts, and scores.
- **Dark Mode Optical Compensation**: `.dark body` adds `+0.008em` tracking for crisp legibility on dark slate surfaces.
- **No All-Caps Shouting**: Prefer natural Title Case or Sentence Case labels; avoid loud all-caps micro-tags.

---

## 4. Spacing, Radius & Elevation Rules

- **Strict 4px / 8px Rhythm**: Use Tailwind multiples of 4px (`p-4`, `p-5`, `p-6`, `gap-4`, `gap-6`, `space-y-6`).
- **Outer >= Inner Padding**: Card outer padding (`16px–24px`) is always greater than or equal to internal child gaps.
- **Nested Radius Math**: Outer cards `rounded-xl` (`12px`), inner inputs/buttons/wells `rounded-lg` (`8px`), compact controls `rounded-md` (`6px`).
- **Single-Elevation Depth**: Flat surface with a 1px semantic hairline border (`border border-line bg-surface`). Never nest cards inside cards; separate sub-sections using whitespace or 1px hairline dividers (`divide-y divide-line`).
- **Shadows**: Reserved exclusively for interactive popovers, dialogs, and subtle button focus/active feedback (`shadow-xs` / `shadow-lg` on modals).

---

## 5. Iconography (`@phosphor-icons/react`)

- Use `@phosphor-icons/react` across navigation, authentication, dashboard, roadmap, and interactive controls.
- Standard sizes: `16` (inline controls & buttons), `18` (sidebar navigation), `20` (card headers), `24` (empty states).
- Standard stroke weight: `regular` for default affordances, `bold` or `fill` strictly for active/completed states.
- **Accessibility**: Decorative icons MUST include `aria-hidden="true"`. Interactive icon-only buttons MUST provide `aria-label`.
- **Zero Emojis as UI Icons**: Never use Unicode emojis for navigation, statuses, or indicators.

---

## 6. Interactive States & Accessibility Standards

- **WCAG AA Contrast**: >= 4.5:1 for normal text and >= 3:1 for large text and graphical controls in both Light and Dark modes.
- **Focus Visibility**: High-contrast 2px indigo focus ring (`:focus-visible`) on every interactive control.
- **No Hue-Only State Signaling**: Every status (Completed, In Progress, Missing, Verified, Interviewing) combines semantic color with explicit text label and/or icon.
- **Touch Targets**: Minimum `40px` height (`h-10`) on primary inputs/buttons; `>= 44px` comfortable hit areas on mobile drawers and tabs.
- **Keyboard Navigation**:
  - Full Tab/Shift+Tab ordering across forms, filters, tabs, and modals.
  - Escape closes modals and mobile drawers.
  - Kanban / Job Application Tracker provides explicit keyboard status selectors (`<select>`) and Next/Previous stage buttons on every card alongside pointer drag-and-drop.
- **Forms**:
  - Inline validation messages linked via `aria-describedby` and `aria-invalid`.
  - Multi-step forms (Onboarding) display a linked `FormErrorSummary` (`role="alert"`) where clicking each issue focuses the exact invalid control.
- **Reduced Motion**: Global `@media (prefers-reduced-motion: reduce)` disables non-essential transitions and animations.

---

## 7. Design Anti-Patterns (Strictly Prohibited)

1. No hardcoded per-screen hex colors (`bg-[#F7F5EF]`, `text-[#17212D]`, etc.) in components.
2. No static pill enclosures or badge sandwiches on cards; render metadata as clean inline text with `·` separators.
3. No thick colored left accent borders (`border-l-4`).
4. No pulsing decorative status dots (`animate-pulse`) on static UI headers or labels.
5. No fabricated AI outputs, fake progress numbers, or placeholder job application metrics.
6. No dead buttons, decorative header bells, or unwired search boxes.
7. No `!important` CSS inversion hacks for dark mode.

---

## 8. Pre-Delivery Checklist

- [x] `MASTER.md` and page overrides (`landing.md`, `dashboard.md`, `roadmap.md`) authored and enforced.
- [x] Light-mode-first semantic tokens with complete `.dark` parity via `@custom-variant dark`.
- [x] `>= 4.5:1` contrast verified across primary surfaces, muted text, and semantic statuses.
- [x] `@phosphor-icons/react` icons with `aria-hidden="true"` and zero emoji UI icons.
- [x] Strict 4px/8px spacing rhythm and single-elevation depth.
- [x] All visualizations backed by real Firestore/user state with honest empty states.
- [x] Keyboard alternatives implemented for Job Application Tracker status transitions.
- [x] Inline validation + linked error summaries on forms and multi-step onboarding.
- [x] `prefers-reduced-motion` respected globally.
- [x] Full authentication lifecycle verified against Firebase Authentication.

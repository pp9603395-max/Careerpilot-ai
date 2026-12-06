# CareerPilot AI
APP URL:https://careerpilot-ai-1-il0i.onrender.com/
AI-powered career guidance, skill-gap analysis, personalized learning roadmaps, and real-time career readiness tracking for students and aspiring technology professionals.

## Core Features

1. **AI-Powered Skill-Gap Analysis (`/skill-gap`)** — Fetches live occupational competencies from the ESCO REST API (and O*NET Web Services v2 when configured), compares them against the student's profile, assessments, and completed projects, and uses Gemini to explain priorities and next steps.
2. **Personalized AI Learning Roadmap (`/roadmap`)** — Generates independent, career-specific weekly stages, practical tasks, exercises, and capstone projects for 24+ technology careers, synced to Cloud Firestore with task-level completion, hours logging, and notes.
3. **Career Progress Dashboard (`/dashboard`)** — Tracks real skill coverage, completed vs. pending tasks, logged learning hours, achieved milestones, and an evidence-backed Career Readiness Index directly from Cloud Firestore.

### Supporting Features

- **Interactive 24-Career Tilted Tiles Showcase (`/`)** — Perspective-tilted gallery displaying all 24 verified technology careers linking directly to detailed career profiles.
- **Career Catalog & Comparison Studio (`/careers`, `/careers/:careerId`)** — Filter, compare up to 3 roles side by side, inspect career-specific tech stacks, important subjects, 4-stage learning sequences, real-world industry-relevant project briefs, and query the live ESCO API.
- **Skill Assessment Center (`/assessment`)** — Live Gemini-generated technical & scenario questions with verified skill-level scoring saved to Firestore.
- **Practical Projects Studio (`/projects`)** — Structured real-world portfolio project briefs (problem solved, why needed, target users, tech stack, major modules, development steps, expected outcome) with GitHub URL tracking.
- **AI Career Matches (`/recommendations`)**, **AI Career Mentor (`/mentor`)**, **Interview & Opportunity Prep (`/interview-prep`)**, **Student Onboarding (`/onboarding`)**, and **Profile & Settings (`/profile`)**.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, TanStack Query, Recharts, Three.js / React Three Fiber, Lucide Icons, Sonner
- **Backend**: Express (`server.ts`), Firebase Admin SDK token verification, Zod request/response validation, server-side Gemini API (`@google/genai`), ESCO REST API, O*NET Web Services v2 (`X-API-Key`)
- **Database & Auth**: Firebase Authentication (Google Sign-In + Email/Password) & Cloud Firestore with strict user-scoped `firestore.rules`

## Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI features) | Server-side Gemini API key (never exposed to browser) |
| `ONET_API_KEY` | Optional | O*NET Web Services v2 API key sent via `X-API-Key` header |
| `ESCO_API_BASE_URL` | Optional | Defaults to `https://ec.europa.eu/esco/api` |
| `REACTBITS_LICENSE_KEY` | Optional | License key for React Bits Pro `@reactbits-starter` registry CLI (`components.json`) |
| `APP_URL` | Optional | Deployed application origin URL |

## SPA Routing & Deployment

Direct URL navigation and browser refreshes on nested routes (e.g., `/careers/data-scientist`, `/skill-gap`, `/roadmap`) are handled across environments:

- **Express (`server.ts`)**: Serves `dist/` static assets, keeps `/api/*` returning JSON 404 for unknown endpoints, returns 404 for missing static asset files, and serves `dist/index.html` for all SPA routes.
- **Vercel (`vercel.json`)**: Rewrites non-`/api/*` paths to `/index.html`.
- **Netlify / Cloudflare Pages (`public/_redirects`)**: Preserves `/api/*` and falls back `/*` to `/index.html`.
- **Firebase Hosting (`firebase.json`)**: Rewrites `**` to `/index.html` alongside `firestore.rules` and `firestore.indexes.json`.
- **Unknown Client Routes**: Handled by a custom 404 page (`NotFoundPage`) in React Router (`path="*"`).

## Scripts

```bash
npm install
npm run dev          # Starts Express + Vite middleware on port 3000
npm run lint         # TypeScript typecheck (tsc --noEmit)
npm run lint:rules   # Validates firestore.rules via ESLint
npm run build        # Builds production bundle into dist/
npm start            # Runs production server (server.ts)
```

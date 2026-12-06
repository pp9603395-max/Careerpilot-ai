import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ChartBar,
  Compass,
  MapTrifold,
  Target,
} from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { useAuth } from '../../contexts/AuthContext';
import { CAREER_CATALOG, CAREER_CATEGORIES } from '../../data/careerCatalog';
import { CAREER_DATA_SOURCES } from '../../data/dataSources';
import { BrandLogo } from '../../components/common/BrandLogo';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { ScrollVideoHero } from '../../components/ScrollVideoHero';
import { CareerOrbitCanvas } from '../../components/three/CareerOrbitCanvas';
import { TiltedTiles, mapCareersToTiltedTiles } from '../../components/ui/TiltedTiles';
import { Button, ProgressBar } from '../../components/ui/primitives';

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Student Profile',
    summary: 'Record your education, current skills, proficiency levels, and weekly study hours.',
    route: '/onboarding',
  },
  {
    index: '02',
    title: 'Target Career',
    summary: 'Explore 24 structured tech careers grounded in NCS, ESCO, and O*NET standards.',
    route: '/careers',
  },
  {
    index: '03',
    title: 'Skill Assessment',
    summary: 'Verify current skill proficiency through quick technical & scenario evaluation.',
    route: '/assessment',
  },
  {
    index: '04',
    title: 'Skill-Gap Analysis',
    summary: 'Compare verified skills vs. role requirements with Gemini priority explanations.',
    route: '/skill-gap',
  },
  {
    index: '05',
    title: 'AI Learning Roadmap',
    summary: 'Follow adaptive weekly stages, exercises, resources, and stage-linked projects.',
    route: '/roadmap',
  },
  {
    index: '06',
    title: 'Progress & Jobs',
    summary: 'Track task completion, study hours, portfolio builds, and job applications in real time.',
    route: '/dashboard',
  },
];

const EXAMPLE_ROADMAPS = [
  {
    id: 'fullstack',
    career: 'Full Stack Developer',
    existing: 'HTML · CSS · JavaScript Basics',
    hoursPerWeek: 12,
    totalWeeks: 14,
    coveragePreview: 52,
    stages: [
      { weeks: 'Weeks 1–3', title: 'Modern JavaScript & TypeScript Foundations', deliverable: 'Interactive task tracker app' },
      { weeks: 'Weeks 4–7', title: 'React Components, Hooks & State Management', deliverable: 'Multi-view React web application' },
      { weeks: 'Weeks 8–10', title: 'Node.js, Express REST APIs & Auth', deliverable: 'Authenticated backend API with Zod validation' },
      { weeks: 'Weeks 11–14', title: 'Database Persistence & Cloud Deployment', deliverable: 'Full-stack capstone deployed with live repo' },
    ],
  },
  {
    id: 'ai-ml',
    career: 'AI / Machine Learning Engineer',
    existing: 'Python · Basic Linear Algebra',
    hoursPerWeek: 10,
    totalWeeks: 12,
    coveragePreview: 48,
    stages: [
      { weeks: 'Weeks 1–3', title: 'Python Scientific Stack & Math Refresher', deliverable: 'Vectorized NumPy data preprocessing notebook' },
      { weeks: 'Weeks 4–6', title: 'Exploratory Analysis & Classical ML', deliverable: 'Cross-validated classification pipeline' },
      { weeks: 'Weeks 7–9', title: 'Deep Learning Fundamentals in PyTorch', deliverable: 'Transfer-learning model with evaluation report' },
      { weeks: 'Weeks 10–12', title: 'Model Serving & End-to-End Capstone', deliverable: 'Containerized inference API with monitoring' },
    ],
  },
  {
    id: 'cyber',
    career: 'Cybersecurity Analyst',
    existing: 'Computer Networks Basics · Linux CLI',
    hoursPerWeek: 10,
    totalWeeks: 12,
    coveragePreview: 44,
    stages: [
      { weeks: 'Weeks 1–3', title: 'Packet Analysis & OS Internals', deliverable: 'Wireshark PCAP traffic diagnostic report' },
      { weeks: 'Weeks 4–6', title: 'SIEM Log Correlation & MITRE ATT&CK', deliverable: 'Local SIEM alerting on auth anomalies' },
      { weeks: 'Weeks 7–9', title: 'OWASP Vulnerabilities & Triage', deliverable: 'Structured CVE prioritization playbook' },
      { weeks: 'Weeks 10–12', title: 'Incident Response & Python Automation', deliverable: 'CLI log triage parser & IR postmortem' },
    ],
  },
];

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeOrbitStage, setActiveOrbitStage] = useState(0);
  const [selectedExample, setSelectedExample] = useState(EXAMPLE_ROADMAPS[0]);

  const tiltedCareerItems = useMemo(() => mapCareersToTiltedTiles(CAREER_CATALOG), []);

  const categoryCounts = CAREER_CATEGORIES.filter((c) => c !== 'All Categories').map((cat) => ({
    name: cat,
    count: CAREER_CATALOG.filter((role) => role.category === cat).length,
    sampleTitles: CAREER_CATALOG.filter((role) => role.category === cat)
      .slice(0, 3)
      .map((r) => r.title),
  }));

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-ink">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-xs">
        <div className="flex h-16 w-full items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="CareerPilot AI Home" className="shrink-0">
            <BrandLogo variant="full" theme="auto" />
          </Link>

          <nav
            className="hidden items-center gap-7 text-sm font-medium text-ink-muted md:flex"
            aria-label="Primary navigation"
          >
            <a href="#core-features" className="whitespace-nowrap shrink-0 transition-colors hover:text-ink">
              Core Features
            </a>
            <a href="#workflow" className="whitespace-nowrap shrink-0 transition-colors hover:text-ink">
              Student Journey
            </a>
            <Link to="/careers" className="whitespace-nowrap shrink-0 transition-colors hover:text-ink">
              Explore Careers
            </Link>
            <a href="#roadmap-preview" className="whitespace-nowrap shrink-0 transition-colors hover:text-ink">
              Roadmap Preview
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle tone="surface" />
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate(user ? '/dashboard' : '/auth')}
            >
              {user ? 'Open Dashboard' : 'Get Started'}
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      {/* Full-Screen Auto-Playing Cinematic Intro Overlay */}
      <ScrollVideoHero />

      {/* Hero Section */}
      <section className="flex min-h-[calc(100dvh-4rem)] w-full items-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid w-full items-stretch gap-10 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col justify-center lg:col-span-6"
          >
            <p className="text-sm font-medium text-primary-text">
              Grounded in NCS India · ESCO v1.2 · O*NET 29.1
            </p>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.35rem]">
              Identify Your Skill Gaps. Follow a Roadmap Built for You.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              CareerPilot AI helps students and job seekers benchmark current skills against 24
              verified technology careers, generate adaptive Gemini learning roadmaps, and track
              real preparation and job applications in Cloud Firestore.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate(user ? '/dashboard' : '/auth')}
              >
                {user ? 'Open Progress Dashboard' : 'Start Career Planning'}
                <ArrowRight size={16} weight="bold" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => navigate('/careers')}
              >
                <Compass size={18} weight="duotone" aria-hidden="true" />
                Browse 24 Tech Careers
              </Button>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-line pt-6">
              <div>
                <p className="font-mono text-2xl font-bold text-ink tabular-nums">3</p>
                <p className="mt-0.5 text-xs text-ink-muted">Focused core AI pillars</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-ink tabular-nums">24</p>
                <p className="mt-0.5 text-xs text-ink-muted">Verified career profiles</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-ink tabular-nums">100%</p>
                <p className="mt-0.5 text-xs text-ink-muted">Live Firestore sync</p>
              </div>
            </div>
          </motion.div>

          <div className="lg:col-span-6">
            <CareerOrbitCanvas activeStep={activeOrbitStage} />
          </div>
        </div>
      </section>

      {/* The Three Primary Features Band */}
      <section id="core-features" className="bg-sidebar py-16 text-sidebar-ink lg:py-20">
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-indigo-300">Three Focused Core Pillars</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              One cohesive workflow from skill discovery to measurable readiness
            </h2>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            <div className="flex flex-col justify-between rounded-xl border border-sidebar-line bg-sidebar-elevated p-7">
              <div>
                <div className="flex items-center justify-between">
                  <Target size={22} weight="duotone" aria-hidden="true" className="text-indigo-300" />
                  <span className="font-mono text-xs text-sidebar-muted">01</span>
                </div>
                <h3 className="mt-4 font-display text-xl font-bold text-white">
                  AI-Powered Skill-Gap Analysis
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-sidebar-muted">
                  Compare your existing skills and assessment results directly against verified
                  career requirements. See Acquired, Partial, and Missing competencies with Gemini
                  prioritization, estimated study hours, and official docs—saved in Firestore.
                </p>
              </div>
              <div className="mt-6 border-t border-sidebar-line pt-4">
                <Link
                  to={user ? '/skill-gap' : '/auth'}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-white transition-colors"
                >
                  Open Skill-Gap Analysis <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-sidebar-line bg-sidebar-elevated p-7">
              <div>
                <div className="flex items-center justify-between">
                  <MapTrifold size={22} weight="duotone" aria-hidden="true" className="text-emerald-300" />
                  <span className="font-mono text-xs text-sidebar-muted">02</span>
                </div>
                <h3 className="mt-4 font-display text-xl font-bold text-white">
                  Personalized AI Learning Roadmap
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-sidebar-muted">
                  Convert your specific skill gaps and weekly study hours into structured learning
                  stages, weekly milestones, exercises, and stage-linked practical projects. Log
                  notes, check off tasks, and adapt your roadmap anytime your pace changes.
                </p>
              </div>
              <div className="mt-6 border-t border-sidebar-line pt-4">
                <Link
                  to={user ? '/roadmap' : '/auth'}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-white transition-colors"
                >
                  Open Learning Roadmap <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-sidebar-line bg-sidebar-elevated p-7">
              <div>
                <div className="flex items-center justify-between">
                  <ChartBar size={22} weight="duotone" aria-hidden="true" className="text-amber-300" />
                  <span className="font-mono text-xs text-sidebar-muted">03</span>
                </div>
                <h3 className="mt-4 font-display text-xl font-bold text-white">
                  Progress Dashboard & Job Tracker
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-sidebar-muted">
                  Monitor live skill coverage, completed vs. pending tasks, logged learning hours,
                  portfolio project completion, job application funnel, and a transparent readiness
                  index—every metric driven by your real Firestore records.
                </p>
              </div>
              <div className="mt-6 border-t border-sidebar-line pt-4">
                <Link
                  to={user ? '/dashboard' : '/auth'}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-white transition-colors"
                >
                  Open Progress Dashboard <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* End-to-End Student Journey */}
      <section id="workflow" className="w-full px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium text-primary-text">Connected Career Workflow</p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink">
              Every stage reads and updates your shared student profile
            </h2>
          </div>
          <p className="text-sm text-ink-muted">
            Select a stage below to sync the trajectory preview above.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {WORKFLOW_STEPS.map((stage, idx) => {
            const active = activeOrbitStage === idx;
            return (
              <div
                key={stage.index}
                className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-colors ${
                  active
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-line bg-surface text-ink hover:border-primary/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveOrbitStage(idx)}
                  aria-pressed={active}
                  className="text-left focus-visible:outline-none"
                >
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      active ? 'text-indigo-200' : 'text-primary-text'
                    }`}
                  >
                    {stage.index}
                  </span>
                  <h3 className="mt-2 font-display text-base font-bold">{stage.title}</h3>
                  <p
                    className={`mt-2 text-xs leading-relaxed ${
                      active ? 'text-indigo-100' : 'text-ink-muted'
                    }`}
                  >
                    {stage.summary}
                  </p>
                </button>
                <Link
                  to={user ? stage.route : '/auth'}
                  className={`mt-4 inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                    active ? 'text-white' : 'text-primary-text'
                  }`}
                >
                  Open step <ArrowRight size={12} weight="bold" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Roadmap Preview */}
      <section id="roadmap-preview" className="bg-sidebar py-16 text-sidebar-ink lg:py-20">
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="text-sm font-medium text-indigo-300">Illustrative Roadmap Preview</p>
              <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white">
                See how skill gaps become a realistic weekly schedule
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-lg border border-sidebar-line bg-sidebar-elevated p-1">
              {EXAMPLE_ROADMAPS.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedExample(ex)}
                  aria-pressed={selectedExample.id === ex.id}
                  className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                    selectedExample.id === ex.id
                      ? 'bg-primary text-primary-fg'
                      : 'text-sidebar-muted hover:text-white'
                  }`}
                >
                  {ex.career}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-sidebar-line bg-sidebar-elevated p-6 lg:col-span-4">
              <p className="text-xs text-sidebar-muted">Example Career Track</p>
              <h3 className="mt-1 font-display text-xl font-bold text-white">
                {selectedExample.career}
              </h3>

              <dl className="mt-5 space-y-3 border-t border-sidebar-line pt-5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-sidebar-muted">Starting Skills</dt>
                  <dd className="text-right font-medium text-sidebar-ink">
                    {selectedExample.existing}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-sidebar-muted">Study Budget</dt>
                  <dd className="font-mono font-semibold text-indigo-300 tabular-nums">
                    {selectedExample.hoursPerWeek} hrs / week
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-sidebar-muted">Estimated Duration</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">
                    {selectedExample.totalWeeks} weeks
                  </dd>
                </div>
              </dl>

              <div className="mt-6 border-t border-sidebar-line pt-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-sidebar-ink">Illustrative Skill Coverage</span>
                  <span className="font-mono font-bold text-emerald-300 tabular-nums">
                    {selectedExample.coveragePreview}%
                  </span>
                </div>
                <ProgressBar
                  value={selectedExample.coveragePreview}
                  tone="success"
                  label={`Illustrative skill coverage ${selectedExample.coveragePreview}%`}
                  className="mt-2 bg-white/10"
                />
                <p className="mt-3 text-xs leading-relaxed text-sidebar-muted">
                  Example only. Sign in to generate your actual skill-gap analysis and personalized
                  roadmap saved in Firestore.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
              {selectedExample.stages.map((st, idx) => (
                <div
                  key={st.weeks}
                  className="flex flex-col justify-between rounded-xl border border-sidebar-line bg-sidebar-elevated p-5"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-indigo-300">{st.weeks}</span>
                      <span className="text-sidebar-muted">Stage 0{idx + 1}</span>
                    </div>
                    <h4 className="mt-2 font-display text-base font-bold text-white">{st.title}</h4>
                  </div>
                  <div className="mt-4 border-t border-sidebar-line pt-3 text-xs text-sidebar-ink">
                    <span className="text-sidebar-muted">Practical Project: </span>
                    {st.deliverable}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 24-Career Tilted Tiles Showcase */}
      <section id="career-paths" className="w-full py-12 lg:py-14">
        <div className="flex w-full flex-col justify-between gap-4 px-4 sm:flex-row sm:items-end sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-primary-text">
              Interactive Career Discovery · {CAREER_CATALOG.length} Technology Roles
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              Explore all 24 verified technology career paths
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Hover to pause and select any role tile to open its full skills matrix, technology
              stack, 4-stage roadmap, real-world project briefs, and live ESCO / O*NET data.
            </p>
          </div>
          <Link
            to="/careers"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary-text hover:underline"
          >
            Browse full catalog <ArrowRight size={16} weight="bold" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 w-full">
          <TiltedTiles items={tiltedCareerItems} className="rounded-none border-x-0" />
        </div>

        <div className="mt-6 grid w-full gap-3.5 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          {categoryCounts.map((cat) => (
            <Link
              key={cat.name}
              to={`/careers?category=${encodeURIComponent(cat.name)}`}
              className="group rounded-xl border border-line bg-surface p-5 transition-colors hover:border-primary"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-base font-bold text-ink group-hover:text-primary-text transition-colors">
                  {cat.name}
                </h3>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {cat.count} roles
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                {cat.sampleTitles.join(' · ')}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Official Data Provenance Strip */}
      <section className="border-t border-line bg-surface py-14">
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium text-primary-text">Transparent Source Attribution</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-ink">
                Built on recognized Indian and international career standards
              </h2>
            </div>
            <Link
              to="/careers"
              className="text-sm font-semibold text-primary-text hover:underline"
            >
              Explore catalog & live ESCO search →
            </Link>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {CAREER_DATA_SOURCES.map((src) => (
              <div key={src.sourceId} className="rounded-xl border border-line bg-canvas p-5">
                <p className="text-xs font-medium text-ink-muted">
                  {src.sourceType} · {src.datasetVersion}
                </p>
                <h3 className="mt-1.5 font-display text-base font-bold text-ink">
                  {src.sourceName}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{src.apiNotes}</p>
                <a
                  href={src.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary-text hover:underline"
                >
                  Visit official portal <ArrowRight size={13} weight="bold" aria-hidden="true" />
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-sidebar-line bg-sidebar py-12 text-sidebar-muted">
        <div className="flex w-full flex-col justify-between gap-8 px-4 sm:px-6 md:flex-row lg:px-8">
          <div className="max-w-sm">
            <BrandLogo variant="full" theme="dark" />
            <p className="mt-3 text-xs leading-relaxed text-sidebar-muted">
              AI-powered skill-gap analysis, personalized learning roadmaps, and real-time career
              preparation tracking for students and job seekers.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
            <div className="space-y-2">
              <p className="font-semibold text-white">Primary Features</p>
              <ul className="space-y-1.5 text-xs text-sidebar-muted">
                <li><Link to="/skill-gap" className="hover:text-white">Skill-Gap Analysis</Link></li>
                <li><Link to="/roadmap" className="hover:text-white">AI Learning Roadmap</Link></li>
                <li><Link to="/dashboard" className="hover:text-white">Progress Dashboard</Link></li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-white">Career Workspace</p>
              <ul className="space-y-1.5 text-xs text-sidebar-muted">
                <li><Link to="/careers" className="hover:text-white">Career Catalog</Link></li>
                <li><Link to="/assessment" className="hover:text-white">Skill Assessment</Link></li>
                <li><Link to="/onboarding" className="hover:text-white">Student Onboarding</Link></li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-white">Official Sources</p>
              <ul className="space-y-1.5 text-xs text-sidebar-muted">
                <li><a href="https://www.ncs.gov.in/" target="_blank" rel="noopener noreferrer" className="hover:text-white">NCS India</a></li>
                <li><a href="https://esco.ec.europa.eu/" target="_blank" rel="noopener noreferrer" className="hover:text-white">ESCO EU</a></li>
                <li><a href="https://www.onetonline.org/" target="_blank" rel="noopener noreferrer" className="hover:text-white">O*NET OnLine</a></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-sidebar-line px-4 pt-6 text-xs text-sidebar-muted sm:px-6 lg:px-8">
          © {new Date().getFullYear()} CareerPilot AI. Career readiness metrics measure educational
          preparation progress and are not employment guarantees.
        </div>
      </footer>
    </div>
  );
}
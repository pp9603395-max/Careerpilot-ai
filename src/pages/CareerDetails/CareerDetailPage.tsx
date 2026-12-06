import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Map,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { useDynamicCareer } from '../../hooks/useDynamicCareer';
import { getCareerById } from '../../data/careerCatalog';
import { toggleSavedCareer, updateTargetCareer } from '../../firebase/firestore';
import { computeSkillGap } from '../../utils/careerAnalytics';
import { AppShell } from '../../components/layout/AppShell';
import { CareerApiBanner } from '../../components/careers/CareerApiBanner';
import { Button, ProgressBar, Surface } from '../../components/ui/primitives';

export default function CareerDetailPage() {
  const { careerId } = useParams<{ careerId: string }>();
  const navigate = useNavigate();
  const { user, studentProfile, refreshUserData } = useAuth();
  const {
    careers,
    savedCareers,
    assessments,
    userProjects,
    invalidateWorkspace,
  } = useStudentWorkspace();

  const career =
    careers.find((c) => c.careerId === careerId) ||
    (careerId ? getCareerById(careerId) : undefined);

  const fallbackQueryTitle = (careerId || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  const {
    data: careerApiResult,
    isLoading: loadingCareerApi,
    isFetching: fetchingCareerApi,
    refetch: refetchCareerApi,
  } = useDynamicCareer(career?.title || fallbackQueryTitle, {
    title: career?.title || fallbackQueryTitle,
  });

  const liveCareer = careerApiResult?.matched ? careerApiResult.career : null;

  const [simWeeklyHours, setSimWeeklyHours] = useState(
    studentProfile?.weeklyStudyHours || career?.estimatedLearningDuration.suggestedWeeklyHours || 12
  );
  const [settingTarget, setSettingTarget] = useState(false);

  const gapSummary = useMemo(() => {
    if (!career) return null;
    return computeSkillGap(studentProfile, career, assessments, userProjects);
  }, [career, studentProfile, assessments, userProjects]);

  if (!career && !loadingCareerApi && !liveCareer) {
    return (
      <AppShell>
        <Surface className="p-8 text-center">
          <h1 className="font-display text-xl font-bold text-ink">Career not found</h1>
          <p className="mt-2 text-sm text-ink-muted">
            The requested career profile could not be located in the local knowledge base or live ESCO / O*NET APIs.
          </p>
          <Button className="mt-5" onClick={() => navigate('/careers')}>
            Back to Career Catalog
          </Button>
        </Surface>
      </AppShell>
    );
  }

  if (!career && liveCareer) {
    return (
      <AppShell>
        <div className="space-y-6">
          <Link
            to="/careers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Career Catalog
          </Link>

          <div className="rounded-2xl border border-sidebar-line bg-sidebar p-6 text-sidebar-ink sm:p-8">
            <p className="text-xs font-medium text-indigo-300">
              Live {liveCareer.source.provider} Occupation Profile
              {liveCareer.code ? ` · ${liveCareer.code}` : ''}
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {liveCareer.requestedTitle}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
              {liveCareer.description}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                variant="accent"
                onClick={() =>
                  navigate(
                    `/skill-gap?career=${encodeURIComponent(liveCareer.careerId)}&title=${encodeURIComponent(liveCareer.requestedTitle)}`
                  )
                }
              >
                <Target className="h-4 w-4" />
                Analyze Skill Gap
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  navigate(
                    `/roadmap?career=${encodeURIComponent(liveCareer.careerId)}&title=${encodeURIComponent(liveCareer.requestedTitle)}`
                  )
                }
              >
                <Map className="h-4 w-4" />
                Generate AI Roadmap
              </Button>
            </div>
          </div>

          <CareerApiBanner
            loading={loadingCareerApi || fetchingCareerApi}
            result={careerApiResult}
            onRetry={() => refetchCareerApi()}
            onSelectSuggestion={(id) => navigate(`/careers/${id}`)}
          />

          <div className="grid gap-6 md:grid-cols-2">
            <Surface className="p-6">
              <h2 className="font-display text-base font-bold text-ink">
                Essential Live Competencies ({liveCareer.essentialSkills.length})
              </h2>
              <ul className="mt-3 space-y-2 text-xs text-ink">
                {liveCareer.essentialSkills.map((sk) => (
                  <li key={sk.uri || sk.name} className="flex items-center justify-between gap-2 border-b border-line pb-2 last:border-b-0">
                    <span className="font-medium">{sk.name}</span>
                    <span className="text-ink-muted">{sk.source}</span>
                  </li>
                ))}
              </ul>
            </Surface>
            <Surface className="p-6">
              <h2 className="font-display text-base font-bold text-ink">
                Essential Knowledge Areas ({liveCareer.essentialKnowledge.length})
              </h2>
              <ul className="mt-3 space-y-2 text-xs text-ink">
                {liveCareer.essentialKnowledge.map((kn) => (
                  <li key={kn.uri || kn.name} className="flex items-center justify-between gap-2 border-b border-line pb-2 last:border-b-0">
                    <span className="font-medium">{kn.name}</span>
                    <span className="text-ink-muted">{kn.source}</span>
                  </li>
                ))}
              </ul>
            </Surface>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!career) {
    return (
      <AppShell>
        <Surface className="p-8 text-center text-sm text-ink-muted">
          Loading career profile...
        </Surface>
      </AppShell>
    );
  }

  const isSaved = savedCareers.some((s) => s.careerId === career.careerId);
  const isCurrentTarget = studentProfile?.careerGoals?.targetCareerId === career.careerId;

  const remainingHours = gapSummary ? gapSummary.remainingHours : career.estimatedLearningDuration.totalHours;
  const personalizedWeeks = Math.max(2, Math.ceil(remainingHours / Math.max(4, simWeeklyHours)));

  const handleSetTarget = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    setSettingTarget(true);
    try {
      await updateTargetCareer(user.uid, career.careerId, career.title);
      await refreshUserData();
      toast.success(`${career.title} set as your target career.`);
    } catch {
      toast.error('Could not update target career.');
    } finally {
      setSettingTarget(false);
    }
  };

  const handleToggleSave = async () => {
    if (!user) {
      toast.info('Sign in to bookmark careers.');
      return;
    }
    try {
      const saved = await toggleSavedCareer(user.uid, career.careerId);
      await invalidateWorkspace();
      toast.success(saved ? 'Saved to your bookmarked careers.' : 'Removed bookmark.');
    } catch {
      toast.error('Failed to update bookmark.');
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <Link
          to="/careers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Career Catalog
        </Link>

        {/* Hero Banner */}
        <div className="rounded-2xl border border-sidebar-line bg-sidebar p-6 text-sidebar-ink sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
            <div className="max-w-3xl">
              <p className="text-xs font-medium text-indigo-300">
                {career.category} · {career.experienceLevel} · Last verified {career.lastVerifiedAt}
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                {career.title}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                {career.description}
              </p>
              <p className="mt-4 text-xs text-slate-400">
                Common titles: {career.jobTitles.join(' · ')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 lg:flex-col lg:items-stretch shrink-0">
              <Button
                variant="accent"
                disabled={settingTarget || isCurrentTarget}
                onClick={handleSetTarget}
              >
                <CheckCircle2 className="h-4 w-4" />
                {isCurrentTarget ? 'Current Target Career' : settingTarget ? 'Updating...' : 'Set as Target Career'}
              </Button>
              <Button
                variant="secondary"
                onClick={handleToggleSave}
              >
                {isSaved ? <BookmarkCheck className="h-4 w-4 text-primary-text" /> : <Bookmark className="h-4 w-4" />}
                {isSaved ? 'Saved Career' : 'Save Career'}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/skill-gap?career=${encodeURIComponent(career.careerId)}&title=${encodeURIComponent(career.title)}`
                    )
                  }
                >
                  <Target className="h-3.5 w-3.5" />
                  Skill Gap
                </Button>
                <Button variant="secondary" size="sm" onClick={() => navigate(`/assessment?career=${career.careerId}`)}>
                  <GraduationCap className="h-3.5 w-3.5" />
                  Assess
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Live ESCO / O*NET API Verification Strip */}
        <CareerApiBanner
          loading={loadingCareerApi || fetchingCareerApi}
          result={careerApiResult}
          onRetry={() => refetchCareerApi()}
          onSelectSuggestion={(id) => navigate(`/careers/${id}`)}
        />

        {/* Personalized Timeline Calculator */}
        <Surface className="p-6">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary-text">
                <Clock className="h-4 w-4" />
                <span>Personalized Preparation Estimator</span>
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-ink">
                Estimated ~{personalizedWeeks} weeks at {simWeeklyHours} hrs/week
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                {career.estimatedLearningDuration.disclaimer}
              </p>
            </div>

            <div className="lg:col-span-4">
              <div className="flex justify-between text-xs font-semibold text-ink">
                <span>Adjust Weekly Study Hours</span>
                <span className="font-mono text-primary-text tabular-nums">{simWeeklyHours} hrs/wk</span>
              </div>
              <input
                type="range"
                min={4}
                max={40}
                step={2}
                value={simWeeklyHours}
                onChange={(e) => setSimWeeklyHours(Number(e.target.value))}
                className="mt-2.5 w-full accent-primary"
              />
              {gapSummary && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>Your Current Skill Coverage</span>
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {gapSummary.coverageScore}% ({remainingHours}h remaining)
                    </span>
                  </div>
                  <ProgressBar value={gapSummary.coverageScore} className="mt-1.5" />
                </div>
              )}
            </div>

            <div className="flex justify-end lg:col-span-3">
              <Button
                variant="primary"
                onClick={() =>
                  navigate(
                    `/roadmap?career=${encodeURIComponent(career.careerId)}&title=${encodeURIComponent(career.title)}`
                  )
                }
              >
                <Map className="h-4 w-4" />
                Generate AI Roadmap
              </Button>
            </div>
          </div>
        </Surface>

        {/* Responsibilities & Day-to-Day + Education */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-ink">
              Main Responsibilities & Day-to-Day Work
            </h2>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-ink-muted">Core Responsibilities</p>
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-ink">
                  {career.responsibilities.map((r) => (
                    <li key={r} className="flex gap-2">
                      <span className="font-bold text-primary-text">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-ink-muted">Typical Day-to-Day Activities</p>
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-ink">
                  {career.dayToDayActivities.map((a) => (
                    <li key={a} className="flex gap-2">
                      <span className="font-bold text-ink">•</span>
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Surface>

          <Surface className="p-6 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-ink">
              Education, Subjects & Career Tech Stack
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              {career.educationRequirements}
            </p>
            <div className="mt-4 space-y-3 border-t border-line pt-4 text-xs">
              <div>
                <p className="font-semibold text-ink">Beginner Prerequisites</p>
                <p className="mt-1 text-ink-muted">{career.prerequisites.join(' · ')}</p>
              </div>
              {career.importantSubjects && career.importantSubjects.length > 0 && (
                <div>
                  <p className="font-semibold text-ink">Important Academic Subjects</p>
                  <p className="mt-1 text-ink-muted">{career.importantSubjects.join(' · ')}</p>
                </div>
              )}
              {career.technologyStack && career.technologyStack.length > 0 ? (
                career.technologyStack.map((group) => (
                  <div key={group.category}>
                    <p className="font-semibold text-ink">{group.category}</p>
                    <p className="mt-1 text-ink-muted">{group.items.join(' · ')}</p>
                  </div>
                ))
              ) : (
                <>
                  <div>
                    <p className="font-semibold text-ink">Programming Languages</p>
                    <p className="mt-1 text-ink-muted">{career.programmingLanguages.join(' · ')}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-ink">Frameworks & Tools</p>
                    <p className="mt-1 text-ink-muted">
                      {[...career.frameworks, ...career.tools].join(' · ')}
                    </p>
                  </div>
                </>
              )}
              <div>
                <p className="font-semibold text-ink">Required Soft Skills</p>
                <p className="mt-1 text-ink-muted">{career.softSkills.join(' · ')}</p>
              </div>
            </div>
          </Surface>
        </div>

        {/* Skills Matrix */}
        <Surface className="p-6">
          <h2 className="font-display text-lg font-bold text-ink">
            Required Skills & Estimated Learning Hours
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-ink-muted">
                  <th className="py-2.5 pr-4 font-semibold">Skill</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Target Proficiency</th>
                  <th className="py-2.5 pr-4 font-semibold">Est. Study Time</th>
                  <th className="py-2.5 font-semibold">Focus Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...career.essentialSkills, ...career.optionalSkills].map((s) => (
                  <tr key={s.skillId}>
                    <td className="py-3 pr-4 font-semibold text-ink">{s.name}</td>
                    <td className="py-3 pr-4 text-ink-muted">
                      {s.importance} · {s.category}
                    </td>
                    <td className="py-3 pr-4 font-medium text-ink">
                      {s.requiredProficiency}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-ink">
                      ~{s.estimatedLearningHours} hrs
                    </td>
                    <td className="py-3 text-ink-muted">{s.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid gap-4 border-t border-line pt-5 md:grid-cols-3 text-xs">
            {(['Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
              <div key={lvl}>
                <p className="font-semibold text-ink">{lvl} Proficiency</p>
                <p className="mt-1 leading-relaxed text-ink-muted">{career.proficiencyLevels[lvl]}</p>
              </div>
            ))}
          </div>
        </Surface>

        {/* Recommended Learning Sequence & Verified Resources */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-6">
            <h2 className="font-display text-lg font-bold text-ink">
              Recommended Learning Sequence
            </h2>
            <div className="mt-4 space-y-4">
              {career.learningSequence.map((stage) => (
                <div key={stage.stage} className="border-b border-line pb-4 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-primary-text">
                      Stage 0{stage.stage}
                    </span>
                    <span className="font-mono text-ink-muted tabular-nums">
                      ~{stage.estimatedWeeks} weeks
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-sm font-bold text-ink">
                    {stage.title}
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    Skills: {stage.focusSkills.join(' · ')}
                  </p>
                  <p className="mt-1 text-xs text-ink">Outcome: {stage.outcome}</p>
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="p-6 lg:col-span-6">
            <h2 className="font-display text-lg font-bold text-ink">
              Official Docs & Free Learning Resources
            </h2>
            <div className="mt-4 space-y-3">
              {career.learningResources.map((res) => (
                <a
                  key={res.resourceId}
                  href={res.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start justify-between gap-3 rounded-lg border border-line p-3.5 transition-colors hover:border-primary"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">{res.title}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {res.provider} · {res.level} · {res.resourceType} · {res.costType}
                    </p>
                  </div>
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                </a>
              ))}
            </div>

            {career.certifications.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <p className="text-xs font-semibold text-ink">Optional Industry Certifications</p>
                <ul className="mt-2 space-y-1.5 text-xs text-ink-muted">
                  {career.certifications.map((cert) => (
                    <li key={cert.name}>
                      <strong className="text-ink">{cert.name}</strong> — {cert.provider} ({cert.level})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Surface>
        </div>

        {/* Practical Projects & Career Progression */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">
                Real-World Industry-Relevant Projects
              </h2>
              <Link to="/projects" className="text-xs font-semibold text-primary-text hover:underline">
                Track in Projects Studio →
              </Link>
            </div>
            <div className="mt-4 space-y-5">
              {career.projectRecommendations.map((proj) => (
                <div key={proj.projectId} className="border-b border-line pb-5 last:border-b-0 last:pb-0 space-y-2">
                  <p className="text-xs font-medium text-ink-muted">
                    {proj.projectClassification || 'Recommended Learning Project'} · {proj.difficulty} · {proj.estimatedDuration}
                  </p>
                  <h3 className="font-display text-sm font-bold text-ink">
                    {proj.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    <strong className="text-ink">Problem Solved:</strong> {proj.problemSolved || proj.description}
                  </p>
                  {proj.whyNeeded && (
                    <p className="text-xs leading-relaxed text-ink-muted">
                      <strong className="text-ink">Why It Is Needed:</strong> {proj.whyNeeded}
                    </p>
                  )}
                  <p className="text-xs text-ink-muted">
                    <strong className="text-ink">Tech Stack:</strong> {proj.technologies.join(' · ')}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 rounded-lg bg-surface-subtle/50 border border-line p-3 text-xs">
                    <div>
                      <p className="font-semibold text-ink">Major Modules</p>
                      <ul className="mt-1 space-y-0.5 text-ink-muted">
                        {(proj.majorModules || proj.mainFeatures).map((m, i) => (
                          <li key={i}>• {m}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-ink">Development Steps</p>
                      <ol className="mt-1 space-y-0.5 text-ink-muted list-decimal list-inside">
                        {proj.implementationGuidance.map((st, i) => (
                          <li key={i}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                  <p className="text-xs text-ink">
                    <strong>Expected Final Output:</strong> {proj.expectedOutcome}
                  </p>
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="p-6 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-ink">
              Progression, Industries & Interviews
            </h2>
            <div className="mt-4 space-y-3">
              {career.careerProgression.map((step) => (
                <div key={step.level} className="rounded-lg bg-canvas p-3 text-xs">
                  <p className="font-semibold text-ink">
                    {step.level}: {step.roleTitle}
                  </p>
                  <p className="mt-0.5 text-ink-muted">{step.typicalFocus}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 border-t border-line pt-4 text-xs">
              <p className="font-semibold text-ink">Key Interview Topics</p>
              <p className="mt-1 leading-relaxed text-ink-muted">
                {career.interviewTopics.join(' · ')}
              </p>
            </div>
            <div className="mt-3 text-xs">
              <p className="font-semibold text-ink">Industries Hiring</p>
              <p className="mt-1 text-ink-muted">{career.industries.join(' · ')}</p>
            </div>
            <div className="mt-3 text-xs">
              <p className="font-semibold text-ink">Related Career Paths</p>
              <div className="mt-1.5 flex flex-wrap gap-3">
                {career.relatedCareers.map((relId) => {
                  const rel = getCareerById(relId);
                  return rel ? (
                    <Link
                      key={relId}
                      to={`/careers/${relId}`}
                      className="inline-flex items-center gap-1 font-semibold text-ink hover:text-primary-text"
                    >
                      {rel.title} <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : null;
                })}
              </div>
            </div>
          </Surface>
        </div>

        {/* Regional (India NCS) vs International (ESCO / O*NET) Provenance & Honesty Section */}
        <Surface className="p-6">
          <h2 className="font-display text-lg font-bold text-ink">
            Indian Context vs International Classifications & Data Provenance
          </h2>
          <div className="mt-4 grid gap-6 md:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-lg bg-canvas p-4">
              <p className="font-semibold text-ink">
                India Context — National Career Service (NCS)
              </p>
              <p className="font-mono text-primary-text">{career.indianContext.ncoReference}</p>
              <p className="leading-relaxed text-ink-muted">{career.indianContext.ncsOverview}</p>
              <p className="text-ink">
                <strong>Public Training Ecosystem:</strong>{' '}
                {career.indianContext.trainingEcosystem.join(' · ')}
              </p>
            </div>
            <div className="space-y-2 rounded-lg bg-canvas p-4">
              <p className="font-semibold text-ink">
                International Frameworks — ESCO & O*NET
              </p>
              <p className="text-ink">
                <strong>ESCO Occupation:</strong> {career.internationalContext.escoOccupation}
              </p>
              <p className="text-ink">
                <strong>O*NET-SOC Code:</strong> {career.internationalContext.onetCode} ({career.internationalContext.jobZone})
              </p>
              <p className="leading-relaxed text-ink-muted">
                {career.industryInformation.outlookNote} ({career.industryInformation.sourceReference}, verified {career.industryInformation.asOfDate})
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-line p-4 text-xs text-ink-muted">
            <strong className="text-ink">Compensation & Market Data Transparency: </strong>
            {career.salaryInformation.note}
          </div>

          <div className="mt-4 flex flex-wrap gap-6 border-t border-line pt-4 text-xs">
            {career.sources.map((src) => (
              <a
                key={src.sourceId}
                href={src.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-primary-text"
              >
                <span>
                  {src.sourceName} ({src.datasetVersion})
                </span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowClockwise,
  ArrowRight,
  Briefcase,
  ChatsCircle,
  CheckCircle,
  Circle,
  Clock,
  Compass,
  Fire,
  FolderSimple,
  GraduationCap,
  MapTrifold,
  Medal,
  Sparkle,
  Target,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { JobApplicationTracker } from '../../components/dashboard/JobApplicationTracker';
import { Button, ProgressBar, Surface } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { findSupportedCareerByIdOrTitle } from '../../data/supportedCareers';
import { upsertUserProject } from '../../firebase/firestore';
import type { ProficiencyLevel } from '../../types/career';

const LEVEL_VAL: Record<ProficiencyLevel | 'None', number> = {
  None: 0,
  Beginner: 33,
  Intermediate: 67,
  Advanced: 100,
};

export default function DashboardPage() {
  const { user, studentProfile } = useAuth();
  const { resolvedTheme } = useTheme();
  const {
    targetCareer,
    assessments,
    roadmaps,
    activeRoadmap,
    progressRecords,
    userProjects,
    jobApplications,
    savedTargetGapAnalysis,
    skillGapSummary,
    readiness,
    activity,
    workspaceError,
    isLoading,
    invalidateWorkspace,
  } = useStudentWorkspace();

  const [savingProjectId, setSavingProjectId] = useState<string | null>(null);

  const displayName =
    studentProfile?.fullName || user?.displayName || user?.email?.split('@')[0] || 'Student';

  const completedProjects = userProjects.filter((p) => p.status === 'completed').length;
  const inProgressProjects = userProjects.filter((p) => p.status === 'in_progress').length;
  const totalLoggedHours = activity.totalLearningHours;

  const activeJobCount = jobApplications.filter(
    (app) => app.status === 'applied' || app.status === 'interviewing'
  ).length;
  const offerCount = jobApplications.filter((app) => app.status === 'offer').length;

  // Theme-synchronized chart tokens mapped directly to CSS semantic variables
  const chartColors = useMemo(
    () => ({
      grid: 'var(--cp-chart-grid)',
      axis: 'var(--cp-chart-axis)',
      tooltipBg: 'var(--cp-surface-elevated)',
      tooltipBorder: 'var(--cp-line-strong)',
      tooltipText: 'var(--cp-ink)',
      current: 'var(--cp-chart-secondary)',
      required: 'var(--cp-chart-primary)',
      hoursStroke: 'var(--cp-chart-primary)',
      hoursFill: 'var(--cp-primary)',
    }),
    [resolvedTheme]
  );

  // Completed & Pending Roadmap Task Counts from real Firestore data
  const taskCounts = useMemo(() => {
    if (!activeRoadmap) {
      return {
        completed: 0,
        pending: 0,
        total: 0,
        pendingList: [] as NonNullable<typeof activeRoadmap>['tasks'],
      };
    }
    const completedIds = new Set(
      progressRecords
        .filter((p) => p.roadmapId === activeRoadmap.roadmapId && p.completionStatus === 'completed')
        .map((p) => p.taskId)
    );
    const completed = activeRoadmap.tasks.filter(
      (t) => t.status === 'completed' || completedIds.has(t.taskId)
    ).length;
    const pendingList = activeRoadmap.tasks.filter(
      (t) => t.status !== 'completed' && !completedIds.has(t.taskId)
    );
    return {
      completed,
      pending: pendingList.length,
      total: activeRoadmap.tasks.length,
      pendingList,
    };
  }, [activeRoadmap, progressRecords]);

  // Achieved Roadmap Milestones Timeline
  const milestoneTimeline = useMemo(() => {
    if (!activeRoadmap) return [];
    const completedIds = new Set(
      progressRecords
        .filter((p) => p.roadmapId === activeRoadmap.roadmapId && p.completionStatus === 'completed')
        .map((p) => p.taskId)
    );
    return activeRoadmap.milestones.map((m) => {
      const stageTasks = activeRoadmap.tasks.filter((t) => t.stageIndex === m.stageIndex);
      const doneCount = stageTasks.filter(
        (t) => t.status === 'completed' || completedIds.has(t.taskId)
      ).length;
      const pct = stageTasks.length > 0 ? Math.round((doneCount / stageTasks.length) * 100) : 0;
      return {
        milestoneId: m.milestoneId,
        stageIndex: m.stageIndex,
        weekRange: m.weekRange,
        title: m.title,
        deliverable: m.deliverable,
        doneCount,
        totalCount: stageTasks.length,
        pct,
        achieved: stageTasks.length > 0 && doneCount === stageTasks.length,
      };
    });
  }, [activeRoadmap, progressRecords]);

  // Recommended Career Projects merged with real Firestore userProjects tracking state
  const recommendedProjects = useMemo(() => {
    const statusMap = new Map(userProjects.map((up) => [up.projectId, up.status]));
    const catalogProjects = (targetCareer.projectRecommendations || []).map((proj) => ({
      projectId: proj.projectId,
      title: proj.title,
      difficulty: proj.difficulty,
      durationLabel: proj.estimatedDuration,
      summary: proj.description,
      skills: (proj.requiredSkills.length > 0 ? proj.requiredSkills : proj.technologies).slice(0, 3),
      status: statusMap.get(proj.projectId) || ('not_started' as const),
    }));

    if (catalogProjects.length > 0) return catalogProjects.slice(0, 4);

    return (activeRoadmap?.projects || []).slice(0, 4).map((projTitle, idx) => {
      const pid = `${targetCareer.careerId}_rm_proj_${idx + 1}`.replace(/[^a-zA-Z0-9_-]/g, '');
      return {
        projectId: pid,
        title: projTitle,
        difficulty: 'Intermediate' as const,
        durationLabel: '1–2 weeks',
        summary: `Stage-aligned practical build from your ${targetCareer.title} roadmap.`,
        skills: [targetCareer.title],
        status: statusMap.get(pid) || ('not_started' as const),
      };
    });
  }, [targetCareer, activeRoadmap, userProjects]);

  const handleProjectStatusUpdate = async (
    project: (typeof recommendedProjects)[number],
    nextStatus: 'not_started' | 'in_progress' | 'completed'
  ) => {
    if (!user || savingProjectId === project.projectId) return;
    setSavingProjectId(project.projectId);
    try {
      await upsertUserProject({
        userId: user.uid,
        projectId: project.projectId,
        careerId: targetCareer.careerId,
        title: project.title,
        difficulty: project.difficulty,
        status: nextStatus,
      });
      toast.success(`Project "${project.title}" marked as ${nextStatus.replace('_', ' ')}.`);
      await invalidateWorkspace();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to update project status in Firestore.'
      );
    } finally {
      setSavingProjectId(null);
    }
  };

  const targetCareerQuery = `career=${encodeURIComponent(targetCareer.careerId)}&title=${encodeURIComponent(targetCareer.title)}`;
  const targetInCatalog = Boolean(findSupportedCareerByIdOrTitle(targetCareer.careerId)?.inLocalCatalog);

  // Student Journey Progress Strip
  const workflowSteps = [
    { step: 1, title: 'Profile Setup', done: Boolean(studentProfile?.onboardingCompleted), to: '/onboarding' },
    { step: 2, title: 'Target Career', done: Boolean(studentProfile?.careerGoals?.targetCareerId), to: '/careers' },
    { step: 3, title: 'Skill Assessment', done: assessments.length > 0, to: `/assessment?${targetCareerQuery}` },
    { step: 4, title: 'Skill-Gap Analysis', done: Boolean(savedTargetGapAnalysis) || skillGapSummary.acquiredCount > 0, to: `/skill-gap?${targetCareerQuery}` },
    { step: 5, title: 'AI Roadmap', done: Boolean(activeRoadmap), to: `/roadmap?${targetCareerQuery}` },
    { step: 6, title: 'Projects & Jobs', done: taskCounts.completed > 0 || completedProjects > 0 || jobApplications.length > 0, to: `/projects?${targetCareerQuery}` },
  ];

  // Skill Development Chart
  const skillChartData = useMemo(
    () =>
      skillGapSummary.items
        .filter((i) => i.importance === 'Essential')
        .slice(0, 7)
        .map((i) => ({
          name: i.skillName.length > 14 ? `${i.skillName.slice(0, 13)}…` : i.skillName,
          Current: LEVEL_VAL[i.currentProficiency],
          Required: LEVEL_VAL[i.requiredProficiency],
        })),
    [skillGapSummary.items]
  );

  // Recommended Next Action (dynamic from real user data)
  const recommendedAction = useMemo(() => {
    if (!studentProfile?.onboardingCompleted) {
      return {
        title: 'Complete your student profile & skill inventory',
        detail:
          'Add your education, current skills, and weekly study hours so CareerPilot can analyze your exact gaps.',
        cta: 'Complete Onboarding',
        to: '/onboarding',
      };
    }
    if (!savedTargetGapAnalysis) {
      return {
        title: `Run AI Skill-Gap Analysis for ${targetCareer.title}`,
        detail: `You currently cover ${skillGapSummary.coverageScore}% of essential requirements. Save an AI-prioritized gap breakdown to guide your roadmap.`,
        cta: 'Open Skill-Gap Analysis',
        to: `/skill-gap?${targetCareerQuery}`,
      };
    }
    if (!activeRoadmap) {
      return {
        title: `Generate your Personalized ${targetCareer.title} Roadmap`,
        detail: `Convert your ${skillGapSummary.needsImprovementCount + skillGapSummary.missingCount} remaining skill gaps into a week-by-week plan at ${studentProfile.weeklyStudyHours || 10} hrs/week.`,
        cta: 'Generate Learning Roadmap',
        to: `/roadmap?${targetCareerQuery}`,
      };
    }
    if (taskCounts.pendingList.length > 0) {
      const nextTask = taskCounts.pendingList[0];
      return {
        title: `Complete next task: ${nextTask.title}`,
        detail: `${nextTask.weekLabel} · Focus skill: ${nextTask.skill} (~${nextTask.estimatedHours}h). Completing it updates your roadmap and dashboard immediately.`,
        cta: 'Continue Roadmap',
        to: `/roadmap?roadmapId=${encodeURIComponent(activeRoadmap.roadmapId)}&${targetCareerQuery}`,
      };
    }
    return {
      title: `Verify your mastery with a ${targetCareer.title} Assessment`,
      detail:
        'All current roadmap tasks are complete! Retake a skill assessment or adapt your roadmap for advanced depth.',
      cta: 'Take Skill Assessment',
      to: `/assessment?${targetCareerQuery}`,
    };
  }, [
    studentProfile,
    savedTargetGapAnalysis,
    targetCareer,
    targetCareerQuery,
    skillGapSummary,
    activeRoadmap,
    taskCounts.pendingList,
  ]);

  const acquiredSkillsList = skillGapSummary.items.filter(
    (i) => i.gapStatus === 'Already Acquired'
  );
  const remainingGapSkillsList = skillGapSummary.items.filter(
    (i) => i.gapStatus !== 'Already Acquired'
  );

  if (isLoading) {
    return (
      <AppShell>
        <div className="space-y-5 animate-pulse" aria-label="Loading workspace dashboard">
          <div className="border-b border-line pb-5 space-y-2">
            <div className="h-3 w-48 rounded bg-surface-subtle" />
            <div className="h-8 w-72 rounded bg-surface-subtle" />
            <div className="h-4 w-96 max-w-full rounded bg-surface-subtle" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <Surface key={n} className="p-5 space-y-3">
                <div className="h-3 w-28 rounded bg-surface-subtle" />
                <div className="h-8 w-20 rounded bg-surface-subtle" />
                <div className="h-2 w-full rounded bg-surface-subtle" />
              </Surface>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-12">
            <Surface className="h-64 p-6 lg:col-span-7" />
            <Surface className="h-64 p-6 lg:col-span-5" />
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* 1. Career Overview Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold text-primary-text">
              Career Development Workspace · Live Firestore Sync
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Welcome back, {displayName}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Target Role:{' '}
              <Link
                to={targetInCatalog ? `/careers/${targetCareer.careerId}` : `/skill-gap?${targetCareerQuery}`}
                className="font-semibold text-ink underline decoration-primary underline-offset-4 hover:text-primary-text"
              >
                {targetCareer.title}
              </Link>{' '}
              · {studentProfile?.weeklyStudyHours || 10} hrs/week study pace ·{' '}
              {studentProfile?.targetTimeline || '16 weeks'} timeline
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link to={`/skill-gap?${targetCareerQuery}`}>
              <Button variant="secondary" size="sm">
                <Target size={15} weight="duotone" aria-hidden="true" />
                Skill-Gap Analysis
              </Button>
            </Link>
            <Link to={`/roadmap?${targetCareerQuery}`}>
              <Button variant="primary" size="sm">
                <MapTrifold size={15} weight="duotone" aria-hidden="true" />
                Learning Roadmap
              </Button>
            </Link>
          </div>
        </div>

        {workspaceError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger"
          >
            <div className="flex items-start gap-2.5">
              <WarningCircle size={18} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Cloud Firestore Data Unavailable</p>
                <p className="mt-0.5 text-xs">{workspaceError}</p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => invalidateWorkspace()}>
              <ArrowClockwise size={15} aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}

        {/* Student Preparation Journey Strip */}
        <Surface className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink-muted">Career Preparation Workflow</p>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {workflowSteps.filter((s) => s.done).length}/6 milestones active
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {workflowSteps.map((st) => (
              <Link
                key={st.step}
                to={st.to}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  st.done
                    ? 'border-success-border bg-success-bg text-success'
                    : 'border-line bg-surface-subtle/50 text-ink hover:border-primary'
                }`}
              >
                {st.done ? (
                  <CheckCircle size={16} weight="fill" aria-hidden="true" className="shrink-0" />
                ) : (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-[10px] text-ink-muted">
                    {st.step}
                  </span>
                )}
                <span className="truncate">{st.title}</span>
              </Link>
            ))}
          </div>
        </Surface>

        {/* 2. Bento Row 1: Recommended Next Action + Career Readiness Index */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Surface className="lg:col-span-7 border-primary-border bg-sidebar text-sidebar-ink p-6 flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-indigo-300">Recommended Next Action</p>
              <h2 className="font-display text-xl font-bold text-white">
                {recommendedAction.title}
              </h2>
              <p className="text-sm leading-relaxed text-sidebar-muted">
                {recommendedAction.detail}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-sidebar-line pt-4">
              <p className="text-xs text-sidebar-muted">
                Next milestone: <span className="text-sidebar-ink">{readiness.nextMilestone}</span>
              </p>
              <Link to={recommendedAction.to}>
                <Button variant="primary" size="sm">
                  {recommendedAction.cta}
                  <ArrowRight size={15} weight="bold" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </Surface>

          <Surface className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-semibold text-ink-muted">Career Readiness Index</p>
                <span className="font-mono text-3xl font-extrabold text-ink tabular-nums">
                  {readiness.overallScore}
                  <span className="text-base font-medium text-ink-muted">/100</span>
                </span>
              </div>
              <ProgressBar
                value={readiness.overallScore}
                tone={readiness.overallScore >= 75 ? 'success' : readiness.overallScore >= 40 ? 'primary' : 'warning'}
                label={`Career readiness score: ${readiness.overallScore} out of 100`}
                className="mt-2.5"
              />
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-surface-subtle px-3 py-2">
                  <span className="text-ink-muted">Skill Coverage (35%)</span>
                  <p className="font-mono font-bold text-ink tabular-nums">
                    {readiness.skillCoverageScore}%
                  </p>
                </div>
                <div className="rounded-lg bg-surface-subtle px-3 py-2">
                  <span className="text-ink-muted">Assessments (25%)</span>
                  <p className="font-mono font-bold text-ink tabular-nums">
                    {readiness.assessmentEvidenceScore}%
                  </p>
                </div>
                <div className="rounded-lg bg-surface-subtle px-3 py-2">
                  <span className="text-ink-muted">Roadmap Tasks (25%)</span>
                  <p className="font-mono font-bold text-ink tabular-nums">
                    {readiness.roadmapCompletionScore}%
                  </p>
                </div>
                <div className="rounded-lg bg-surface-subtle px-3 py-2">
                  <span className="text-ink-muted">Projects (15%)</span>
                  <p className="font-mono font-bold text-ink tabular-nums">
                    {readiness.projectExecutionScore}%
                  </p>
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-ink-muted">
              Calculated strictly from completed skills, assessments, roadmap tasks, and projects
              saved in your Firestore workspace—not a hiring guarantee.
            </p>
          </Surface>
        </div>

        {/* 3. Core Metric Summary Bento Row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Surface className="p-5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">Skill Coverage</span>
              <Target size={18} weight="duotone" aria-hidden="true" className="text-primary-text" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
              {skillGapSummary.coverageScore}%
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              <span className="font-semibold text-success">{skillGapSummary.acquiredCount} acquired</span>{' '}
              · {skillGapSummary.needsImprovementCount + skillGapSummary.missingCount} remaining gaps
            </p>
          </Surface>

          <Surface className="p-5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">Roadmap Progress</span>
              <MapTrifold size={18} weight="duotone" aria-hidden="true" className="text-primary-text" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
              {readiness.roadmapCompletionScore}%
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              {taskCounts.completed} completed · {taskCounts.pending} pending tasks
            </p>
          </Surface>

          <Surface className="p-5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">Learning Hours</span>
              <Clock size={18} weight="duotone" aria-hidden="true" className="text-warning" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
              {totalLoggedHours}h
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
              <Fire size={14} weight="fill" aria-hidden="true" className="text-warning" />
              {activity.streakDays}-day active streak
            </p>
          </Surface>

          <Surface className="p-5">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">Projects & Pipeline</span>
              <Briefcase size={18} weight="duotone" aria-hidden="true" className="text-success" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-ink tabular-nums">
              {completedProjects} Shipped · {jobApplications.length} Roles
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              {inProgressProjects} projects active · {activeJobCount} in progress · {offerCount} offers
            </p>
          </Surface>
        </div>

        {/* 4 & 5. Bento Row 2: Current Skill Proficiency + Weekly Learning Progress */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Current Skill Proficiency vs. Target Requirements
                </h2>
                <p className="text-xs text-ink-muted">
                  Essential {targetCareer.title} competencies (Emerald = Current, Indigo = Required)
                </p>
              </div>
              <Link
                to={`/skill-gap?${targetCareerQuery}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text hover:underline shrink-0"
              >
                Full Analysis <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={skillChartData} margin={{ top: 8, right: 8, left: -16, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                  <XAxis dataKey="name" tick={{ fill: chartColors.axis, fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: chartColors.axis, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                      color: chartColors.tooltipText,
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Current" fill={chartColors.current} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Required" fill={chartColors.required} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>

          <Surface className="p-6 lg:col-span-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Weekly Learning Activity
                </h2>
                <p className="text-xs text-ink-muted">
                  Logged hours across roadmap tasks over the past 7 days
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-primary-text tabular-nums">
                {totalLoggedHours}h total
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={activity.weeklySeries}
                  margin={{ top: 8, right: 8, left: -16, bottom: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                  <XAxis dataKey="label" tick={{ fill: chartColors.axis, fontSize: 11 }} />
                  <YAxis tick={{ fill: chartColors.axis, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                      color: chartColors.tooltipText,
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="hours"
                    stroke={chartColors.hoursStroke}
                    fill={chartColors.hoursFill}
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Surface>
        </div>

        {/* 6. Bento Row 3: Skill-Gap Overview + Pending Roadmap Tasks */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Skill-Gap Analysis Overview
                </h2>
                <p className="text-xs text-ink-muted">
                  Acquired competencies vs. priority gaps for {targetCareer.title}
                </p>
              </div>
              <Link
                to={`/skill-gap?${targetCareerQuery}`}
                className="text-xs font-semibold text-primary-text hover:underline"
              >
                Update Skills
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-lg border border-success-border bg-success-bg/50 p-4 space-y-2">
                <p className="font-semibold text-success">
                  Acquired Skills ({acquiredSkillsList.length})
                </p>
                {acquiredSkillsList.length > 0 ? (
                  <ul className="space-y-1.5 text-ink">
                    {acquiredSkillsList.slice(0, 6).map((s) => (
                      <li key={s.skillName} className="flex items-center gap-1.5">
                        <CheckCircle size={13} weight="fill" aria-hidden="true" className="shrink-0 text-success" />
                        <span className="truncate">{s.skillName}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-muted">
                    Add existing skills or complete an assessment to verify acquired skills.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-warning-border bg-warning-bg/50 p-4 space-y-2">
                <p className="font-semibold text-warning">
                  Remaining Gaps ({remainingGapSkillsList.length})
                </p>
                {remainingGapSkillsList.length > 0 ? (
                  <ul className="space-y-1.5 text-ink">
                    {remainingGapSkillsList.slice(0, 6).map((s) => (
                      <li key={s.skillName} className="flex items-center justify-between gap-2">
                        <span className="truncate">{s.skillName}</span>
                        <span className="font-mono text-ink-muted shrink-0 tabular-nums">
                          ~{s.estimatedHours}h
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-muted">All core rubric skills covered.</p>
                )}
              </div>
            </div>
          </Surface>

          <Surface className="p-6 lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Pending Roadmap Activities ({taskCounts.pending})
                </h2>
                <p className="text-xs text-ink-muted">
                  {taskCounts.completed} of {taskCounts.total} scheduled tasks completed
                </p>
              </div>
              <Link
                to={`/roadmap?${targetCareerQuery}`}
                className="text-xs font-semibold text-primary-text hover:underline"
              >
                Manage Roadmap
              </Link>
            </div>

            {taskCounts.pendingList.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line-strong bg-surface-subtle/40 p-6 text-center text-xs text-ink-muted">
                <p>
                  {activeRoadmap
                    ? `All tasks in your ${targetCareer.title} roadmap are completed!`
                    : `Generate a personalized AI roadmap for ${targetCareer.title} to populate your weekly tasks.`}
                </p>
                <Link to={`/roadmap?${targetCareerQuery}`} className="mt-3 inline-block">
                  <Button variant="primary" size="sm">
                    <Sparkle size={15} weight="duotone" aria-hidden="true" />
                    {activeRoadmap ? 'Update Roadmap' : 'Generate Roadmap'}
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {taskCounts.pendingList.slice(0, 4).map((t) => (
                  <div
                    key={t.taskId}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink truncate">{t.title}</p>
                      <p className="text-xs text-ink-muted">
                        {t.weekLabel} · {t.skill} · ~{t.estimatedHours}h
                      </p>
                    </div>
                    <Link
                      to={`/roadmap?roadmapId=${encodeURIComponent(activeRoadmap?.roadmapId || '')}&${targetCareerQuery}`}
                      className="shrink-0 text-xs font-semibold text-primary-text hover:underline"
                    >
                      Open
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>

        {/* 7. Bento Row 4: Recommended Career Projects & Completion Tracking */}
        <Surface className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Recommended Career Projects & Portfolio Tracking
              </h2>
              <p className="text-xs text-ink-muted">
                Build role-specific proof-of-work for {targetCareer.title}. Status changes save directly to Firestore.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {completedProjects} completed · {inProgressProjects} in progress
              </span>
              <Link
                to={`/projects?${targetCareerQuery}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text hover:underline"
              >
                All Projects <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {recommendedProjects.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Generate a roadmap or visit the Projects hub to load recommended portfolio builds for {targetCareer.title}.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {recommendedProjects.map((proj) => {
                const isSaving = savingProjectId === proj.projectId;
                return (
                  <div
                    key={proj.projectId}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface-subtle/40 p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-ink">{proj.title}</h3>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-ink-muted">
                          {proj.difficulty} · {proj.durationLabel}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-ink-secondary line-clamp-2">
                        {proj.summary}
                      </p>
                      {proj.skills.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          Skills: {proj.skills.join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <span
                        className={`text-[11px] font-semibold ${
                          proj.status === 'completed'
                            ? 'text-success'
                            : proj.status === 'in_progress'
                              ? 'text-warning'
                              : 'text-ink-muted'
                        }`}
                      >
                        {proj.status === 'completed'
                          ? 'Completed'
                          : proj.status === 'in_progress'
                            ? 'In Progress'
                            : 'Not Started'}
                      </span>

                      <div className="inline-flex items-center gap-1">
                        {(['not_started', 'in_progress', 'completed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleProjectStatusUpdate(proj, st)}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              proj.status === st
                                ? st === 'completed'
                                  ? 'border-success-border bg-success-bg text-success'
                                  : st === 'in_progress'
                                    ? 'border-warning-border bg-warning-bg text-warning'
                                    : 'border-primary-border bg-primary-subtle text-primary-text'
                                : 'border-line bg-surface text-ink-muted hover:text-ink'
                            }`}
                          >
                            {st === 'not_started' ? 'To Do' : st === 'in_progress' ? 'Active' : 'Done'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>

        {/* 8 & 9. Bento Row 5: Job Application Tracker & Application Status Funnel */}
        {user && (
          <JobApplicationTracker
            userId={user.uid}
            targetCareerId={targetCareer.careerId}
            targetCareerTitle={targetCareer.title}
            applications={jobApplications}
            onMutated={invalidateWorkspace}
          />
        )}

        {/* 10. Bento Row 6: Active Roadmap Milestone Timeline + Unlocked Milestones */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Surface className="p-6 lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-ink">
                Active Roadmap Milestone Timeline
              </h2>
              {activeRoadmap && (
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {milestoneTimeline.filter((m) => m.achieved).length}/{milestoneTimeline.length}{' '}
                  achieved
                </span>
              )}
            </div>
            {milestoneTimeline.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Your stage-by-stage milestone timeline will appear here as soon as you generate your
                AI learning roadmap.
              </p>
            ) : (
              <div className="space-y-3">
                {milestoneTimeline.map((m) => (
                  <div
                    key={m.milestoneId}
                    className="flex items-start gap-3 rounded-lg border border-line bg-surface-subtle/40 p-3.5"
                  >
                    {m.achieved ? (
                      <CheckCircle
                        size={20}
                        weight="fill"
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-success"
                      />
                    ) : (
                      <Circle
                        size={20}
                        weight="duotone"
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-ink-muted"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-ink">
                          Stage {m.stageIndex}: {m.title}
                        </p>
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {m.weekRange} · {m.doneCount}/{m.totalCount}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted">Deliverable: {m.deliverable}</p>
                      <ProgressBar
                        value={m.pct}
                        tone={m.achieved ? 'success' : 'primary'}
                        label={`Stage ${m.stageIndex} progress: ${m.pct}%`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Surface>

          <Surface className="p-6 lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-ink">
                Milestone Achievements
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {activity.badges.filter((b) => b.earned).length}/{activity.badges.length}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {activity.badges.map((badge) => (
                <div
                  key={badge.id}
                  className={`flex items-start gap-3 rounded-lg border p-3 ${
                    badge.earned
                      ? 'border-success-border bg-success-bg/50'
                      : 'border-line bg-surface-subtle/40 opacity-70'
                  }`}
                >
                  <Medal
                    size={18}
                    weight={badge.earned ? 'fill' : 'regular'}
                    aria-hidden="true"
                    className={`mt-0.5 shrink-0 ${
                      badge.earned ? 'text-success' : 'text-ink-muted'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold text-ink">{badge.title}</p>
                    <p className="text-[11px] text-ink-muted">{badge.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        </div>

        {/* Saved Multi-Career Roadmaps Overview */}
        {roadmaps.length > 0 && (
          <Surface className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  My Saved Career Roadmaps ({roadmaps.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Switch between independent roadmaps generated for different careers
                </p>
              </div>
              <Link
                to={`/roadmap?${targetCareerQuery}`}
                className="text-xs font-semibold text-primary-text hover:underline"
              >
                Manage All Roadmaps →
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {roadmaps.map((rm) => {
                const rmProgressMap = new Map<string, string>();
                for (const pr of progressRecords) {
                  if (pr.roadmapId === rm.roadmapId) {
                    rmProgressMap.set(pr.taskId, pr.completionStatus);
                  }
                }
                const done = rm.tasks.filter(
                  (t) => (rmProgressMap.get(t.taskId) || t.status) === 'completed'
                ).length;
                const pct = rm.tasks.length > 0 ? Math.round((done / rm.tasks.length) * 100) : 0;

                return (
                  <Link
                    key={rm.roadmapId}
                    to={`/roadmap?roadmapId=${encodeURIComponent(rm.roadmapId)}&career=${encodeURIComponent(rm.careerId)}&title=${encodeURIComponent(rm.careerTitle)}`}
                    className="space-y-2 rounded-xl border border-line bg-surface-subtle/40 p-4 transition-colors hover:border-primary"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-ink">
                        {rm.careerTitle}
                      </span>
                      <span className="font-mono text-xs font-bold text-primary-text tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <ProgressBar value={pct} tone={pct === 100 ? 'success' : 'primary'} />
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      v{rm.version} · {done}/{rm.tasks.length} tasks · {rm.durationWeeks} weeks
                    </p>
                  </Link>
                );
              })}
            </div>
          </Surface>
        )}

        {/* Supporting Tools Strip */}
        <Surface className="flex flex-wrap items-center justify-between gap-3 bg-surface-subtle/40 p-5">
          <div className="flex items-center gap-2.5 text-sm text-ink">
            <Compass size={18} weight="duotone" aria-hidden="true" className="text-primary-text shrink-0" />
            <span>Continue refining your target role, portfolio projects, or interview readiness.</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/careers">
              <Button variant="secondary" size="sm">
                <FolderSimple size={15} aria-hidden="true" />
                24 Careers
              </Button>
            </Link>
            <Link to={`/assessment?${targetCareerQuery}`}>
              <Button variant="secondary" size="sm">
                <GraduationCap size={15} aria-hidden="true" />
                Assessment
              </Button>
            </Link>
            <Link to="/mentor">
              <Button variant="primary" size="sm">
                <ChatsCircle size={15} aria-hidden="true" />
                AI Career Mentor
              </Button>
            </Link>
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}

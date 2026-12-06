import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FolderGit2,
  Globe,
  Layers,
  Loader2,
  Map as MapIcon,
  PlayCircle,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { CareerApiBanner } from '../../components/careers/CareerApiBanner';
import {
  Button,
  EmptyState,
  Input,
  ProgressBar,
  Select,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { useDynamicCareer } from '../../hooks/useDynamicCareer';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
  slugifyCareerTitle,
} from '../../data/supportedCareers';
import {
  createRoadmapRecord,
  deleteRoadmapRecord,
  getTimestampMs,
  syncUserProgressSummary,
  updateRoadmapRecord,
  upsertProgressRecord,
  upsertUserProject,
} from '../../firebase/firestore';
import { formatFirestoreErrorMessage } from '../../firebase/firebase';
import {
  requestPersonalizedRoadmap,
  requestProjectRecommendations,
} from '../../services/ai/aiClient';
import {
  computeAggregatedProgressSummary,
  computeDynamicSkillGap,
} from '../../utils/careerAnalytics';
import type { ProjectRecommendationsResponse } from '../../schemas/aiSchemas';
import type {
  ProficiencyLevel,
  RoadmapRecord,
  RoadmapTask,
  UserProjectRecord,
} from '../../types/career';

function isSafeHttpUrl(url: string): boolean {
  if (!url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function computeRoadmapCompletionPct(
  roadmap: RoadmapRecord,
  progressRecords: { roadmapId: string; taskId: string; completionStatus: RoadmapTask['status'] }[]
): { completed: number; total: number; percent: number } {
  const total = roadmap.tasks?.length || 0;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const progressMap = new Map<string, RoadmapTask['status']>();
  for (const pr of progressRecords) {
    if (pr.roadmapId === roadmap.roadmapId) {
      progressMap.set(pr.taskId, pr.completionStatus);
    }
  }
  const completed = roadmap.tasks.filter(
    (t) => (progressMap.get(t.taskId) || t.status) === 'completed'
  ).length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

export default function RoadmapPage() {
  const { user, studentProfile } = useAuth();
  const {
    careers,
    targetCareer,
    roadmaps,
    progressRecords,
    assessments,
    userProjects,
    invalidateWorkspace,
  } = useStudentWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramCareerId = searchParams.get('career') || '';
  const paramTitle = searchParams.get('title') || '';
  const paramUri = searchParams.get('uri') || '';
  const paramRoadmapId = searchParams.get('roadmapId') || '';

  const initialOption =
    findSupportedCareerByIdOrTitle(paramCareerId) ||
    findSupportedCareerByIdOrTitle(paramTitle) ||
    findSupportedCareerByIdOrTitle(targetCareer.careerId);

  const [selectedCareerId, setSelectedCareerId] = useState(
    paramCareerId || initialOption?.careerId || targetCareer.careerId
  );
  const [selectedCareerTitle, setSelectedCareerTitle] = useState(
    paramTitle || initialOption?.title || targetCareer.title
  );
  const [selectedUri, setSelectedUri] = useState<string | undefined>(paramUri || undefined);
  const [customQueryInput, setCustomQueryInput] = useState('');

  const [weeklyHours, setWeeklyHours] = useState<number>(studentProfile?.weeklyStudyHours || 10);
  const [targetWeeks, setTargetWeeks] = useState<number>(12);
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewingRoadmapId, setViewingRoadmapId] = useState<string | null>(paramRoadmapId || null);

  // Inline delete confirmation state (never use window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingRoadmapId, setDeletingRoadmapId] = useState<string | null>(null);

  // Per-task interactive editor drawer state
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [taskHoursDraft, setTaskHoursDraft] = useState<Record<string, string>>({});
  const [taskNotesDraft, setTaskNotesDraft] = useState<Record<string, string>>({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);

  // Integrated Roadmap Practical Projects state
  const [aiProjects, setAiProjects] = useState<ProjectRecommendationsResponse | null>(null);
  const [generatingProjects, setGeneratingProjects] = useState(false);
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [projStatusDraft, setProjStatusDraft] = useState<UserProjectRecord['status']>('in_progress');
  const [projGithubDraft, setProjGithubDraft] = useState('');
  const [projNotesDraft, setProjNotesDraft] = useState('');
  const [savingProj, setSavingProj] = useState(false);

  // Sync URL query params into selected career / roadmap view
  useEffect(() => {
    const urlRoadmapId = searchParams.get('roadmapId');
    const urlCareer = searchParams.get('career');
    const urlTitle = searchParams.get('title');
    const urlUri = searchParams.get('uri') || undefined;

    if (urlRoadmapId) {
      const targetRm = roadmaps.find((r) => r.roadmapId === urlRoadmapId);
      if (targetRm) {
        setViewingRoadmapId(targetRm.roadmapId);
        setSelectedCareerId(targetRm.careerId);
        setSelectedCareerTitle(targetRm.careerTitle);
        setSelectedUri(targetRm.careerUri);
        setWeeklyHours(targetRm.weeklyStudyHours || studentProfile?.weeklyStudyHours || 10);
        return;
      }
    }

    if (urlCareer || urlTitle) {
      const matchedOpt =
        (urlCareer ? findSupportedCareerByIdOrTitle(urlCareer) : undefined) ||
        (urlTitle ? findSupportedCareerByIdOrTitle(urlTitle) : undefined);
      const nextTitle =
        urlTitle || matchedOpt?.title || urlCareer?.replace(/-/g, ' ') || targetCareer.title;
      const nextId = matchedOpt?.careerId || urlCareer || slugifyCareerTitle(nextTitle);
      setSelectedCareerId(nextId);
      setSelectedCareerTitle(nextTitle);
      setSelectedUri(urlUri);

      const matchingRm =
        roadmaps.find((r) => r.careerId === nextId && r.status === 'active') ||
        roadmaps.find((r) => r.careerId === nextId) ||
        null;
      setViewingRoadmapId(matchingRm ? matchingRm.roadmapId : null);
    }
  }, [searchParams, roadmaps, targetCareer.title, studentProfile?.weeklyStudyHours]);

  // Live ESCO / O*NET Career Data API lookup for selected career
  const {
    data: careerApiResult,
    isLoading: loadingCareerApi,
    isFetching: fetchingCareerApi,
    refetch: refetchCareerApi,
  } = useDynamicCareer(selectedCareerTitle, {
    uri: selectedUri,
    title: selectedCareerTitle,
  });

  const liveCareer = careerApiResult?.matched ? careerApiResult.career : null;
  const activeCareerId = liveCareer?.careerId || selectedCareerId;
  const activeCareerTitle = liveCareer?.requestedTitle || selectedCareerTitle;

  const localCatalogMatch = useMemo(
    () => careers.find((c) => c.careerId === activeCareerId),
    [careers, activeCareerId]
  );

  // Strictly match displayed roadmap: ONLY show a roadmap that matches viewingRoadmapId
  // OR belongs to the currently selected career. NEVER display another career's roadmap
  // when the user selects a career that has no roadmap yet!
  const displayedRoadmap: RoadmapRecord | null = useMemo(() => {
    if (viewingRoadmapId) {
      const found = roadmaps.find((r) => r.roadmapId === viewingRoadmapId);
      if (found) return found;
    }
    return (
      roadmaps.find((r) => r.careerId === activeCareerId && r.status === 'active') ||
      roadmaps.find((r) => r.careerId === activeCareerId) ||
      null
    );
  }, [roadmaps, viewingRoadmapId, activeCareerId]);

  const handleSelectRole = (careerId: string, title: string, uri?: string) => {
    setSelectedCareerId(careerId);
    setSelectedCareerTitle(title);
    setSelectedUri(uri);
    setErrorMsg(null);
    setAiProjects(null);

    const matchingRm =
      roadmaps.find((r) => r.careerId === careerId && r.status === 'active') ||
      roadmaps.find((r) => r.careerId === careerId) ||
      null;
    setViewingRoadmapId(matchingRm ? matchingRm.roadmapId : null);

    const nextParams = new URLSearchParams();
    nextParams.set('career', careerId);
    nextParams.set('title', title);
    if (uri) nextParams.set('uri', uri);
    setSearchParams(nextParams, { replace: true });
  };

  const handleSwitchSavedRoadmap = (rm: RoadmapRecord) => {
    setViewingRoadmapId(rm.roadmapId);
    setSelectedCareerId(rm.careerId);
    setSelectedCareerTitle(rm.careerTitle);
    setSelectedUri(rm.careerUri);
    setWeeklyHours(rm.weeklyStudyHours || studentProfile?.weeklyStudyHours || 10);
    setTargetWeeks(rm.durationWeeks || 12);
    setErrorMsg(null);
    setExpandedTaskId(null);

    const nextParams = new URLSearchParams();
    nextParams.set('career', rm.careerId);
    nextParams.set('title', rm.careerTitle);
    nextParams.set('roadmapId', rm.roadmapId);
    setSearchParams(nextParams, { replace: true });
  };

  const handleCustomRoleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customQueryInput.trim();
    if (!trimmed) return;
    const matchedOpt = findSupportedCareerByIdOrTitle(trimmed);
    const id = matchedOpt?.careerId || slugifyCareerTitle(trimmed);
    const title = matchedOpt?.title || trimmed;
    handleSelectRole(id, title, undefined);
    setCustomQueryInput('');
  };

  const handleDeleteRoadmap = async (rm: RoadmapRecord) => {
    if (!user) return;
    setDeletingRoadmapId(rm.roadmapId);
    try {
      await deleteRoadmapRecord(user.uid, rm.roadmapId);
      const remainingRoadmaps = roadmaps.filter((r) => r.roadmapId !== rm.roadmapId);
      const remainingProgress = progressRecords.filter((p) => p.roadmapId !== rm.roadmapId);

      const summary = computeAggregatedProgressSummary(
        remainingRoadmaps,
        remainingProgress,
        userProjects
      );
      await syncUserProgressSummary(user.uid, summary);

      if (viewingRoadmapId === rm.roadmapId) {
        const nextForSameCareer = remainingRoadmaps.find((r) => r.careerId === activeCareerId);
        setViewingRoadmapId(nextForSameCareer ? nextForSameCareer.roadmapId : null);
      }
      setConfirmDeleteId(null);
      await invalidateWorkspace();
      toast.success(`Deleted "${rm.careerTitle} (v${rm.version})" roadmap.`);
    } catch (err) {
      toast.error(formatFirestoreErrorMessage(err));
    } finally {
      setDeletingRoadmapId(null);
    }
  };

  const progressByTask = useMemo(() => {
    const map = new Map<
      string,
      { status: RoadmapTask['status']; learningHours: number; notes: string }
    >();
    if (!displayedRoadmap) return map;
    for (const pr of progressRecords) {
      if (pr.roadmapId === displayedRoadmap.roadmapId) {
        map.set(pr.taskId, {
          status: pr.completionStatus,
          learningHours: pr.learningHours,
          notes: pr.notes || '',
        });
      }
    }
    return map;
  }, [progressRecords, displayedRoadmap]);

  const userProjectMap = useMemo(() => {
    const map = new Map<string, UserProjectRecord>();
    for (const up of userProjects) {
      map.set(up.projectId, up);
    }
    return map;
  }, [userProjects]);

  const generateOrAdaptRoadmap = async (adaptationReason?: string) => {
    if (!user) return;
    if (!liveCareer) {
      const msg =
        'Cannot generate a roadmap without verified ESCO / O*NET career data. Please select a supported career role or retry the API lookup.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    try {
      const gap = computeDynamicSkillGap(
        studentProfile,
        liveCareer,
        assessments,
        userProjects,
        (localCatalogMatch?.learningResources || []).map((r) => ({
          title: r.title,
          url: r.url,
          provider: r.provider,
        }))
      );

      const missingSkills = gap.items
        .filter((i) => i.gapStatus === 'Not Yet Learned')
        .map(
          (i) =>
            `${i.skillName} (${i.importance}, Current: None, Required: ${i.requiredProficiency})`
        );

      const partialSkills = gap.items
        .filter((i) => i.gapStatus === 'Needs Improvement')
        .map(
          (i) =>
            `${i.skillName} (${i.importance}, Current: ${i.currentProficiency}, Required: ${i.requiredProficiency})`
        );

      const existingSkills = gap.items
        .filter((i) => i.gapStatus === 'Already Acquired')
        .map((i) => `${i.skillName} (${i.currentProficiency})`);

      const latestAsmt = assessments.find((a) => a.careerId === activeCareerId);
      const assessmentSummary = latestAsmt
        ? `Recent ${latestAsmt.careerTitle} score: ${latestAsmt.score}%. Weak areas: ${latestAsmt.weaknesses.join(', ') || 'None'}.`
        : undefined;

      const clampedHours = Math.max(2, Math.min(60, Number(weeklyHours) || 10));
      const clampedWeeks = Math.max(4, Math.min(52, Number(targetWeeks) || 12));

      // Pass all 7 required inputs to Gemini via /api/ai/roadmap
      const generated = await requestPersonalizedRoadmap({
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        careerUri: liveCareer.uri,
        careerData: liveCareer,
        profile: {
          education: studentProfile?.education || 'Undergraduate',
          degree: studentProfile?.degree || '',
          branch: studentProfile?.branch || '',
          experience: studentProfile?.experience || 'Entry-level / Student',
          technicalSkills: studentProfile?.technicalSkills || [],
          careerGoals: studentProfile?.careerGoals || {
            targetCareerId: activeCareerId,
            targetCareerTitle: activeCareerTitle,
            shortTermGoal: `Build job-ready competence in ${activeCareerTitle}`,
            longTermGoal: `Launch a career as a ${activeCareerTitle}`,
          },
          learningStyle: studentProfile?.learningPreferences?.learningStyle || 'Mixed',
          preferredResources: studentProfile?.learningPreferences?.preferredResources || [],
          targetTimeline: studentProfile?.targetTimeline || `${clampedWeeks} weeks`,
        },
        missingSkills,
        partialSkills,
        existingSkills,
        weeklyStudyHours: clampedHours,
        targetWeeks: clampedWeeks,
        adaptationReason,
        assessmentSummary,
      });

      const curatedResources = (localCatalogMatch?.learningResources || []).slice(0, 8).map((r) => ({
        title: r.title,
        url: r.url,
        provider: r.provider,
      }));

      // Save as an independent roadmap in Firestore (never overwrites other careers!)
      const saved = await createRoadmapRecord(user.uid, {
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        careerOfficialTitle: generated.careerOfficialTitle || liveCareer.officialTitle,
        careerSource: generated.careerSource || liveCareer.source.provider,
        careerUri: generated.careerUri || liveCareer.uri,
        careerDescription: generated.careerDescription || liveCareer.description,
        targetCareer: activeCareerTitle,
        roadmapTitle: `${activeCareerTitle} — ${generated.durationWeeks}-Week Learning Roadmap`,
        totalWeeks: generated.durationWeeks,
        durationWeeks: generated.durationWeeks,
        weeklyStudyHours: clampedHours,
        overview: generated.overview,
        aiReasoning: generated.aiReasoning,
        resources: curatedResources,
        projects: [
          generated.finalProject.title,
          ...generated.tasks.filter((t) => t.taskType === 'project').map((t) => t.title),
        ].slice(0, 6),
        milestones: generated.milestones,
        tasks: generated.tasks,
        finalProject: generated.finalProject,
      });

      await invalidateWorkspace();
      setViewingRoadmapId(saved.roadmapId);
      const nextParams = new URLSearchParams();
      nextParams.set('career', saved.careerId);
      nextParams.set('title', saved.careerTitle);
      nextParams.set('roadmapId', saved.roadmapId);
      setSearchParams(nextParams, { replace: true });

      toast.success(
        adaptationReason
          ? `${activeCareerTitle} roadmap updated to v${saved.version} and saved in Firestore.`
          : `Personalized ${activeCareerTitle} roadmap v${saved.version} created and saved in Firestore.`
      );
    } catch (err) {
      const msg = formatFirestoreErrorMessage(err);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleTaskUpdate = async (
    task: RoadmapTask,
    nextStatus: RoadmapTask['status'],
    customHours?: number,
    customNotes?: string
  ) => {
    if (!user || !displayedRoadmap) return;
    setSavingTaskId(task.taskId);
    try {
      const existingProgress = progressByTask.get(task.taskId);
      const hoursVal =
        customHours !== undefined
          ? customHours
          : taskHoursDraft[task.taskId] !== undefined
            ? Number(taskHoursDraft[task.taskId]) || 0
            : nextStatus === 'completed'
              ? existingProgress?.learningHours || task.estimatedHours
              : existingProgress?.learningHours || 0;

      const notesVal =
        customNotes !== undefined
          ? customNotes
          : taskNotesDraft[task.taskId] ?? existingProgress?.notes ?? task.notes ?? '';

      await upsertProgressRecord({
        userId: user.uid,
        roadmapId: displayedRoadmap.roadmapId,
        taskId: task.taskId,
        completionStatus: nextStatus,
        learningHours: hoursVal,
        notes: notesVal,
      });

      const updatedTasks = displayedRoadmap.tasks.map((t) =>
        t.taskId === task.taskId ? { ...t, status: nextStatus, notes: notesVal } : t
      );

      const updatedMilestones = displayedRoadmap.milestones.map((m) => {
        const stageTasks = updatedTasks.filter((t) => t.stageIndex === m.stageIndex);
        const allDone = stageTasks.length > 0 && stageTasks.every((t) => t.status === 'completed');
        return { ...m, completed: allDone };
      });

      await updateRoadmapRecord(displayedRoadmap.roadmapId, {
        tasks: updatedTasks,
        milestones: updatedMilestones,
      });

      // Recompute aggregated summary across ALL user roadmaps so updating one roadmap
      // never erases or overwrites progress on any other career's roadmap!
      const updatedRoadmaps = roadmaps.map((rm) =>
        rm.roadmapId === displayedRoadmap.roadmapId
          ? { ...rm, tasks: updatedTasks, milestones: updatedMilestones }
          : rm
      );
      const updatedProgressRecords = [
        ...progressRecords.filter(
          (pr) => !(pr.roadmapId === displayedRoadmap.roadmapId && pr.taskId === task.taskId)
        ),
        {
          recordId: `${user.uid}_${displayedRoadmap.roadmapId}_${task.taskId}`,
          userId: user.uid,
          roadmapId: displayedRoadmap.roadmapId,
          taskId: task.taskId,
          completionStatus: nextStatus,
          learningHours: hoursVal,
          notes: notesVal,
        },
      ];

      const summary = computeAggregatedProgressSummary(
        updatedRoadmaps,
        updatedProgressRecords,
        userProjects
      );
      await syncUserProgressSummary(user.uid, summary);

      await invalidateWorkspace();
      toast.success(
        `Task marked as ${nextStatus.replace('_', ' ')} on ${displayedRoadmap.careerTitle}.`
      );
    } catch (err) {
      toast.error(formatFirestoreErrorMessage(err));
    } finally {
      setSavingTaskId(null);
    }
  };

  const handleGenerateAiProjects = async () => {
    if (!user || !liveCareer) return;
    setGeneratingProjects(true);
    try {
      const gap = computeDynamicSkillGap(studentProfile, liveCareer, assessments, userProjects);
      const res = await requestProjectRecommendations({
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        existingSkills: gap.items
          .filter((i) => i.gapStatus === 'Already Acquired')
          .map((i) => i.skillName),
        missingSkills: gap.items
          .filter((i) => i.gapStatus !== 'Already Acquired')
          .map((i) => i.skillName),
        completedTaskTitles: (displayedRoadmap?.tasks || [])
          .filter((t) => (progressByTask.get(t.taskId)?.status || t.status) === 'completed')
          .map((t) => t.title),
      });
      setAiProjects(res);
      toast.success(`Tailored project briefs generated for ${activeCareerTitle}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not generate AI project suggestions.');
    } finally {
      setGeneratingProjects(false);
    }
  };

  const handleSaveProjectTracking = async (proj: {
    projectId: string;
    title: string;
    difficulty: ProficiencyLevel;
  }) => {
    if (!user) return;
    if (projGithubDraft.trim() && !isSafeHttpUrl(projGithubDraft)) {
      toast.error('Please enter a valid https:// repository URL.');
      return;
    }
    setSavingProj(true);
    try {
      const projCareerId = displayedRoadmap?.careerId || activeCareerId;
      await upsertUserProject({
        userId: user.uid,
        projectId: proj.projectId,
        careerId: projCareerId,
        title: proj.title,
        difficulty: proj.difficulty,
        status: projStatusDraft,
        githubUrl: projGithubDraft.trim(),
        notes: projNotesDraft.trim(),
      });

      const nextUserProjects: UserProjectRecord[] = [
        ...userProjects.filter((p) => p.projectId !== proj.projectId),
        {
          userProjectId: `${user.uid}_${proj.projectId}`,
          userId: user.uid,
          projectId: proj.projectId,
          careerId: projCareerId,
          title: proj.title,
          difficulty: proj.difficulty,
          status: projStatusDraft,
          githubUrl: projGithubDraft.trim(),
          notes: projNotesDraft.trim(),
        },
      ];

      const summary = computeAggregatedProgressSummary(roadmaps, progressRecords, nextUserProjects);
      await syncUserProgressSummary(user.uid, summary);

      await invalidateWorkspace();
      setEditingProjId(null);
      toast.success('Project progress saved to Firestore.');
    } catch (err) {
      toast.error(formatFirestoreErrorMessage(err));
    } finally {
      setSavingProj(false);
    }
  };

  const completionMetrics = useMemo(() => {
    if (!displayedRoadmap || displayedRoadmap.tasks.length === 0) {
      return { completed: 0, pending: 0, total: 0, percent: 0, loggedHours: 0, milestonesDone: 0 };
    }
    let completed = 0;
    let loggedHours = 0;
    for (const t of displayedRoadmap.tasks) {
      const pr = progressByTask.get(t.taskId);
      const effStatus = pr?.status || t.status;
      if (effStatus === 'completed') completed++;
      loggedHours += pr?.learningHours || 0;
    }
    const milestonesDone = displayedRoadmap.milestones.filter((m) => {
      const stageTasks = displayedRoadmap.tasks.filter((t) => t.stageIndex === m.stageIndex);
      return (
        stageTasks.length > 0 &&
        stageTasks.every((t) => (progressByTask.get(t.taskId)?.status || t.status) === 'completed')
      );
    }).length;

    return {
      completed,
      pending: displayedRoadmap.tasks.length - completed,
      total: displayedRoadmap.tasks.length,
      percent: Math.round((completed / displayedRoadmap.tasks.length) * 100),
      loggedHours: Number(loggedHours.toFixed(1)),
      milestonesDone,
    };
  }, [displayedRoadmap, progressByTask]);

  const roadmapProjects = useMemo(() => {
    const aiList = (aiProjects?.projects || []).map((p) => ({
      ...p,
      origin: 'AI-Tailored to Your Skill Gaps',
    }));
    const catalogRole = careers.find(
      (c) => c.careerId === (displayedRoadmap?.careerId || activeCareerId)
    );
    const curated = (catalogRole?.projectRecommendations || []).map((p) => ({
      ...p,
      origin: 'Verified Career Blueprint',
    }));
    return [...aiList, ...curated];
  }, [aiProjects, careers, displayedRoadmap?.careerId, activeCareerId]);

  const isPresetSelected = SUPPORTED_CAREER_OPTIONS.some((o) => o.careerId === selectedCareerId);

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold text-primary-text">
              Primary Feature 02 · Multi-Career Adaptive Stages, Tasks & Capstone Projects
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Personalized AI Learning Roadmaps
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Generate independent, role-specific roadmaps grounded in live ESCO / O*NET career
              competencies. Switch between saved roadmaps for different careers and track progress
              independently in Cloud Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/skill-gap?career=${encodeURIComponent(activeCareerId)}&title=${encodeURIComponent(
                activeCareerTitle
              )}`}
            >
              <Button variant="secondary" size="sm">
                Skill-Gap Analysis
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="secondary" size="sm">
                Progress Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Multi-Roadmap Manager: View, Switch, and Delete Saved Career Roadmaps */}
        {roadmaps.length > 0 && (
          <Surface className="p-5 space-y-3 bg-surface-subtle/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary-text" />
                <h2 className="font-display text-sm font-bold text-ink">
                  My Saved Career Roadmaps ({roadmaps.length})
                </h2>
              </div>
              <p className="text-xs text-ink-muted">
                Each career roadmap is stored separately with independent progress tracking.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {roadmaps.map((rm) => {
                const stats = computeRoadmapCompletionPct(rm, progressRecords);
                const isSelected = displayedRoadmap?.roadmapId === rm.roadmapId;
                const isConfirming = confirmDeleteId === rm.roadmapId;
                const isDeleting = deletingRoadmapId === rm.roadmapId;

                return (
                  <div
                    key={rm.roadmapId}
                    className={`rounded-xl border p-3.5 transition-colors space-y-2.5 ${
                      isSelected
                        ? 'border-primary bg-primary text-primary-fg'
                        : 'border-line bg-surface text-ink hover:border-primary'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSwitchSavedRoadmap(rm)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-sm font-bold truncate">{rm.careerTitle}</p>
                        <p
                          className={`text-[11px] mt-0.5 tabular-nums ${
                            isSelected ? 'text-slate-300' : 'text-ink-muted'
                          }`}
                        >
                          v{rm.version} · {rm.durationWeeks} wks · {rm.weeklyStudyHours}h/wk
                          {rm.careerSource ? ` · ${rm.careerSource.split(' ')[0]}` : ''}
                        </p>
                      </button>
                      <span
                        className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                          isSelected ? 'text-indigo-300' : 'text-primary-text'
                        }`}
                      >
                        {stats.percent}%
                      </span>
                    </div>

                    <ProgressBar
                      value={stats.percent}
                      className={isSelected ? 'bg-white/15' : undefined}
                      barClassName={isSelected ? 'bg-primary' : undefined}
                    />

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <span
                        className={`tabular-nums ${
                          isSelected ? 'text-slate-300' : 'text-ink-muted'
                        }`}
                      >
                        {stats.completed}/{stats.total} tasks done
                      </span>
                      {!isConfirming ? (
                        <div className="flex items-center gap-2">
                          {!isSelected && (
                            <button
                              type="button"
                              onClick={() => handleSwitchSavedRoadmap(rm)}
                              className="font-semibold text-primary-text hover:underline"
                            >
                              Open
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rm.roadmapId)}
                            className={`inline-flex items-center gap-1 hover:text-red-500 ${
                              isSelected ? 'text-slate-400' : 'text-ink-muted'
                            }`}
                            aria-label={`Delete ${rm.careerTitle} roadmap`}
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteRoadmap(rm)}
                            className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className={`px-1.5 py-0.5 text-[11px] font-medium ${
                              isSelected ? 'text-slate-300' : 'text-ink-muted'
                            }`}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Surface>
        )}

        {/* Generator & Adaptive Recalculation Bar */}
        <Surface className="p-5 space-y-4">
          <div className="grid gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-4">
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Select Career Role (20+ Roles)
              </label>
              <Select
                aria-label="Select career role for roadmap"
                value={isPresetSelected ? selectedCareerId : '__custom__'}
                onChange={(e) => {
                  const chosen = SUPPORTED_CAREER_OPTIONS.find((o) => o.careerId === e.target.value);
                  if (chosen) {
                    handleSelectRole(chosen.careerId, chosen.title, undefined);
                  }
                }}
              >
                {!isPresetSelected && (
                  <option value="__custom__">Custom Search: {selectedCareerTitle}</option>
                )}
                {SUPPORTED_CAREER_OPTIONS.map((opt) => (
                  <option key={opt.careerId} value={opt.careerId}>
                    {opt.title} ({opt.category})
                  </option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Hours / Week
              </label>
              <Input
                type="number"
                min={2}
                max={60}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Timeline (Weeks)
              </label>
              <Input
                type="number"
                min={4}
                max={52}
                value={targetWeeks}
                onChange={(e) => setTargetWeeks(Number(e.target.value))}
              />
            </div>

            <div className="md:col-span-4 flex flex-wrap gap-2">
              <Button
                variant="accent"
                className="flex-1"
                disabled={generating || loadingCareerApi || !liveCareer}
                onClick={() => generateOrAdaptRoadmap()}
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating Plan...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate {activeCareerTitle} Roadmap
                  </>
                )}
              </Button>
              {displayedRoadmap && displayedRoadmap.careerId === activeCareerId && (
                <Button
                  variant="secondary"
                  disabled={generating || loadingCareerApi || !liveCareer}
                  onClick={() =>
                    generateOrAdaptRoadmap(
                      `Student updated skills or study pace to ${weeklyHours}h/week over ${targetWeeks} weeks after completing ${completionMetrics.completed}/${completionMetrics.total} tasks on ${activeCareerTitle}.`
                    )
                  }
                >
                  <RefreshCw className="h-4 w-4" />
                  Update Plan
                </Button>
              )}
            </div>
          </div>

          <form
            onSubmit={handleCustomRoleSearch}
            className="flex flex-wrap gap-2 items-center border-t border-line pt-3"
          >
            <span className="text-xs font-semibold text-ink-muted">Custom career search:</span>
            <div className="flex-1 min-w-[220px]">
              <Input
                placeholder="Search any other career in ESCO / O*NET (e.g., Network Engineer, Business Analyst)"
                value={customQueryInput}
                onChange={(e) => setCustomQueryInput(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" size="sm" disabled={!customQueryInput.trim()}>
              <Search className="h-3.5 w-3.5" />
              Lookup Role
            </Button>
          </form>

          {errorMsg && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-bg p-3.5 text-sm text-danger">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold text-xs">Roadmap Generation Failed</p>
                  <p className="text-xs mt-0.5">{errorMsg}</p>
                </div>
              </div>
              {liveCareer && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={generating}
                  onClick={() => generateOrAdaptRoadmap()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Generation
                </Button>
              )}
            </div>
          )}
        </Surface>

        {/* Live ESCO / O*NET Career Data Banner */}
        <CareerApiBanner
          loading={loadingCareerApi || fetchingCareerApi}
          result={careerApiResult}
          onRetry={() => refetchCareerApi()}
          onSelectSuggestion={(careerId, title) => handleSelectRole(careerId, title, undefined)}
          onSelectCandidateUri={(uri) => handleSelectRole(activeCareerId, selectedCareerTitle, uri)}
        />

        {/* Task Filter Bar */}
        {displayedRoadmap && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Viewing saved roadmap:{' '}
              <strong className="text-ink">
                {displayedRoadmap.careerTitle} (v{displayedRoadmap.version})
              </strong>
              {displayedRoadmap.careerSource && (
                <span>
                  {' '}
                  · Grounded in {displayedRoadmap.careerSource}
                  {displayedRoadmap.careerOfficialTitle
                    ? ` (${displayedRoadmap.careerOfficialTitle})`
                    : ''}
                </span>
              )}
            </p>

            <div className="flex items-center gap-1 rounded-lg bg-surface border border-line p-1">
              {(
                [
                  { id: 'all', label: `All (${completionMetrics.total})` },
                  { id: 'pending', label: `Pending (${completionMetrics.pending})` },
                  { id: 'completed', label: `Completed (${completionMetrics.completed})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTaskFilter(tab.id)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                    taskFilter === tab.id
                      ? 'bg-primary text-primary-fg'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Roadmap Display */}
        {!displayedRoadmap ? (
          <EmptyState
            icon={<MapIcon className="h-9 w-9" />}
            title={`No saved learning roadmap yet for ${activeCareerTitle}`}
            description={
              liveCareer
                ? `Your previously saved roadmaps for other careers are preserved above. Generate a brand-new, role-specific ${activeCareerTitle} roadmap grounded in live ${liveCareer.source.provider} skills and calibrated to ${weeklyHours} hrs/week.`
                : 'Select a matched career role from ESCO / O*NET above so Gemini can generate an authentic, role-specific learning roadmap.'
            }
            action={
              <Button
                variant="accent"
                size="lg"
                disabled={generating || loadingCareerApi || !liveCareer}
                onClick={() => generateOrAdaptRoadmap()}
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating {activeCareerTitle} Roadmap...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate My {activeCareerTitle} Roadmap
                  </>
                )}
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Roadmap Overview Hero */}
            <Surface className="p-6 bg-sidebar text-sidebar-ink border-sidebar-line">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-8 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-300">
                    <span>
                      Version {displayedRoadmap.version} · {displayedRoadmap.durationWeeks} Weeks ·{' '}
                      {displayedRoadmap.weeklyStudyHours} hrs/week · Created{' '}
                      {getTimestampMs(displayedRoadmap.generatedAt)
                        ? new Date(getTimestampMs(displayedRoadmap.generatedAt)).toLocaleDateString()
                        : 'Recently'}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    {displayedRoadmap.careerTitle}
                  </h2>
                  {displayedRoadmap.careerSource && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                      <Globe className="h-3.5 w-3.5" />
                      Competency Source: {displayedRoadmap.careerSource}
                      {displayedRoadmap.careerOfficialTitle
                        ? ` · ${displayedRoadmap.careerOfficialTitle}`
                        : ''}
                    </p>
                  )}
                  <p className="text-sm leading-relaxed text-slate-300">
                    {displayedRoadmap.overview}
                  </p>
                  {displayedRoadmap.aiReasoning && (
                    <p className="text-xs text-slate-400">
                      <span className="font-semibold text-slate-200">Why this sequence:</span>{' '}
                      {displayedRoadmap.aiReasoning}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-4 rounded-xl bg-white/8 p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-300">Roadmap Completion</span>
                    <span className="font-mono text-2xl font-extrabold text-indigo-300 tabular-nums">
                      {completionMetrics.percent}%
                    </span>
                  </div>
                  <ProgressBar
                    value={completionMetrics.percent}
                    className="bg-white/15"
                    barClassName="bg-primary"
                  />
                  <div className="flex items-center justify-between text-xs text-slate-300 tabular-nums">
                    <span>
                      {completionMetrics.completed}/{completionMetrics.total} tasks ·{' '}
                      {completionMetrics.milestonesDone}/{displayedRoadmap.milestones.length}{' '}
                      milestones
                    </span>
                    <span>{completionMetrics.loggedHours}h</span>
                  </div>
                </div>
              </div>
            </Surface>

            {/* Stages & Tasks */}
            <div className="space-y-5">
              {displayedRoadmap.milestones.map((milestone) => {
                const allStageTasks = displayedRoadmap.tasks.filter(
                  (t) => t.stageIndex === milestone.stageIndex
                );
                const visibleStageTasks = allStageTasks.filter((t) => {
                  const status = progressByTask.get(t.taskId)?.status || t.status;
                  if (taskFilter === 'pending') return status !== 'completed';
                  if (taskFilter === 'completed') return status === 'completed';
                  return true;
                });
                const stageCompleted = allStageTasks.filter(
                  (t) => (progressByTask.get(t.taskId)?.status || t.status) === 'completed'
                ).length;
                const stagePct =
                  allStageTasks.length > 0
                    ? Math.round((stageCompleted / allStageTasks.length) * 100)
                    : 0;

                return (
                  <Surface key={milestone.milestoneId} className="overflow-hidden">
                    <div className="border-b border-line bg-surface-subtle/50 px-6 py-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1 max-w-3xl">
                          <p className="text-xs font-semibold text-primary-text">
                            Stage {milestone.stageIndex}
                            {milestone.level ? ` · ${milestone.level}` : ''} · {milestone.weekRange}
                          </p>
                          <h3 className="font-display text-lg font-bold text-ink">
                            {milestone.title}
                          </h3>
                          <p className="text-xs text-ink-muted">
                            Deliverable:{' '}
                            <span className="font-medium text-ink">
                              {milestone.deliverable}
                            </span>
                          </p>
                          {milestone.objectives.length > 0 && (
                            <p className="text-xs text-ink-muted">
                              <span className="font-semibold text-ink">Objectives:</span>{' '}
                              {milestone.objectives.join(' · ')}
                            </p>
                          )}
                          {milestone.tools && milestone.tools.length > 0 && (
                            <p className="text-xs text-ink-muted">
                              <span className="font-semibold text-ink">Tools & Stack:</span>{' '}
                              {milestone.tools.join(', ')}
                            </p>
                          )}
                          {milestone.completionCriteria &&
                            milestone.completionCriteria.length > 0 && (
                              <p className="text-xs text-ink-muted">
                                <span className="font-semibold text-ink">
                                  Completion Criteria:
                                </span>{' '}
                                {milestone.completionCriteria.join(' · ')}
                              </p>
                            )}
                        </div>
                        <div className="text-right min-w-[140px]">
                          <p className="font-mono text-sm font-bold text-ink tabular-nums">
                            {stageCompleted}/{allStageTasks.length} Done ({stagePct}%)
                          </p>
                          <ProgressBar value={stagePct} className="mt-1.5" />
                        </div>
                      </div>
                    </div>

                    {visibleStageTasks.length === 0 ? (
                      <div className="px-6 py-4 text-xs text-ink-muted">
                        No tasks match the “{taskFilter}” filter in this stage.
                      </div>
                    ) : (
                      <div className="divide-y divide-line">
                        {visibleStageTasks.map((task) => {
                          const pr = progressByTask.get(task.taskId);
                          const effStatus = pr?.status || task.status;
                          const isExpanded = expandedTaskId === task.taskId;
                          const isSaving = savingTaskId === task.taskId;

                          return (
                            <div key={task.taskId} className="px-6 py-4 space-y-3">
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      handleTaskUpdate(
                                        task,
                                        effStatus === 'completed' ? 'not_started' : 'completed'
                                      )
                                    }
                                    className="mt-0.5 shrink-0 text-ink-muted hover:text-ink"
                                    aria-label={`Toggle completion for ${task.title}`}
                                  >
                                    {effStatus === 'completed' ? (
                                      <CheckCircle2 className="h-5 w-5 text-success" />
                                    ) : effStatus === 'in_progress' ? (
                                      <PlayCircle className="h-5 w-5 text-primary-text" />
                                    ) : (
                                      <Circle className="h-5 w-5" />
                                    )}
                                  </button>

                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-sm font-semibold ${
                                        effStatus === 'completed'
                                          ? 'text-ink-muted line-through'
                                          : 'text-ink'
                                      }`}
                                    >
                                      {task.title}
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                                      {task.description}
                                    </p>
                                    <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                                      {task.weekLabel}
                                      {task.dueDateLabel ? ` · Target: ${task.dueDateLabel}` : ''} ·{' '}
                                      Skill: {task.skill}
                                      {task.tools && task.tools.length > 0
                                        ? ` · Tools: ${task.tools.join(', ')}`
                                        : ''}{' '}
                                      · <span className="capitalize">{task.taskType}</span> · Est.{' '}
                                      {task.estimatedHours}h
                                      {pr?.learningHours ? ` · Logged: ${pr.learningHours}h` : ''}
                                    </p>

                                    {task.practicalExercise && (
                                      <p className="mt-1.5 text-xs text-ink">
                                        <span className="font-semibold text-primary-text">
                                          Practical Exercise:
                                        </span>{' '}
                                        {task.practicalExercise}
                                      </p>
                                    )}

                                    {pr?.notes && !isExpanded && (
                                      <p className="mt-1.5 text-xs italic text-ink">
                                        Note: {pr.notes}
                                      </p>
                                    )}

                                    {task.resources.length > 0 && (
                                      <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                        {task.resources
                                          .filter((r) => isSafeHttpUrl(r.url))
                                          .map((r) => (
                                            <a
                                              key={r.url}
                                              href={r.url}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-1 font-medium text-ink hover:text-primary-text underline decoration-line underline-offset-4"
                                            >
                                              {r.title}
                                              <ExternalLink className="h-3 w-3" />
                                            </a>
                                          ))}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <Select
                                    aria-label={`Status for ${task.title}`}
                                    value={effStatus}
                                    disabled={isSaving}
                                    onChange={(e) =>
                                      handleTaskUpdate(
                                        task,
                                        e.target.value as RoadmapTask['status']
                                      )
                                    }
                                    className="h-8 w-32 text-xs"
                                  >
                                    <option value="not_started">Not Started</option>
                                    <option value="in_progress">In Progress</option>
                                    <option value="completed">Completed</option>
                                  </Select>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      if (!isExpanded) {
                                        setTaskHoursDraft((prev) => ({
                                          ...prev,
                                          [task.taskId]: String(
                                            pr?.learningHours ?? task.estimatedHours
                                          ),
                                        }));
                                        setTaskNotesDraft((prev) => ({
                                          ...prev,
                                          [task.taskId]: pr?.notes ?? task.notes ?? '',
                                        }));
                                      }
                                      setExpandedTaskId(isExpanded ? null : task.taskId);
                                    }}
                                  >
                                    <Clock className="h-3.5 w-3.5" />
                                    Notes & Hours
                                  </Button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="ml-8 rounded-lg border border-line bg-surface-subtle/50 p-4 space-y-3">
                                  <div className="grid gap-3 sm:grid-cols-3">
                                    <div>
                                      <label className="mb-1 block text-xs font-semibold text-ink">
                                        Actual Hours Studied
                                      </label>
                                      <Input
                                        type="number"
                                        min={0}
                                        max={500}
                                        step={0.5}
                                        value={taskHoursDraft[task.taskId] ?? ''}
                                        onChange={(e) =>
                                          setTaskHoursDraft((prev) => ({
                                            ...prev,
                                            [task.taskId]: e.target.value,
                                          }))
                                        }
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="mb-1 block text-xs font-semibold text-ink">
                                        Personal Learning Notes
                                      </label>
                                      <Textarea
                                        rows={2}
                                        className="min-h-[64px]"
                                        placeholder="Summarize key concepts, code snippets, or links..."
                                        value={taskNotesDraft[task.taskId] ?? ''}
                                        onChange={(e) =>
                                          setTaskNotesDraft((prev) => ({
                                            ...prev,
                                            [task.taskId]: e.target.value,
                                          }))
                                        }
                                      />
                                    </div>
                                  </div>
                                  <div className="flex justify-end gap-2">
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => setExpandedTaskId(null)}
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      disabled={isSaving}
                                      onClick={async () => {
                                        await handleTaskUpdate(
                                          task,
                                          effStatus,
                                          Number(taskHoursDraft[task.taskId]) || 0,
                                          taskNotesDraft[task.taskId] || ''
                                        );
                                        setExpandedTaskId(null);
                                      }}
                                    >
                                      <Save className="h-3.5 w-3.5" />
                                      Save Task Log
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Surface>
                );
              })}
            </div>

            {/* Dedicated Final Career-Readiness Capstone Project */}
            {displayedRoadmap.finalProject && (
              <Surface className="p-6 border-primary-border bg-primary-subtle/50 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-text">
                      <Award className="h-4 w-4" />
                      Final Career-Readiness Capstone Project · ~
                      {displayedRoadmap.finalProject.estimatedHours}h
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-ink">
                      {displayedRoadmap.finalProject.title}
                    </h3>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-ink">
                  {displayedRoadmap.finalProject.description}
                </p>
                {displayedRoadmap.finalProject.technologies.length > 0 && (
                  <p className="text-xs text-ink-muted">
                    <span className="font-semibold text-ink">Technologies & Tools:</span>{' '}
                    {displayedRoadmap.finalProject.technologies.join(' · ')}
                  </p>
                )}
                <div className="grid gap-4 md:grid-cols-2 pt-2 border-t border-primary-border text-xs">
                  <div>
                    <p className="font-semibold text-ink mb-1.5">Key Deliverables</p>
                    <ul className="space-y-1 text-ink-muted">
                      {displayedRoadmap.finalProject.deliverables.map((d, idx) => (
                        <li key={idx}>• {d}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-ink mb-1.5">
                      Career-Readiness Evaluation Criteria
                    </p>
                    <ul className="space-y-1 text-ink-muted">
                      {displayedRoadmap.finalProject.evaluationCriteria.map((c, idx) => (
                        <li key={idx}>• {c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Surface>
            )}
          </div>
        )}

        {/* Integrated Practical Projects Section Inside Roadmap */}
        <Surface className="p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
            <div>
              <p className="text-xs font-semibold text-primary-text">
                Hands-On Roadmap Practice Projects
              </p>
              <h2 className="mt-0.5 font-display text-lg font-bold text-ink">
                Recommended Practical Projects for {displayedRoadmap?.careerTitle || activeCareerTitle}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Build these projects alongside your roadmap stages and track GitHub repositories
                here. Completed projects update your Progress Dashboard automatically.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={generatingProjects || !liveCareer}
              onClick={handleGenerateAiProjects}
            >
              {generatingProjects ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Designing Briefs...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Suggest AI Gap Projects
                </>
              )}
            </Button>
          </div>

          {roadmapProjects.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Click “Suggest AI Gap Projects” above to generate tailored portfolio project briefs
              for {displayedRoadmap?.careerTitle || activeCareerTitle} based on your live ESCO /
              O*NET skill gaps.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {roadmapProjects.map((proj) => {
                const tracked = userProjectMap.get(proj.projectId);
                const isEditing = editingProjId === proj.projectId;
                const statusLabel =
                  tracked?.status === 'completed'
                    ? 'Completed'
                    : tracked?.status === 'in_progress'
                      ? 'In Progress'
                      : 'Not Started';

                return (
                  <div key={proj.projectId} className="py-5 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-ink-muted">
                          {proj.origin} · {proj.difficulty} · {proj.estimatedDuration}
                        </p>
                        <h3 className="mt-0.5 font-display text-base font-bold text-ink">
                          {proj.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-bold ${
                            tracked?.status === 'completed'
                              ? 'text-success'
                              : tracked?.status === 'in_progress'
                                ? 'text-primary-text'
                                : 'text-ink-muted'
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            if (isEditing) {
                              setEditingProjId(null);
                            } else {
                              setEditingProjId(proj.projectId);
                              setProjStatusDraft(tracked?.status || 'in_progress');
                              setProjGithubDraft(tracked?.githubUrl || '');
                              setProjNotesDraft(tracked?.notes || '');
                            }
                          }}
                        >
                          <FolderGit2 className="h-3.5 w-3.5" />
                          {tracked ? 'Update' : 'Track Project'}
                        </Button>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-ink-muted">{proj.description}</p>
                    <p className="text-xs text-ink-muted">
                      <span className="font-semibold text-ink">Skills practiced:</span>{' '}
                      {proj.requiredSkills.join(' · ')} ·{' '}
                      <span className="font-semibold text-ink">Stack:</span>{' '}
                      {proj.technologies.join(', ')}
                    </p>

                    {tracked?.githubUrl && isSafeHttpUrl(tracked.githubUrl) && !isEditing && (
                      <a
                        href={tracked.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink underline decoration-primary underline-offset-4 hover:text-primary-text"
                      >
                        View GitHub Repository <ExternalLink className="h-3 w-3" />
                      </a>
                    )}

                    {isEditing && (
                      <div className="rounded-xl border border-primary-border bg-primary-subtle/50 p-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-ink">
                              Status
                            </label>
                            <Select
                              value={projStatusDraft}
                              onChange={(e) =>
                                setProjStatusDraft(e.target.value as UserProjectRecord['status'])
                              }
                            >
                              <option value="not_started">Not Started</option>
                              <option value="in_progress">In Progress</option>
                              <option value="completed">Completed</option>
                            </Select>
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-ink">
                              GitHub / Live Demo URL (optional)
                            </label>
                            <Input
                              type="url"
                              placeholder="https://github.com/username/project"
                              value={projGithubDraft}
                              onChange={(e) => setProjGithubDraft(e.target.value)}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-ink">
                            Project Notes
                          </label>
                          <Textarea
                            rows={2}
                            placeholder="What you built, deployed URL, or lessons learned..."
                            value={projNotesDraft}
                            onChange={(e) => setProjNotesDraft(e.target.value)}
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingProjId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="accent"
                            size="sm"
                            disabled={savingProj}
                            onClick={() => handleSaveProjectTracking(proj)}
                          >
                            <Save className="h-3.5 w-3.5" />
                            Save Project
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </div>
    </AppShell>
  );
}

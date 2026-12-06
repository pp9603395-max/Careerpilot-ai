import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import {
  Button,
  Input,
  Select,
  Surface,
  Textarea,
} from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
} from '../../data/supportedCareers';
import {
  deleteUserProject,
  getLatestAiRecommendation,
  saveAiRecommendation,
  syncUserProgressSummary,
  upsertUserProject,
} from '../../firebase/firestore';
import { requestProjectRecommendations } from '../../services/ai/aiClient';
import {
  computeAggregatedProgressSummary,
  computeSkillGap,
} from '../../utils/careerAnalytics';
import type { ProjectRecommendationsResponse } from '../../schemas/aiSchemas';
import type { CareerProjectTemplate, ProficiencyLevel, UserProjectRecord } from '../../types/career';

function isValidGithubOrHttpUrl(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function ProjectsPage() {
  const { user, studentProfile } = useAuth();
  const {
    careers,
    targetCareer,
    roadmaps,
    progressRecords,
    activeRoadmap,
    assessments,
    userProjects,
    invalidateWorkspace,
  } = useStudentWorkspace();

  const [selectedCareerId, setSelectedCareerId] = useState(targetCareer.careerId);
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | ProficiencyLevel>('All');
  const [aiProjects, setAiProjects] = useState<ProjectRecommendationsResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Per-project tracking draft & inline removal confirmation
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<UserProjectRecord['status']>('in_progress');
  const [githubDraft, setGithubDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const selectedCareerOption = useMemo(
    () => findSupportedCareerByIdOrTitle(selectedCareerId),
    [selectedCareerId]
  );

  const selectedCareer = useMemo(
    () => careers.find((c) => c.careerId === selectedCareerId) || targetCareer,
    [careers, selectedCareerId, targetCareer]
  );

  const activeCareerTitle = selectedCareerOption?.title || selectedCareer.title;

  useEffect(() => {
    let active = true;
    async function loadCached() {
      if (!user) return;
      try {
        const cached = await getLatestAiRecommendation<ProjectRecommendationsResponse>(
          user.uid,
          'project_recommendations',
          selectedCareerId
        );
        if (active) setAiProjects(cached);
      } catch {
        if (active) setAiProjects(null);
      }
    }
    loadCached();
    return () => {
      active = false;
    };
  }, [user, selectedCareerId]);

  const userProjectMap = useMemo(() => {
    const map = new Map<string, UserProjectRecord>();
    for (const up of userProjects) {
      map.set(up.projectId, up);
    }
    return map;
  }, [userProjects]);

  const handleGenerateAiProjects = async () => {
    if (!user) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const gap = computeSkillGap(studentProfile, selectedCareer, assessments, userProjects);
      const existingSkills = gap.items
        .filter((i) => i.gapStatus === 'Already Acquired')
        .map((i) => i.skillName);
      const missingSkills = gap.items
        .filter((i) => i.gapStatus !== 'Already Acquired')
        .map((i) => i.skillName);
      const completedTaskTitles = (activeRoadmap?.tasks || [])
        .filter((t) => t.status === 'completed')
        .map((t) => t.title);

      const res = await requestProjectRecommendations({
        careerId: selectedCareerId,
        careerTitle: activeCareerTitle,
        existingSkills,
        missingSkills,
        completedTaskTitles,
      });

      setAiProjects(res);
      await saveAiRecommendation(
        user.uid,
        'project_recommendations',
        res as unknown as Record<string, unknown>,
        selectedCareerId
      );
      toast.success(`Personalized AI project briefs generated for ${activeCareerTitle}.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not generate AI project recommendations.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const openEditor = (project: {
    projectId: string;
    title: string;
    difficulty: ProficiencyLevel;
  }) => {
    const existing = userProjectMap.get(project.projectId);
    setEditingId(project.projectId);
    setStatusDraft(existing?.status || 'in_progress');
    setGithubDraft(existing?.githubUrl || '');
    setNotesDraft(existing?.notes || '');
  };

  const handleSaveTracking = async (project: {
    projectId: string;
    title: string;
    difficulty: ProficiencyLevel;
    careerId?: string;
  }) => {
    if (!user) return;
    if (!isValidGithubOrHttpUrl(githubDraft)) {
      toast.error('Please enter a valid https:// repository URL.');
      return;
    }

    setSavingProject(true);
    try {
      const projectCareerId = project.careerId || selectedCareerId;
      await upsertUserProject({
        userId: user.uid,
        projectId: project.projectId,
        careerId: projectCareerId,
        title: project.title,
        difficulty: project.difficulty,
        status: statusDraft,
        githubUrl: githubDraft.trim(),
        notes: notesDraft.trim(),
      });

      const nextUserProjects: UserProjectRecord[] = [
        ...userProjects.filter((p) => p.projectId !== project.projectId),
        {
          userProjectId: `${user.uid}_${project.projectId}`,
          userId: user.uid,
          projectId: project.projectId,
          careerId: projectCareerId,
          title: project.title,
          difficulty: project.difficulty,
          status: statusDraft,
          githubUrl: githubDraft.trim(),
          notes: notesDraft.trim(),
        },
      ];
      const summary = computeAggregatedProgressSummary(roadmaps, progressRecords, nextUserProjects);
      await syncUserProgressSummary(user.uid, summary);

      await invalidateWorkspace();
      setEditingId(null);
      toast.success('Project status saved to your portfolio tracker.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSavingProject(false);
    }
  };

  const handleRemoveTrackedProject = async (up: UserProjectRecord) => {
    if (!user) return;
    setRemovingId(up.userProjectId);
    try {
      await deleteUserProject(user.uid, up.projectId);
      const remainingProjects = userProjects.filter((p) => p.projectId !== up.projectId);
      const summary = computeAggregatedProgressSummary(roadmaps, progressRecords, remainingProjects);
      await syncUserProgressSummary(user.uid, summary);
      await invalidateWorkspace();
      setConfirmRemoveId(null);
      toast.success(`Removed "${up.title}" from tracked portfolio.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove tracked project.');
    } finally {
      setRemovingId(null);
    }
  };

  const curatedList: CareerProjectTemplate[] = useMemo(() => {
    const list = selectedCareer.projectRecommendations || [];
    if (difficultyFilter === 'All') return list;
    return list.filter((p) => p.difficulty === difficultyFilter);
  }, [selectedCareer, difficultyFilter]);

  const completedCount = userProjects.filter((p) => p.status === 'completed').length;
  const inProgressCount = userProjects.filter((p) => p.status === 'in_progress').length;

  const renderProjectCard = (
    proj: {
      projectId: string;
      title: string;
      description: string;
      difficulty: ProficiencyLevel;
      requiredSkills: string[];
      technologies: string[];
      estimatedDuration: string;
      learningObjectives: string[];
      mainFeatures: string[];
      implementationGuidance: string[];
      expectedOutcome: string;
      careerId?: string;
      problemSolved?: string;
      whyNeeded?: string;
      targetUsers?: string[];
      majorModules?: string[];
      githubPortfolioTips?: string[];
      projectClassification?: string;
    },
    originLabel: string
  ) => {
    const tracked = userProjectMap.get(proj.projectId);
    const isEditing = editingId === proj.projectId;
    const statusLabel =
      tracked?.status === 'completed'
        ? 'Completed'
        : tracked?.status === 'in_progress'
          ? 'In Progress'
          : 'Not Started';

    return (
      <Surface key={proj.projectId} className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="text-xs font-semibold text-ink-muted">
              {proj.projectClassification || originLabel} · {proj.difficulty} · {proj.estimatedDuration}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-ink">{proj.title}</h3>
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
            <Button variant="secondary" size="sm" onClick={() => openEditor(proj)}>
              {tracked ? 'Update Progress' : 'Track Project'}
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className="rounded-lg bg-surface-subtle/50 border border-line p-3.5">
            <p className="font-semibold text-ink">Problem Solved</p>
            <p className="mt-1 leading-relaxed text-ink-muted">
              {proj.problemSolved || proj.description}
            </p>
          </div>
          <div className="rounded-lg bg-surface-subtle/50 border border-line p-3.5">
            <p className="font-semibold text-ink">Why It Is Needed & Target Users</p>
            <p className="mt-1 leading-relaxed text-ink-muted">
              {proj.whyNeeded ||
                `Demonstrates applied ${activeCareerTitle} capabilities in a verifiable production-style deliverable.`}
            </p>
            {proj.targetUsers && proj.targetUsers.length > 0 && (
              <p className="mt-1.5 text-ink">
                <span className="font-semibold">Users:</span> {proj.targetUsers.join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="text-xs text-ink-muted space-y-1">
          <p>
            <span className="font-semibold text-ink">Target Skills:</span>{' '}
            {proj.requiredSkills.join(' · ')}
          </p>
          <p>
            <span className="font-semibold text-ink">Tech Stack:</span>{' '}
            {proj.technologies.join(' · ')}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3 rounded-lg bg-surface-subtle/50 border border-line p-4 text-xs">
          <div>
            <p className="font-semibold text-ink">Major Modules & Features</p>
            <ul className="mt-1.5 space-y-1 text-ink-muted">
              {(proj.majorModules && proj.majorModules.length > 0
                ? proj.majorModules
                : proj.mainFeatures
              ).map((feat, i) => (
                <li key={i}>• {feat}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">Step-by-Step Development Plan</p>
            <ol className="mt-1.5 space-y-1 text-ink-muted list-decimal list-inside">
              {proj.implementationGuidance.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
          <div>
            <p className="font-semibold text-ink">Learning Outcomes & GitHub Tips</p>
            <ul className="mt-1.5 space-y-1 text-ink-muted">
              {proj.learningObjectives.map((obj, i) => (
                <li key={`obj-${i}`}>• {obj}</li>
              ))}
              {proj.githubPortfolioTips?.slice(0, 1).map((tip, i) => (
                <li key={`tip-${i}`} className="text-ink">
                  • Portfolio tip: {tip}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="text-xs text-ink">
          <span className="font-semibold">Expected Final Output:</span> {proj.expectedOutcome}
        </p>

        {tracked?.githubUrl && isValidGithubOrHttpUrl(tracked.githubUrl) && !isEditing && (
          <div className="flex items-center gap-3 text-xs pt-1">
            <a
              href={tracked.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-ink underline decoration-primary underline-offset-4 hover:text-primary-text"
            >
              <FolderGit2 className="h-3.5 w-3.5" />
              View Linked GitHub Repository
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {isEditing && (
          <div className="rounded-xl border border-primary-border bg-primary-subtle/50 p-4 space-y-3">
            <p className="text-xs font-bold text-ink">Update Portfolio Tracker</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Status</label>
                <Select
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value as UserProjectRecord['status'])}
                >
                  <option value="not_started">Not Started</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  GitHub / Demo URL (optional)
                </label>
                <Input
                  type="url"
                  placeholder="https://github.com/username/project-repo"
                  value={githubDraft}
                  onChange={(e) => setGithubDraft(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink">
                Implementation Notes
              </label>
              <Textarea
                rows={2}
                placeholder="Architecture decisions, blockers solved, or deployment URL..."
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                Cancel
              </Button>
              <Button
                variant="accent"
                size="sm"
                disabled={savingProject}
                onClick={() => handleSaveTracking(proj)}
              >
                {savingProject ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save to Portfolio
              </Button>
            </div>
          </div>
        )}
      </Surface>
    );
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Hands-On Portfolio Execution
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Practical Projects Studio
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Build verifiable portfolio projects mapped to real job skills. Completed projects
              strengthen your Skill Gap evidence and count toward 15% of your Career Readiness Index.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right text-xs text-ink-muted tabular-nums">
              <p className="font-semibold text-ink">
                {completedCount} Completed · {inProgressCount} In Progress
              </p>
              <p>Tracked across your portfolio</p>
            </div>
            <Button variant="accent" disabled={generating} onClick={handleGenerateAiProjects}>
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Designing Briefs...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Tailored AI Projects
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="w-72">
            <Select
              aria-label="Filter projects by career"
              value={selectedCareerId}
              onChange={(e) => setSelectedCareerId(e.target.value)}
            >
              {SUPPORTED_CAREER_OPTIONS.map((opt) => (
                <option key={opt.careerId} value={opt.careerId}>
                  {opt.title} ({opt.category})
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setDifficultyFilter(lvl)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  difficultyFilter === lvl
                    ? 'bg-primary text-primary-fg'
                    : 'bg-surface border border-line text-ink-muted hover:text-ink'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="text-xs">{errorMsg}</p>
            </div>
            <Button variant="secondary" size="sm" disabled={generating} onClick={handleGenerateAiProjects}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        )}

        {/* AI Personalized Projects */}
        {aiProjects && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  AI-Tailored Projects for Your Skill Gaps
                </h2>
                <p className="text-xs text-ink-muted">{aiProjects.reasoning}</p>
              </div>
            </div>
            <div className="space-y-4">
              {aiProjects.projects
                .filter((p) => difficultyFilter === 'All' || p.difficulty === difficultyFilter)
                .map((p) => renderProjectCard({ ...p, careerId: selectedCareer.careerId }, 'AI Personalized'))}
            </div>
          </div>
        )}

        {/* Curated Knowledge Base Projects */}
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold text-ink">
            Curated {selectedCareer.title} Portfolio Blueprints ({curatedList.length})
          </h2>
          <div className="space-y-4">
            {curatedList.map((p) => renderProjectCard(p, 'Verified Career Blueprint'))}
          </div>
        </div>

        {/* My Tracked Projects Summary */}
        {userProjects.length > 0 && (
          <Surface className="p-6">
            <h2 className="font-display text-base font-bold text-ink">
              All Tracked Portfolio Projects ({userProjects.length})
            </h2>
            <div className="mt-4 divide-y divide-line">
              {userProjects.map((up) => {
                const isConfirming = confirmRemoveId === up.userProjectId;
                const isRemoving = removingId === up.userProjectId;
                return (
                  <div
                    key={up.userProjectId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-ink">{up.title}</p>
                      <p className="text-xs text-ink-muted">
                        {up.difficulty} · {up.notes || 'No notes added yet'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      {up.githubUrl && isValidGithubOrHttpUrl(up.githubUrl) && (
                        <a
                          href={up.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-ink hover:text-primary-text inline-flex items-center gap-1"
                        >
                          Repo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 font-semibold text-ink capitalize">
                        {up.status === 'completed' && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                        )}
                        {up.status.replace('_', ' ')}
                      </span>
                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(up.userProjectId)}
                          className="inline-flex items-center gap-1 text-ink-muted hover:text-red-600"
                          aria-label={`Remove ${up.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => handleRemoveTrackedProject(up)}
                            className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            {isRemoving ? 'Removing...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => setConfirmRemoveId(null)}
                            className="text-[11px] text-ink-muted hover:text-ink"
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
      </div>
    </AppShell>
  );
}

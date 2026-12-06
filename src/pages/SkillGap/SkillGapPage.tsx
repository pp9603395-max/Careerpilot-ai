import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
} from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { useDynamicCareer } from '../../hooks/useDynamicCareer';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
  slugifyCareerTitle,
} from '../../data/supportedCareers';
import { computeDynamicSkillGap } from '../../utils/careerAnalytics';
import {
  deleteSkillGapAnalysis,
  getSkillGapAnalysisForCareer,
  getTimestampMs,
  saveSkillGapAnalysisRecord,
  saveStudentProfile,
  updateTargetCareer,
} from '../../firebase/firestore';
import { requestSkillGapExplanation } from '../../services/ai/aiClient';
import type { SkillGapAiExplanation } from '../../schemas/aiSchemas';
import type { ProficiencyLevel, StudentProfile, StudentSkillEntry } from '../../types/career';

const LEVEL_SCORE: Record<ProficiencyLevel | 'None', number> = {
  None: 0,
  Beginner: 33,
  Intermediate: 67,
  Advanced: 100,
};

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapDisplayStatus(
  gapStatus: 'Already Acquired' | 'Needs Improvement' | 'Not Yet Learned'
): 'Acquired' | 'Partial' | 'Missing' {
  if (gapStatus === 'Already Acquired') return 'Acquired';
  if (gapStatus === 'Needs Improvement') return 'Partial';
  return 'Missing';
}

export default function SkillGapPage() {
  const { user, studentProfile, refreshUserData } = useAuth();
  const {
    careers,
    targetCareer,
    assessments,
    userProjects,
    skillGapAnalyses,
    isLoading: workspaceLoading,
    workspaceError,
    invalidateWorkspace,
  } = useStudentWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  // Derive initial selected career from URL params or active target career
  const paramCareerId = searchParams.get('career') || '';
  const paramTitle = searchParams.get('title') || '';
  const paramUri = searchParams.get('uri') || '';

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
  const [statusFilter, setStatusFilter] = useState<'All' | 'Acquired' | 'Partial' | 'Missing'>('All');

  // Inline Skill Self-Evaluation Editor
  const [showSkillEditor, setShowSkillEditor] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillLevel, setNewSkillLevel] = useState<ProficiencyLevel>('Beginner');
  const [savingSkills, setSavingSkills] = useState(false);
  const [settingTarget, setSettingTarget] = useState(false);

  // Persisted skillGapAnalyses state
  const [aiExplanation, setAiExplanation] = useState<SkillGapAiExplanation | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteAnalysisId, setConfirmDeleteAnalysisId] = useState<string | null>(null);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);

  useEffect(() => {
    const urlCareer = searchParams.get('career');
    const urlTitle = searchParams.get('title');
    const urlUri = searchParams.get('uri') || undefined;
    if (urlCareer || urlTitle) {
      const matchedOpt =
        (urlCareer ? findSupportedCareerByIdOrTitle(urlCareer) : undefined) ||
        (urlTitle ? findSupportedCareerByIdOrTitle(urlTitle) : undefined);
      const nextTitle = urlTitle || matchedOpt?.title || urlCareer?.replace(/-/g, ' ') || targetCareer.title;
      const nextId = matchedOpt?.careerId || urlCareer || slugifyCareerTitle(nextTitle);
      setSelectedCareerId(nextId);
      setSelectedCareerTitle(nextTitle);
      setSelectedUri(urlUri);
    }
  }, [searchParams, targetCareer.title]);

  // Live ESCO / O*NET Career Data API lookup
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

  const isTargetCareer = studentProfile?.careerGoals?.targetCareerId === activeCareerId;

  // Dynamic skill-gap computed strictly from live ESCO / O*NET API skills
  const gapSummary = useMemo(() => {
    if (!liveCareer) return null;
    const referenceResources = (localCatalogMatch?.learningResources || []).map((r) => ({
      title: r.title,
      url: r.url,
      provider: r.provider,
    }));
    return computeDynamicSkillGap(
      studentProfile,
      liveCareer,
      assessments,
      userProjects,
      referenceResources
    );
  }, [studentProfile, liveCareer, assessments, userProjects, localCatalogMatch]);

  // Load persisted skill-gap analysis from dedicated skillGapAnalyses collection
  useEffect(() => {
    let active = true;
    setErrorMsg(null);
    async function loadSavedAnalysis() {
      if (!user) return;
      try {
        const record = await getSkillGapAnalysisForCareer(user.uid, activeCareerId);
        if (!active) return;
        if (record) {
          setAiExplanation(
            (record.aiExplanation as unknown as SkillGapAiExplanation) || null
          );
          const ms = getTimestampMs(record.updatedAt);
          setLastSavedAt(
            ms
              ? new Date(ms).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : 'Saved'
          );
        } else {
          setAiExplanation(null);
          setLastSavedAt(null);
        }
      } catch {
        if (active) {
          setAiExplanation(null);
          setLastSavedAt(null);
        }
      }
    }
    loadSavedAnalysis();
    return () => {
      active = false;
    };
  }, [user, activeCareerId]);

  const handleSelectRole = (careerId: string, title: string, uri?: string) => {
    setSelectedCareerId(careerId);
    setSelectedCareerTitle(title);
    setSelectedUri(uri);
    setAiExplanation(null);
    setErrorMsg(null);
    const nextParams = new URLSearchParams();
    nextParams.set('career', careerId);
    nextParams.set('title', title);
    if (uri) nextParams.set('uri', uri);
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

  const updateSkillsInProfile = async (nextSkills: StudentSkillEntry[]) => {
    if (!user) return;
    setSavingSkills(true);
    try {
      const baseProfile: StudentProfile = studentProfile || {
        userId: user.uid,
        fullName: user.displayName || 'Student',
        country: 'India',
        education: 'Undergraduate',
        degree: 'B.Tech / B.E.',
        branch: 'Computer Science',
        academicYear: '3rd Year',
        graduationYear: 2027,
        technicalSkills: [],
        programmingLanguages: [],
        frameworks: [],
        tools: [],
        databases: [],
        interests: [],
        projects: [],
        experience: '',
        careerGoals: {
          targetCareerId: activeCareerId,
          targetCareerTitle: activeCareerTitle,
          alternativeCareerIds: [],
          shortTermGoal: '',
          longTermGoal: '',
        },
        weeklyStudyHours: 10,
        learningPreferences: {
          learningStyle: 'Mixed',
          preferredResources: ['Official Docs', 'Hands-on Projects'],
          preferredLanguage: 'English',
        },
        targetTimeline: '6 months',
        onboardingCompleted: true,
      };

      await saveStudentProfile({
        ...baseProfile,
        technicalSkills: nextSkills,
      });
      await refreshUserData();
      await invalidateWorkspace();
      toast.success('Skills updated in your Firestore profile.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update skills.');
    } finally {
      setSavingSkills(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    const current = studentProfile?.technicalSkills || [];
    const existsIdx = current.findIndex((s) => s.name.toLowerCase() === trimmed.toLowerCase());
    const next = [...current];
    if (existsIdx >= 0) {
      next[existsIdx] = { ...next[existsIdx], proficiency: newSkillLevel, source: 'self' };
    } else {
      next.push({ name: trimmed, proficiency: newSkillLevel, source: 'self' });
    }
    setNewSkillName('');
    await updateSkillsInProfile(next);
  };

  const handleQuickAddCareerSkill = async (skillName: string, level: ProficiencyLevel) => {
    const current = studentProfile?.technicalSkills || [];
    const existsIdx = current.findIndex((s) => s.name.toLowerCase() === skillName.toLowerCase());
    const next = [...current];
    if (existsIdx >= 0) {
      next[existsIdx] = { ...next[existsIdx], proficiency: level, source: 'self' };
    } else {
      next.push({ name: skillName, proficiency: level, source: 'self' });
    }
    await updateSkillsInProfile(next);
  };

  const handleRemoveSkill = async (name: string) => {
    const current = studentProfile?.technicalSkills || [];
    await updateSkillsInProfile(current.filter((s) => s.name !== name));
  };

  const handleSetTargetCareer = async () => {
    if (!user) return;
    setSettingTarget(true);
    try {
      await updateTargetCareer(user.uid, activeCareerId, activeCareerTitle);
      await refreshUserData();
      await invalidateWorkspace();
      toast.success(`${activeCareerTitle} is now your active target career.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update target career.');
    } finally {
      setSettingTarget(false);
    }
  };

  const handleDeleteSavedAnalysis = async (analysisId: string, careerIdToDelete: string, title: string) => {
    if (!user) return;
    setDeletingAnalysisId(analysisId);
    try {
      await deleteSkillGapAnalysis(analysisId);
      if (careerIdToDelete === activeCareerId) {
        setAiExplanation(null);
        setLastSavedAt(null);
      }
      setConfirmDeleteAnalysisId(null);
      await invalidateWorkspace();
      toast.success(`Deleted saved skill-gap analysis for ${title}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete saved analysis.');
    } finally {
      setDeletingAnalysisId(null);
    }
  };

  const handleSaveSnapshotOnly = async () => {
    if (!user || !liveCareer || !gapSummary) return;
    setSavingSnapshot(true);
    try {
      await saveSkillGapAnalysisRecord({
        userId: user.uid,
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        careerOfficialTitle: liveCareer.officialTitle,
        careerSource: liveCareer.source.provider,
        careerUri: liveCareer.uri,
        coverageScore: gapSummary.coverageScore,
        acquiredCount: gapSummary.acquiredCount,
        partialCount: gapSummary.needsImprovementCount,
        missingCount: gapSummary.missingCount,
        remainingHours: gapSummary.remainingHours,
        items: gapSummary.items,
        ...(aiExplanation
          ? { aiExplanation: aiExplanation as unknown as Record<string, unknown> }
          : {}),
      });
      await invalidateWorkspace();
      setLastSavedAt('Just now');
      toast.success(`Skill-gap analysis for ${activeCareerTitle} saved to Firestore.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save analysis.');
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    if (!user || !liveCareer || !gapSummary) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const result = await requestSkillGapExplanation({
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        careerUri: liveCareer.uri,
        careerData: liveCareer,
        profile: {
          education: studentProfile?.education,
          degree: studentProfile?.degree,
          branch: studentProfile?.branch,
          experience: studentProfile?.experience,
          weeklyStudyHours: studentProfile?.weeklyStudyHours || 10,
          technicalSkills: studentProfile?.technicalSkills || [],
          careerGoals: studentProfile?.careerGoals,
        },
        computedGaps: gapSummary.items.map((item) => ({
          skillName: item.skillName,
          competencyType: item.competencyType,
          importance: item.importance,
          requiredProficiency: item.requiredProficiency,
          currentProficiency: item.currentProficiency,
          gapStatus: item.gapStatus,
          evidenceSource: item.evidenceSource,
          estimatedHours: item.estimatedHours,
        })),
        coverageScore: gapSummary.coverageScore,
      });

      setAiExplanation(result);

      // Enrich saved gap items with Gemini's whyItMatters & priority where matched
      const guidanceLookup = new Map(
        result.skillGuidance.map((g) => [g.skillName.toLowerCase(), g])
      );
      const enrichedItems = gapSummary.items.map((item) => {
        const g = guidanceLookup.get(item.skillName.toLowerCase());
        return g
          ? {
              ...item,
              priority: g.priority,
              whyItMatters: g.whyItMatters,
              actionableNextStep: g.actionableNextStep,
              practicalExercise: g.practicalExercise,
            }
          : item;
      });

      await saveSkillGapAnalysisRecord({
        userId: user.uid,
        careerId: activeCareerId,
        careerTitle: activeCareerTitle,
        careerOfficialTitle: liveCareer.officialTitle,
        careerSource: liveCareer.source.provider,
        careerUri: liveCareer.uri,
        coverageScore: gapSummary.coverageScore,
        acquiredCount: gapSummary.acquiredCount,
        partialCount: gapSummary.needsImprovementCount,
        missingCount: gapSummary.missingCount,
        remainingHours: gapSummary.remainingHours,
        items: enrichedItems,
        aiExplanation: result as unknown as Record<string, unknown>,
      });

      await invalidateWorkspace();
      setLastSavedAt('Just now');
      toast.success(`Gemini skill-gap analysis for ${activeCareerTitle} saved to Firestore.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to run Gemini skill-gap analysis right now.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const chartData = useMemo(
    () =>
      (gapSummary?.items || [])
        .filter((i) => i.importance === 'Essential')
        .slice(0, 8)
        .map((i) => ({
          skill: i.skillName.length > 16 ? `${i.skillName.slice(0, 15)}…` : i.skillName,
          Current: LEVEL_SCORE[i.currentProficiency],
          Required: LEVEL_SCORE[i.requiredProficiency],
        })),
    [gapSummary]
  );

  const filteredItems = useMemo(() => {
    const items = gapSummary?.items || [];
    if (statusFilter === 'All') return items;
    return items.filter((i) => mapDisplayStatus(i.gapStatus) === statusFilter);
  }, [gapSummary, statusFilter]);

  const guidanceBySkill = useMemo(() => {
    const map = new Map<string, SkillGapAiExplanation['skillGuidance'][number]>();
    for (const g of aiExplanation?.skillGuidance || []) {
      map.set(g.skillName.toLowerCase(), g);
    }
    return map;
  }, [aiExplanation]);

  const isPresetSelected = SUPPORTED_CAREER_OPTIONS.some((o) => o.careerId === selectedCareerId);

  const roadmapLinkHref = `/roadmap?career=${encodeURIComponent(activeCareerId)}&title=${encodeURIComponent(
    activeCareerTitle
  )}${liveCareer?.uri ? `&uri=${encodeURIComponent(liveCareer.uri)}` : ''}`;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold text-primary-text">
              Primary Feature 01 · Live ESCO / O*NET Competencies + Gemini Prioritization
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              AI-Powered Skill-Gap Analysis
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Retrieves required skills and knowledge directly from the configured ESCO / O*NET
              career API for your chosen role, compares them against your profile and assessments,
              and uses Gemini to explain why each gap matters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {!isTargetCareer && liveCareer && (
              <Button
                variant="secondary"
                size="sm"
                disabled={settingTarget}
                onClick={handleSetTargetCareer}
              >
                Set as Target Career
              </Button>
            )}
            <Button
              variant="accent"
              disabled={analyzing || loadingCareerApi || !liveCareer || !gapSummary}
              onClick={handleRunAiAnalysis}
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing Gaps...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {aiExplanation ? 'Refresh AI Analysis' : 'Explain & Prioritize with Gemini'}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Career Role Selector + Custom ESCO / O*NET Search Bar */}
        <Surface className="p-5">
          <div className="grid gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-6">
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Select Career Role (20+ Supported Roles)
              </label>
              <Select
                aria-label="Select target career for skill-gap analysis"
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

            <form onSubmit={handleCustomRoleSearch} className="md:col-span-6 flex gap-2 items-end">
              <div className="flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Or Search Any Career Title in ESCO / O*NET
                </label>
                <Input
                  placeholder="e.g., Cybersecurity Analyst, Database Administrator, QA Engineer"
                  value={customQueryInput}
                  onChange={(e) => setCustomQueryInput(e.target.value)}
                />
              </div>
              <Button type="submit" variant="primary" disabled={!customQueryInput.trim()}>
                <Search className="h-4 w-4" />
                Lookup
              </Button>
            </form>
          </div>
        </Surface>

        {/* Live Career Data API Provenance / Error / No-Match Banner */}
        <CareerApiBanner
          loading={loadingCareerApi || fetchingCareerApi}
          result={careerApiResult}
          onRetry={() => refetchCareerApi()}
          onSelectSuggestion={(careerId, title) => handleSelectRole(careerId, title, undefined)}
          onSelectCandidateUri={(uri) =>
            handleSelectRole(activeCareerId, selectedCareerTitle, uri)
          }
        />

        {/* Inline Current Skills & Self-Evaluation Bar */}
        <Surface className="p-5 space-y-4 bg-surface-subtle/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">
                Your Current Skills & Self-Evaluation ({(studentProfile?.technicalSkills || []).length}{' '}
                listed)
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Update your current skill proficiencies below to dynamically recompute your gap
                matrix for <strong className="text-ink">{activeCareerTitle}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowSkillEditor((v) => !v)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {showSkillEditor ? 'Hide Skill Editor' : 'Update My Skills'}
              </Button>
              <Link to={`/assessment?career=${encodeURIComponent(activeCareerId)}`}>
                <Button variant="secondary" size="sm">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Take Skill Assessment
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                disabled={savingSnapshot || !liveCareer || !gapSummary}
                onClick={handleSaveSnapshotOnly}
              >
                <Save className="h-3.5 w-3.5" />
                {savingSnapshot ? 'Saving...' : lastSavedAt ? `Saved (${lastSavedAt})` : 'Save Snapshot'}
              </Button>
            </div>
          </div>

          {showSkillEditor && (
            <div className="border-t border-line pt-4 space-y-4">
              <form onSubmit={handleAddSkill} className="grid gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Add Technical or Domain Skill
                  </label>
                  <Input
                    placeholder="e.g., Python, SQL, Linux, SIEM, Statistics, React, Docker"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Current Proficiency
                  </label>
                  <Select
                    value={newSkillLevel}
                    onChange={(e) => setNewSkillLevel(e.target.value as ProficiencyLevel)}
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" variant="primary" className="w-full" disabled={savingSkills}>
                    <Plus className="h-4 w-4" />
                    Add / Update Skill
                  </Button>
                </div>
              </form>

              {liveCareer && liveCareer.essentialSkills.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-ink-muted mb-2">
                    Quick self-rate for {activeCareerTitle} essential API competencies:
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {liveCareer.essentialSkills.slice(0, 12).map((req) => {
                      const currentEntry = (studentProfile?.technicalSkills || []).find(
                        (s) => s.name.toLowerCase() === req.name.toLowerCase()
                      );
                      return (
                        <div
                          key={req.uri || req.name}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-ink truncate" title={req.name}>
                            {req.name}
                          </span>
                          <Select
                            aria-label={`Self-rate ${req.name}`}
                            value={currentEntry?.proficiency || ''}
                            disabled={savingSkills}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                if (currentEntry) handleRemoveSkill(currentEntry.name);
                              } else {
                                handleQuickAddCareerSkill(req.name, val as ProficiencyLevel);
                              }
                            }}
                            className="h-7 w-28 text-xs py-0.5 shrink-0"
                          >
                            <option value="">None</option>
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(studentProfile?.technicalSkills || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
                  <span className="font-semibold text-ink-muted">Saved skills:</span>
                  {(studentProfile?.technicalSkills || []).map((sk) => (
                    <span
                      key={sk.name}
                      className="inline-flex items-center gap-1.5 text-ink"
                    >
                      <span>
                        {sk.name} ({sk.proficiency})
                      </span>
                      <button
                        type="button"
                        disabled={savingSkills}
                        onClick={() => handleRemoveSkill(sk.name)}
                        className="text-ink-muted hover:text-danger"
                        aria-label={`Remove ${sk.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </Surface>

        {(errorMsg || workspaceError) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {workspaceError ? 'Cloud Firestore Sync Error' : 'Gemini AI Explanation Unavailable'}
                </p>
                <p className="mt-0.5 text-xs">{workspaceError || errorMsg}</p>
              </div>
            </div>
            {errorMsg && liveCareer && gapSummary && (
              <Button variant="secondary" size="sm" disabled={analyzing} onClick={handleRunAiAnalysis}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Gemini Analysis
              </Button>
            )}
          </div>
        )}

        {/* Loading skeleton while workspace or live career API is initializing */}
        {(workspaceLoading || loadingCareerApi) && !liveCareer ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <Surface key={idx} className="p-5 animate-pulse space-y-3">
                  <div className="h-3 w-28 rounded bg-surface-subtle" />
                  <div className="h-8 w-20 rounded bg-surface-subtle" />
                  <div className="h-2 w-full rounded bg-surface-subtle" />
                </Surface>
              ))}
            </div>
            <Surface className="p-6 animate-pulse space-y-3">
              <div className="h-4 w-56 rounded bg-surface-subtle" />
              <div className="h-40 w-full rounded bg-surface-subtle" />
            </Surface>
          </div>
        ) : !loadingCareerApi && !liveCareer ? (
          <EmptyState
            icon={<AlertCircle className="h-9 w-9" />}
            title="Waiting for verified ESCO / O*NET career data"
            description="CareerPilot AI never fabricates required skills when the career data API returns no match or is unavailable. Select a supported career role above or retry the live API lookup."
            action={
              <Button variant="primary" onClick={() => refetchCareerApi()}>
                <RefreshCw className="h-4 w-4" />
                Retry Career API Lookup
              </Button>
            }
          />
        ) : gapSummary && liveCareer ? (
          <>
            {/* Summary KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Surface className="p-5">
                <p className="text-xs font-medium text-ink-muted">Skill Coverage Percentage</p>
                <p className="mt-1.5 font-display text-3xl font-extrabold text-ink tabular-nums">
                  {gapSummary.coverageScore}%
                </p>
                <div className="mt-2.5">
                  <ProgressBar value={gapSummary.coverageScore} />
                </div>
              </Surface>

              <Surface className="p-5">
                <p className="text-xs font-medium text-ink-muted">Skills Already Acquired</p>
                <p className="mt-1.5 font-display text-3xl font-extrabold text-success tabular-nums">
                  {gapSummary.acquiredCount}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Matches {liveCareer.source.provider} requirements
                </p>
              </Surface>

              <Surface className="p-5">
                <p className="text-xs font-medium text-ink-muted">Partially Developed / Missing</p>
                <p className="mt-1.5 font-display text-3xl font-extrabold text-primary-text tabular-nums">
                  {gapSummary.needsImprovementCount} / {gapSummary.missingCount}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {gapSummary.needsImprovementCount} partial · {gapSummary.missingCount} missing
                </p>
              </Surface>

              <Surface className="p-5">
                <p className="text-xs font-medium text-ink-muted">Estimated Remaining Learning</p>
                <p className="mt-1.5 font-display text-3xl font-extrabold text-ink tabular-nums">
                  ~{gapSummary.remainingHours}h
                </p>
                <p className="mt-1 text-xs text-ink-muted tabular-nums">
                  ~{gapSummary.personalizedWeeks} weeks at {studentProfile?.weeklyStudyHours || 10} hrs/week
                </p>
              </Surface>
            </div>

            {/* Gemini AI Prioritization & Career-Specific Recommendations Panel */}
            {aiExplanation && (
              <Surface className="p-6 bg-sidebar text-sidebar-ink border-sidebar-line space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-indigo-300">
                    AI-Generated Learning Guidance for {activeCareerTitle} (Gemini) · Saved in Firestore
                  </p>
                  <span className="text-xs text-slate-400">
                    Grounded in {liveCareer.source.provider} ({liveCareer.officialTitle})
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-200">
                  {aiExplanation.executiveSummary}
                </p>
                <div className="grid gap-4 md:grid-cols-2 border-t border-white/10 pt-4 text-xs">
                  <div>
                    <p className="font-semibold text-indigo-300">Immediate Priority Focus</p>
                    <p className="mt-1 leading-relaxed text-slate-300">
                      {aiExplanation.immediateFocus}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-indigo-300">Recommended Study Strategy</p>
                    <p className="mt-1 leading-relaxed text-slate-300">
                      {aiExplanation.learningStrategy}
                    </p>
                  </div>
                </div>
                {aiExplanation.careerSpecificRecommendations &&
                  aiExplanation.careerSpecificRecommendations.length > 0 && (
                    <div className="border-t border-white/10 pt-4">
                      <p className="text-xs font-semibold text-indigo-300 mb-2">
                        Career-Specific Priority Recommendations for {activeCareerTitle}
                      </p>
                      <ul className="grid gap-2 sm:grid-cols-2 text-xs text-slate-200">
                        {aiExplanation.careerSpecificRecommendations.map((rec, idx) => (
                          <li
                            key={idx}
                            className="rounded-lg bg-white/8 px-3 py-2 leading-relaxed"
                          >
                            {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                <p className="text-xs text-slate-400">{aiExplanation.explainabilityNote}</p>
              </Surface>
            )}

            {/* Visual Proficiency Comparison Chart */}
            <Surface className="p-6">
              <div className="mb-4">
                <h2 className="font-display text-base font-bold text-ink">
                  Current vs. Required Skill Proficiency ({activeCareerTitle})
                </h2>
                <p className="text-xs text-ink-muted">
                  0 = None · 33 = Beginner · 67 = Intermediate · 100 = Advanced (sourced live from{' '}
                  {liveCareer.source.provider})
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--cp-chart-grid)" />
                    <XAxis
                      dataKey="skill"
                      tick={{ fill: 'var(--cp-chart-axis)', fontSize: 11 }}
                      angle={-15}
                      textAnchor="end"
                      height={48}
                    />
                    <YAxis domain={[0, 100]} tick={{ fill: 'var(--cp-chart-axis)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--cp-surface-elevated)',
                        borderColor: 'var(--cp-line-strong)',
                        color: 'var(--cp-ink)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Current" fill="var(--cp-chart-secondary)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Required" fill="var(--cp-chart-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>

            {/* Structured Skill-Gap Matrix Table */}
            <Surface className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Skill-Gap Comparison Matrix ({filteredItems.length} competencies)
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Live {liveCareer.source.provider} requirements for {activeCareerTitle} (
                    {liveCareer.officialTitle}) vs. your current evidence
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-canvas p-1">
                  {(['All', 'Missing', 'Partial', 'Acquired'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        statusFilter === tab
                          ? 'bg-primary text-primary-fg'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface-subtle/50 text-xs font-semibold text-ink-muted">
                    <tr>
                      <th className="px-6 py-3">Competency & Why It Matters</th>
                      <th className="px-4 py-3">Current Level</th>
                      <th className="px-4 py-3">Required Level</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3 text-right">Est. Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredItems.map((item) => {
                      const statusLabel = mapDisplayStatus(item.gapStatus);
                      const aiSkill = guidanceBySkill.get(item.skillName.toLowerCase());
                      const statusColor =
                        statusLabel === 'Acquired'
                          ? 'text-success'
                          : statusLabel === 'Partial'
                            ? 'text-primary-text'
                            : 'text-danger';

                      return (
                        <tr
                          key={`${item.skillName}-${item.competencyType || 'skill'}`}
                          className="align-top hover:bg-surface-subtle"
                        >
                          <td className="px-6 py-4">
                            <p className="font-semibold text-ink">{item.skillName}</p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {item.importance}
                              {item.competencyType ? ` · ${item.competencyType}` : ''} ·{' '}
                              {item.evidenceSource}
                            </p>
                            {(aiSkill?.whyItMatters || item.whyItMatters) && (
                              <p className="mt-1.5 text-xs leading-relaxed text-ink max-w-lg">
                                <span className="font-semibold text-primary-text">Why it matters:</span>{' '}
                                {aiSkill?.whyItMatters || item.whyItMatters}
                              </p>
                            )}
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted max-w-lg">
                              {aiSkill?.actionableNextStep || item.actionableNextStep}
                            </p>
                            {aiSkill?.practicalExercise && (
                              <p className="mt-1 text-xs text-ink-muted max-w-lg">
                                <span className="font-semibold text-ink">Exercise:</span>{' '}
                                {aiSkill.practicalExercise}
                              </p>
                            )}
                            {item.recommendedResources.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                {item.recommendedResources
                                  .filter((r) => isSafeHttpUrl(r.url))
                                  .map((res) => (
                                    <a
                                      key={res.url}
                                      href={res.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-ink hover:text-primary-text underline decoration-line underline-offset-4"
                                    >
                                      {res.title}
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 text-xs font-medium text-ink whitespace-nowrap">
                            {item.currentProficiency}
                          </td>
                          <td className="px-4 py-4 text-xs font-semibold text-ink whitespace-nowrap">
                            {item.requiredProficiency}
                          </td>
                          <td className={`px-4 py-4 text-xs font-bold whitespace-nowrap ${statusColor}`}>
                            {statusLabel === 'Acquired' && (
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Acquired
                              </span>
                            )}
                            {statusLabel === 'Partial' && 'Partial'}
                            {statusLabel === 'Missing' && 'Missing'}
                          </td>
                          <td className="px-4 py-4 text-xs font-medium text-ink-muted whitespace-nowrap">
                            {aiSkill?.priority || item.priority}
                          </td>
                          <td className="px-4 py-4 text-right font-mono text-xs font-semibold text-ink tabular-nums whitespace-nowrap">
                            {item.estimatedHours > 0 ? `~${item.estimatedHours}h` : '0h'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Next Step CTA */}
              <div className="border-t border-line bg-surface-subtle/50 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-ink-muted max-w-xl">
                  <span className="font-semibold text-ink">Data Source:</span>{' '}
                  {liveCareer.source.provider} ({liveCareer.officialTitle}
                  {liveCareer.code ? ` · ${liveCareer.code}` : ''})
                </div>
                <Link to={roadmapLinkHref}>
                  <Button variant="accent">
                    <MapIcon className="h-4 w-4" />
                    Convert {activeCareerTitle} Gaps into AI Roadmap
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </Surface>
          </>
        ) : null}

        {/* Saved Previous Skill-Gap Analyses History (Cloud Firestore) */}
        {skillGapAnalyses.length > 0 && (
          <Surface className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Saved Skill-Gap Analyses ({skillGapAnalyses.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Compare analyses saved across different careers under your account in Cloud
                  Firestore
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {skillGapAnalyses.map((rec) => {
                const updatedMs = getTimestampMs(rec.updatedAt || rec.createdAt);
                const dateLabel = updatedMs
                  ? new Date(updatedMs).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : 'Saved';
                const active = rec.careerId === activeCareerId;
                const recTitle = rec.targetCareer || rec.careerTitle;
                const isConfirming = confirmDeleteAnalysisId === rec.analysisId;
                const isDeleting = deletingAnalysisId === rec.analysisId;

                return (
                  <div
                    key={rec.analysisId}
                    className={`rounded-lg border p-4 transition-colors space-y-2 ${
                      active
                        ? 'border-primary bg-primary text-primary-fg'
                        : 'border-line bg-surface-subtle/50 text-ink hover:border-primary'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectRole(rec.careerId, recTitle, rec.careerUri)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">{recTitle}</span>
                        <span
                          className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                            active ? 'text-indigo-300' : 'text-primary-text'
                          }`}
                        >
                          {rec.coverageScore}%
                        </span>
                      </div>
                      <p
                        className={`mt-1.5 text-xs tabular-nums ${
                          active ? 'text-slate-300' : 'text-ink-muted'
                        }`}
                      >
                        {rec.acquiredCount} acquired · {rec.partialCount} partial · {rec.missingCount}{' '}
                        missing
                      </p>
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                      <p
                        className={`truncate ${
                          active ? 'text-slate-400' : 'text-ink-muted'
                        }`}
                      >
                        Saved {dateLabel}
                        {rec.aiExplanation ? ' · Gemini' : ''}
                      </p>

                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAnalysisId(rec.analysisId)}
                          className={`inline-flex items-center gap-1 hover:text-red-500 shrink-0 ${
                            active ? 'text-slate-400' : 'text-ink-muted'
                          }`}
                          aria-label={`Delete ${recTitle} analysis`}
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() =>
                              handleDeleteSavedAnalysis(rec.analysisId, rec.careerId, recTitle)
                            }
                            className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteAnalysisId(null)}
                            className={active ? 'text-slate-300' : 'text-ink-muted'}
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

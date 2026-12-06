import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { Button, EmptyState, ProgressBar, Surface } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import {
  getLatestAiRecommendation,
  saveAiRecommendation,
  updateTargetCareer,
} from '../../firebase/firestore';
import { requestCareerRecommendations } from '../../services/ai/aiClient';
import { findSupportedCareerByIdOrTitle } from '../../data/supportedCareers';
import type { CareerRecommendationsResponse } from '../../schemas/aiSchemas';

export default function RecommendationsPage() {
  const { user, studentProfile, refreshUserData } = useAuth();
  const { assessments, targetCareer, invalidateWorkspace } = useStudentWorkspace();

  const [data, setData] = useState<CareerRecommendationsResponse | null>(null);
  const [loadingCached, setLoadingCached] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingTargetId, setSavingTargetId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadSaved() {
      if (!user) return;
      setLoadingCached(true);
      try {
        const cached = await getLatestAiRecommendation<CareerRecommendationsResponse>(
          user.uid,
          'career_recommendations'
        );
        if (active && cached) {
          setData(cached);
        }
      } catch {
        // Ignore if not yet created
      } finally {
        if (active) setLoadingCached(false);
      }
    }
    loadSaved();
    return () => {
      active = false;
    };
  }, [user]);

  const handleGenerate = async () => {
    if (!user) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const profilePayload = studentProfile
        ? {
            education: studentProfile.education,
            degree: studentProfile.degree,
            branch: studentProfile.branch,
            academicYear: studentProfile.academicYear,
            graduationYear: studentProfile.graduationYear,
            technicalSkills: studentProfile.technicalSkills,
            programmingLanguages: studentProfile.programmingLanguages,
            frameworks: studentProfile.frameworks,
            tools: studentProfile.tools,
            databases: studentProfile.databases,
            interests: studentProfile.interests,
            projects: studentProfile.projects,
            experience: studentProfile.experience,
            careerGoals: studentProfile.careerGoals,
            weeklyStudyHours: studentProfile.weeklyStudyHours,
            learningPreferences: studentProfile.learningPreferences,
            targetTimeline: studentProfile.targetTimeline,
          }
        : {
            note: 'Student has not completed full onboarding yet.',
            targetCareer: targetCareer.title,
          };

      const assessmentSummary = assessments.slice(0, 5).map((a) => ({
        careerId: a.careerId,
        careerTitle: a.careerTitle,
        score: a.score,
        strengths: a.strengths,
        weaknesses: a.weaknesses,
      }));

      const result = await requestCareerRecommendations({
        profile: profilePayload,
        assessments: assessmentSummary,
      });

      setData(result);
      await saveAiRecommendation(
        user.uid,
        'career_recommendations',
        result as unknown as Record<string, unknown>
      );
      toast.success('AI career recommendations generated and saved.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to generate career recommendations right now.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectTarget = async (careerId: string, careerTitle: string) => {
    if (!user) return;
    setSavingTargetId(careerId);
    try {
      await updateTargetCareer(user.uid, careerId, careerTitle);
      await refreshUserData();
      await invalidateWorkspace();
      toast.success(`Target career updated to ${careerTitle}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update target career.');
    } finally {
      setSavingTargetId(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Explainable Career Matching
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              AI Career Recommendations
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Evaluates your education, skills, projects, and assessment results across 25+
              supported technology career roles enriched with live ESCO / O*NET competencies.
            </p>
          </div>
          <Button variant="accent" disabled={generating} onClick={handleGenerate}>
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing Profile...
              </>
            ) : data ? (
              <>
                <RefreshCw className="h-4 w-4" />
                Regenerate Recommendations
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate AI Recommendations
              </>
            )}
          </Button>
        </div>

        {/* Profile context bar */}
        <Surface className="p-4 flex flex-wrap items-center justify-between gap-3 bg-surface-subtle/50">
          <div className="text-xs text-ink-muted">
            <span className="font-semibold text-ink">Active Context:</span>{' '}
            {studentProfile?.degree || 'Student'} ({studentProfile?.branch || 'General'}) ·{' '}
            {(studentProfile?.technicalSkills || []).length} skills listed · {assessments.length}{' '}
            verified assessments · {studentProfile?.weeklyStudyHours || 10} hrs/week
          </div>
          <Link
            to="/onboarding"
            className="text-xs font-semibold text-ink underline decoration-primary underline-offset-4 hover:text-primary-text"
          >
            Update Profile Details
          </Link>
        </Surface>

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Recommendation Request Failed</p>
              <p className="mt-0.5 text-xs">{errorMsg}</p>
            </div>
          </div>
        )}

        {loadingCached ? (
          <Surface className="p-12 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-primary-text" />
            <p className="text-sm text-ink-muted">Loading saved recommendations...</p>
          </Surface>
        ) : !data ? (
          <EmptyState
            icon={<Compass className="h-9 w-9" />}
            title="No AI recommendations generated yet"
            description="Run CareerPilot AI to evaluate your background, skills, and assessments across all 24 verified technology career paths with transparent reasoning."
            action={
              <Button variant="accent" size="lg" disabled={generating} onClick={handleGenerate}>
                <Sparkles className="h-4 w-4" />
                Run Career Matching Engine
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Executive Summary */}
            <Surface className="p-6 bg-sidebar text-sidebar-ink border-sidebar-line">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                AI Advisory Summary
              </p>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">{data.summary}</p>
              <p className="mt-3 text-xs text-slate-400">
                Advisory note: Match scores reflect skill and interest alignment with curated role
                requirements—not hiring probabilities.
              </p>
            </Surface>

            {/* Top Recommendations */}
            <div className="space-y-5">
              {data.topRecommendations.map((rec, index) => {
                const isTarget = studentProfile?.careerGoals?.targetCareerId === rec.careerId;
                return (
                  <Surface key={rec.careerId} className="p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                      <div>
                        <p className="text-xs font-semibold text-ink-muted">
                          Rank #{index + 1} · {rec.difficultyLevel} · Est. {rec.estimatedWeeks}{' '}
                          weeks to target readiness
                        </p>
                        <h2 className="mt-1 font-display text-xl font-bold text-ink">
                          {rec.recommendedCareer}
                        </h2>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-xs text-ink-muted">Profile Match</p>
                          <p className="font-mono text-2xl font-extrabold text-ink tabular-nums">
                            {Math.round(rec.matchScore)}%
                          </p>
                        </div>
                        <div className="w-24">
                          <ProgressBar value={rec.matchScore} />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Why This Career Fits You
                      </p>
                      <p className="text-sm leading-relaxed text-ink">{rec.reasoning}</p>
                      {rec.profileFactorsUsed.length > 0 && (
                        <p className="text-xs text-ink-muted">
                          <span className="font-semibold text-ink">Profile signals used:</span>{' '}
                          {rec.profileFactorsUsed.join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="rounded-lg border border-line bg-surface-subtle/50 p-4">
                        <p className="text-xs font-semibold text-success">Existing Strengths</p>
                        <ul className="mt-2 space-y-1 text-xs text-ink">
                          {rec.existingStrengths.length > 0 ? (
                            rec.existingStrengths.map((s, i) => <li key={i}>• {s}</li>)
                          ) : (
                            <li className="text-ink-muted">Transferable academic foundations</li>
                          )}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-line bg-surface-subtle/50 p-4">
                        <p className="text-xs font-semibold text-primary-text">Skills to Build</p>
                        <ul className="mt-2 space-y-1 text-xs text-ink">
                          {rec.missingSkills.map((s, i) => (
                            <li key={i}>• {s}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-line bg-surface-subtle/50 p-4">
                        <p className="text-xs font-semibold text-ink">Priority Learning Queue</p>
                        <ul className="mt-2 space-y-1.5 text-xs text-ink">
                          {rec.prioritySkills.map((ps, i) => (
                            <li key={i} className="flex items-center justify-between gap-2">
                              <span className="truncate">{ps.name}</span>
                              <span className="font-mono text-ink-muted shrink-0 tabular-nums">
                                {ps.priority} · ~{ps.estimatedHours}h
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
                      <p className="text-xs text-ink-muted max-w-xl">
                        <span className="font-semibold text-ink">Next concrete step:</span>{' '}
                        {rec.nextAction}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {findSupportedCareerByIdOrTitle(rec.careerId)?.inLocalCatalog && (
                          <Link to={`/careers/${rec.careerId}`}>
                            <Button variant="secondary" size="sm">
                              Explore Career
                            </Button>
                          </Link>
                        )}
                        <Link
                          to={`/skill-gap?career=${encodeURIComponent(rec.careerId)}&title=${encodeURIComponent(rec.recommendedCareer)}`}
                        >
                          <Button variant="secondary" size="sm">
                            <Target className="h-3.5 w-3.5" />
                            Skill Gap
                          </Button>
                        </Link>
                        <Link
                          to={`/roadmap?career=${encodeURIComponent(rec.careerId)}&title=${encodeURIComponent(rec.recommendedCareer)}`}
                        >
                          <Button variant="secondary" size="sm">
                            Roadmap
                          </Button>
                        </Link>
                        <Button
                          variant={isTarget ? 'primary' : 'accent'}
                          size="sm"
                          disabled={isTarget || savingTargetId === rec.careerId}
                          onClick={() => handleSelectTarget(rec.careerId, rec.recommendedCareer)}
                        >
                          {savingTargetId === rec.careerId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isTarget ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Active Target Career
                            </>
                          ) : (
                            <>
                              Set as Target Career
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>

            {/* Alternative Suggestions */}
            {data.alternativeSuggestions.length > 0 && (
              <Surface className="p-6">
                <h3 className="font-display text-base font-bold text-ink">
                  Alternative Adjacent Careers to Consider
                </h3>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {data.alternativeSuggestions.map((alt) => (
                    <div
                      key={alt.careerId}
                      className="flex flex-col justify-between rounded-lg border border-line bg-surface-subtle/50 p-4 gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-ink">{alt.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          {alt.whyConsider}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Link
                          to={
                            findSupportedCareerByIdOrTitle(alt.careerId)?.inLocalCatalog
                              ? `/careers/${alt.careerId}`
                              : `/skill-gap?career=${encodeURIComponent(alt.careerId)}&title=${encodeURIComponent(alt.title)}`
                          }
                          className="text-xs font-semibold text-ink hover:text-primary-text inline-flex items-center gap-1"
                        >
                          Analyze Career Fit
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

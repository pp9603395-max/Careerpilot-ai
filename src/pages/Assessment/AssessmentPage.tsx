import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { Button, EmptyState, ProgressBar, Select, Surface } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
  slugifyCareerTitle,
} from '../../data/supportedCareers';
import { getTimestampMs, saveAssessmentRecord } from '../../firebase/firestore';
import {
  requestAssessmentFeedback,
  requestGeneratedAssessment,
} from '../../services/ai/aiClient';
import type {
  AssessmentQuestion,
  AssessmentRecord,
  ProficiencyLevel,
  SkillAssessmentResult,
} from '../../types/career';

function formatDateLabel(ts: unknown): string {
  const ms = getTimestampMs(ts);
  if (!ms) return 'Recent';
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AssessmentPage() {
  const { user, studentProfile } = useAuth();
  const { careers, targetCareer, assessments, invalidateWorkspace } = useStudentWorkspace();
  const [searchParams] = useSearchParams();

  const paramCareer = searchParams.get('career') || '';
  const paramTitle = searchParams.get('title') || '';
  const initialOpt =
    findSupportedCareerByIdOrTitle(paramCareer) ||
    findSupportedCareerByIdOrTitle(paramTitle) ||
    findSupportedCareerByIdOrTitle(targetCareer.careerId);

  const [selectedCareerId, setSelectedCareerId] = useState(
    paramCareer || initialOpt?.careerId || targetCareer.careerId
  );
  const [selectedCareerTitle, setSelectedCareerTitle] = useState(
    paramTitle || initialOpt?.title || targetCareer.title
  );
  const [focusSkill, setFocusSkill] = useState<string>('');
  const [experienceLevel, setExperienceLevel] = useState<ProficiencyLevel>('Intermediate');

  // Active quiz state
  const [mode, setMode] = useState<'setup' | 'quiz' | 'result'>('setup');
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [answers, setAnswers] = useState<number[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Result state
  const [completedRecord, setCompletedRecord] = useState<AssessmentRecord | null>(null);
  const [nextSteps, setNextSteps] = useState<string[]>([]);
  const [readinessObservation, setReadinessObservation] = useState<string>('');
  const [aiFeedbackUnavailable, setAiFeedbackUnavailable] = useState(false);
  const [retryingFeedback, setRetryingFeedback] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const selectedCatalogCareer = useMemo(
    () => careers.find((c) => c.careerId === selectedCareerId) || null,
    [careers, selectedCareerId]
  );

  useEffect(() => {
    const pCareer = searchParams.get('career');
    const pTitle = searchParams.get('title');
    if (pCareer || pTitle) {
      const opt =
        (pCareer ? findSupportedCareerByIdOrTitle(pCareer) : undefined) ||
        (pTitle ? findSupportedCareerByIdOrTitle(pTitle) : undefined);
      const nextTitle = pTitle || opt?.title || pCareer?.replace(/-/g, ' ') || targetCareer.title;
      const nextId = opt?.careerId || pCareer || slugifyCareerTitle(nextTitle);
      setSelectedCareerId(nextId);
      setSelectedCareerTitle(nextTitle);
    }
  }, [searchParams, targetCareer.title]);

  const startAiAssessment = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const response = await requestGeneratedAssessment({
        careerId: selectedCareerId,
        careerTitle: selectedCareerTitle,
        focusSkill: focusSkill || undefined,
        experienceLevel,
        existingSkills: (studentProfile?.technicalSkills || []).map((s) => s.name),
      });
      const validQuestions = Array.isArray(response?.questions)
        ? response.questions.filter(
            (q) =>
              q &&
              typeof q.question === 'string' &&
              Array.isArray(q.options) &&
              q.options.length >= 2
          )
        : [];
      if (validQuestions.length === 0) {
        throw new Error('The AI assessment generator returned no valid questions. Please retry.');
      }
      setQuestions(validQuestions);
      setAnswers(new Array(validQuestions.length).fill(-1));
      setCurrentIndex(0);
      setMode('quiz');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate assessment questions right now.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (optionIndex: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[currentIndex] = optionIndex;
      return next;
    });
  };

  const handleSubmitQuiz = async () => {
    if (!user) return;
    const unanswered = answers.filter((a) => a === -1).length;
    if (unanswered > 0) {
      toast.error(`Please answer all remaining ${unanswered} question(s) before submitting.`);
      return;
    }

    setSubmitting(true);
    try {
      let correctCount = 0;
      const skillBuckets = new Map<string, { correct: number; total: number }>();

      questions.forEach((q, idx) => {
        const isCorrect = answers[idx] === q.correctIndex;
        if (isCorrect) correctCount++;
        const bucket = skillBuckets.get(q.skill) || { correct: 0, total: 0 };
        bucket.total += 1;
        if (isCorrect) bucket.correct += 1;
        skillBuckets.set(q.skill, bucket);
      });

      const score = Math.round((correctCount / questions.length) * 100);
      const skillWiseResults: SkillAssessmentResult[] = Array.from(skillBuckets.entries()).map(
        ([skill, stat]) => {
          const pct = Math.round((stat.correct / stat.total) * 100);
          const verifiedLevel: ProficiencyLevel =
            pct >= 80 ? 'Advanced' : pct >= 55 ? 'Intermediate' : 'Beginner';
          return {
            skill,
            correct: stat.correct,
            total: stat.total,
            percentage: pct,
            verifiedLevel,
          };
        }
      );

      let strengths = skillWiseResults
        .filter((s) => s.percentage >= 70)
        .map((s) => `${s.skill} (${s.percentage}%)`);
      let weaknesses = skillWiseResults
        .filter((s) => s.percentage < 70)
        .map((s) => `${s.skill} (${s.percentage}%)`);
      let aiFeedback = `Verified score recorded: ${score}% (${correctCount}/${questions.length}) for ${selectedCareerTitle}.`;
      let derivedNextSteps: string[] = [];
      let derivedObservation = '';
      let feedbackFailed = false;

      try {
        const fb = await requestAssessmentFeedback({
          careerTitle: selectedCareerTitle,
          score,
          skillWiseResults: skillWiseResults.map(({ skill, correct, total, percentage }) => ({
            skill,
            correct,
            total,
            percentage,
          })),
        });
        aiFeedback = fb.summary;
        if (fb.strengths.length > 0) strengths = fb.strengths;
        if (fb.weaknesses.length > 0) weaknesses = fb.weaknesses;
        derivedNextSteps = fb.nextSteps;
        derivedObservation = fb.readinessObservation;
      } catch {
        feedbackFailed = true;
      }

      const saved = await saveAssessmentRecord({
        userId: user.uid,
        careerId: selectedCareerId,
        careerTitle: selectedCareerTitle,
        questions,
        answers,
        score,
        correctCount,
        totalQuestions: questions.length,
        skillWiseResults,
        strengths,
        weaknesses,
        aiFeedback,
      });

      await invalidateWorkspace();
      setCompletedRecord(saved);
      setNextSteps(derivedNextSteps);
      setReadinessObservation(derivedObservation);
      setAiFeedbackUnavailable(feedbackFailed);
      setReviewOpen(false);
      setMode('result');
      toast.success(
        feedbackFailed
          ? 'Verified score saved in Firestore. Gemini narrative feedback was temporarily unavailable.'
          : 'Assessment saved to your career profile.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save assessment results.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryAiFeedback = async () => {
    if (!completedRecord) return;
    setRetryingFeedback(true);
    try {
      const fb = await requestAssessmentFeedback({
        careerTitle: completedRecord.careerTitle,
        score: completedRecord.score,
        skillWiseResults: completedRecord.skillWiseResults.map(
          ({ skill, correct, total, percentage }) => ({
            skill,
            correct,
            total,
            percentage,
          })
        ),
      });
      setCompletedRecord((prev) =>
        prev
          ? {
              ...prev,
              aiFeedback: fb.summary,
              strengths: fb.strengths.length > 0 ? fb.strengths : prev.strengths,
              weaknesses: fb.weaknesses.length > 0 ? fb.weaknesses : prev.weaknesses,
            }
          : prev
      );
      setNextSteps(fb.nextSteps);
      setReadinessObservation(fb.readinessObservation);
      setAiFeedbackUnavailable(false);
      toast.success('Gemini diagnostic feedback loaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Still unable to reach Gemini feedback.');
    } finally {
      setRetryingFeedback(false);
    }
  };

  const resetToSetup = () => {
    setMode('setup');
    setQuestions([]);
    setAnswers([]);
    setCurrentIndex(0);
    setCompletedRecord(null);
    setReviewOpen(false);
  };

  const safeQuestions = Array.isArray(questions) ? questions : [];
  const safeAnswers = Array.isArray(answers) ? answers : [];
  const answeredCount = safeAnswers.filter((a) => a !== -1).length;
  const currentQuestion = safeQuestions[currentIndex];
  const currentOptions = Array.isArray(currentQuestion?.options) ? currentQuestion.options : [];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Verified Skill Intelligence
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Skill Assessment Center
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Measure real proficiency across scenario, technical, and problem-solving questions.
              Verified scores feed directly into your Skill Gap Analysis and Career Readiness Index.
            </p>
          </div>
          {mode !== 'setup' && (
            <Button variant="secondary" size="sm" onClick={resetToSetup}>
              <RotateCcw className="h-3.5 w-3.5" />
              New Assessment
            </Button>
          )}
        </div>

        {/* SETUP VIEW */}
        {mode === 'setup' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <Surface className="p-6 lg:col-span-7 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  Configure Your Assessment
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Choose a target career and optional focus skill. Gemini generates 8 tailored
                  multiple-choice, scenario, and technical questions grounded in the career rubric.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Target Career Role (24+ Supported Roles)
                  </label>
                  <Select
                    value={
                      SUPPORTED_CAREER_OPTIONS.some((o) => o.careerId === selectedCareerId)
                        ? selectedCareerId
                        : '__custom__'
                    }
                    onChange={(e) => {
                      const chosen = SUPPORTED_CAREER_OPTIONS.find((o) => o.careerId === e.target.value);
                      if (chosen) {
                        setSelectedCareerId(chosen.careerId);
                        setSelectedCareerTitle(chosen.title);
                        setFocusSkill('');
                      }
                    }}
                  >
                    {!SUPPORTED_CAREER_OPTIONS.some((o) => o.careerId === selectedCareerId) && (
                      <option value="__custom__">{selectedCareerTitle}</option>
                    )}
                    {SUPPORTED_CAREER_OPTIONS.map((opt) => (
                      <option key={opt.careerId} value={opt.careerId}>
                        {opt.title} ({opt.category})
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Difficulty Target
                  </label>
                  <Select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value as ProficiencyLevel)}
                  >
                    <option value="Beginner">Beginner (Foundations)</option>
                    <option value="Intermediate">Intermediate (Applied)</option>
                    <option value="Advanced">Advanced (Architecture & Edge Cases)</option>
                  </Select>
                </div>

                {selectedCatalogCareer && (
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-ink">
                      Focus Skill (Optional — leave blank for balanced coverage)
                    </label>
                    <Select value={focusSkill} onChange={(e) => setFocusSkill(e.target.value)}>
                      <option value="">All Essential Skills for {selectedCareerTitle}</option>
                      {selectedCatalogCareer.essentialSkills.map((sk) => (
                        <option key={sk.skillId} value={sk.name}>
                          {sk.name} ({sk.requiredProficiency})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>

              {selectedCatalogCareer && (
                <div className="rounded-lg border border-line bg-canvas p-4 text-xs text-ink-muted space-y-1.5">
                  <p className="font-semibold text-ink">
                    Skills evaluated for {selectedCareerTitle}:
                  </p>
                  <p>
                    {selectedCatalogCareer.essentialSkills.map((s) => s.name).join(' · ')}
                  </p>
                </div>
              )}

              {errorMsg && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-bg p-3.5 text-sm text-danger">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold text-xs">AI Assessment Generation Failed</p>
                      <p className="mt-0.5 text-xs">{errorMsg}</p>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" disabled={generating} onClick={startAiAssessment}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button variant="accent" size="lg" disabled={generating} onClick={startAiAssessment}>
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating Questions with Gemini...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate AI Assessment (8 Questions)
                    </>
                  )}
                </Button>
              </div>
            </Surface>

            {/* Recent Assessment History */}
            <Surface className="p-6 lg:col-span-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-line pb-3.5">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-ink-muted" />
                  <h2 className="font-display text-base font-bold text-ink">
                    Assessment History
                  </h2>
                </div>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {assessments.length} completed
                </span>
              </div>

              {assessments.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-8">
                  <EmptyState
                    icon={<GraduationCap className="h-8 w-8" />}
                    title="No assessments recorded yet"
                    description="Complete your first assessment to verify skills and unlock evidence-backed readiness scoring."
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-3 overflow-y-auto max-h-[420px] pr-1">
                  {assessments.map((record) => (
                    <div
                      key={record.assessmentId}
                      className="rounded-lg border border-line bg-surface-subtle/50 p-3.5 transition-colors hover:border-line-strong"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {record.careerTitle}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {formatDateLabel(record.completedAt)} · {record.correctCount}/
                            {record.totalQuestions} correct
                          </p>
                        </div>
                        <span
                          className={`font-mono text-base font-bold tabular-nums ${
                            record.score >= 75
                              ? 'text-success'
                              : record.score >= 50
                                ? 'text-primary-text'
                                : 'text-danger'
                          }`}
                        >
                          {record.score}%
                        </span>
                      </div>
                      {record.skillWiseResults.length > 0 && (
                        <p className="mt-2 text-xs text-ink-muted line-clamp-2">
                          {record.skillWiseResults
                            .slice(0, 3)
                            .map((s) => `${s.skill}: ${s.percentage}%`)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </div>
        )}

        {/* ACTIVE QUIZ VIEW */}
        {mode === 'quiz' && currentQuestion && (
          <Surface className="mx-auto max-w-3xl p-6 sm:p-8 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span className="font-semibold text-ink">
                  {selectedCareerTitle} · AI-Generated Assessment (Gemini)
                </span>
                <span className="font-mono tabular-nums">
                  Question {currentIndex + 1} of {safeQuestions.length} · {answeredCount}/{safeQuestions.length}{' '}
                  answered
                </span>
              </div>
              <ProgressBar
                value={safeQuestions.length > 0 ? ((currentIndex + 1) / safeQuestions.length) * 100 : 0}
              />
            </div>

            <div className="space-y-2 border-t border-line pt-5">
              <p className="text-xs font-medium text-ink-muted">
                Skill: <span className="font-semibold text-ink">{currentQuestion.skill}</span>{' '}
                · Type: <span className="capitalize">{(currentQuestion.type || 'technical').replace('_', ' ')}</span>{' '}
                · Level: {currentQuestion.difficulty}
              </p>
              <h2 className="font-display text-lg font-bold leading-snug text-ink sm:text-xl">
                {currentQuestion.question}
              </h2>
            </div>

            <div className="space-y-3">
              {currentOptions.map((opt, idx) => {
                const selected = safeAnswers[currentIndex] === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectOption(idx)}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left text-sm transition-all ${
                      selected
                        ? 'border-primary bg-primary text-primary-fg'
                        : 'border-line bg-surface text-ink hover:border-primary hover:bg-surface-subtle'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                        selected
                          ? 'bg-primary text-primary-fg'
                          : 'bg-canvas text-ink-muted'
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="leading-relaxed">{opt}</span>
                  </button>
                );
              })}
            </div>

            {/* Question navigator dots */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
              <Button
                variant="secondary"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>

              <div className="flex flex-wrap items-center gap-1.5">
                {safeQuestions.map((q, idx) => (
                  <button
                    key={q.id || idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-7 w-7 rounded-md font-mono text-xs font-semibold transition-colors ${
                      idx === currentIndex
                        ? 'bg-primary text-primary-fg'
                        : safeAnswers[idx] !== -1
                          ? 'bg-primary text-primary-fg'
                          : 'bg-surface-subtle text-ink-muted'
                    }`}
                    aria-label={`Jump to question ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>

              {currentIndex < safeQuestions.length - 1 ? (
                <Button
                  variant="primary"
                  onClick={() => setCurrentIndex((i) => Math.min(safeQuestions.length - 1, i + 1))}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button variant="accent" disabled={submitting} onClick={handleSubmitQuiz}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Evaluating...
                    </>
                  ) : (
                    <>
                      Submit Assessment
                      <CheckCircle2 className="h-4 w-4" />
                    </>
                  )}
                </Button>
              )}
            </div>
          </Surface>
        )}

        {/* RESULTS VIEW */}
        {mode === 'result' && completedRecord && (
          <div className="space-y-6">
            <Surface className="p-6 sm:p-8">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-line pb-5 lg:pb-0 lg:pr-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Verified Score
                  </p>
                  <p className="mt-2 font-display text-5xl font-extrabold text-ink tabular-nums">
                    {completedRecord.score}%
                  </p>
                  <p className="mt-1.5 text-sm text-ink-muted tabular-nums">
                    {completedRecord.correctCount} of {completedRecord.totalQuestions} correct ·{' '}
                    {completedRecord.careerTitle}
                  </p>
                  <div className="mt-4">
                    <ProgressBar value={completedRecord.score} />
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-bold text-ink">
                        Diagnostic Feedback
                      </h2>
                      {aiFeedbackUnavailable && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={retryingFeedback}
                          onClick={handleRetryAiFeedback}
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${retryingFeedback ? 'animate-spin' : ''}`} />
                          Retry Gemini Feedback
                        </Button>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                      {completedRecord.aiFeedback}
                    </p>
                    {aiFeedbackUnavailable && (
                      <p className="mt-1.5 text-xs text-primary-text">
                        Your exact quiz score was saved to Cloud Firestore, but the Gemini narrative
                        feedback endpoint was temporarily unreachable.
                      </p>
                    )}
                    {readinessObservation && (
                      <p className="mt-2 text-xs font-medium text-ink">
                        Readiness impact: {readinessObservation}
                      </p>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-line bg-surface-subtle/50 p-3.5">
                      <p className="text-xs font-semibold text-success">Verified Strengths</p>
                      {completedRecord.strengths.length > 0 ? (
                        <ul className="mt-1.5 space-y-1 text-xs text-ink">
                          {completedRecord.strengths.map((s, i) => (
                            <li key={i}>• {s}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-xs text-ink-muted">
                          Build foundations and retake to confirm strengths.
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-line bg-surface-subtle/50 p-3.5">
                      <p className="text-xs font-semibold text-primary-text">Priority Improvement Areas</p>
                      {completedRecord.weaknesses.length > 0 ? (
                        <ul className="mt-1.5 space-y-1 text-xs text-ink">
                          {completedRecord.weaknesses.map((w, i) => (
                            <li key={i}>• {w}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-xs text-ink-muted">
                          Strong performance across all evaluated topics.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {nextSteps.length > 0 && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Recommended Next Actions
                  </p>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2 text-sm text-ink">
                    {nextSteps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Target className="mt-0.5 h-4 w-4 shrink-0 text-primary-text" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
                <Link to={`/skill-gap?career=${completedRecord.careerId}`}>
                  <Button variant="accent">
                    Open Updated Skill Gap Analysis
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Button variant="secondary" onClick={() => setReviewOpen((o) => !o)}>
                  {reviewOpen ? 'Hide Answer Review' : 'Review Questions & Explanations'}
                </Button>
                <Button variant="ghost" onClick={resetToSetup}>
                  <RotateCcw className="h-4 w-4" />
                  Take Another Assessment
                </Button>
              </div>
            </Surface>

            {/* Skill-wise Breakdown */}
            <Surface className="p-6">
              <h3 className="font-display text-base font-bold text-ink">
                Skill-by-Skill Breakdown
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {completedRecord.skillWiseResults.map((sk) => (
                  <div key={sk.skill} className="rounded-lg border border-line p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink truncate">{sk.skill}</p>
                      <span className="font-mono text-sm font-bold text-ink tabular-nums">
                        {sk.percentage}%
                      </span>
                    </div>
                    <ProgressBar value={sk.percentage} />
                    <p className="text-xs text-ink-muted tabular-nums">
                      {sk.correct}/{sk.total} correct · Verified level: {sk.verifiedLevel}
                    </p>
                  </div>
                ))}
              </div>
            </Surface>

            {/* Detailed Question Review */}
            {reviewOpen && (
              <Surface className="p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-ink">
                  Detailed Answer Review
                </h3>
                <div className="divide-y divide-line">
                  {(completedRecord.questions || []).map((q, idx) => {
                    const qOptions = Array.isArray(q?.options) ? q.options : [];
                    const userAns = Array.isArray(completedRecord.answers)
                      ? completedRecord.answers[idx]
                      : -1;
                    const correct = userAns === q.correctIndex;
                    return (
                      <div key={q.id || idx} className="py-4 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold text-ink">
                            {idx + 1}. {q.question}
                          </p>
                          {correct ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                          ) : (
                            <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                          )}
                        </div>
                        <p className="text-xs text-ink-muted">
                          Your answer:{' '}
                          <span className={correct ? 'font-semibold text-success' : 'font-semibold text-danger'}>
                            {qOptions[userAns] ?? 'Unanswered'}
                          </span>
                        </p>
                        {!correct && (
                          <p className="text-xs text-ink-muted">
                            Correct answer:{' '}
                            <span className="font-semibold text-success">
                              {qOptions[q.correctIndex] ?? 'N/A'}
                            </span>
                          </p>
                        )}
                        <p className="rounded-lg bg-canvas p-3 text-xs leading-relaxed text-ink">
                          {q.explanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </Surface>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Select, Surface, Textarea } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { CAREER_DATA_SOURCES } from '../../data/dataSources';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
} from '../../data/supportedCareers';
import {
  getLatestAiRecommendation,
  saveAiRecommendation,
} from '../../firebase/firestore';
import {
  requestInterviewEvaluation,
  requestInterviewPrepPack,
} from '../../services/ai/aiClient';
import type {
  InterviewAnswerEvaluation,
  InterviewPrepResponse,
} from '../../schemas/aiSchemas';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function InterviewPrepPage() {
  const { user, studentProfile } = useAuth();
  const { careers, targetCareer, skillGapSummary } = useStudentWorkspace();

  const [selectedCareerId, setSelectedCareerId] = useState(targetCareer.careerId);
  const [pack, setPack] = useState<InterviewPrepResponse | null>(null);
  const [loadingSavedPack, setLoadingSavedPack] = useState(false);
  const [loadingPack, setLoadingPack] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);

  // Expandable key points for technical questions
  const [expandedQ, setExpandedQ] = useState<Record<number, boolean>>({});

  // Practice Answer Evaluator
  const [activeQuestion, setActiveQuestion] = useState<string>('');
  const [answerDraft, setAnswerDraft] = useState<string>('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<InterviewAnswerEvaluation | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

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
    async function loadSavedPack() {
      if (!user) return;
      setLoadingSavedPack(true);
      try {
        const saved = await getLatestAiRecommendation<InterviewPrepResponse>(
          user.uid,
          'interview_prep',
          selectedCareerId
        );
        if (active) {
          setPack(saved);
          if (saved?.technicalQuestions?.[0]) {
            setActiveQuestion(saved.technicalQuestions[0].question);
          }
        }
      } catch {
        if (active) setPack(null);
      } finally {
        if (active) setLoadingSavedPack(false);
      }
    }
    loadSavedPack();
    return () => {
      active = false;
    };
  }, [user, selectedCareerId]);

  const handleGeneratePack = async () => {
    setLoadingPack(true);
    setPackError(null);
    setEvaluation(null);
    try {
      const res = await requestInterviewPrepPack({
        careerId: selectedCareerId,
        careerTitle: activeCareerTitle,
        profileSummary: {
          degree: studentProfile?.degree,
          branch: studentProfile?.branch,
          experience: studentProfile?.experience,
          acquiredSkills: skillGapSummary.items
            .filter((i) => i.gapStatus === 'Already Acquired')
            .map((i) => i.skillName),
        },
      });
      setPack(res);
      if (res.technicalQuestions[0]) {
        setActiveQuestion(res.technicalQuestions[0].question);
      }
      if (user) {
        await saveAiRecommendation(
          user.uid,
          'interview_prep',
          res as unknown as Record<string, unknown>,
          selectedCareerId
        );
      }
      toast.success(`Interview prep pack generated and saved for ${activeCareerTitle}.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to generate interview prep pack right now.';
      setPackError(msg);
      toast.error(msg);
    } finally {
      setLoadingPack(false);
    }
  };

  const handleEvaluateAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    const qText = activeQuestion.trim();
    const aText = answerDraft.trim();
    if (!qText || aText.length < 20) {
      toast.error('Select or enter a question and write at least a 2–3 sentence answer.');
      return;
    }

    setEvaluating(true);
    setEvalError(null);
    try {
      const res = await requestInterviewEvaluation({
        careerTitle: activeCareerTitle,
        question: qText,
        answer: aText,
      });
      setEvaluation(res);
      toast.success(`Answer evaluated: ${res.scoreOutOf10}/10.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not evaluate answer right now.';
      setEvalError(msg);
      toast.error(msg);
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Career Transition & Practice
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Interview & Opportunity Prep
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Practice technical and behavioral questions tailored to your role, get structured AI
              answer feedback out of 10, and refine your resume and portfolio checklist.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-64">
              <Select
                aria-label="Select career for interview prep"
                value={selectedCareerId}
                onChange={(e) => {
                  setSelectedCareerId(e.target.value);
                  setPack(null);
                  setEvaluation(null);
                  setPackError(null);
                }}
              >
                {SUPPORTED_CAREER_OPTIONS.map((opt) => (
                  <option key={opt.careerId} value={opt.careerId}>
                    {opt.title} ({opt.category})
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="accent" disabled={loadingPack} onClick={handleGeneratePack}>
              {loadingPack ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Pack...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {pack ? 'Regenerate Pack' : 'Generate Interview Pack'}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Baseline Role Interview Topics from Verified Knowledge Base */}
        <Surface className="p-5 bg-surface-subtle/50">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Core Interview Topics for {activeCareerTitle}
          </p>
          <p className="mt-1.5 text-sm text-ink">
            {selectedCareer.interviewTopics.join(' · ')}
          </p>
        </Surface>

        {packError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm text-danger">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="text-xs">{packError}</p>
            </div>
            <Button variant="secondary" size="sm" disabled={loadingPack} onClick={handleGeneratePack}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        )}

        {loadingSavedPack && !pack && (
          <Surface className="p-6 flex items-center gap-2.5 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-primary-text" />
            Loading saved interview pack for {activeCareerTitle}...
          </Surface>
        )}

        {/* AI Generated Pack */}
        {pack ? (
          <div className="space-y-6">
            {/* Technical Questions */}
            <Surface className="p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-ink">
                Technical Interview Questions ({pack.technicalQuestions.length})
              </h2>
              <div className="divide-y divide-line">
                {pack.technicalQuestions.map((tq, idx) => {
                  const open = Boolean(expandedQ[idx]);
                  return (
                    <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 flex-1 min-w-0">
                          <p className="text-xs font-semibold text-ink-muted">
                            {tq.topic} · {tq.difficulty}
                          </p>
                          <p className="text-sm font-semibold text-ink">{tq.question}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setActiveQuestion(tq.question);
                              setEvaluation(null);
                              toast.info('Loaded question into the Practice Evaluator below.');
                            }}
                          >
                            Practice This
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setExpandedQ((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                          >
                            Key Points
                            {open ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        </div>
                      </div>
                      {open && (
                        <div className="rounded-lg bg-canvas p-3.5 text-xs text-ink">
                          <p className="font-semibold text-ink-muted mb-1">
                            Interviewer rubric — points to cover:
                          </p>
                          <ul className="space-y-1">
                            {tq.keyPointsToCover.map((kp, i) => (
                              <li key={i}>• {kp}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Surface>

            {/* Behavioral STAR Questions */}
            <Surface className="p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-ink">
                Behavioral & STAR Questions ({pack.behavioralQuestions.length})
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {pack.behavioralQuestions.map((bq, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-line bg-surface-subtle/50 p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">{bq.question}</p>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        <span className="font-semibold text-ink">STAR Guidance:</span>{' '}
                        {bq.starGuidance}
                      </p>
                    </div>
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setActiveQuestion(bq.question);
                          setEvaluation(null);
                          toast.info('Loaded behavioral question into Practice Evaluator.');
                        }}
                      >
                        Practice STAR Response
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Surface>

            {/* Resume, Portfolio & Internship Checklist */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Surface className="p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-ink">
                  Resume Improvements
                </h3>
                <ul className="space-y-2 text-xs leading-relaxed text-ink-muted">
                  {pack.resumeImprovements.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Surface>

              <Surface className="p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-ink">
                  Portfolio Checklist
                </h3>
                <ul className="space-y-2 text-xs leading-relaxed text-ink-muted">
                  {pack.portfolioChecklist.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Surface>

              <Surface className="p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-ink">
                  Internship Prep Tips
                </h3>
                <ul className="space-y-2 text-xs leading-relaxed text-ink-muted">
                  {pack.internshipTips.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Surface>
            </div>
          </div>
        ) : (
          <Surface className="p-8 text-center space-y-3">
            <Briefcase className="mx-auto h-8 w-8 text-ink-muted" />
            <h2 className="font-display text-base font-bold text-ink">
              Generate a Role-Specific Interview Prep Pack
            </h2>
            <p className="mx-auto max-w-lg text-xs leading-relaxed text-ink-muted">
              Click “Generate Interview Pack” above to receive tailored technical questions, STAR
              behavioral prompts, resume tips, and portfolio checkpoints for {selectedCareer.title}.
            </p>
          </Surface>
        )}

        {/* Interactive Practice Answer Evaluator */}
        <Surface className="p-6 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Interactive Mock Feedback
            </p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-ink">
              Practice Answer Evaluator
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Pick a question above or paste any interview prompt, draft your spoken response, and
              get a structured rubric score out of 10.
            </p>
          </div>

          <form onSubmit={handleEvaluateAnswer} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Interview Question
              </label>
              <Textarea
                rows={2}
                className="min-h-[60px]"
                placeholder={`Example: Explain how you would design a scalable ${selectedCareer.title} workflow and handle failures.`}
                value={activeQuestion}
                onChange={(e) => setActiveQuestion(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Your Draft Answer
              </label>
              <Textarea
                rows={4}
                placeholder="Write how you would answer this in a real technical or behavioral interview..."
                value={answerDraft}
                onChange={(e) => setAnswerDraft(e.target.value)}
              />
            </div>

            {evalError && (
              <p className="text-xs font-medium text-danger">{evalError}</p>
            )}

            <Button type="submit" variant="primary" disabled={evaluating}>
              {evaluating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Evaluating Response...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Evaluate My Answer
                </>
              )}
            </Button>
          </form>

          {evaluation && (
            <div className="mt-5 rounded-xl border border-line bg-surface-subtle/50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <p className="font-display text-base font-bold text-ink">
                  AI Interview Evaluation
                </p>
                <span className="font-mono text-2xl font-extrabold text-ink tabular-nums">
                  {evaluation.scoreOutOf10} / 10
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <p className="font-semibold text-success">What Worked Well</p>
                  <ul className="mt-1.5 space-y-1 text-ink">
                    {evaluation.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-primary-text">Gaps to Strengthen</p>
                  <ul className="mt-1.5 space-y-1 text-ink">
                    {evaluation.gapsToImprove.map((g, i) => (
                      <li key={i}>• {g}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-lg bg-surface border border-line p-3.5 text-xs">
                <p className="font-semibold text-ink">Model Answer Outline</p>
                <p className="mt-1 leading-relaxed text-ink-muted">
                  {evaluation.modelAnswerOutline}
                </p>
              </div>
            </div>
          )}
        </Surface>

        {/* Official Career Portals (Honest Attribution — Zero Fake Job Listings) */}
        <Surface className="p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-ink">
            Official Public Career & Opportunity Portals
          </h2>
          <p className="text-xs text-ink-muted">
            CareerPilot AI never fabricates live job openings. Explore verified public portals and
            occupational frameworks directly:
          </p>
          <div className="grid gap-3 md:grid-cols-3 pt-1">
            {CAREER_DATA_SOURCES.filter((s) => isSafeHttpUrl(s.sourceUrl)).map((src) => (
              <a
                key={src.sourceId}
                href={src.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-line bg-surface-subtle/50 p-4 transition-colors hover:border-primary"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">{src.sourceName}</p>
                  <ExternalLink className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                </div>
                <p className="mt-1 text-xs text-ink-muted">{src.sourceType}</p>
                <p className="mt-2 text-[11px] text-ink-muted">{src.licenseInformation}</p>
              </a>
            ))}
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}

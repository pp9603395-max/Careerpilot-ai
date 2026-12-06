import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Surface, Textarea } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import {
  deleteConversation,
  getUserConversations,
  saveConversation,
} from '../../firebase/firestore';
import { requestMentorReply } from '../../services/ai/aiClient';
import type { AiConversationRecord, MentorMessage } from '../../types/career';

const QUICK_PROMPTS = [
  'Which skill should I learn next based on my current gap analysis?',
  'Am I on track with my active learning roadmap and weekly hours?',
  'Which portfolio project should I build next to strengthen my resume?',
  'How should I prepare for an entry-level internship in my target career?',
];

export default function MentorPage() {
  const { user, studentProfile } = useAuth();
  const {
    targetCareer,
    skillGapSummary,
    readiness,
    activeRoadmap,
    assessments,
    userProjects,
  } = useStudentWorkspace();

  const [conversations, setConversations] = useState<AiConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [lastContextUsed, setLastContextUsed] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = async () => {
    if (!user) return;
    setLoadingThreads(true);
    try {
      const list = await getUserConversations(user.uid);
      setConversations(list);
      if (list.length > 0 && !activeConvId) {
        setActiveConvId(list[0].conversationId);
        setMessages(list[0].messages || []);
      }
    } catch {
      // Ignore initial empty state
    } finally {
      setLoadingThreads(false);
    }
  };

  useEffect(() => {
    loadThreads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const studentContextPayload = useMemo(
    () => ({
      studentName: studentProfile?.fullName || user?.displayName || 'Student',
      education: `${studentProfile?.degree || ''} ${studentProfile?.branch || ''}`.trim(),
      weeklyStudyHours: studentProfile?.weeklyStudyHours || 10,
      targetCareer: {
        careerId: targetCareer.careerId,
        title: targetCareer.title,
        category: targetCareer.category,
      },
      readinessIndex: {
        overallScore: readiness.overallScore,
        skillCoverageScore: readiness.skillCoverageScore,
        assessmentEvidenceScore: readiness.assessmentEvidenceScore,
        roadmapCompletionScore: readiness.roadmapCompletionScore,
        projectExecutionScore: readiness.projectExecutionScore,
        immediateAttention: readiness.immediateAttention,
      },
      topSkillGaps: skillGapSummary.items
        .filter((i) => i.gapStatus !== 'Already Acquired')
        .slice(0, 6)
        .map((i) => ({
          skill: i.skillName,
          current: i.currentProficiency,
          required: i.requiredProficiency,
          estimatedHours: i.estimatedHours,
        })),
      acquiredSkills: skillGapSummary.items
        .filter((i) => i.gapStatus === 'Already Acquired')
        .map((i) => i.skillName),
      activeRoadmap: activeRoadmap
        ? {
            careerTitle: activeRoadmap.careerTitle,
            version: activeRoadmap.version,
            durationWeeks: activeRoadmap.durationWeeks,
            completedTasks: activeRoadmap.tasks.filter((t) => t.status === 'completed').length,
            totalTasks: activeRoadmap.tasks.length,
          }
        : null,
      recentAssessments: assessments.slice(0, 3).map((a) => ({
        careerTitle: a.careerTitle,
        score: a.score,
        weaknesses: a.weaknesses,
      })),
      projectsTracked: userProjects.map((p) => ({
        title: p.title,
        status: p.status,
      })),
    }),
    [
      studentProfile,
      user?.displayName,
      targetCareer,
      readiness,
      skillGapSummary,
      activeRoadmap,
      assessments,
      userProjects,
    ]
  );

  const handleNewThread = () => {
    setActiveConvId(null);
    setMessages([]);
    setLastContextUsed([]);
    setErrorMsg(null);
  };

  const handleSelectThread = (conv: AiConversationRecord) => {
    setActiveConvId(conv.conversationId);
    setMessages(conv.messages || []);
    setErrorMsg(null);
  };

  const handleDeleteThread = async (convId: string) => {
    setDeletingConvId(convId);
    try {
      await deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.conversationId !== convId));
      if (activeConvId === convId) {
        handleNewThread();
      }
      setConfirmDeleteConvId(null);
      toast.success('Conversation deleted.');
    } catch {
      toast.error('Failed to delete conversation.');
    } finally {
      setDeletingConvId(null);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    if (!user) return;
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    const priorMessages = messages;
    setInput('');
    setErrorMsg(null);
    setLastFailedPrompt(null);

    const userMsg: MentorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };

    const updatedHistory = [...priorMessages, userMsg];
    setMessages(updatedHistory);
    setSending(true);

    try {
      const response = await requestMentorReply({
        message: text,
        history: priorMessages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        studentContext: studentContextPayload,
      });

      const assistantMsg: MentorMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: new Date().toISOString(),
        suggestedFollowUps: response.suggestedFollowUps,
      };

      const finalMessages = [...updatedHistory, assistantMsg];
      setMessages(finalMessages);
      setLastContextUsed(response.contextUsed || []);

      const existingTitle = conversations.find((c) => c.conversationId === activeConvId)?.title;
      const title = existingTitle || text.slice(0, 60);
      const savedId = await saveConversation(user.uid, activeConvId, title, finalMessages);

      setActiveConvId(savedId);
      const refreshed = await getUserConversations(user.uid);
      setConversations(refreshed);
    } catch (err) {
      // Roll back optimistic message and preserve draft for one-click retry
      setMessages(priorMessages);
      setInput(text);
      setLastFailedPrompt(text);
      const msg =
        err instanceof Error ? err.message : 'Unable to reach AI Career Mentor right now.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  const latestAssistantFollowUps =
    [...messages].reverse().find((m) => m.role === 'assistant')?.suggestedFollowUps || [];

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Context-Aware Career Guidance
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              AI Career Mentor
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Advises using your real target career ({targetCareer.title}), readiness score (
              {readiness.overallScore}/100), skill gaps, roadmap progress, and project tracker.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleNewThread}>
            <Plus className="h-3.5 w-3.5" />
            New Conversation
          </Button>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Conversation History Sidebar */}
          <Surface className="p-4 lg:col-span-3 flex flex-col max-h-[640px]">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted pb-3 border-b border-line">
              Saved Sessions ({conversations.length})
            </p>
            {loadingThreads ? (
              <div className="flex flex-1 items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-primary-text" />
              </div>
            ) : conversations.length === 0 ? (
              <p className="py-6 text-xs text-ink-muted">
                Start a conversation and your mentoring history will save automatically to Cloud
                Firestore.
              </p>
            ) : (
              <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
                {conversations.map((conv) => {
                  const isActive = activeConvId === conv.conversationId;
                  const isConfirming = confirmDeleteConvId === conv.conversationId;
                  const isDeleting = deletingConvId === conv.conversationId;
                  return (
                    <div
                      key={conv.conversationId}
                      className={`group flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs transition-colors ${
                        isActive
                          ? 'bg-primary text-primary-fg font-semibold'
                          : 'text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectThread(conv)}
                        className="min-w-0 flex-1 text-left truncate"
                      >
                        {conv.title}
                      </button>
                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteConvId(conv.conversationId)}
                          className="shrink-0 opacity-60 hover:opacity-100"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteThread(conv.conversationId)}
                            className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-red-700"
                          >
                            {isDeleting ? '...' : 'Del'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteConvId(null)}
                            className={`text-[10px] ${isActive ? 'text-slate-300' : 'text-ink-muted'}`}
                          >
                            No
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-ink-muted">
              Advisory disclaimer: AI mentoring supports learning strategy and skill planning; it
              does not guarantee employment or offer official legal/HR advice.
            </div>
          </Surface>

          {/* Main Chat Workspace */}
          <Surface className="lg:col-span-9 flex flex-col h-[640px] overflow-hidden">
            {/* Active Context Strip */}
            <div className="border-b border-line bg-surface-subtle/50 px-5 py-3 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-semibold text-ink">Live Context Connected:</span>{' '}
                {targetCareer.title} · {skillGapSummary.missingCount + skillGapSummary.needsImprovementCount}{' '}
                open skill gaps · {assessments.length} quiz scores
              </span>
              {lastContextUsed.length > 0 && (
                <span className="text-[11px] text-primary-text">
                  Referenced: {lastContextUsed.slice(0, 3).join(' · ')}
                </span>
              )}
            </div>

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center max-w-lg mx-auto space-y-5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-fg">
                    <MessageSquare className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-ink">
                      Ask your CareerPilot Mentor
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      Every answer adapts to your {targetCareer.title} rubric, completed roadmap
                      tasks, and real assessment scores. Pick a starting prompt or type your own.
                    </p>
                  </div>
                  <div className="grid w-full gap-2 sm:grid-cols-2">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => handleSend(qp)}
                        className="rounded-xl border border-line bg-surface-subtle/50 p-3 text-left text-xs font-medium text-ink transition-colors hover:border-primary hover:bg-surface"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-primary text-primary-fg'
                            : 'border border-line bg-surface-subtle/50 text-ink'
                        }`}
                      >
                        <p
                          className={`mb-1 text-[11px] font-semibold ${
                            m.role === 'user' ? 'text-indigo-300' : 'text-ink-muted'
                          }`}
                        >
                          {m.role === 'user' ? 'You' : 'CareerPilot AI Mentor'}
                        </p>
                        {m.content}
                      </div>
                    </div>
                  ))}
                  {sending && (
                    <div className="flex justify-start">
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-surface-subtle/50 px-4 py-3 text-xs text-ink-muted">
                        <Loader2 className="h-4 w-4 animate-spin text-primary-text" />
                        Reviewing your career workspace and composing guidance...
                      </div>
                    </div>
                  )}
                  <div ref={bottomRef} />
                </>
              )}
            </div>

            {errorMsg && (
              <div className="mx-5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {lastFailedPrompt && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={sending}
                    onClick={() => handleSend(lastFailedPrompt)}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </Button>
                )}
              </div>
            )}

            {/* Suggested Follow-Ups */}
            {latestAssistantFollowUps.length > 0 && !sending && (
              <div className="border-t border-line bg-surface-subtle/50 px-5 py-2.5 flex flex-wrap items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-primary-text shrink-0" />
                {latestAssistantFollowUps.slice(0, 3).map((fu, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSend(fu)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink hover:border-primary transition-colors"
                  >
                    {fu}
                  </button>
                ))}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="border-t border-line bg-surface p-4 flex items-end gap-3"
            >
              <Textarea
                rows={2}
                className="min-h-[52px] max-h-32 resize-none"
                placeholder="Ask about your next skill, roadmap pacing, project architecture, or internship readiness..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              <Button type="submit" variant="accent" size="lg" disabled={sending || !input.trim()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </Button>
            </form>
          </Surface>
        </div>
      </div>
    </AppShell>
  );
}

import { auth } from '../../firebase/firebase';
import type {
  AssessmentFeedbackResponse,
  AssessmentGenerateResponse,
  CareerRecommendationsResponse,
  InterviewAnswerEvaluation,
  InterviewPrepResponse,
  MentorResponse,
  ProjectRecommendationsResponse,
  RoadmapAiResponse,
  SkillGapAiExplanation,
} from '../../schemas/aiSchemas';
import type {
  DynamicCareerData,
  RoadmapMilestone,
  RoadmapTask,
  SupportedCareerOption,
} from '../../types/career';

async function executeAuthPost(endpoint: string, body: unknown, forceRefresh: boolean) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to access AI features.');
  }
  const token = await user.getIdToken(forceRefresh);
  try {
    return await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Network error while contacting the server. Check your connection and retry.');
  }
}

async function authPost<T>(endpoint: string, body: unknown): Promise<T> {
  let response = await executeAuthPost(endpoint, body, false);

  // Gracefully recover from an expired Firebase session token by refreshing once
  if (response.status === 401 && auth.currentUser) {
    response = await executeAuthPost(endpoint, body, true);
  }

  const rawText = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (rawText.trim()) {
    try {
      const json = JSON.parse(rawText);
      if (json && typeof json === 'object') {
        parsed = json as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Your session expired. Please sign in again to continue.');
    }
    throw new Error(
      typeof parsed?.error === 'string'
        ? parsed.error
        : `AI request failed (${response.status}). Please retry.`
    );
  }

  if (!parsed) {
    throw new Error('AI service returned an unexpected response. Please retry.');
  }

  return parsed as T;
}

export type ResolveCareerApiResponse =
  | {
      matched: true;
      career: DynamicCareerData;
    }
  | {
      matched: false;
      apiError?: boolean;
      retryable?: boolean;
      query?: string;
      message?: string;
      error?: string;
      suggestions?: { careerId: string; title: string }[];
    };

export async function fetchSupportedCareerRoles(): Promise<SupportedCareerOption[]> {
  const res = await fetch('/api/careers/roles');
  if (!res.ok) throw new Error('Unable to load supported career roles.');
  const data = (await res.json()) as { roles: SupportedCareerOption[] };
  return data.roles || [];
}

export async function resolveCareerFromApi(
  query: string,
  options?: { uri?: string; title?: string }
): Promise<ResolveCareerApiResponse> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (options?.uri) params.set('uri', options.uri);
  if (options?.title) params.set('title', options.title);

  const res = await fetch(`/api/careers/resolve?${params.toString()}`);
  const rawText = await res.text();
  let json: ResolveCareerApiResponse | null = null;
  try {
    json = JSON.parse(rawText) as ResolveCareerApiResponse;
  } catch {
    json = null;
  }

  if (res.ok && json && json.matched) {
    return json;
  }

  if (json && !json.matched) {
    return {
      ...json,
      apiError: json.apiError || res.status >= 500,
      retryable: json.retryable ?? res.status >= 500,
      message: json.message || json.error || 'No matching career data found.',
    };
  }

  return {
    matched: false,
    apiError: true,
    retryable: true,
    error: `Career data API request failed (${res.status}). Please retry.`,
    message: `Career data API request failed (${res.status}). Please retry.`,
  };
}

export async function requestCareerRecommendations(payload: {
  profile: Record<string, unknown>;
  assessments: Record<string, unknown>[];
}): Promise<CareerRecommendationsResponse> {
  return authPost<CareerRecommendationsResponse>('/api/ai/recommendations', payload);
}

export async function requestSkillGapExplanation(payload: {
  careerId: string;
  careerTitle?: string;
  careerUri?: string;
  careerData?: DynamicCareerData;
  profile: Record<string, unknown>;
  computedGaps: Record<string, unknown>[];
  coverageScore: number;
}): Promise<SkillGapAiExplanation> {
  return authPost<SkillGapAiExplanation>('/api/ai/skill-gap', payload);
}

export interface GeneratedRoadmapPayload extends Omit<RoadmapAiResponse, 'milestones' | 'tasks'> {
  careerId?: string;
  careerTitle?: string;
  careerOfficialTitle?: string;
  careerSource?: string;
  careerUri?: string;
  careerDescription?: string;
  milestones: RoadmapMilestone[];
  tasks: RoadmapTask[];
}

export async function requestPersonalizedRoadmap(payload: {
  careerId: string;
  careerTitle?: string;
  careerUri?: string;
  careerData?: DynamicCareerData;
  profile: Record<string, unknown>;
  missingSkills: string[];
  partialSkills?: string[];
  existingSkills: string[];
  weeklyStudyHours: number;
  targetWeeks?: number;
  adaptationReason?: string;
  assessmentSummary?: string;
}): Promise<GeneratedRoadmapPayload> {
  return authPost<GeneratedRoadmapPayload>('/api/ai/roadmap', payload);
}

export async function requestGeneratedAssessment(payload: {
  careerId: string;
  careerTitle?: string;
  focusSkill?: string;
  experienceLevel?: string;
  existingSkills?: string[];
}): Promise<AssessmentGenerateResponse> {
  return authPost<AssessmentGenerateResponse>('/api/ai/assessment/generate', payload);
}

export async function requestAssessmentFeedback(payload: {
  careerTitle: string;
  score: number;
  skillWiseResults: { skill: string; correct: number; total: number; percentage: number }[];
}): Promise<AssessmentFeedbackResponse> {
  return authPost<AssessmentFeedbackResponse>('/api/ai/assessment/feedback', payload);
}

export async function requestProjectRecommendations(payload: {
  careerId: string;
  careerTitle?: string;
  existingSkills: string[];
  missingSkills: string[];
  completedTaskTitles: string[];
}): Promise<ProjectRecommendationsResponse> {
  return authPost<ProjectRecommendationsResponse>('/api/ai/projects', payload);
}

export async function requestMentorReply(payload: {
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  studentContext: Record<string, unknown>;
}): Promise<MentorResponse> {
  return authPost<MentorResponse>('/api/ai/mentor', payload);
}

export async function requestInterviewPrepPack(payload: {
  careerId: string;
  careerTitle?: string;
  profileSummary?: Record<string, unknown>;
}): Promise<InterviewPrepResponse> {
  return authPost<InterviewPrepResponse>('/api/ai/interview-prep', payload);
}

export async function requestInterviewEvaluation(payload: {
  careerTitle: string;
  question: string;
  answer: string;
}): Promise<InterviewAnswerEvaluation> {
  return authPost<InterviewAnswerEvaluation>('/api/ai/interview-evaluate', payload);
}

export async function fetchDataSourceStatuses() {
  const res = await fetch('/api/sources/status');
  if (!res.ok) throw new Error('Unable to load data source statuses.');
  return res.json();
}

export async function searchLiveEscoApi(query: string) {
  const res = await fetch(`/api/sources/esco/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error('Unable to query ESCO API.');
  return res.json() as Promise<{
    live: boolean;
    query: string;
    results: { uri: string; title: string; code?: string; description?: string }[];
    sourceUrl: string;
    note?: string;
  }>;
}

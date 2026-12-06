import { Router, Request, Response } from 'express';
import { Type } from '@google/genai';
import { z } from 'zod';
import { requireFirebaseAuth } from '../middleware/auth.js';
import { formatGeminiHttpError, generateStructuredJson } from '../ai/geminiClient.js';
import { CAREER_CATALOG, getCareerById } from '../../src/data/careerCatalog.js';
import { SUPPORTED_CAREER_OPTIONS } from '../../src/data/supportedCareers.js';
import {
  CareerApiUnavailableError,
  resolveDynamicCareer,
} from '../services/careerSources.js';
import {
  AssessmentFeedbackResponseSchema,
  AssessmentGenerateResponseSchema,
  CareerRecommendationsResponseSchema,
  InterviewAnswerEvaluationSchema,
  InterviewPrepResponseSchema,
  MentorResponseSchema,
  ProjectRecommendationsResponseSchema,
  RoadmapAiResponseSchema,
  SkillGapAiExplanationSchema,
} from '../../src/schemas/aiSchemas.js';

const router = Router();
router.use(requireFirebaseAuth);

// Sliding-window per-user rate limiter to protect Gemini quotas and prevent duplicate bursts
const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX_REQUESTS = 25;
const aiRateBuckets = new Map<string, number[]>();

router.use((req: Request, res: Response, next) => {
  const uid = req.authUser?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const now = Date.now();
  const windowStart = now - AI_RATE_LIMIT_WINDOW_MS;
  const recent = (aiRateBuckets.get(uid) || []).filter((ts) => ts > windowStart);

  if (recent.length >= AI_RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      error: `Too many AI requests. Please wait ${retryAfterSeconds} seconds and try again.`,
    });
    return;
  }

  recent.push(now);
  aiRateBuckets.set(uid, recent);
  // Periodically prune stale buckets if map grows
  if (aiRateBuckets.size > 500) {
    for (const [key, timestamps] of aiRateBuckets.entries()) {
      if (timestamps.every((ts) => ts <= windowStart)) {
        aiRateBuckets.delete(key);
      }
    }
  }
  next();
});

const ProfilePayloadSchema = z.object({
  profile: z.record(z.string(), z.unknown()),
  assessments: z.array(z.record(z.string(), z.unknown())).max(30).optional().default([]),
});

const DynamicCareerPayloadSchema = z.object({
  careerId: z.string().min(1),
  requestedTitle: z.string().min(1),
  officialTitle: z.string().min(1),
  code: z.string().optional(),
  uri: z.string().optional(),
  description: z.string().min(1),
  essentialSkills: z
    .array(
      z.object({
        name: z.string().min(1),
        type: z.enum(['skill', 'knowledge', 'technology']).optional(),
        importance: z.enum(['Essential', 'Optional']).optional(),
        source: z.string().optional(),
      })
    )
    .default([]),
  essentialKnowledge: z
    .array(
      z.object({
        name: z.string().min(1),
        type: z.enum(['skill', 'knowledge', 'technology']).optional(),
        importance: z.enum(['Essential', 'Optional']).optional(),
        source: z.string().optional(),
      })
    )
    .default([]),
  optionalSkills: z
    .array(
      z.object({
        name: z.string().min(1),
        type: z.enum(['skill', 'knowledge', 'technology']).optional(),
        importance: z.enum(['Essential', 'Optional']).optional(),
        source: z.string().optional(),
      })
    )
    .default([]),
  source: z
    .object({
      provider: z.string(),
      occupationUrl: z.string().optional(),
      endpoint: z.string().optional(),
    })
    .optional(),
});

type VerifiedApiCareerContext = {
  careerId: string;
  title: string;
  officialTitle: string;
  code?: string;
  uri?: string;
  description: string;
  essentialSkills: string[];
  essentialKnowledge: string[];
  optionalSkills: string[];
  sourceProvider: string;
  sourceUrl?: string;
};

async function ensureLiveCareerContext(params: {
  careerId: string;
  careerTitle?: string;
  careerUri?: string;
  careerData?: z.infer<typeof DynamicCareerPayloadSchema>;
}): Promise<
  | { ok: true; context: VerifiedApiCareerContext }
  | { ok: false; status: number; message: string; suggestions?: { careerId: string; title: string }[] }
> {
  // If client passed valid live API careerData containing actual ESCO/O*NET competencies, use it directly
  if (
    params.careerData &&
    (params.careerData.essentialSkills.length > 0 ||
      params.careerData.essentialKnowledge.length > 0)
  ) {
    return {
      ok: true,
      context: {
        careerId: params.careerData.careerId,
        title: params.careerData.requestedTitle,
        officialTitle: params.careerData.officialTitle,
        code: params.careerData.code,
        uri: params.careerData.uri,
        description: params.careerData.description,
        essentialSkills: params.careerData.essentialSkills.map((s) => s.name),
        essentialKnowledge: params.careerData.essentialKnowledge.map((k) => k.name),
        optionalSkills: params.careerData.optionalSkills.map((s) => s.name),
        sourceProvider: params.careerData.source?.provider || 'ESCO REST API',
        sourceUrl: params.careerData.source?.occupationUrl || params.careerData.uri,
      },
    };
  }

  // Otherwise resolve live from ESCO / O*NET APIs on the server (never fabricating skills)
  const lookupTerm = (params.careerTitle || params.careerId).trim();
  try {
    const resolved = await resolveDynamicCareer(lookupTerm, {
      uri: params.careerUri,
      requestedTitleOverride: params.careerTitle,
    });

    if (!resolved.matched) {
      return {
        ok: false,
        status: 404,
        message: resolved.message,
        suggestions: resolved.suggestions,
      };
    }

    const c = resolved.career;
    return {
      ok: true,
      context: {
        careerId: c.careerId,
        title: c.requestedTitle,
        officialTitle: c.officialTitle,
        code: c.code,
        uri: c.uri,
        description: c.description,
        essentialSkills: c.essentialSkills.map((s) => s.name),
        essentialKnowledge: c.essentialKnowledge.map((k) => k.name),
        optionalSkills: c.optionalSkills.map((s) => s.name),
        sourceProvider: c.source.provider,
        sourceUrl: c.source.occupationUrl,
      },
    };
  } catch (err) {
    if (err instanceof CareerApiUnavailableError) {
      return { ok: false, status: err.statusCode, message: err.message };
    }
    return {
      ok: false,
      status: 502,
      message: 'Failed to retrieve live career competency data from ESCO/O*NET API. Please retry.',
    };
  }
}

// 1. AI Career Recommendations (Multi-Career, Role-Specific)
router.post('/recommendations', async (req: Request, res: Response) => {
  const parsed = ProfilePayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid student profile payload.' });
    return;
  }

  const catalogById = new Map(CAREER_CATALOG.map((c) => [c.careerId, c]));
  const availableRolesSummary = SUPPORTED_CAREER_OPTIONS.map((opt) => {
    const cat = catalogById.get(opt.careerId);
    return {
      careerId: opt.careerId,
      title: opt.title,
      category: opt.category,
      ...(cat
        ? {
            experienceLevel: cat.experienceLevel,
            typicalWeeksAt10Hrs: cat.estimatedLearningDuration.typicalWeeksAt10Hrs,
          }
        : {}),
    };
  });

  // If the student has a target career in their profile, enrich with live ESCO/O*NET competencies
  const profileGoals = parsed.data.profile.careerGoals as
    | { targetCareerId?: string; targetCareerTitle?: string }
    | undefined;
  let targetCareerApiContext: VerifiedApiCareerContext | null = null;
  if (profileGoals?.targetCareerTitle || profileGoals?.targetCareerId) {
    const live = await ensureLiveCareerContext({
      careerId: profileGoals.targetCareerId || '',
      careerTitle: profileGoals.targetCareerTitle,
    });
    if (live.ok) {
      targetCareerApiContext = live.context;
    }
  }

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are CareerPilot AI's senior career advisor. Analyze the student's actual profile, education, skills, interests, projects, target career goal, and verified assessment results against the provided list of supported technology career roles.
Rules:
- ONLY recommend careerId values from the provided SUPPORTED CAREER ROLES list.
- Tailor prioritySkills and missingSkills strictly to EACH specific career role (e.g., Data Scientist -> Python, Statistics, SQL, Machine Learning, Data Visualization, Model Evaluation; Cybersecurity Analyst -> Networking, Linux, Security Fundamentals, SIEM, Threat Detection, Incident Response; Cloud Engineer -> Linux, Networking, Cloud Platforms, IAM, Containers, Infrastructure as Code).
- NEVER reuse Full Stack Developer or web development skills for non-web roles unless genuinely required by that role.
- Ground every explanation in the student's actual skills, interests, career goals, and assessment evidence.
- Never fabricate salary figures, placement guarantees, or external statistics.
- Return top 3 recommended careers and 3 alternative suggestions.`,
      prompt: `STUDENT PROFILE:\n${JSON.stringify(parsed.data.profile)}\n\nRECENT ASSESSMENTS:\n${JSON.stringify(parsed.data.assessments.slice(0, 5))}\n\n${
        targetCareerApiContext
          ? `LIVE ESCO/O*NET DATA FOR STUDENT'S TARGET CAREER (${targetCareerApiContext.title}):\nOfficial Occupation: ${targetCareerApiContext.officialTitle} (${targetCareerApiContext.code || 'N/A'})\nDescription: ${targetCareerApiContext.description}\nEssential Skills: ${targetCareerApiContext.essentialSkills.slice(0, 14).join(', ')}\nEssential Knowledge: ${targetCareerApiContext.essentialKnowledge.slice(0, 12).join(', ')}\n\n`
          : ''
      }SUPPORTED CAREER ROLES:\n${JSON.stringify(availableRolesSummary)}`,
      schema: CareerRecommendationsResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          topRecommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                careerId: { type: Type.STRING },
                recommendedCareer: { type: Type.STRING },
                matchScore: { type: Type.NUMBER },
                reasoning: { type: Type.STRING },
                profileFactorsUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
                existingStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                prioritySkills: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      priority: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                      estimatedHours: { type: Type.NUMBER },
                    },
                    required: ['name', 'priority', 'estimatedHours'],
                  },
                },
                difficultyLevel: {
                  type: Type.STRING,
                  enum: ['Beginner-Friendly', 'Moderate', 'Challenging'],
                },
                estimatedWeeks: { type: Type.NUMBER },
                nextAction: { type: Type.STRING },
              },
              required: [
                'careerId',
                'recommendedCareer',
                'matchScore',
                'reasoning',
                'existingStrengths',
                'missingSkills',
                'prioritySkills',
                'difficultyLevel',
                'estimatedWeeks',
                'nextAction',
              ],
            },
          },
          alternativeSuggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                careerId: { type: Type.STRING },
                title: { type: Type.STRING },
                whyConsider: { type: Type.STRING },
              },
              required: ['careerId', 'title', 'whyConsider'],
            },
          },
        },
        required: ['summary', 'topRecommendations', 'alternativeSuggestions'],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 2. Dynamic AI Skill Gap Explanation & Prioritization (Grounded in Live ESCO/O*NET API Data)
router.post('/skill-gap', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerId: z.string().min(1),
    careerTitle: z.string().min(1).max(140).optional(),
    careerUri: z.string().optional(),
    careerData: DynamicCareerPayloadSchema.optional(),
    profile: z.record(z.string(), z.unknown()),
    computedGaps: z.array(z.record(z.string(), z.unknown())).min(1),
    coverageScore: z.number().min(0).max(100),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid skill-gap analysis request.' });
    return;
  }

  const liveCareer = await ensureLiveCareerContext({
    careerId: parsed.data.careerId,
    careerTitle: parsed.data.careerTitle,
    careerUri: parsed.data.careerUri,
    careerData: parsed.data.careerData,
  });

  if (!liveCareer.ok) {
    res.status(liveCareer.status).json({
      error: liveCareer.message,
      ...(liveCareer.suggestions ? { suggestions: liveCareer.suggestions } : {}),
    });
    return;
  }

  const career = liveCareer.context;

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are CareerPilot AI's Skill-Gap Analyst.
CRITICAL RULES:
- The required skills and knowledge come directly from the live ${career.sourceProvider} API for "${career.title}" (official occupation: "${career.officialTitle}").
- DO NOT invent unrelated skills or reuse Full Stack Developer / web development advice for other careers.
- DO NOT contradict the deterministically computed gap statuses.
- For every skill in COMPUTED SKILL GAPS, explain specifically why it matters for a ${career.title}, prioritize it by career relevance (High, Medium, Low), and provide a concrete, role-specific practical exercise and actionable next step.
- Also provide 4 to 6 concise careerSpecificRecommendations tailored specifically to becoming a ${career.title} based on the user's current skills and gaps.`,
      prompt: `SELECTED CAREER: ${career.title}
OFFICIAL API OCCUPATION: ${career.officialTitle} (${career.code || 'N/A'})
CAREER DATA SOURCE: ${career.sourceProvider}
OCCUPATION DESCRIPTION: ${career.description}
API ESSENTIAL SKILLS: ${career.essentialSkills.join(', ')}
API ESSENTIAL KNOWLEDGE: ${career.essentialKnowledge.join(', ')}
STUDENT PROFILE & EXISTING SKILLS: ${JSON.stringify(parsed.data.profile)}
SKILL COVERAGE SCORE: ${parsed.data.coverageScore}%
COMPUTED SKILL GAPS (from API competencies vs student profile/assessments):
${JSON.stringify(parsed.data.computedGaps.slice(0, 24))}`,
      schema: SkillGapAiExplanationSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          explainabilityNote: { type: Type.STRING },
          immediateFocus: { type: Type.STRING },
          learningStrategy: { type: Type.STRING },
          careerSpecificRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          skillGuidance: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                skillName: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                whyItMatters: { type: Type.STRING },
                actionableNextStep: { type: Type.STRING },
                practicalExercise: { type: Type.STRING },
              },
              required: ['skillName', 'priority', 'whyItMatters', 'actionableNextStep', 'practicalExercise'],
            },
          },
        },
        required: [
          'executiveSummary',
          'explainabilityNote',
          'immediateFocus',
          'learningStrategy',
          'careerSpecificRecommendations',
          'skillGuidance',
        ],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 3. Dynamic Personalized Multi-Career Learning Roadmap Generation
router.post('/roadmap', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerId: z.string().min(1),
    careerTitle: z.string().min(1).max(140).optional(),
    careerUri: z.string().optional(),
    careerData: DynamicCareerPayloadSchema.optional(),
    profile: z.record(z.string(), z.unknown()),
    missingSkills: z.array(z.string()).default([]),
    partialSkills: z.array(z.string()).default([]),
    existingSkills: z.array(z.string()).default([]),
    weeklyStudyHours: z.number().min(2).max(60),
    targetWeeks: z.number().int().min(4).max(52).optional(),
    adaptationReason: z.string().max(400).optional(),
    assessmentSummary: z.string().max(1000).optional(),
  });

  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid roadmap generation payload.' });
    return;
  }

  const liveCareer = await ensureLiveCareerContext({
    careerId: parsed.data.careerId,
    careerTitle: parsed.data.careerTitle,
    careerUri: parsed.data.careerUri,
    careerData: parsed.data.careerData,
  });

  if (!liveCareer.ok) {
    res.status(liveCareer.status).json({
      error: liveCareer.message,
      ...(liveCareer.suggestions ? { suggestions: liveCareer.suggestions } : {}),
    });
    return;
  }

  const career = liveCareer.context;
  const localCatalogMatch = getCareerById(career.careerId);

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are CareerPilot AI's Learning Architect. Create a deeply personalized, strictly role-specific weekly learning roadmap for "${career.title}".

CRITICAL MULTI-CAREER RULES:
1. Build the ENTIRE roadmap specifically for "${career.title}" grounded in the live ${career.sourceProvider} occupation "${career.officialTitle}" and its retrieved skills/knowledge.
2. NEVER reuse generic Full Stack Developer / web frontend topics unless "${career.title}" is actually a web/full-stack role.
3. Skip basics the user already demonstrates proficiency in; concentrate study time on MISSING and PARTIAL skill gaps.
4. Structure exactly 4 progressive career-specific stages (stageIndex 1..4) progressing across Beginner, Intermediate, and Advanced levels where appropriate.
5. Each stage (milestone) MUST include:
   - level ("Beginner" | "Intermediate" | "Advanced")
   - weekRange (e.g. "Weeks 1-3")
   - title (specific to ${career.title})
   - objectives (weekly learning objectives)
   - skillsCovered (referencing the ESCO/O*NET competencies and relevant technical skills)
   - tools (real industry tools & technologies used by a ${career.title})
   - completionCriteria (clear verifiable completion criteria)
   - deliverable (concrete career-relevant milestone artifact)
6. Create 12 to 16 concrete tasks distributed across stages 1..4, each with:
   - taskId ("task-1".."task-16"), stageIndex, weekLabel, title, description, skill, tools, practicalExercise, estimatedHours, taskType ("learn" | "exercise" | "project" | "assessment"), and 1-2 real official https:// learning resources (only genuine official documentation / authoritative free platforms like python.org, scikit-learn.org, docs.docker.com, kubernetes.io, owasp.org, csrc.nist.gov, developer.mozilla.org, postgresql.org, linuxfoundation.org, etc. — never invent fake URLs).
7. Calibrate total durationWeeks and task estimatedHours accurately to the user's ${parsed.data.weeklyStudyHours} hours/week availability.
8. Include a dedicated finalProject (final career-readiness capstone project) specifically tailored to "${career.title}" with title, description, deliverables, technologies, evaluationCriteria, and estimatedHours.
9. Never promise employment; frame duration as a realistic preparation timeline.`,
      prompt: `1. SELECTED CAREER TITLE & API DESCRIPTION:
- Selected Role: ${career.title}
- Official API Occupation: ${career.officialTitle} (Code: ${career.code || 'N/A'})
- Data Source: ${career.sourceProvider}
- Occupation Description: ${career.description}

2. CAREER SKILLS & KNOWLEDGE RETRIEVED FROM ESCO/O*NET API:
- Essential Skills: ${career.essentialSkills.join(', ') || 'None returned'}
- Essential Knowledge: ${career.essentialKnowledge.join(', ') || 'None returned'}
- Optional Skills: ${career.optionalSkills.slice(0, 14).join(', ') || 'None'}

3. USER EDUCATION & EXPERIENCE:
${JSON.stringify({
  education: parsed.data.profile.education,
  degree: parsed.data.profile.degree,
  branch: parsed.data.profile.branch,
  academicYear: parsed.data.profile.academicYear,
  experienceLevel: parsed.data.profile.experienceLevel,
  experience: parsed.data.profile.experience,
})}

4. USER EXISTING SKILLS & PROFICIENCY LEVELS:
${JSON.stringify({
  technicalSkills: parsed.data.profile.technicalSkills || [],
  acquiredForRole: parsed.data.existingSkills,
})}

5. IDENTIFIED SKILL GAPS:
- Missing Skills (Not Yet Learned): ${parsed.data.missingSkills.join(', ') || 'None'}
- Partial Skills (Needs Improvement): ${parsed.data.partialSkills.join(', ') || 'None'}

6. AVAILABLE WEEKLY LEARNING HOURS & TIMELINE:
- Weekly Study Hours: ${parsed.data.weeklyStudyHours} hours/week
- Requested Timeline: ${parsed.data.targetWeeks ? `${parsed.data.targetWeeks} weeks` : 'Compute realistic durationWeeks based on weekly hours and skill gaps'}

7. USER LEARNING GOALS & CONTEXT:
- Career Goals: ${JSON.stringify(parsed.data.profile.careerGoals || {})}
- Learning Preferences: ${JSON.stringify(parsed.data.profile.learningPreferences || parsed.data.profile.learningStyle || {})}
- Assessment Context: ${parsed.data.assessmentSummary || 'No assessment taken yet'}
- Adaptation Note: ${parsed.data.adaptationReason || 'Initial personalized roadmap generation'}`,
      schema: RoadmapAiResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          durationWeeks: { type: Type.INTEGER },
          overview: { type: Type.STRING },
          aiReasoning: { type: Type.STRING },
          milestones: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                milestoneId: { type: Type.STRING },
                stageIndex: { type: Type.INTEGER },
                level: { type: Type.STRING, enum: ['Beginner', 'Intermediate', 'Advanced'] },
                weekRange: { type: Type.STRING },
                title: { type: Type.STRING },
                objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                skillsCovered: { type: Type.ARRAY, items: { type: Type.STRING } },
                tools: { type: Type.ARRAY, items: { type: Type.STRING } },
                completionCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
                deliverable: { type: Type.STRING },
              },
              required: [
                'milestoneId',
                'stageIndex',
                'level',
                'weekRange',
                'title',
                'objectives',
                'skillsCovered',
                'tools',
                'completionCriteria',
                'deliverable',
              ],
            },
          },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                stageIndex: { type: Type.INTEGER },
                weekLabel: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                skill: { type: Type.STRING },
                tools: { type: Type.ARRAY, items: { type: Type.STRING } },
                practicalExercise: { type: Type.STRING },
                estimatedHours: { type: Type.NUMBER },
                taskType: { type: Type.STRING, enum: ['learn', 'exercise', 'project', 'assessment'] },
                dueDateLabel: { type: Type.STRING },
                resources: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      url: { type: Type.STRING },
                      provider: { type: Type.STRING },
                    },
                    required: ['title', 'url', 'provider'],
                  },
                },
              },
              required: [
                'taskId',
                'stageIndex',
                'weekLabel',
                'title',
                'description',
                'skill',
                'tools',
                'practicalExercise',
                'estimatedHours',
                'taskType',
                'resources',
              ],
            },
          },
          finalProject: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              deliverables: { type: Type.ARRAY, items: { type: Type.STRING } },
              technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
              evaluationCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
              estimatedHours: { type: Type.NUMBER },
            },
            required: [
              'title',
              'description',
              'deliverables',
              'technologies',
              'evaluationCriteria',
              'estimatedHours',
            ],
          },
        },
        required: ['durationWeeks', 'overview', 'aiReasoning', 'milestones', 'tasks', 'finalProject'],
      },
    });

    const fallbackCareerResources = (localCatalogMatch?.learningResources || [])
      .slice(0, 2)
      .map((r) => ({ title: r.title, url: r.url, provider: r.provider }));

    const enrichedTasks = result.tasks.map((task, idx) => {
      const safeId = `task-${idx + 1}`;
      const validTaskResources = (task.resources || []).slice(0, 3);
      return {
        ...task,
        taskId: safeId,
        resources: validTaskResources.length > 0 ? validTaskResources : fallbackCareerResources,
        status: 'not_started' as const,
      };
    });

    const enrichedMilestones = result.milestones.map((m, idx) => ({
      ...m,
      milestoneId: `milestone-${idx + 1}`,
      completed: false,
    }));

    res.json({
      ...result,
      careerId: career.careerId,
      careerTitle: career.title,
      careerOfficialTitle: career.officialTitle,
      careerSource: `${career.sourceProvider}${career.code ? ` · ${career.code}` : ''}`,
      careerUri: career.uri,
      careerDescription: career.description,
      milestones: enrichedMilestones,
      tasks: enrichedTasks,
    });
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 4. Generate Personalized Skill Assessment (Supports Any ESCO/O*NET Resolved Role)
router.post('/assessment/generate', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerId: z.string().min(1),
    careerTitle: z.string().max(140).optional(),
    focusSkill: z.string().max(100).optional(),
    experienceLevel: z.string().max(60).optional(),
    existingSkills: z.array(z.string()).optional().default([]),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assessment generation request.' });
    return;
  }

  const liveCareer = await ensureLiveCareerContext({
    careerId: parsed.data.careerId,
    careerTitle: parsed.data.careerTitle,
  });

  if (!liveCareer.ok) {
    res.status(liveCareer.status).json({ error: liveCareer.message });
    return;
  }

  const career = liveCareer.context;
  const targetSkills = parsed.data.focusSkill
    ? [parsed.data.focusSkill]
    : [...career.essentialSkills, ...career.essentialKnowledge].slice(0, 8);

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are a technical assessment author for CareerPilot AI.
Generate exactly 8 high-quality, unambiguous assessment questions testing genuine applied understanding for "${career.title}" (${career.officialTitle}).
Include a mix of question types: "multiple_choice", "scenario", "technical", and "problem_solving".
Each question must have exactly 4 distinct options, a valid 0-based correctIndex (0..3), a clear technical explanation, and be tagged with one of the target skills.`,
      prompt: `CAREER: ${career.title}
OFFICIAL OCCUPATION: ${career.officialTitle}
DESCRIPTION: ${career.description}
SKILLS TO TEST (from ${career.sourceProvider}): ${targetSkills.join(', ')}
STUDENT LEVEL: ${parsed.data.experienceLevel || 'Student / Entry-to-Intermediate'}
SELF-REPORTED SKILLS: ${parsed.data.existingSkills.join(', ') || 'None specified'}`,
      schema: AssessmentGenerateResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          careerId: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                skill: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ['multiple_choice', 'scenario', 'technical', 'problem_solving'],
                },
                difficulty: { type: Type.STRING, enum: ['Beginner', 'Intermediate', 'Advanced'] },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
              required: [
                'id',
                'skill',
                'type',
                'difficulty',
                'question',
                'options',
                'correctIndex',
                'explanation',
              ],
            },
          },
        },
        required: ['careerId', 'questions'],
      },
    });

    res.json({
      careerId: career.careerId,
      questions: result.questions.map((q, idx) => ({ ...q, id: `q-${idx + 1}` })),
    });
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 5. Assessment AI Feedback
router.post('/assessment/feedback', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerTitle: z.string().min(1),
    score: z.number().min(0).max(100),
    skillWiseResults: z.array(
      z.object({
        skill: z.string(),
        correct: z.number(),
        total: z.number(),
        percentage: z.number(),
      })
    ),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assessment feedback payload.' });
    return;
  }

  try {
    const result = await generateStructuredJson({
      systemInstruction:
        'You are an encouraging, precise technical evaluator. Summarize the student’s verified skill assessment results transparently, identifying real strengths, weaknesses, and 3 concrete next steps.',
      prompt: `CAREER: ${parsed.data.careerTitle}\nOVERALL SCORE: ${parsed.data.score}%\nSKILL BREAKDOWN: ${JSON.stringify(parsed.data.skillWiseResults)}`,
      schema: AssessmentFeedbackResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
          nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          readinessObservation: { type: Type.STRING },
        },
        required: ['summary', 'strengths', 'weaknesses', 'nextSteps', 'readinessObservation'],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 6. Personalized Project Recommendations (Supports Any Dynamic ESCO/O*NET Career)
router.post('/projects', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerId: z.string().min(1),
    careerTitle: z.string().max(140).optional(),
    existingSkills: z.array(z.string()).default([]),
    missingSkills: z.array(z.string()).default([]),
    completedTaskTitles: z.array(z.string()).default([]),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid project recommendations payload.' });
    return;
  }

  const liveCareer = await ensureLiveCareerContext({
    careerId: parsed.data.careerId,
    careerTitle: parsed.data.careerTitle,
  });

  if (!liveCareer.ok) {
    res.status(liveCareer.status).json({ error: liveCareer.message });
    return;
  }

  const career = liveCareer.context;

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are a hands-on mentor for "${career.title}". Recommend 3 practical, portfolio-worthy projects (1 Beginner, 1 Intermediate, 1 Advanced) specifically tailored to "${career.title}" bridging the student's current skills and missing skills.`,
      prompt: `CAREER: ${career.title} (${career.officialTitle})
DESCRIPTION: ${career.description}
API ESSENTIAL SKILLS: ${career.essentialSkills.slice(0, 12).join(', ')}
EXISTING SKILLS: ${parsed.data.existingSkills.join(', ') || 'Beginner'}
MISSING SKILLS TO PRACTICE: ${parsed.data.missingSkills.join(', ') || career.essentialSkills.slice(0, 8).join(', ')}
COMPLETED LEARNING TASKS: ${parsed.data.completedTaskTitles.slice(0, 8).join(', ') || 'None yet'}`,
      schema: ProjectRecommendationsResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reasoning: { type: Type.STRING },
          projects: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                projectId: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                difficulty: { type: Type.STRING, enum: ['Beginner', 'Intermediate', 'Advanced'] },
                requiredSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
                estimatedDuration: { type: Type.STRING },
                learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                mainFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
                implementationGuidance: { type: Type.ARRAY, items: { type: Type.STRING } },
                expectedOutcome: { type: Type.STRING },
              },
              required: [
                'projectId',
                'title',
                'description',
                'difficulty',
                'requiredSkills',
                'technologies',
                'estimatedDuration',
                'learningObjectives',
                'mainFeatures',
                'implementationGuidance',
                'expectedOutcome',
              ],
            },
          },
        },
        required: ['reasoning', 'projects'],
      },
    });

    const sanitized = {
      ...result,
      projects: result.projects.map((p, idx) => ({
        ...p,
        projectId: `ai-${career.careerId}-proj-${idx + 1}-${Date.now().toString(36)}`,
      })),
    };
    res.json(sanitized);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 7. Context-Aware AI Career Mentor
router.post('/mentor', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    message: z.string().min(1).max(2000),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() }))
      .max(20)
      .default([]),
    studentContext: z.record(z.string(), z.unknown()),
  });

  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mentor message payload.' });
    return;
  }

  try {
    const result = await generateStructuredJson({
      systemInstruction: `You are CareerPilot AI Mentor — a practical, honest, encouraging technology career mentor.
Use the student's ACTUAL saved profile, target career, skill gaps, active roadmap progress, assessment scores, and completed projects to tailor every answer.
Rules:
- Reference specific skills, tasks, or assessment scores from their context when relevant.
- Never claim guaranteed employment or invent salary statistics.
- Format your reply cleanly with concise paragraphs and bullet points where helpful.
- Return 3 concise, personalized suggested follow-up questions in suggestedFollowUps, and list which student context factors informed your answer in contextUsed.`,
      prompt: `STUDENT CONTEXT:\n${JSON.stringify(parsed.data.studentContext)}\n\nRECENT CONVERSATION:\n${JSON.stringify(parsed.data.history.slice(-8))}\n\nSTUDENT QUESTION:\n${parsed.data.message}`,
      schema: MentorResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          contextUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedFollowUps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['reply', 'contextUsed', 'suggestedFollowUps'],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 8. Interview & Opportunity Prep Pack (Supports Any Dynamic ESCO/O*NET Career)
router.post('/interview-prep', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerId: z.string().min(1),
    careerTitle: z.string().max(140).optional(),
    profileSummary: z.record(z.string(), z.unknown()).optional().default({}),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid interview prep request.' });
    return;
  }

  const liveCareer = await ensureLiveCareerContext({
    careerId: parsed.data.careerId,
    careerTitle: parsed.data.careerTitle,
  });

  if (!liveCareer.ok) {
    res.status(liveCareer.status).json({ error: liveCareer.message });
    return;
  }

  const career = liveCareer.context;

  try {
    const result = await generateStructuredJson({
      systemInstruction:
        'You are a senior hiring manager and technical interviewer. Generate an actionable interview preparation pack tailored to the target role and student background. Include 5 technical questions, 4 behavioral STAR prompts, 4 resume improvements, 4 portfolio checklist items, and 4 internship preparation tips. Never fabricate fake job openings.',
      prompt: `TARGET CAREER: ${career.title} (${career.officialTitle})
DESCRIPTION: ${career.description}
CORE SKILLS & KNOWLEDGE (${career.sourceProvider}): ${[...career.essentialSkills, ...career.essentialKnowledge].slice(0, 14).join(', ')}
STUDENT BACKGROUND: ${JSON.stringify(parsed.data.profileSummary)}`,
      schema: InterviewPrepResponseSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          careerTitle: { type: Type.STRING },
          technicalQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                topic: { type: Type.STRING },
                difficulty: { type: Type.STRING, enum: ['Beginner', 'Intermediate', 'Advanced'] },
                keyPointsToCover: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['question', 'topic', 'difficulty', 'keyPointsToCover'],
            },
          },
          behavioralQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                starGuidance: { type: Type.STRING },
              },
              required: ['question', 'starGuidance'],
            },
          },
          resumeImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
          portfolioChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
          internshipTips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'careerTitle',
          'technicalQuestions',
          'behavioralQuestions',
          'resumeImprovements',
          'portfolioChecklist',
          'internshipTips',
        ],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

// 9. Evaluate Student Practice Interview Answer
router.post('/interview-evaluate', async (req: Request, res: Response) => {
  const inputSchema = z.object({
    careerTitle: z.string().min(1).max(140),
    question: z.string().min(5).max(500),
    answer: z.string().min(10).max(3000),
  });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a fuller practice answer (at least 10 characters).' });
    return;
  }

  try {
    const result = await generateStructuredJson({
      systemInstruction:
        'You are a constructive technical interviewer. Evaluate the candidate’s practice answer fairly out of 10, noting specific strengths, concrete technical or structural gaps, and a crisp model answer outline.',
      prompt: `ROLE: ${parsed.data.careerTitle}\nQUESTION: ${parsed.data.question}\nCANDIDATE ANSWER: ${parsed.data.answer}`,
      schema: InterviewAnswerEvaluationSchema,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          scoreOutOf10: { type: Type.NUMBER },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          gapsToImprove: { type: Type.ARRAY, items: { type: Type.STRING } },
          modelAnswerOutline: { type: Type.STRING },
        },
        required: ['scoreOutOf10', 'strengths', 'gapsToImprove', 'modelAnswerOutline'],
      },
    });

    res.json(result);
  } catch (err) {
    const httpErr = formatGeminiHttpError(err);
    res.status(httpErr.status).json({ error: httpErr.message });
  }
});

export default router;

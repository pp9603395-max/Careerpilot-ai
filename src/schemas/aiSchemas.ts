import { z } from 'zod';

function normalizeEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  aliases: Record<string, T>,
  fallback: T
): T {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const exact = allowed.find((v) => v.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const slug = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
  const bySlug = allowed.find((v) => v.toLowerCase().replace(/[\s-]+/g, '_') === slug);
  if (bySlug) return bySlug;
  if (aliases[slug]) return aliases[slug];
  for (const [key, target] of Object.entries(aliases)) {
    if (slug.includes(key)) return target;
  }
  return fallback;
}

const PrioritySchema = z.preprocess(
  (val) =>
    normalizeEnum(
      val,
      ['High', 'Medium', 'Low'] as const,
      {
        critical: 'High',
        urgent: 'High',
        essential: 'High',
        high: 'High',
        moderate: 'Medium',
        normal: 'Medium',
        medium: 'Medium',
        optional: 'Low',
        minor: 'Low',
        low: 'Low',
      },
      'Medium'
    ),
  z.enum(['High', 'Medium', 'Low'])
);

const DifficultySchema = z.preprocess(
  (val) =>
    normalizeEnum(
      val,
      ['Beginner', 'Intermediate', 'Advanced'] as const,
      {
        easy: 'Beginner',
        basic: 'Beginner',
        entry: 'Beginner',
        foundational: 'Beginner',
        beginner: 'Beginner',
        medium: 'Intermediate',
        moderate: 'Intermediate',
        applied: 'Intermediate',
        intermediate: 'Intermediate',
        hard: 'Advanced',
        expert: 'Advanced',
        senior: 'Advanced',
        challenging: 'Advanced',
        advanced: 'Advanced',
      },
      'Intermediate'
    ),
  z.enum(['Beginner', 'Intermediate', 'Advanced'])
);

const CareerDifficultySchema = z.preprocess(
  (val) =>
    normalizeEnum(
      val,
      ['Beginner-Friendly', 'Moderate', 'Challenging'] as const,
      {
        beginner: 'Beginner-Friendly',
        beginner_friendly: 'Beginner-Friendly',
        easy: 'Beginner-Friendly',
        entry: 'Beginner-Friendly',
        intermediate: 'Moderate',
        moderate: 'Moderate',
        medium: 'Moderate',
        advanced: 'Challenging',
        challenging: 'Challenging',
        hard: 'Challenging',
        difficult: 'Challenging',
      },
      'Moderate'
    ),
  z.enum(['Beginner-Friendly', 'Moderate', 'Challenging'])
);

const TaskTypeSchema = z.preprocess(
  (val) =>
    normalizeEnum(
      val,
      ['learn', 'exercise', 'project', 'assessment'] as const,
      {
        learn: 'learn',
        study: 'learn',
        read: 'learn',
        reading: 'learn',
        course: 'learn',
        tutorial: 'learn',
        concept: 'learn',
        exercise: 'exercise',
        practice: 'exercise',
        drill: 'exercise',
        lab: 'exercise',
        hands_on: 'exercise',
        coding: 'exercise',
        project: 'project',
        build: 'project',
        capstone: 'project',
        portfolio: 'project',
        assessment: 'assessment',
        quiz: 'assessment',
        test: 'assessment',
        review: 'assessment',
        checkpoint: 'assessment',
      },
      'learn'
    ),
  z.enum(['learn', 'exercise', 'project', 'assessment'])
);

const QuestionTypeSchema = z.preprocess(
  (val) =>
    normalizeEnum(
      val,
      ['multiple_choice', 'scenario', 'technical', 'problem_solving'] as const,
      {
        multiple_choice: 'multiple_choice',
        mcq: 'multiple_choice',
        conceptual: 'multiple_choice',
        theory: 'multiple_choice',
        scenario: 'scenario',
        case_study: 'scenario',
        situational: 'scenario',
        applied: 'scenario',
        technical: 'technical',
        code: 'technical',
        coding: 'technical',
        architecture: 'technical',
        problem_solving: 'problem_solving',
        debugging: 'problem_solving',
        troubleshooting: 'problem_solving',
        algorithm: 'problem_solving',
      },
      'technical'
    ),
  z.enum(['multiple_choice', 'scenario', 'technical', 'problem_solving'])
);

const clampedNumber = (min: number, max: number, fallback: number) =>
  z.preprocess((val) => {
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }, z.number().min(min).max(max));

const clampedInt = (min: number, max: number, fallback: number) =>
  z.preprocess((val) => {
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }, z.number().int().min(min).max(max));

const safeStringArray = z.preprocess(
  (val) =>
    Array.isArray(val)
      ? val.map((item) => (typeof item === 'string' ? item.trim() : String(item ?? ''))).filter(Boolean)
      : [],
  z.array(z.string())
);

export const CareerRecommendationItemSchema = z.object({
  careerId: z.string().min(1),
  recommendedCareer: z.string().min(1),
  matchScore: clampedNumber(0, 100, 70),
  reasoning: z.string().min(1),
  profileFactorsUsed: safeStringArray.default([]),
  existingStrengths: safeStringArray.default([]),
  missingSkills: safeStringArray.default([]),
  prioritySkills: z
    .array(
      z.object({
        name: z.string().min(1),
        priority: PrioritySchema,
        estimatedHours: clampedNumber(1, 500, 10),
      })
    )
    .default([]),
  difficultyLevel: CareerDifficultySchema,
  estimatedWeeks: clampedInt(1, 104, 12),
  nextAction: z.string().min(1),
});

export const CareerRecommendationsResponseSchema = z.object({
  summary: z.string().min(1),
  topRecommendations: z.array(CareerRecommendationItemSchema).min(1),
  alternativeSuggestions: z
    .array(
      z.object({
        careerId: z.string(),
        title: z.string(),
        whyConsider: z.string(),
      })
    )
    .default([]),
});

export type CareerRecommendationsResponse = z.infer<typeof CareerRecommendationsResponseSchema>;

export const SkillGapAiExplanationSchema = z.object({
  executiveSummary: z.string().min(1),
  explainabilityNote: z.string().min(1),
  immediateFocus: z.string().min(1),
  learningStrategy: z.string().min(1),
  careerSpecificRecommendations: safeStringArray.default([]),
  skillGuidance: z.array(
    z.object({
      skillName: z.string().min(1),
      priority: PrioritySchema,
      whyItMatters: z.string().min(1),
      actionableNextStep: z.string().min(1),
      practicalExercise: z.string().min(1),
    })
  ),
});

export type SkillGapAiExplanation = z.infer<typeof SkillGapAiExplanationSchema>;

const SafeResourceSchema = z
  .object({
    title: z.string().min(1),
    url: z.string().min(8),
    provider: z.string().default('Official Docs'),
  })
  .refine((r) => /^https?:\/\//i.test(r.url.trim()), { message: 'Resource URL must be http/https' });

export const RoadmapAiResponseSchema = z.object({
  durationWeeks: clampedInt(2, 104, 12),
  overview: z.string().min(1),
  aiReasoning: z.string().min(1),
  milestones: z
    .array(
      z.object({
        milestoneId: z.string().default('milestone'),
        stageIndex: clampedInt(1, 20, 1),
        level: DifficultySchema.default('Intermediate'),
        weekRange: z.string().default('Weeks 1-3'),
        title: z.string().min(1),
        objectives: safeStringArray.default([]),
        skillsCovered: safeStringArray.default([]),
        tools: safeStringArray.default([]),
        completionCriteria: safeStringArray.default([]),
        deliverable: z.string().default('Completed stage checkpoint'),
      })
    )
    .min(1),
  tasks: z
    .array(
      z.object({
        taskId: z.string().default('task'),
        stageIndex: clampedInt(1, 20, 1),
        weekLabel: z.string().default('Week 1'),
        title: z.string().min(1),
        description: z.string().default(''),
        skill: z.string().default('Core Skill'),
        tools: safeStringArray.default([]),
        practicalExercise: z.string().default(''),
        estimatedHours: clampedNumber(1, 200, 4),
        taskType: TaskTypeSchema,
        dueDateLabel: z.string().optional(),
        resources: z.preprocess(
          (val) =>
            Array.isArray(val)
              ? val.filter(
                  (item) =>
                    item &&
                    typeof item === 'object' &&
                    typeof (item as { url?: unknown }).url === 'string' &&
                    /^https?:\/\//i.test((item as { url: string }).url.trim()) &&
                    typeof (item as { title?: unknown }).title === 'string' &&
                    (item as { title: string }).title.trim().length > 0
                )
              : [],
          z.array(SafeResourceSchema).default([])
        ),
      })
    )
    .min(1),
  finalProject: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    deliverables: safeStringArray.default([]),
    technologies: safeStringArray.default([]),
    evaluationCriteria: safeStringArray.default([]),
    estimatedHours: clampedNumber(4, 200, 24),
  }),
});

export type RoadmapAiResponse = z.infer<typeof RoadmapAiResponseSchema>;

export const AssessmentGenerateResponseSchema = z.object({
  careerId: z.string().default(''),
  questions: z
    .array(
      z
        .object({
          id: z.string().default('q'),
          skill: z.string().min(1),
          type: QuestionTypeSchema,
          difficulty: DifficultySchema,
          question: z.string().min(1),
          options: z.preprocess(
            (val) =>
              Array.isArray(val)
                ? val
                    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '')))
                    .filter(Boolean)
                    .slice(0, 4)
                : [],
            z.array(z.string()).min(2).max(4)
          ),
          correctIndex: clampedInt(0, 3, 0),
          explanation: z.string().min(1),
        })
        .transform((q) => ({
          ...q,
          correctIndex: Math.min(Math.max(0, q.correctIndex), q.options.length - 1),
        }))
    )
    .min(1),
});

export type AssessmentGenerateResponse = z.infer<typeof AssessmentGenerateResponseSchema>;

export const AssessmentFeedbackResponseSchema = z.object({
  summary: z.string().min(1),
  strengths: safeStringArray.default([]),
  weaknesses: safeStringArray.default([]),
  nextSteps: safeStringArray.default([]),
  readinessObservation: z.string().default(''),
});

export type AssessmentFeedbackResponse = z.infer<typeof AssessmentFeedbackResponseSchema>;

export const ProjectRecommendationsResponseSchema = z.object({
  reasoning: z.string().min(1),
  projects: z
    .array(
      z.object({
        projectId: z.string().default('proj'),
        title: z.string().min(1),
        description: z.string().min(1),
        difficulty: DifficultySchema,
        requiredSkills: safeStringArray.default([]),
        technologies: safeStringArray.default([]),
        estimatedDuration: z.string().default('2 weeks'),
        learningObjectives: safeStringArray.default([]),
        mainFeatures: safeStringArray.default([]),
        implementationGuidance: safeStringArray.default([]),
        expectedOutcome: z.string().default(''),
      })
    )
    .min(1),
});

export type ProjectRecommendationsResponse = z.infer<typeof ProjectRecommendationsResponseSchema>;

export const MentorResponseSchema = z.object({
  reply: z.string().min(1),
  contextUsed: safeStringArray.default([]),
  suggestedFollowUps: safeStringArray.default([]),
});

export type MentorResponse = z.infer<typeof MentorResponseSchema>;

export const InterviewPrepResponseSchema = z.object({
  careerTitle: z.string().min(1),
  technicalQuestions: z
    .array(
      z.object({
        question: z.string().min(1),
        topic: z.string().default('Core Concepts'),
        difficulty: DifficultySchema,
        keyPointsToCover: safeStringArray.default([]),
      })
    )
    .default([]),
  behavioralQuestions: z
    .array(
      z.object({
        question: z.string().min(1),
        starGuidance: z.string().default(''),
      })
    )
    .default([]),
  resumeImprovements: safeStringArray.default([]),
  portfolioChecklist: safeStringArray.default([]),
  internshipTips: safeStringArray.default([]),
});

export type InterviewPrepResponse = z.infer<typeof InterviewPrepResponseSchema>;

export const InterviewAnswerEvaluationSchema = z.object({
  scoreOutOf10: clampedNumber(0, 10, 5),
  strengths: safeStringArray.default([]),
  gapsToImprove: safeStringArray.default([]),
  modelAnswerOutline: z.string().min(1),
});

export type InterviewAnswerEvaluation = z.infer<typeof InterviewAnswerEvaluationSchema>;

export const OnboardingFormSchema = z.object({
  fullName: z.string().min(2, 'Please enter your full name').max(120),
  country: z.string().min(2, 'Please enter your country').max(100),
  education: z.string().min(2, 'Select your current education level').max(120),
  degree: z.string().min(2, 'Enter your degree program').max(120),
  branch: z.string().min(2, 'Enter your branch or major').max(120),
  academicYear: z.string().min(1, 'Select your academic year').max(60),
  graduationYear: z.coerce.number().int().min(2020).max(2035),
  weeklyStudyHours: z.coerce.number().min(2, 'At least 2 hours/week').max(60, 'Max 60 hours/week'),
  targetTimeline: z.string().min(2).max(60),
  experience: z.string().max(2000).optional().default(''),
  targetCareerId: z.string().min(1, 'Select a target career'),
  shortTermGoal: z.string().max(300).optional().default(''),
  longTermGoal: z.string().max(300).optional().default(''),
  learningStyle: z.enum([
    'Hands-on Projects',
    'Structured Courses',
    'Official Docs & Reading',
    'Mixed',
  ]),
  preferredLanguage: z.string().min(2).max(60).default('English'),
});

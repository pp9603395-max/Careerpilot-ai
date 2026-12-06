import {
  AssessmentRecord,
  CareerReadinessBreakdown,
  CareerRole,
  DynamicCareerCompetency,
  DynamicCareerData,
  ProficiencyLevel,
  ProgressRecord,
  RoadmapRecord,
  SkillGapItem,
  StudentProfile,
  UserProjectRecord,
} from '../types/career';
import { getTimestampMs } from '../firebase/firestore';

const LEVEL_RANK: Record<ProficiencyLevel | 'None', number> = {
  None: 0,
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
};

function normalizeToken(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Semantic phrase bridges so canonical ESCO/O*NET competency labels
 * (e.g. "use markup languages", "query languages", "ICT network security risks")
 * match accurately against student skill entries (e.g. "HTML", "SQL", "Networking")
 * without ever replacing or fabricating the API competencies themselves.
 */
const COMPETENCY_EQUIVALENTS: Array<{ apiTerms: string[]; studentTerms: string[] }> = [
  { apiTerms: ['markup language', 'html'], studentTerms: ['html', 'html5', 'xml', 'markdown', 'jsx'] },
  { apiTerms: ['style sheet', 'css'], studentTerms: ['css', 'css3', 'tailwind', 'sass', 'scss'] },
  { apiTerms: ['web programming', 'front end', 'frontend', 'website design', 'world wide web'], studentTerms: ['javascript', 'typescript', 'react', 'next js', 'vue', 'angular', 'node js', 'express', 'html', 'css'] },
  { apiTerms: ['computer programming', 'debug software', 'software specification', 'integrated development environment'], studentTerms: ['python', 'javascript', 'typescript', 'java', 'c++', 'c#', 'go', 'rust', 'kotlin', 'swift', 'programming'] },
  { apiTerms: ['software configuration management', 'version control'], studentTerms: ['git', 'github', 'gitlab', 'ci cd', 'devops', 'docker'] },
  { apiTerms: ['query language', 'database scheme', 'database', 'sql', 'data warehouse', 'normalise data'], studentTerms: ['sql', 'postgresql', 'mysql', 'mongodb', 'sqlite', 'redis', 'oracle', 'database', 'nosql'] },
  { apiTerms: ['data mining', 'machine learning', 'intelligent system', 'recommender system', 'artificial intelligence', 'neural'], studentTerms: ['machine learning', 'deep learning', 'scikit learn', 'pytorch', 'tensorflow', 'ai', 'nlp', 'llm', 'data science'] },
  { apiTerms: ['statistics', 'statistical', 'probability', 'data sample', 'online analytical processing', 'data model'], studentTerms: ['statistics', 'probability', 'pandas', 'numpy', 'r', 'excel', 'data analysis', 'mathematics'] },
  { apiTerms: ['visual presentation of data', 'visual presentation technique', 'data visual'], studentTerms: ['data visualization', 'tableau', 'power bi', 'matplotlib', 'seaborn', 'plotly', 'd3'] },
  { apiTerms: ['data processing', 'data quality', 'information extraction', 'establish data process'], studentTerms: ['python', 'pandas', 'spark', 'airflow', 'etl', 'data engineering', 'sql'] },
  { apiTerms: ['network security', 'cyber attack', 'ict security', 'security compliance', 'identity management', 'ict system weakness', 'forensic', 'intrusion'], studentTerms: ['cybersecurity', 'network security', 'siem', 'owasp', 'penetration testing', 'incident response', 'threat detection', 'iam', 'cryptography', 'wireshark', 'nmap', 'security'] },
  { apiTerms: ['ict troubleshooting', 'system backup', 'operating system', 'system administration', 'organisational resilience'], studentTerms: ['linux', 'bash', 'shell', 'networking', 'tcp ip', 'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'system administration'] },
  { apiTerms: ['network engineer', 'network architect', 'network protocol', 'telecommunications'], studentTerms: ['networking', 'tcp ip', 'dns', 'cisco', 'routing', 'switching', 'firewall', 'vpn', 'wireshark'] },
  { apiTerms: ['cloud', 'virtualisation', 'container', 'integration'], studentTerms: ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'terraform', 'ci cd', 'devops'] },
  { apiTerms: ['user interface', 'user experience', 'usability', 'wireframe', 'visual design'], studentTerms: ['figma', 'ui ux', 'ux research', 'prototyping', 'wireframing', 'design systems', 'accessibility'] },
  { apiTerms: ['mobile application', 'mobile device'], studentTerms: ['react native', 'flutter', 'android', 'ios', 'swift', 'kotlin', 'mobile'] },
  { apiTerms: ['software test', 'quality assurance', 'test automation'], studentTerms: ['testing', 'jest', 'cypress', 'playwright', 'selenium', 'pytest', 'qa', 'unit testing'] },
  { apiTerms: ['business analysis', 'business process', 'requirements'], studentTerms: ['business analysis', 'excel', 'sql', 'jira', 'product management', 'agile', 'scrum', 'requirements'] },
];

const IGNORE_MATCH_WORDS = new Set([
  'use', 'apply', 'manage', 'maintain', 'perform', 'develop', 'design', 'create',
  'implement', 'identify', 'analyse', 'analyze', 'deliver', 'provide', 'handle',
  'establish', 'attend', 'interpret', 'translate', 'build', 'tools', 'system',
  'systems', 'software', 'process', 'processes', 'techniques', 'methodologies',
  'standards', 'best', 'practice', 'ict', 'data', 'management', 'company',
]);

function skillsOverlap(studentSkill: string, requiredSkill: string): boolean {
  const a = normalizeToken(studentSkill);
  const b = normalizeToken(requiredSkill);
  if (!a || !b) return false;
  if (a === b || (a.length >= 3 && b.includes(a)) || (b.length >= 3 && a.includes(b))) {
    return true;
  }

  const wordsA = a.split(' ').filter((w) => w.length >= 3 && !IGNORE_MATCH_WORDS.has(w));
  const wordsB = b.split(' ').filter((w) => w.length >= 3 && !IGNORE_MATCH_WORDS.has(w));
  if (wordsA.some((w) => wordsB.includes(w))) return true;

  // Check semantic ESCO/O*NET competency bridge
  for (const bridge of COMPETENCY_EQUIVALENTS) {
    const reqMatchesBridge = bridge.apiTerms.some((term) => b.includes(term));
    if (reqMatchesBridge) {
      const stuMatchesBridge = bridge.studentTerms.some(
        (term) => a === term || a.includes(term) || term.includes(a)
      );
      if (stuMatchesBridge) return true;
    }
  }

  return false;
}

export interface ComputedSkillGapSummary {
  items: SkillGapItem[];
  coverageScore: number;
  acquiredCount: number;
  needsImprovementCount: number;
  missingCount: number;
  remainingHours: number;
  personalizedWeeks: number;
}

function evaluateCompetencyList(
  profile: StudentProfile | null,
  competencies: Array<{
    name: string;
    importance: 'Essential' | 'Optional';
    requiredProficiency: ProficiencyLevel;
    estimatedLearningHours: number;
    competencyType?: 'skill' | 'knowledge' | 'technology';
    source?: string;
    sourceUri?: string;
  }>,
  assessments: AssessmentRecord[],
  userProjects: UserProjectRecord[],
  defaultResources: { title: string; url: string; provider: string }[]
): ComputedSkillGapSummary {
  const selfSkills = profile?.technicalSkills || [];
  const flatSelfTokens = [
    ...(profile?.programmingLanguages || []),
    ...(profile?.frameworks || []),
    ...(profile?.tools || []),
    ...(profile?.databases || []),
  ];

  // Collect verified assessment scores per skill
  const assessmentSkillMap = new Map<string, number>();
  for (const a of assessments) {
    for (const sr of a.skillWiseResults || []) {
      const prev = assessmentSkillMap.get(sr.skill) ?? -1;
      if (sr.percentage > prev) {
        assessmentSkillMap.set(sr.skill, sr.percentage);
      }
    }
  }

  const completedProjects = userProjects.filter((p) => p.status === 'completed');
  const profileProjects = profile?.projects || [];
  const items: SkillGapItem[] = [];

  for (const req of competencies) {
    const matchedSelfEntries = selfSkills.filter((s) => skillsOverlap(s.name, req.name));
    const bestSelf = matchedSelfEntries.sort(
      (x, y) => LEVEL_RANK[y.proficiency] - LEVEL_RANK[x.proficiency]
    )[0];
    const matchedFlat = flatSelfTokens.find((tok) => skillsOverlap(tok, req.name));

    let currentLevel: ProficiencyLevel | 'None' = 'None';
    const evidenceParts: string[] = [];

    if (bestSelf) {
      currentLevel = bestSelf.proficiency === 'Advanced' ? 'Intermediate' : bestSelf.proficiency;
      evidenceParts.push(`Profile: ${bestSelf.name} (${bestSelf.proficiency})`);
    } else if (matchedFlat) {
      currentLevel = 'Beginner';
      evidenceParts.push(`Listed stack: ${matchedFlat}`);
    }

    let verifiedScore: number | undefined;
    for (const [skillName, pct] of assessmentSkillMap.entries()) {
      if (skillsOverlap(skillName, req.name)) {
        verifiedScore = Math.max(verifiedScore ?? 0, pct);
      }
    }

    if (verifiedScore !== undefined) {
      const assessedLevel: ProficiencyLevel =
        verifiedScore >= 80 ? 'Advanced' : verifiedScore >= 55 ? 'Intermediate' : 'Beginner';
      if (LEVEL_RANK[assessedLevel] >= LEVEL_RANK[currentLevel]) {
        currentLevel = assessedLevel;
      }
      evidenceParts.push(`Verified assessment (${Math.round(verifiedScore)}%)`);
    }

    const hasProjectEvidence =
      profileProjects.some((p) =>
        p.technologies.some((t) => skillsOverlap(t, req.name))
      ) ||
      completedProjects.some((p) => skillsOverlap(p.title, req.name));

    if (hasProjectEvidence) {
      if (currentLevel === 'None') currentLevel = 'Beginner';
      else if (currentLevel === 'Beginner') currentLevel = 'Intermediate';
      else if (currentLevel === 'Intermediate' && bestSelf?.proficiency === 'Advanced') {
        currentLevel = 'Advanced';
      }
      evidenceParts.push('Project evidence');
    }

    const reqRank = LEVEL_RANK[req.requiredProficiency];
    const curRank = LEVEL_RANK[currentLevel];

    let gapStatus: SkillGapItem['gapStatus'];
    let remainingSkillHours = 0;

    if (curRank >= reqRank) {
      gapStatus = 'Already Acquired';
      remainingSkillHours = 0;
    } else if (curRank > 0) {
      gapStatus = 'Needs Improvement';
      remainingSkillHours = Math.max(
        6,
        Math.round(req.estimatedLearningHours * ((reqRank - curRank) / reqRank))
      );
    } else {
      gapStatus = 'Not Yet Learned';
      remainingSkillHours = req.estimatedLearningHours;
    }

    const priority: SkillGapItem['priority'] =
      gapStatus === 'Already Acquired'
        ? 'Low'
        : req.importance === 'Essential' && gapStatus === 'Not Yet Learned'
          ? 'High'
          : req.importance === 'Essential'
            ? 'Medium'
            : 'Low';

    items.push({
      skillName: req.name,
      competencyType: req.competencyType,
      source: req.source,
      sourceUri: req.sourceUri,
      importance: req.importance,
      requiredProficiency: req.requiredProficiency,
      currentProficiency: currentLevel,
      evidenceSource: evidenceParts.length > 0 ? evidenceParts.join(' · ') : 'No evidence yet',
      gapStatus,
      priority,
      estimatedHours: remainingSkillHours,
      actionableNextStep:
        gapStatus === 'Already Acquired'
          ? `Reinforce ${req.name} through an applied project or timed assessment.`
          : gapStatus === 'Needs Improvement'
            ? `Advance ${req.name} from ${currentLevel} to ${req.requiredProficiency} with targeted labs (~${remainingSkillHours}h).`
            : `Learn ${req.name} foundations and build a small hands-on exercise (~${remainingSkillHours}h).`,
      recommendedResources: defaultResources,
      practicalExercise: `Complete a focused hands-on exercise demonstrating ${req.name} at ${req.requiredProficiency} level.`,
    });
  }

  const essentialItems = items.filter((i) => i.importance === 'Essential');
  let totalPoints = 0;
  let maxPoints = 0;
  for (const item of essentialItems) {
    const reqRank = LEVEL_RANK[item.requiredProficiency];
    const curRank = Math.min(reqRank, LEVEL_RANK[item.currentProficiency]);
    totalPoints += curRank;
    maxPoints += reqRank;
  }

  const coverageScore = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;
  const acquiredCount = items.filter((i) => i.gapStatus === 'Already Acquired').length;
  const needsImprovementCount = items.filter((i) => i.gapStatus === 'Needs Improvement').length;
  const missingCount = items.filter((i) => i.gapStatus === 'Not Yet Learned').length;
  const remainingHours = essentialItems.reduce((sum, i) => sum + i.estimatedHours, 0);
  const weeklyHours = Math.max(4, profile?.weeklyStudyHours || 10);
  const personalizedWeeks = Math.max(2, Math.ceil(remainingHours / weeklyHours));

  return {
    items,
    coverageScore,
    acquiredCount,
    needsImprovementCount,
    missingCount,
    remainingHours,
    personalizedWeeks,
  };
}

/**
 * Dynamic Skill Gap Analyzer strictly driven by live ESCO / O*NET API competencies.
 * Uses the actual essential skills, essential knowledge, and optional skills retrieved from the API.
 */
export function computeDynamicSkillGap(
  profile: StudentProfile | null,
  dynamicCareer: DynamicCareerData,
  assessments: AssessmentRecord[],
  userProjects: UserProjectRecord[],
  referenceResources: { title: string; url: string; provider: string }[] = []
): ComputedSkillGapSummary {
  const formatComp = (
    comp: DynamicCareerCompetency,
    defaultProficiency: ProficiencyLevel,
    defaultHours: number
  ) => ({
    name: comp.name,
    importance: comp.importance,
    requiredProficiency: defaultProficiency,
    estimatedLearningHours: defaultHours,
    competencyType: comp.type,
    source: comp.source,
    sourceUri: comp.uri,
  });

  const combined = [
    ...dynamicCareer.essentialSkills.slice(0, 12).map((c) => formatComp(c, 'Intermediate', 18)),
    ...dynamicCareer.essentialKnowledge.slice(0, 8).map((c) => formatComp(c, 'Intermediate', 14)),
    ...dynamicCareer.optionalSkills.slice(0, 4).map((c) => formatComp(c, 'Beginner', 10)),
  ];

  return evaluateCompetencyList(
    profile,
    combined,
    assessments,
    userProjects,
    referenceResources.slice(0, 2)
  );
}

/**
 * Local catalog compatibility helper (used for Careers Explorer browsing & Dashboard fallback when API hasn't loaded yet).
 */
export function computeSkillGap(
  profile: StudentProfile | null,
  career: CareerRole,
  assessments: AssessmentRecord[],
  userProjects: UserProjectRecord[]
): ComputedSkillGapSummary {
  const matchedResources = career.learningResources
    .slice(0, 2)
    .map((r) => ({ title: r.title, url: r.url, provider: r.provider }));

  const competencies = [...career.essentialSkills, ...career.optionalSkills].map((req) => ({
    name: req.name,
    importance: req.importance,
    requiredProficiency: req.requiredProficiency,
    estimatedLearningHours: req.estimatedLearningHours,
    competencyType: 'skill' as const,
    source: 'CareerPilot Catalog',
  }));

  return evaluateCompetencyList(profile, competencies, assessments, userProjects, matchedResources);
}

/**
 * Computes aggregated progress across ALL of a user's roadmaps so updating one roadmap
 * never erases or overwrites progress from another career's roadmap.
 */
export function computeAggregatedProgressSummary(
  roadmaps: RoadmapRecord[],
  progressRecords: ProgressRecord[],
  userProjects: UserProjectRecord[]
): {
  completedTasks: string[];
  completedProjects: string[];
  completedMilestones: string[];
  learningHours: number;
  completionPercentage: number;
} {
  const progressByKey = new Map<string, ProgressRecord>();
  for (const pr of progressRecords) {
    progressByKey.set(`${pr.roadmapId}:${pr.taskId}`, pr);
  }

  const completedTasks: string[] = [];
  const completedMilestones: string[] = [];
  let totalTasksAcrossRoadmaps = 0;

  for (const rm of roadmaps) {
    const tasks = rm.tasks || [];
    totalTasksAcrossRoadmaps += tasks.length;
    for (const t of tasks) {
      const key = `${rm.roadmapId}:${t.taskId}`;
      const status = progressByKey.get(key)?.completionStatus || t.status;
      if (status === 'completed') {
        completedTasks.push(key);
      }
    }
    for (const m of rm.milestones || []) {
      const stageTasks = tasks.filter((t) => t.stageIndex === m.stageIndex);
      const done =
        stageTasks.length > 0 &&
        stageTasks.every(
          (t) =>
            (progressByKey.get(`${rm.roadmapId}:${t.taskId}`)?.completionStatus || t.status) ===
            'completed'
        );
      if (done) {
        completedMilestones.push(`${rm.roadmapId}:${m.milestoneId}`);
      }
    }
  }

  const completedProjects = userProjects
    .filter((p) => p.status === 'completed')
    .map((p) => p.projectId);

  const learningHours = Number(
    progressRecords.reduce((sum, pr) => sum + (Number(pr.learningHours) || 0), 0).toFixed(1)
  );

  const completionPercentage =
    totalTasksAcrossRoadmaps > 0
      ? Math.round((completedTasks.length / totalTasksAcrossRoadmaps) * 100)
      : 0;

  return {
    completedTasks,
    completedProjects,
    completedMilestones,
    learningHours,
    completionPercentage,
  };
}

/**
 * Transparent, documented Career Readiness Score (0-100):
 * - 35% Verified Essential Skill Coverage
 * - 25% Skill Assessment Evidence (scoped to target career)
 * - 25% Active Roadmap Task Completion (strictly scoped to the target career's roadmap!)
 * - 15% Completed Practical Projects
 */
export function computeCareerReadiness(
  profile: StudentProfile | null,
  career: CareerRole,
  assessments: AssessmentRecord[],
  roadmaps: RoadmapRecord[],
  progressRecords: ProgressRecord[],
  userProjects: UserProjectRecord[],
  skillGapOverride?: ComputedSkillGapSummary
): CareerReadinessBreakdown {
  const gapSummary = skillGapOverride ?? computeSkillGap(profile, career, assessments, userProjects);
  const skillCoverageScore = gapSummary.coverageScore;

  const careerAssessments = assessments.filter((a) => a.careerId === career.careerId);
  const relevantAssessments = careerAssessments.length > 0 ? careerAssessments : assessments;
  const assessmentEvidenceScore =
    relevantAssessments.length > 0
      ? Math.round(
          relevantAssessments.reduce((sum, a) => sum + a.score, 0) / relevantAssessments.length
        )
      : 0;

  // Strictly match a roadmap for THIS career (never substitute another career's roadmap!)
  const activeRoadmap =
    roadmaps.find((r) => r.careerId === career.careerId && r.status === 'active') ||
    roadmaps.find((r) => r.careerId === career.careerId) ||
    null;

  let roadmapCompletionScore = 0;
  let nextMilestone = `Generate your personalized ${career.title} learning roadmap`;

  if (activeRoadmap && activeRoadmap.tasks.length > 0) {
    const completedTaskIds = new Set(
      progressRecords
        .filter((p) => p.roadmapId === activeRoadmap.roadmapId && p.completionStatus === 'completed')
        .map((p) => p.taskId)
    );
    const doneCount = activeRoadmap.tasks.filter(
      (t) => t.status === 'completed' || completedTaskIds.has(t.taskId)
    ).length;
    roadmapCompletionScore = Math.round((doneCount / activeRoadmap.tasks.length) * 100);

    const nextOpenMilestone = activeRoadmap.milestones.find((m) => !m.completed);
    const nextOpenTask = activeRoadmap.tasks.find(
      (t) => t.status !== 'completed' && !completedTaskIds.has(t.taskId)
    );
    nextMilestone = nextOpenTask
      ? `Complete "${nextOpenTask.title}" (${nextOpenTask.weekLabel})`
      : nextOpenMilestone
        ? nextOpenMilestone.title
        : 'All current roadmap milestones completed — ready for advanced interview prep';
  }

  const completedProjectsCount = userProjects.filter((p) => p.status === 'completed').length;
  const inProgressProjectsCount = userProjects.filter((p) => p.status === 'in_progress').length;
  const projectExecutionScore = Math.min(
    100,
    completedProjectsCount * 50 + (completedProjectsCount === 0 ? inProgressProjectsCount * 25 : 0)
  );

  const overallScore = Math.round(
    skillCoverageScore * 0.35 +
      assessmentEvidenceScore * 0.25 +
      roadmapCompletionScore * 0.25 +
      projectExecutionScore * 0.15
  );

  const strongAreas = gapSummary.items
    .filter((i) => i.gapStatus === 'Already Acquired')
    .slice(0, 4)
    .map((i) => i.skillName);

  const missingAreas = gapSummary.items
    .filter((i) => i.importance === 'Essential' && i.gapStatus !== 'Already Acquired')
    .slice(0, 4)
    .map((i) => i.skillName);

  const topGap =
    gapSummary.items.find(
      (i) => i.importance === 'Essential' && i.gapStatus === 'Not Yet Learned'
    ) || gapSummary.items.find((i) => i.gapStatus === 'Needs Improvement');

  const immediateAttention =
    assessments.length === 0
      ? `Take a ${career.title} Skill Assessment to verify your baseline proficiency.`
      : topGap
        ? `Prioritize ${topGap.skillName} (${topGap.requiredProficiency} required, ~${topGap.estimatedHours}h remaining).`
        : completedProjectsCount === 0
          ? `Ship your first portfolio project for ${career.title} with a public GitHub repository.`
          : 'Continue practicing technical & behavioral interview scenarios.';

  return {
    overallScore,
    skillCoverageScore,
    assessmentEvidenceScore,
    roadmapCompletionScore,
    projectExecutionScore,
    formulaDescription:
      'Transparent Preparation Index: 35% Verified Skill Coverage + 25% Skill Assessment Evidence + 25% Roadmap Completion + 15% Portfolio Projects. Reflects learning progress, not a statistical job-placement probability.',
    strongAreas,
    missingAreas,
    immediateAttention,
    nextMilestone,
  };
}

export interface ActivityMetrics {
  totalLearningHours: number;
  streakDays: number;
  weeklySeries: { label: string; hours: number; tasks: number }[];
  badges: { id: string; title: string; description: string; earned: boolean }[];
}

export function computeActivityAndBadges(
  profile: StudentProfile | null,
  assessments: AssessmentRecord[],
  roadmaps: RoadmapRecord[],
  progressRecords: ProgressRecord[],
  userProjects: UserProjectRecord[]
): ActivityMetrics {
  const totalLearningHours = Number(
    progressRecords.reduce((sum, r) => sum + (Number(r.learningHours) || 0), 0).toFixed(1)
  );

  const now = new Date();
  const dayBuckets: { key: string; label: string; hours: number; tasks: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    dayBuckets.push({ key, label, hours: 0, tasks: 0 });
  }

  const activeDayKeys = new Set<string>();
  for (const r of progressRecords) {
    const ms = getTimestampMs(r.updatedAt) || getTimestampMs(r.completedAt);
    if (!ms) continue;
    const key = new Date(ms).toISOString().slice(0, 10);
    activeDayKeys.add(key);
    const bucket = dayBuckets.find((b) => b.key === key);
    if (bucket) {
      bucket.hours += Number(r.learningHours) || 0;
      if (r.completionStatus === 'completed') bucket.tasks += 1;
    }
  }
  for (const a of assessments) {
    const ms = getTimestampMs(a.completedAt);
    if (ms) activeDayKeys.add(new Date(ms).toISOString().slice(0, 10));
  }

  let streakDays = 0;
  for (let i = 0; i < 30; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (activeDayKeys.has(key)) {
      streakDays++;
    } else if (i === 0) {
      continue;
    } else {
      break;
    }
  }

  const completedTasksCount = progressRecords.filter((p) => p.completionStatus === 'completed').length;
  const completedProjectsCount = userProjects.filter((p) => p.status === 'completed').length;
  const highAssessment = assessments.some((a) => a.score >= 75);

  const badges = [
    {
      id: 'profile-ready',
      title: 'Compass Set',
      description: 'Completed student onboarding profile',
      earned: Boolean(profile?.onboardingCompleted),
    },
    {
      id: 'first-assessment',
      title: 'Skill Verified',
      description: 'Completed a technical skill assessment',
      earned: assessments.length > 0,
    },
    {
      id: 'roadmap-builder',
      title: 'Path Architect',
      description: 'Generated a personalized AI learning roadmap',
      earned: roadmaps.length > 0,
    },
    {
      id: 'task-momentum',
      title: 'Consistent Builder',
      description: 'Completed 3 or more roadmap learning tasks',
      earned: completedTasksCount >= 3,
    },
    {
      id: 'project-shipped',
      title: 'Portfolio Shipper',
      description: 'Completed a practical career project',
      earned: completedProjectsCount >= 1,
    },
    {
      id: 'mastery-score',
      title: 'High Distinction',
      description: 'Scored 75%+ on a verified skill assessment',
      earned: highAssessment,
    },
  ];

  return {
    totalLearningHours,
    streakDays,
    weeklySeries: dayBuckets.map(({ label, hours, tasks }) => ({
      label,
      hours: Number(hours.toFixed(1)),
      tasks,
    })),
    badges,
  };
}

export type ProficiencyLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type CareerExperienceLevel = 'Entry-Level Friendly' | 'Intermediate' | 'Advanced';
export type CareerCategory =
  | 'Software Engineering'
  | 'AI & Machine Learning'
  | 'Data & Analytics'
  | 'Cloud & Infrastructure'
  | 'Cybersecurity'
  | 'Design & Product'
  | 'Mobile & Emerging Tech';

export interface CareerSkillRequirement {
  skillId: string;
  name: string;
  category: string;
  importance: 'Essential' | 'Optional';
  requiredProficiency: ProficiencyLevel;
  estimatedLearningHours: number;
  description: string;
}

export interface CareerLearningResource {
  resourceId: string;
  title: string;
  provider: string;
  url: string;
  level: ProficiencyLevel;
  resourceType: 'Official Docs' | 'Free Course' | 'Interactive Guide' | 'Reference' | 'Book';
  costType: 'Free' | 'Freemium' | 'Paid';
  verifiedAt: string;
}

export interface CareerProjectTemplate {
  projectId: string;
  careerId: string;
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
  referenceUrl?: string;
  problemSolved?: string;
  whyNeeded?: string;
  targetUsers?: string[];
  majorModules?: string[];
  githubPortfolioTips?: string[];
  projectClassification?: 'Recommended Learning Project' | 'Industry Case Study Reference';
}

export interface CareerSourceAttribution {
  sourceId: 'ncs-india' | 'esco-eu' | 'onet-us';
  sourceName: string;
  sourceUrl: string;
  classificationCode?: string;
  regionContext: 'India (NCS)' | 'European Union (ESCO)' | 'United States / International (O*NET)';
  provenanceType: 'Curated from official framework' | 'Live API compatible';
  datasetVersion: string;
  lastVerifiedAt: string;
}

export interface CareerRole {
  careerId: string;
  title: string;
  category: CareerCategory;
  careerType: 'Engineering' | 'Data & AI' | 'Infrastructure' | 'Security' | 'Design & Strategy';
  experienceLevel: CareerExperienceLevel;
  shortDescription: string;
  description: string;
  responsibilities: string[];
  dayToDayActivities: string[];
  educationRequirements: string;
  recommendedQualifications: string[];
  prerequisites: string[];
  essentialSkills: CareerSkillRequirement[];
  optionalSkills: CareerSkillRequirement[];
  softSkills: string[];
  programmingLanguages: string[];
  frameworks: string[];
  tools: string[];
  technologyStack?: {
    category: string;
    items: string[];
  }[];
  importantSubjects?: string[];
  proficiencyLevels: {
    Beginner: string;
    Intermediate: string;
    Advanced: string;
  };
  learningSequence: {
    stage: number;
    title: string;
    focusSkills: string[];
    estimatedWeeks: number;
    outcome: string;
  }[];
  estimatedLearningDuration: {
    totalHours: number;
    minWeeksAt10Hrs: number;
    typicalWeeksAt10Hrs: number;
    suggestedWeeklyHours: number;
    disclaimer: string;
  };
  learningResources: CareerLearningResource[];
  projectRecommendations: CareerProjectTemplate[];
  certifications: {
    name: string;
    provider: string;
    level: ProficiencyLevel;
    optional: boolean;
  }[];
  relatedCareers: string[];
  jobTitles: string[];
  industries: string[];
  interviewTopics: string[];
  careerProgression: {
    level: string;
    roleTitle: string;
    typicalFocus: string;
  }[];
  indianContext: {
    ncoReference: string;
    ncsOverview: string;
    trainingEcosystem: string[];
  };
  internationalContext: {
    escoOccupation: string;
    onetCode: string;
    jobZone: string;
  };
  salaryInformation: {
    available: boolean;
    note: string;
    sourceReference: string;
    asOfDate: string;
  };
  industryInformation: {
    outlookNote: string;
    sourceReference: string;
    asOfDate: string;
  };
  sources: CareerSourceAttribution[];
  lastVerifiedAt: string;
}

export interface DataSourceRecord {
  sourceId: 'ncs-india' | 'esco-eu' | 'onet-us';
  sourceName: string;
  sourceUrl: string;
  sourceType: 'National Portal (India)' | 'European Classification & REST API' | 'US Occupational Database & API';
  licenseInformation: string;
  datasetVersion: string;
  importStatus: 'curated_active' | 'live_api_ready' | 'credentials_optional';
  apiNotes: string;
  lastVerifiedAt: string;
}

export interface StudentSkillEntry {
  name: string;
  proficiency: ProficiencyLevel;
  verifiedScore?: number;
  source?: 'self' | 'assessment' | 'project';
}

export interface StudentProjectSummary {
  title: string;
  description: string;
  technologies: string[];
  githubUrl?: string;
}

export interface StudentProfile {
  uid?: string;
  userId: string;
  fullName: string;
  country: string;
  education: string;
  degree: string;
  branch: string;
  academicYear: string;
  graduationYear: number;
  currentSkills?: string[];
  skillLevels?: Record<string, ProficiencyLevel>;
  careerGoal?: string;
  weeklyAvailableHours?: number;
  experienceLevel?: string;
  technicalSkills: StudentSkillEntry[];
  programmingLanguages: string[];
  frameworks: string[];
  tools: string[];
  databases: string[];
  interests: string[];
  projects: StudentProjectSummary[];
  experience: string;
  careerGoals: {
    targetCareerId: string;
    targetCareerTitle: string;
    alternativeCareerIds: string[];
    shortTermGoal: string;
    longTermGoal: string;
  };
  weeklyStudyHours: number;
  learningPreferences: {
    learningStyle: 'Hands-on Projects' | 'Structured Courses' | 'Official Docs & Reading' | 'Mixed';
    preferredResources: string[];
    preferredLanguage: string;
  };
  targetTimeline: string;
  onboardingCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserAccount {
  uid: string;
  name?: string;
  fullName: string;
  email: string;
  photoURL?: string;
  country?: string;
  role: 'student' | 'admin';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AssessmentQuestion {
  id: string;
  skill: string;
  type: 'multiple_choice' | 'scenario' | 'technical' | 'problem_solving';
  difficulty: ProficiencyLevel;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface SkillAssessmentResult {
  skill: string;
  correct: number;
  total: number;
  percentage: number;
  verifiedLevel: ProficiencyLevel;
}

export interface AssessmentRecord {
  assessmentId: string;
  userId: string;
  careerId: string;
  careerTitle: string;
  questions: AssessmentQuestion[];
  answers: number[];
  score: number;
  correctCount: number;
  totalQuestions: number;
  skillWiseResults: SkillAssessmentResult[];
  strengths: string[];
  weaknesses: string[];
  aiFeedback: string;
  completedAt?: unknown;
  createdAt?: unknown;
}

export interface DynamicCareerCompetency {
  uri?: string;
  name: string;
  type: 'skill' | 'knowledge' | 'technology';
  importance: 'Essential' | 'Optional';
  source: 'ESCO' | 'O*NET';
}

export interface DynamicCareerCandidate {
  uri: string;
  title: string;
  code?: string;
  description?: string;
  source: 'ESCO' | 'O*NET';
}

export interface DynamicCareerData {
  careerId: string;
  requestedTitle: string;
  officialTitle: string;
  code?: string;
  uri?: string;
  description: string;
  alternativeLabels: string[];
  essentialSkills: DynamicCareerCompetency[];
  essentialKnowledge: DynamicCareerCompetency[];
  optionalSkills: DynamicCareerCompetency[];
  optionalKnowledge: DynamicCareerCompetency[];
  source: {
    provider: string;
    endpoint: string;
    occupationUrl: string;
    matchedViaQuery: string;
    fetchedAt: string;
    onetEnriched?: boolean;
  };
  candidates: DynamicCareerCandidate[];
}

export interface SupportedCareerOption {
  careerId: string;
  title: string;
  category: string;
  inLocalCatalog: boolean;
}

export interface RoadmapTask {
  taskId: string;
  stageIndex: number;
  weekLabel: string;
  title: string;
  description: string;
  skill: string;
  tools?: string[];
  practicalExercise?: string;
  estimatedHours: number;
  taskType: 'learn' | 'exercise' | 'project' | 'assessment';
  resources: { title: string; url: string; provider: string }[];
  status: 'not_started' | 'in_progress' | 'completed';
  notes?: string;
  dueDateLabel?: string;
}

export interface RoadmapMilestone {
  milestoneId: string;
  stageIndex: number;
  level?: ProficiencyLevel;
  weekRange: string;
  title: string;
  objectives: string[];
  skillsCovered: string[];
  tools?: string[];
  completionCriteria?: string[];
  deliverable: string;
  completed: boolean;
}

export interface RoadmapFinalProject {
  title: string;
  description: string;
  deliverables: string[];
  technologies: string[];
  evaluationCriteria: string[];
  estimatedHours: number;
}

export interface RoadmapRecord {
  roadmapId: string;
  uid?: string;
  userId: string;
  careerId: string;
  careerTitle: string;
  careerOfficialTitle?: string;
  careerSource?: string;
  careerUri?: string;
  careerDescription?: string;
  targetCareer?: string;
  roadmapTitle?: string;
  totalWeeks?: number;
  durationWeeks: number;
  weeklyStudyHours: number;
  overview: string;
  aiReasoning: string;
  weeklyTasks?: RoadmapTask[];
  resources?: { title: string; url: string; provider: string }[];
  projects?: string[];
  finalProject?: RoadmapFinalProject;
  milestones: RoadmapMilestone[];
  tasks: RoadmapTask[];
  status: 'active' | 'archived' | 'completed';
  version: number;
  generatedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProgressSummary {
  uid: string;
  completedTasks: string[];
  completedProjects: string[];
  completedMilestones: string[];
  learningHours: number;
  completionPercentage: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProgressRecord {
  recordId: string;
  userId: string;
  roadmapId: string;
  taskId: string;
  completionStatus: 'not_started' | 'in_progress' | 'completed';
  completedAt?: string;
  learningHours: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProjectRecord {
  userProjectId: string;
  userId: string;
  projectId: string;
  careerId?: string;
  title: string;
  difficulty: ProficiencyLevel;
  status: 'not_started' | 'in_progress' | 'completed';
  githubUrl?: string;
  notes?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedCareerRecord {
  savedId: string;
  userId: string;
  careerId: string;
  savedAt?: unknown;
  createdAt?: unknown;
}

export interface MentorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  suggestedFollowUps?: string[];
}

export interface AiConversationRecord {
  conversationId: string;
  userId: string;
  title: string;
  messages: MentorMessage[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SkillGapItem {
  skillName: string;
  competencyType?: 'skill' | 'knowledge' | 'technology';
  source?: string;
  sourceUri?: string;
  importance: 'Essential' | 'Optional';
  requiredProficiency: ProficiencyLevel;
  currentProficiency: ProficiencyLevel | 'None';
  evidenceSource: string;
  gapStatus: 'Already Acquired' | 'Needs Improvement' | 'Not Yet Learned';
  priority: 'High' | 'Medium' | 'Low';
  estimatedHours: number;
  whyItMatters?: string;
  actionableNextStep: string;
  recommendedResources: { title: string; url: string; provider: string }[];
  practicalExercise: string;
}

export interface CareerReadinessBreakdown {
  overallScore: number;
  skillCoverageScore: number;
  assessmentEvidenceScore: number;
  roadmapCompletionScore: number;
  projectExecutionScore: number;
  formulaDescription: string;
  strongAreas: string[];
  missingAreas: string[];
  immediateAttention: string;
  nextMilestone: string;
}

export interface SkillGapAnalysisRecord {
  analysisId: string;
  uid?: string;
  userId: string;
  careerId: string;
  careerTitle: string;
  careerOfficialTitle?: string;
  careerSource?: string;
  careerUri?: string;
  targetCareer?: string;
  coverageScore: number;
  acquiredCount: number;
  partialCount: number;
  missingCount: number;
  remainingHours: number;
  existingSkills?: string[];
  requiredSkills?: string[];
  acquiredSkills?: string[];
  missingSkills?: string[];
  partialSkills?: string[];
  recommendations?: string[];
  items: SkillGapItem[];
  aiExplanation?: Record<string, unknown>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type JobApplicationStatus =
  | 'saved'
  | 'applied'
  | 'interviewing'
  | 'offer'
  | 'rejected';

export type JobWorkMode = 'Remote' | 'Hybrid' | 'On-site';

export interface JobApplicationRecord {
  applicationId: string;
  userId: string;
  company: string;
  roleTitle: string;
  status: JobApplicationStatus;
  location?: string;
  workMode?: JobWorkMode;
  jobUrl?: string;
  salaryRange?: string;
  appliedDate?: string;
  nextStep?: string;
  notes?: string;
  careerId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

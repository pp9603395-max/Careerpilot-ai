import {
  CareerCategory,
  CareerExperienceLevel,
  CareerLearningResource,
  CareerProjectTemplate,
  CareerRole,
  CareerSkillRequirement,
  ProficiencyLevel,
} from '../types/career';

export const VERIFIED_DATE = '2026-11-28';

export function makeSkill(
  name: string,
  category: string,
  importance: 'Essential' | 'Optional',
  requiredProficiency: ProficiencyLevel,
  estimatedLearningHours: number,
  description: string
): CareerSkillRequirement {
  const skillId = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return {
    skillId,
    name,
    category,
    importance,
    requiredProficiency,
    estimatedLearningHours,
    description,
  };
}

export function makeResource(
  careerId: string,
  idx: number,
  title: string,
  provider: string,
  url: string,
  level: ProficiencyLevel,
  resourceType: CareerLearningResource['resourceType'],
  costType: CareerLearningResource['costType'] = 'Free'
): CareerLearningResource {
  return {
    resourceId: `${careerId}-res-${idx}`,
    title,
    provider,
    url,
    level,
    resourceType,
    costType,
    verifiedAt: VERIFIED_DATE,
  };
}

export function makeProject(
  careerId: string,
  idx: number,
  title: string,
  difficulty: ProficiencyLevel,
  description: string,
  requiredSkills: string[],
  technologies: string[],
  estimatedDuration: string,
  learningObjectives: string[],
  mainFeatures: string[],
  implementationGuidance: string[],
  expectedOutcome: string,
  referenceUrl?: string
): CareerProjectTemplate {
  const roleLabel = careerId
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return {
    projectId: `${careerId}-proj-${idx}`,
    careerId,
    title,
    description,
    difficulty,
    requiredSkills,
    technologies,
    estimatedDuration,
    learningObjectives,
    mainFeatures,
    implementationGuidance,
    expectedOutcome,
    referenceUrl,
    problemSolved: description,
    whyNeeded: `Addresses a core production workflow encountered by ${roleLabel} teams using ${technologies.slice(0, 3).join(', ')}, turning theoretical study into verifiable engineering proof.`,
    targetUsers: [
      `${roleLabel} engineering & product teams`,
      'Operations & domain stakeholders evaluating measurable outputs',
      'Technical hiring reviewers assessing portfolio quality',
    ],
    majorModules: mainFeatures.slice(0, 4),
    githubPortfolioTips: [
      'Include an architecture diagram and concise README explaining the problem statement, design trade-offs, and setup commands.',
      `Add automated tests or evaluation benchmarks demonstrating ${requiredSkills.slice(0, 2).join(' and ')} proficiency.`,
      'Tag a clean release and document concrete metrics or screenshots verifying the final expected outcome.',
    ],
    projectClassification: 'Recommended Learning Project',
  };
}

const SUBJECTS_BY_CATEGORY: Record<CareerCategory, string[]> = {
  'Software Engineering': [
    'Data Structures & Algorithms',
    'Operating Systems & Concurrency',
    'Database Management Systems (SQL/NoSQL)',
    'Computer Networks & HTTP Protocols',
    'Software Architecture & Automated Testing',
  ],
  'AI & Machine Learning': [
    'Linear Algebra & Matrix Calculus',
    'Probability Theory & Statistical Inference',
    'Machine Learning & Deep Neural Networks',
    'Data Structures & Python Optimization',
    'Model Evaluation, MLOps & Ethics',
  ],
  'Data & Analytics': [
    'Probability, Statistics & Hypothesis Testing',
    'Relational Databases & Advanced SQL',
    'Data Modeling, Warehousing & ETL Design',
    'Data Visualization & Executive Storytelling',
    'Applied Python / Analytics Automation',
  ],
  'Cloud & Infrastructure': [
    'Linux Administration & Shell Scripting',
    'Computer Networking (TCP/IP, DNS, VPC, TLS)',
    'Distributed Systems & Fault Tolerance',
    'Containers, Orchestration & Infrastructure as Code',
    'Observability, Security & Cost Engineering',
  ],
  Cybersecurity: [
    'Computer Networks & Packet Analysis',
    'Operating System Internals (Linux & Windows)',
    'Applied Cryptography & Identity Protocols',
    'Web/Application Security (OWASP Top 10)',
    'Threat Modeling, SIEM Logging & Incident Response',
  ],
  'Design & Product': [
    'Human-Computer Interaction (HCI) & Usability',
    'Design Systems, Typography & Accessibility (WCAG)',
    'User Research & Quantitative Product Analytics',
    'Information Architecture & Rapid Prototyping',
    'Product Strategy, Roadmapping & Cross-Functional Delivery',
  ],
  'Mobile & Emerging Tech': [
    'Object-Oriented & Reactive Architecture',
    'Hardware-Software Interfacing / Platform Lifecycles',
    'Memory, Battery & Real-Time Performance Optimization',
    'Networking, Offline Sync & Local Persistence',
    'Security, Cryptography & Store/Device Deployment',
  ],
};

function buildStructuredTechStack(input: CompactCareerInput): { category: string; items: string[] }[] {
  const stack: { category: string; items: string[] }[] = [];

  if (input.programmingLanguages.length > 0) {
    stack.push({
      category: 'Programming & Query Languages',
      items: input.programmingLanguages,
    });
  }

  if (input.frameworks.length > 0) {
    const fwLabel =
      input.category === 'AI & Machine Learning'
        ? 'AI / ML Frameworks & Libraries'
        : input.category === 'Data & Analytics'
          ? 'Data & Analytics Frameworks'
          : input.category === 'Cloud & Infrastructure'
            ? 'Infrastructure, Orchestration & Cloud Frameworks'
            : input.category === 'Cybersecurity'
              ? 'Security Frameworks & Standards'
              : input.category === 'Design & Product'
                ? 'Design Systems & Product Frameworks'
                : 'Core Frameworks & Libraries';
    stack.push({
      category: fwLabel,
      items: input.frameworks,
    });
  }

  if (input.tools.length > 0) {
    const dbKeywords = ['sql', 'postgres', 'mongo', 'redis', 'snowflake', 'bigquery', 'oracle', 'mysql', 'dynamo', 'spark', 'kafka', 'dbt', 'airflow'];
    const cloudKeywords = ['aws', 'gcp', 'azure', 'docker', 'kubernetes', 'terraform', 'ansible', 'github actions', 'jenkins', 'prometheus', 'grafana', 'cloudflare', 'vercel', 'linux'];

    const dataTools = input.tools.filter((t) =>
      dbKeywords.some((k) => t.toLowerCase().includes(k))
    );
    const cloudTools = input.tools.filter(
      (t) =>
        !dataTools.includes(t) &&
        cloudKeywords.some((k) => t.toLowerCase().includes(k))
    );
    const domainTools = input.tools.filter(
      (t) => !dataTools.includes(t) && !cloudTools.includes(t)
    );

    if (dataTools.length > 0) {
      stack.push({ category: 'Databases & Data Platforms', items: dataTools });
    }
    if (cloudTools.length > 0) {
      stack.push({ category: 'Cloud, Containers & DevOps', items: cloudTools });
    }
    if (domainTools.length > 0) {
      stack.push({ category: 'Role-Specific Tools & Platforms', items: domainTools });
    }
  }

  return stack;
}

export function buildStandardSources(
  ncoCode: string,
  escoLabel: string,
  onetCode: string
): CareerRole['sources'] {
  return [
    {
      sourceId: 'ncs-india',
      sourceName: 'National Career Service (NCS India)',
      sourceUrl: 'https://www.ncs.gov.in/',
      classificationCode: `NCO-2015: ${ncoCode}`,
      regionContext: 'India (NCS)',
      provenanceType: 'Curated from official framework',
      datasetVersion: 'NCO-2015 / NCS 2026',
      lastVerifiedAt: VERIFIED_DATE,
    },
    {
      sourceId: 'esco-eu',
      sourceName: 'ESCO — European Skills, Competences, Qualifications and Occupations',
      sourceUrl: 'https://esco.ec.europa.eu/',
      classificationCode: `ESCO Occupation: ${escoLabel}`,
      regionContext: 'European Union (ESCO)',
      provenanceType: 'Live API compatible',
      datasetVersion: 'ESCO v1.2.0',
      lastVerifiedAt: VERIFIED_DATE,
    },
    {
      sourceId: 'onet-us',
      sourceName: 'O*NET OnLine (U.S. Dept. of Labor)',
      sourceUrl: `https://www.onetonline.org/link/summary/${onetCode}`,
      classificationCode: `O*NET-SOC: ${onetCode}`,
      regionContext: 'United States / International (O*NET)',
      provenanceType: 'Curated from official framework',
      datasetVersion: 'O*NET 29.1',
      lastVerifiedAt: VERIFIED_DATE,
    },
  ];
}

export interface CompactCareerInput {
  careerId: string;
  title: string;
  category: CareerCategory;
  careerType: CareerRole['careerType'];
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
  proficiencyLevels: CareerRole['proficiencyLevels'];
  learningSequence: CareerRole['learningSequence'];
  suggestedWeeklyHours: number;
  learningResources: CareerLearningResource[];
  projectRecommendations: CareerProjectTemplate[];
  certifications: CareerRole['certifications'];
  relatedCareers: string[];
  jobTitles: string[];
  industries: string[];
  interviewTopics: string[];
  careerProgression: CareerRole['careerProgression'];
  ncoCode: string;
  ncsOverview: string;
  trainingEcosystem: string[];
  escoOccupation: string;
  onetCode: string;
  jobZone: string;
  outlookNote: string;
}

export function createCareerRole(input: CompactCareerInput): CareerRole {
  const totalHours = input.essentialSkills.reduce(
    (sum, s) => sum + s.estimatedLearningHours,
    0
  );
  const minWeeksAt10Hrs = Math.max(8, Math.round((totalHours * 0.75) / 10));
  const typicalWeeksAt10Hrs = Math.max(12, Math.round(totalHours / 10));

  return {
    careerId: input.careerId,
    title: input.title,
    category: input.category,
    careerType: input.careerType,
    experienceLevel: input.experienceLevel,
    shortDescription: input.shortDescription,
    description: input.description,
    responsibilities: input.responsibilities,
    dayToDayActivities: input.dayToDayActivities,
    educationRequirements: input.educationRequirements,
    recommendedQualifications: input.recommendedQualifications,
    prerequisites: input.prerequisites,
    essentialSkills: input.essentialSkills,
    optionalSkills: input.optionalSkills,
    softSkills: input.softSkills,
    programmingLanguages: input.programmingLanguages,
    frameworks: input.frameworks,
    tools: input.tools,
    technologyStack: buildStructuredTechStack(input),
    importantSubjects: SUBJECTS_BY_CATEGORY[input.category] || SUBJECTS_BY_CATEGORY['Software Engineering'],
    proficiencyLevels: input.proficiencyLevels,
    learningSequence: input.learningSequence,
    estimatedLearningDuration: {
      totalHours,
      minWeeksAt10Hrs,
      typicalWeeksAt10Hrs,
      suggestedWeeklyHours: input.suggestedWeeklyHours,
      disclaimer:
        'Estimated study duration based on foundational skill hours at 10 hrs/week. Actual preparation time varies by prior background and practice consistency; this is not a guarantee of employment.',
    },
    learningResources: input.learningResources,
    projectRecommendations: input.projectRecommendations,
    certifications: input.certifications,
    relatedCareers: input.relatedCareers,
    jobTitles: input.jobTitles,
    industries: input.industries,
    interviewTopics: input.interviewTopics,
    careerProgression: input.careerProgression,
    indianContext: {
      ncoReference: `NCO-2015 ${input.ncoCode}`,
      ncsOverview: input.ncsOverview,
      trainingEcosystem: input.trainingEcosystem,
    },
    internationalContext: {
      escoOccupation: input.escoOccupation,
      onetCode: input.onetCode,
      jobZone: input.jobZone,
    },
    salaryInformation: {
      available: false,
      note: 'Compensation varies significantly by city, company stage, and skill depth. Refer to verified regional wage surveys on National Career Service (India) or U.S. BLS Occupational Outlook via O*NET for official, date-stamped ranges rather than generalized estimates.',
      sourceReference: `NCS India (${input.ncoCode}) & O*NET ${input.onetCode}`,
      asOfDate: VERIFIED_DATE,
    },
    industryInformation: {
      outlookNote: input.outlookNote,
      sourceReference: `O*NET 29.1 (${input.onetCode}) & ESCO v1.2`,
      asOfDate: VERIFIED_DATE,
    },
    sources: buildStandardSources(input.ncoCode, input.escoOccupation, input.onetCode),
    lastVerifiedAt: VERIFIED_DATE,
  };
}

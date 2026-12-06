import { CareerProjectTemplate, CareerRole, CareerSkillRequirement } from '../types/career';
import { CAREER_CATALOG_PART_1 } from './careerCatalogPart1';
import { CAREER_CATALOG_PART_2 } from './careerCatalogPart2';

export const CAREER_CATALOG: CareerRole[] = [
  ...CAREER_CATALOG_PART_1,
  ...CAREER_CATALOG_PART_2,
];

export function getCareerById(careerId: string): CareerRole | undefined {
  return CAREER_CATALOG.find((c) => c.careerId === careerId);
}

export function getAllUniqueSkills(): CareerSkillRequirement[] {
  const map = new Map<string, CareerSkillRequirement>();
  for (const career of CAREER_CATALOG) {
    for (const skill of [...career.essentialSkills, ...career.optionalSkills]) {
      if (!map.has(skill.skillId)) {
        map.set(skill.skillId, skill);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function getAllProjectTemplates(): CareerProjectTemplate[] {
  return CAREER_CATALOG.flatMap((c) => c.projectRecommendations);
}

export const CAREER_CATEGORIES = [
  'All Categories',
  'Software Engineering',
  'AI & Machine Learning',
  'Data & Analytics',
  'Cloud & Infrastructure',
  'Cybersecurity',
  'Design & Product',
  'Mobile & Emerging Tech',
] as const;

export const COMMON_TECH_SKILLS = [
  'HTML & CSS',
  'JavaScript',
  'TypeScript',
  'React',
  'Next.js',
  'Node.js',
  'Express.js',
  'Python',
  'Java',
  'C++',
  'Go',
  'Kotlin',
  'Dart / Flutter',
  'SQL',
  'PostgreSQL',
  'MongoDB',
  'Firebase / Firestore',
  'Git & GitHub',
  'Docker',
  'Kubernetes',
  'Linux',
  'AWS / GCP / Azure',
  'Terraform',
  'Data Structures & Algorithms',
  'Machine Learning',
  'PyTorch',
  'Pandas & NumPy',
  'Power BI / Tableau',
  'Figma',
  'Playwright / Testing',
  'Cybersecurity / Networking',
  'Solidity',
];

export const INTEREST_AREAS = [
  'Artificial Intelligence',
  'Web Development',
  'App Development',
  'Data Science',
  'Cybersecurity',
  'Cloud Computing',
  'Software Engineering',
  'UI/UX Design',
  'Product & Analytics',
  'Blockchain & Systems',
];

import { CAREER_CATALOG } from './careerCatalog.js';
import type { SupportedCareerOption } from '../types/career.js';

const ADDITIONAL_TECH_ROLES: Omit<SupportedCareerOption, 'inLocalCatalog'>[] = [
  { careerId: 'full-stack-developer', title: 'Full Stack Developer', category: 'Software Engineering' },
  { careerId: 'frontend-developer', title: 'Frontend Developer', category: 'Software Engineering' },
  { careerId: 'backend-developer', title: 'Backend Developer', category: 'Software Engineering' },
  { careerId: 'software-engineer', title: 'Software Engineer', category: 'Software Engineering' },
  { careerId: 'data-analyst', title: 'Data Analyst', category: 'Data & Analytics' },
  { careerId: 'data-scientist', title: 'Data Scientist', category: 'Data & Analytics' },
  { careerId: 'data-engineer', title: 'Data Engineer', category: 'Data & Analytics' },
  { careerId: 'machine-learning-engineer', title: 'Machine Learning Engineer', category: 'AI & Machine Learning' },
  { careerId: 'ai-engineer', title: 'AI Engineer', category: 'AI & Machine Learning' },
  { careerId: 'ai-ml-research-engineer', title: 'AI/ML Research Engineer', category: 'AI & Machine Learning' },
  { careerId: 'cybersecurity-analyst', title: 'Cybersecurity Analyst', category: 'Cybersecurity' },
  { careerId: 'cloud-engineer', title: 'Cloud Engineer', category: 'Cloud & Infrastructure' },
  { careerId: 'devops-engineer', title: 'DevOps Engineer', category: 'Cloud & Infrastructure' },
  { careerId: 'ui-ux-designer', title: 'UI/UX Designer', category: 'Design & Product' },
  { careerId: 'database-administrator', title: 'Database Administrator', category: 'Data & Analytics' },
  { careerId: 'network-engineer', title: 'Network Engineer', category: 'Cloud & Infrastructure' },
  { careerId: 'mobile-app-developer', title: 'Mobile App Developer', category: 'Mobile & Emerging Tech' },
  { careerId: 'business-analyst', title: 'Business Analyst', category: 'Design & Product' },
  { careerId: 'qa-engineer', title: 'QA Engineer', category: 'Software Engineering' },
  { careerId: 'software-tester', title: 'Software Tester', category: 'Software Engineering' },
];

export function slugifyCareerTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'custom-career'
  );
}

const catalogIdSet = new Set(CAREER_CATALOG.map((c) => c.careerId));

function buildSupportedCareerOptions(): SupportedCareerOption[] {
  const byId = new Map<string, SupportedCareerOption>();

  for (const role of ADDITIONAL_TECH_ROLES) {
    byId.set(role.careerId, {
      ...role,
      inLocalCatalog: catalogIdSet.has(role.careerId),
    });
  }

  for (const cat of CAREER_CATALOG) {
    if (!byId.has(cat.careerId)) {
      byId.set(cat.careerId, {
        careerId: cat.careerId,
        title: cat.title,
        category: cat.category,
        inLocalCatalog: true,
      });
    }
  }

  return Array.from(byId.values());
}

export const SUPPORTED_CAREER_OPTIONS: SupportedCareerOption[] = buildSupportedCareerOptions();

export function findSupportedCareerByIdOrTitle(input: string): SupportedCareerOption | undefined {
  const normalized = input.trim().toLowerCase();
  if (!normalized) return undefined;
  const slug = slugifyCareerTitle(normalized);
  return SUPPORTED_CAREER_OPTIONS.find(
    (opt) =>
      opt.careerId === normalized ||
      opt.careerId === slug ||
      opt.title.toLowerCase() === normalized
  );
}

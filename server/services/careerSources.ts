import { CAREER_DATA_SOURCES } from '../../src/data/dataSources.js';
import {
  SUPPORTED_CAREER_OPTIONS,
  findSupportedCareerByIdOrTitle,
  slugifyCareerTitle,
} from '../../src/data/supportedCareers.js';
import type {
  DynamicCareerCandidate,
  DynamicCareerCompetency,
  DynamicCareerData,
} from '../../src/types/career.js';

export interface EscoSearchItem {
  uri: string;
  title: string;
  code?: string;
  description?: string;
  className?: string;
}

export class CareerApiUnavailableError extends Error {
  statusCode: number;
  retryable: boolean;

  constructor(message: string, statusCode = 502, retryable = true) {
    super(message);
    this.name = 'CareerApiUnavailableError';
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export type DynamicCareerResolutionResult =
  | {
      matched: true;
      career: DynamicCareerData;
    }
  | {
      matched: false;
      query: string;
      message: string;
      suggestions: { careerId: string; title: string }[];
    };

const DEFAULT_ESCO_BASE = 'https://ec.europa.eu/esco/api';
const ONET_V2_BASE = 'https://api-v2.onetcenter.org/online';
const ONET_V1_BASE = 'https://services.onetcenter.org/ws/online';

function resolveEscoBaseUrl(): string {
  const raw = process.env.ESCO_API_BASE_URL?.trim();
  if (!raw) return DEFAULT_ESCO_BASE;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'ec.europa.eu' || parsed.hostname.endsWith('.europa.eu'))
    ) {
      return raw.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default official ESCO endpoint
  }
  return DEFAULT_ESCO_BASE;
}

const ESCO_BASE = resolveEscoBaseUrl();

/**
 * Search-query naming normalizations ONLY (zero hardcoded skills).
 * Maps modern industry job titles to official ESCO European occupation search terms
 * so ESCO's REST API returns the genuine occupation resource and its real skills/knowledge.
 */
const ESCO_SEARCH_SYNONYMS: Record<string, { queries: string[]; preferredIscoPrefixes?: string[] }> = {
  'full-stack-developer': {
    queries: ['web developer', 'software developer', 'ICT application developer'],
    preferredIscoPrefixes: ['2513', '2512', '2514'],
  },
  'frontend-developer': {
    queries: ['user interface developer', 'web developer'],
    preferredIscoPrefixes: ['2512', '2513'],
  },
  'front-end-developer': {
    queries: ['user interface developer', 'web developer'],
    preferredIscoPrefixes: ['2512', '2513'],
  },
  'backend-developer': {
    queries: ['software developer', 'database developer', 'ICT application developer'],
    preferredIscoPrefixes: ['2512', '2521', '2514'],
  },
  'back-end-developer': {
    queries: ['software developer', 'database developer'],
    preferredIscoPrefixes: ['2512', '2521'],
  },
  'software-engineer': {
    queries: ['software developer', 'software architect', 'ICT application developer'],
    preferredIscoPrefixes: ['2512', '2514'],
  },
  'data-analyst': {
    queries: ['data analyst', 'ICT business analyst'],
    preferredIscoPrefixes: ['2511'],
  },
  'data-scientist': {
    queries: ['data scientist'],
    preferredIscoPrefixes: ['2511'],
  },
  'data-engineer': {
    queries: ['data warehouse designer', 'database developer', 'database integrator'],
    preferredIscoPrefixes: ['2521', '2511'],
  },
  'machine-learning-engineer': {
    queries: ['ICT intelligent systems designer', 'computer scientist', 'data scientist'],
    preferredIscoPrefixes: ['2511', '2529'],
  },
  'ai-engineer': {
    queries: ['ICT intelligent systems designer', 'knowledge engineer', 'computer scientist'],
    preferredIscoPrefixes: ['2511', '2529'],
  },
  'ai-ml-research-engineer': {
    queries: ['ICT research consultant', 'computer scientist', 'ICT intelligent systems designer'],
    preferredIscoPrefixes: ['2511', '1223'],
  },
  'cybersecurity-analyst': {
    queries: ['ICT security administrator', 'ICT security consultant', 'ICT security technician', 'digital forensics expert'],
    preferredIscoPrefixes: ['2529', '3512'],
  },
  'cyber-security-analyst': {
    queries: ['ICT security administrator', 'ICT security consultant'],
    preferredIscoPrefixes: ['2529', '3512'],
  },
  'information-security-analyst': {
    queries: ['ICT security administrator', 'ICT security consultant'],
    preferredIscoPrefixes: ['2529', '3512'],
  },
  'cloud-engineer': {
    queries: ['ICT system architect', 'ICT system administrator', 'ICT network architect'],
    preferredIscoPrefixes: ['2511', '2522', '2523'],
  },
  'devops-engineer': {
    queries: ['integration engineer', 'ICT system administrator', 'ICT system integration consultant'],
    preferredIscoPrefixes: ['2511', '2522'],
  },
  'site-reliability-engineer': {
    queries: ['ICT system administrator', 'ICT capacity planner', 'ICT resilience manager'],
    preferredIscoPrefixes: ['2522', '2523', '2529'],
  },
  'ui-ux-designer': {
    queries: ['user interface designer', 'user experience analyst'],
    preferredIscoPrefixes: ['2513', '2511'],
  },
  'ux-designer': {
    queries: ['user experience analyst', 'user interface designer'],
    preferredIscoPrefixes: ['2511', '2513'],
  },
  'database-administrator': {
    queries: ['database administrator', 'database developer'],
    preferredIscoPrefixes: ['2521'],
  },
  'network-engineer': {
    queries: ['ICT network engineer', 'ICT network architect', 'ICT network technician'],
    preferredIscoPrefixes: ['2523', '3513'],
  },
  'mobile-app-developer': {
    queries: ['mobile application developer', 'ICT application developer'],
    preferredIscoPrefixes: ['2514', '2512'],
  },
  'mobile-developer': {
    queries: ['mobile application developer'],
    preferredIscoPrefixes: ['2514'],
  },
  'business-analyst': {
    queries: ['ICT business analyst', 'business analyst'],
    preferredIscoPrefixes: ['2511', '2421'],
  },
  'qa-engineer': {
    queries: ['software tester', 'ICT quality assurance manager', 'ICT system tester'],
    preferredIscoPrefixes: ['2519'],
  },
  'software-tester': {
    queries: ['software tester', 'ICT system tester', 'ICT usability tester'],
    preferredIscoPrefixes: ['2519'],
  },
  'embedded-systems-engineer': {
    queries: ['embedded systems software developer', 'embedded systems designer'],
    preferredIscoPrefixes: ['2514', '2152'],
  },
  'game-developer': {
    queries: ['digital games developer', 'digital games designer'],
    preferredIscoPrefixes: ['2513', '2166'],
  },
  'product-manager': {
    queries: ['ICT product manager', 'product manager'],
    preferredIscoPrefixes: ['1330', '2431', '2511'],
  },
  'blockchain-developer': {
    queries: ['software developer', 'ICT application developer'],
    preferredIscoPrefixes: ['2512', '2514'],
  },
  'nlp-engineer': {
    queries: ['language engineer', 'ICT intelligent systems designer'],
    preferredIscoPrefixes: ['2152', '2511'],
  },
  'computer-vision-engineer': {
    queries: ['ICT intelligent systems designer', 'computer scientist'],
    preferredIscoPrefixes: ['2511'],
  },
  'generative-ai-engineer': {
    queries: ['ICT intelligent systems designer', 'knowledge engineer'],
    preferredIscoPrefixes: ['2511', '2529'],
  },
  'mlops-engineer': {
    queries: ['integration engineer', 'ICT system architect', 'ICT intelligent systems designer'],
    preferredIscoPrefixes: ['2511', '2522'],
  },
  'systems-engineer': {
    queries: ['ICT system developer', 'ICT system architect', 'ICT system analyst'],
    preferredIscoPrefixes: ['2511'],
  },
  'iot-engineer': {
    queries: ['embedded systems software developer', 'ICT network engineer'],
    preferredIscoPrefixes: ['2514', '2523'],
  },
  'penetration-tester': {
    queries: ['ICT security consultant', 'ICT security administrator', 'digital forensics expert'],
    preferredIscoPrefixes: ['2529'],
  },
  'security-engineer': {
    queries: ['ICT security administrator', 'ICT security consultant'],
    preferredIscoPrefixes: ['2529'],
  },
};

const STOPWORDS = new Set([
  'a', 'an', 'and', 'the', 'of', 'in', 'for', 'to', 'with', 'on', 'at', 'by', 'or', 'as', 'is',
]);

// 15-minute in-memory TTL cache for live ESCO/O*NET responses
const CACHE_TTL_MS = 15 * 60 * 1000;
const careerCache = new Map<string, { expiresAt: number; value: DynamicCareerResolutionResult }>();

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

type OnetAuthConfig =
  | { mode: 'v2'; apiKey: string; baseUrl: string; headers: Record<string, string> }
  | { mode: 'v1'; username: string; password: string; baseUrl: string; headers: Record<string, string> };

function getOnetAuthConfig(): OnetAuthConfig | null {
  const apiKey = process.env.ONET_API_KEY?.trim();
  if (apiKey) {
    return {
      mode: 'v2',
      apiKey,
      baseUrl: ONET_V2_BASE,
      headers: {
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
    };
  }
  const username = process.env.ONET_API_USERNAME?.trim();
  const password = process.env.ONET_API_PASSWORD?.trim();
  if (username && password) {
    const authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
    return {
      mode: 'v1',
      username,
      password,
      baseUrl: ONET_V1_BASE,
      headers: {
        Accept: 'application/json',
        Authorization: authHeader,
      },
    };
  }
  return null;
}

export function hasOnetCredentials(): boolean {
  return Boolean(getOnetAuthConfig());
}

export function getSupportedCareerRoles() {
  return SUPPORTED_CAREER_OPTIONS;
}

export function getExternalSourceStatuses() {
  const onetConfig = getOnetAuthConfig();
  const onetConfigured = Boolean(onetConfig);

  return {
    checkedAt: new Date().toISOString(),
    sources: CAREER_DATA_SOURCES.map((src) => {
      if (src.sourceId === 'esco-eu') {
        return {
          ...src,
          liveConnectionAvailable: true,
          liveStatusNote:
            'ESCO public read-only REST API (ec.europa.eu/esco/api) is actively integrated for dynamic multi-career occupation, skill, and knowledge lookups.',
        };
      }
      if (src.sourceId === 'onet-us') {
        return {
          ...src,
          liveConnectionAvailable: onetConfigured,
          liveStatusNote: onetConfigured
            ? `O*NET Web Services ${onetConfig?.mode === 'v2' ? 'v2 (X-API-Key)' : 'v1'} credentials detected; live O*NET occupation, skills, knowledge, and technology lookups are enabled.`
            : 'O*NET Web Services API key (ONET_API_KEY) is not configured in the server environment; live dynamic lookups currently use the ESCO REST API.',
        };
      }
      return {
        ...src,
        liveConnectionAvailable: false,
        liveStatusNote:
          'National Career Service (India) does not expose an unrestricted public JSON API. CareerPilot AI provides curated NCO-2015 occupational context and links directly to ncs.gov.in.',
      };
    }),
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 9000
): Promise<{ ok: boolean; status: number; data?: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, status: resp.status };
    }
    const data = (await resp.json()) as T;
    return { ok: true, status: resp.status, data };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

interface RawEscoSearchResponse {
  _embedded?: {
    results?: Array<{
      uri?: string;
      title?: string;
      code?: string;
      description?: { en?: { literal?: string } };
      className?: string;
    }>;
  };
}

interface RawEscoOccupationResource {
  uri?: string;
  title?: string;
  code?: string;
  preferredLabel?: { en?: string };
  alternativeLabel?: { en?: string[] };
  description?: { en?: { literal?: string } };
  _links?: {
    hasEssentialSkill?: Array<{
      href?: string;
      uri?: string;
      title?: string;
      skillType?: string;
    }>;
    hasOptionalSkill?: Array<{
      href?: string;
      uri?: string;
      title?: string;
      skillType?: string;
    }>;
  };
}

async function rawSearchEsco(query: string, limit = 8): Promise<EscoSearchItem[]> {
  const url = new URL(`${ESCO_BASE}/search`);
  url.searchParams.set('text', query);
  url.searchParams.set('type', 'occupation');
  url.searchParams.set('language', 'en');
  url.searchParams.set('limit', String(limit));

  let res: { ok: boolean; status: number; data?: RawEscoSearchResponse };
  try {
    res = await fetchJsonWithTimeout<RawEscoSearchResponse>(
      url.toString(),
      { Accept: 'application/json' },
      9000
    );
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    throw new CareerApiUnavailableError(
      isTimeout
        ? 'The ESCO Career Data API timed out while searching for this career. Please retry.'
        : 'Unable to reach the ESCO Career Data API right now. Please retry.',
      503,
      true
    );
  }

  if (!res.ok || !res.data) {
    throw new CareerApiUnavailableError(
      `ESCO Career Data API returned HTTP ${res.status}. Please retry shortly.`,
      res.status >= 500 ? 503 : 502,
      true
    );
  }

  return (res.data._embedded?.results || [])
    .filter((r) => Boolean(r.uri && r.title))
    .map((r) => ({
      uri: r.uri!,
      title: r.title!,
      code: r.code,
      description: r.description?.en?.literal,
      className: r.className,
    }));
}

async function fetchEscoOccupationDetail(uri: string): Promise<RawEscoOccupationResource> {
  const url = new URL(`${ESCO_BASE}/resource/occupation`);
  url.searchParams.set('uri', uri);
  url.searchParams.set('language', 'en');

  let res: { ok: boolean; status: number; data?: RawEscoOccupationResource };
  try {
    res = await fetchJsonWithTimeout<RawEscoOccupationResource>(
      url.toString(),
      { Accept: 'application/json' },
      9000
    );
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    throw new CareerApiUnavailableError(
      isTimeout
        ? 'The ESCO Career Data API timed out while loading occupation competencies. Please retry.'
        : 'Unable to fetch occupation competencies from the ESCO Career Data API. Please retry.',
      503,
      true
    );
  }

  if (!res.ok || !res.data) {
    throw new CareerApiUnavailableError(
      `ESCO occupation detail lookup failed with HTTP ${res.status}. Please retry.`,
      res.status >= 500 ? 503 : 502,
      true
    );
  }

  return res.data;
}

/**
 * Live O*NET Web Services enrichment (uses ONET_API_KEY via X-API-Key header on v2, or v1 Basic Auth if configured).
 */
async function fetchOnetEnrichment(query: string): Promise<{
  code: string;
  title: string;
  description: string;
  skills: DynamicCareerCompetency[];
  knowledge: DynamicCareerCompetency[];
  url: string;
  endpoint: string;
} | null> {
  const auth = getOnetAuthConfig();
  if (!auth) return null;

  const { baseUrl, headers } = auth;

  try {
    const searchUrl = `${baseUrl}/search?keyword=${encodeURIComponent(query)}&end=5`;
    const searchRes = await fetchJsonWithTimeout<{
      occupation?: Array<{ code?: string; title?: string; relevance_score?: number }>;
    }>(searchUrl, headers, 7000);

    if (!searchRes.ok || !searchRes.data?.occupation?.length) return null;

    const top = searchRes.data.occupation[0];
    if (!top.code || !top.title) return null;

    // Validate lexical relevance
    const qTokens = tokenize(query);
    const titleLower = top.title.toLowerCase();
    const hasOverlap = qTokens.some((t) => titleLower.includes(t));
    if (!hasOverlap && (top.relevance_score ?? 0) < 75) {
      return null;
    }

    const occBase = `${baseUrl}/occupations/${encodeURIComponent(top.code)}`;
    const [detailRes, skillsRes, knowledgeRes, techRes] = await Promise.all([
      fetchJsonWithTimeout<{ description?: string }>(occBase, headers, 7000).catch(
        () => ({ ok: false, status: 500, data: undefined })
      ),
      fetchJsonWithTimeout<{ element?: Array<{ name?: string; score?: { value?: number } }> }>(
        `${occBase}/summary/skills`,
        headers,
        7000
      ).catch(() => ({ ok: false, status: 500, data: undefined })),
      fetchJsonWithTimeout<{ element?: Array<{ name?: string; score?: { value?: number } }> }>(
        `${occBase}/summary/knowledge`,
        headers,
        7000
      ).catch(() => ({ ok: false, status: 500, data: undefined })),
      fetchJsonWithTimeout<{
        category?: Array<{ example?: Array<{ name?: string; hot_technology?: boolean }> }>;
      }>(`${occBase}/summary/technology_skills`, headers, 7000).catch(
        () => ({ ok: false, status: 500, data: undefined })
      ),
    ]);

    const skills: DynamicCareerCompetency[] = [];
    for (const el of (skillsRes.data?.element || []).slice(0, 12)) {
      if (el.name) {
        skills.push({
          name: el.name,
          type: 'skill',
          importance: (el.score?.value ?? 60) >= 60 ? 'Essential' : 'Optional',
          source: 'O*NET',
        });
      }
    }
    for (const cat of (techRes.data?.category || []).slice(0, 8)) {
      for (const ex of (cat.example || []).slice(0, 2)) {
        if (ex.name) {
          skills.push({
            name: ex.name,
            type: 'technology',
            importance: ex.hot_technology ? 'Essential' : 'Optional',
            source: 'O*NET',
          });
        }
      }
    }

    const knowledge: DynamicCareerCompetency[] = (knowledgeRes.data?.element || [])
      .slice(0, 10)
      .filter((k) => Boolean(k.name))
      .map((k) => ({
        name: k.name!,
        type: 'knowledge' as const,
        importance: (k.score?.value ?? 60) >= 60 ? ('Essential' as const) : ('Optional' as const),
        source: 'O*NET' as const,
      }));

    return {
      code: top.code,
      title: top.title,
      description: detailRes.data?.description || '',
      skills,
      knowledge,
      url: `https://www.onetonline.org/link/summary/${top.code}`,
      endpoint: occBase,
    };
  } catch {
    return null;
  }
}

function scoreEscoCandidate(
  item: EscoSearchItem,
  queryTokens: string[],
  preferredIscoPrefixes?: string[]
): number {
  const titleLower = item.title.toLowerCase();
  const titleTokens = tokenize(item.title);
  const descLower = (item.description || '').toLowerCase();

  let score = 0;

  // Exact full phrase match
  const joinedQuery = queryTokens.join(' ');
  if (joinedQuery && titleLower === joinedQuery) {
    score += 100;
  } else if (joinedQuery && titleLower.includes(joinedQuery)) {
    score += 65;
  }

  // Word-level overlap on title
  let titleHits = 0;
  for (const qt of queryTokens) {
    if (titleTokens.includes(qt)) {
      titleHits++;
      score += 24;
    } else if (titleLower.includes(qt) && qt.length >= 4) {
      titleHits += 0.7;
      score += 14;
    } else if (descLower.includes(qt) && qt.length >= 4) {
      score += 5;
    }
  }

  // Require meaningful overlap if no synonym prefix boost
  if (queryTokens.length > 0 && titleHits === 0) {
    score -= 30;
  }

  // Boost preferred ISCO prefixes when resolving known tech roles
  if (preferredIscoPrefixes && item.code) {
    if (preferredIscoPrefixes.some((p) => item.code!.startsWith(p))) {
      score += 40;
    }
  }

  // Slightly penalize clearly unrelated manufacturing/transport/service codes when user asked for tech terms
  const techTerms = ['software', 'developer', 'engineer', 'data', 'cyber', 'security', 'cloud', 'devops', 'ai', 'ml', 'network', 'database', 'web', 'mobile', 'qa', 'tester', 'ui', 'ux', 'analyst', 'ict'];
  const isTechQuery = queryTokens.some((t) => techTerms.includes(t));
  if (isTechQuery && item.code && /^(25|35|21|24|13|12)/.test(item.code)) {
    score += 18;
  }

  return score;
}

function dedupeCompetencies(list: DynamicCareerCompetency[]): DynamicCareerCompetency[] {
  const seen = new Set<string>();
  const out: DynamicCareerCompetency[] = [];
  for (const item of list) {
    const key = item.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, name: item.name.trim() });
  }
  return out;
}

function mapEscoLinks(
  links: Array<{ uri?: string; title?: string; skillType?: string }> | undefined,
  importance: 'Essential' | 'Optional'
): { skills: DynamicCareerCompetency[]; knowledge: DynamicCareerCompetency[] } {
  const skills: DynamicCareerCompetency[] = [];
  const knowledge: DynamicCareerCompetency[] = [];

  for (const link of links || []) {
    const title = link.title?.trim();
    if (!title) continue;
    const isKnowledge = Boolean(link.skillType && link.skillType.endsWith('/knowledge'));
    const entry: DynamicCareerCompetency = {
      uri: link.uri,
      name: title,
      type: isKnowledge ? 'knowledge' : 'skill',
      importance,
      source: 'ESCO',
    };
    if (isKnowledge) {
      knowledge.push(entry);
    } else {
      skills.push(entry);
    }
  }

  return {
    skills: dedupeCompetencies(skills),
    knowledge: dedupeCompetencies(knowledge),
  };
}

function getSuggestedSupportedRoles(query: string): { careerId: string; title: string }[] {
  const tokens = tokenize(query);
  const scored = SUPPORTED_CAREER_OPTIONS.map((opt) => {
    const lower = `${opt.title} ${opt.category}`.toLowerCase();
    const hits = tokens.filter((t) => lower.includes(t)).length;
    return { opt, hits };
  }).sort((a, b) => b.hits - a.hits);

  return scored.slice(0, 6).map(({ opt }) => ({
    careerId: opt.careerId,
    title: opt.title,
  }));
}

/**
 * Dynamically resolves a career title (or explicit ESCO URI) directly from the live ESCO & O*NET APIs.
 * - Never substitutes hardcoded skills.
 * - Never silently substitutes an unrelated career.
 * - Throws CareerApiUnavailableError if the external API fails.
 */
export async function resolveDynamicCareer(
  inputQuery: string,
  options?: { uri?: string; requestedTitleOverride?: string }
): Promise<DynamicCareerResolutionResult> {
  const cleanInput = inputQuery.trim().slice(0, 100);
  const explicitUri = options?.uri?.trim();

  if (!cleanInput && !explicitUri) {
    return {
      matched: false,
      query: '',
      message: 'Please enter or select a career role to query the ESCO/O*NET API.',
      suggestions: SUPPORTED_CAREER_OPTIONS.slice(0, 6).map((c) => ({
        careerId: c.careerId,
        title: c.title,
      })),
    };
  }

  // Validate explicit ESCO URI if provided (strictly allow data.europa.eu/esco/occupation/*)
  if (explicitUri && !explicitUri.startsWith('http://data.europa.eu/esco/occupation/')) {
    return {
      matched: false,
      query: cleanInput || explicitUri,
      message: 'Invalid ESCO occupation URI provided.',
      suggestions: getSuggestedSupportedRoles(cleanInput),
    };
  }

  const cacheKey = explicitUri
    ? `uri::${explicitUri}::${(options?.requestedTitleOverride || cleanInput).toLowerCase()}`
    : `q::${cleanInput.toLowerCase()}`;

  const cached = careerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // Resolve canonical role label if user passed a slug like "cybersecurity-analyst"
  const knownOption = findSupportedCareerByIdOrTitle(cleanInput);
  const displayRequestedTitle =
    options?.requestedTitleOverride?.trim() || knownOption?.title || cleanInput;
  const slug = knownOption?.careerId || slugifyCareerTitle(displayRequestedTitle);

  let selectedUri = explicitUri || '';
  let matchedViaQuery = displayRequestedTitle;
  let candidates: DynamicCareerCandidate[] = [];

  if (!selectedUri) {
    const synonymConfig = ESCO_SEARCH_SYNONYMS[slug];
    const searchTerms = synonymConfig
      ? synonymConfig.queries
      : [displayRequestedTitle];

    const candidateMap = new Map<string, { item: EscoSearchItem; score: number; viaQuery: string }>();

    // Query live ESCO API with the normalized search terms
    for (let idx = 0; idx < searchTerms.length; idx++) {
      const term = searchTerms[idx];
      const results = await rawSearchEsco(term, 8);
      const termTokens = tokenize(term);

      for (const item of results) {
        const baseScore = scoreEscoCandidate(item, termTokens, synonymConfig?.preferredIscoPrefixes);
        // Prefer earlier primary search terms slightly
        const rankBonus = Math.max(0, (searchTerms.length - idx) * 6);
        const totalScore = baseScore + rankBonus;

        const existing = candidateMap.get(item.uri);
        if (!existing || totalScore > existing.score) {
          candidateMap.set(item.uri, { item, score: totalScore, viaQuery: term });
        }
      }

      // Stop early if we got a very strong match on the first search term
      const bestSoFar = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score)[0];
      if (idx === 0 && bestSoFar && bestSoFar.score >= 95 && synonymConfig) {
        // Still allow up to 2 terms to collect useful alternatives
        continue;
      }
      if (idx >= 1 && bestSoFar && bestSoFar.score >= 85) {
        break;
      }
    }

    const ranked = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score);
    const best = ranked[0];

    // Strict relevance threshold so nonsense/unmatched queries NEVER silently match unrelated jobs
    const minScore = synonymConfig ? 35 : 42;
    if (!best || best.score < minScore) {
      // Check O*NET live API as secondary source before returning no-match
      const onetOnly = await fetchOnetEnrichment(displayRequestedTitle);
      if (onetOnly && (onetOnly.skills.length > 0 || onetOnly.knowledge.length > 0)) {
        const onetCareer: DynamicCareerData = {
          careerId: slug,
          requestedTitle: displayRequestedTitle,
          officialTitle: onetOnly.title,
          code: onetOnly.code,
          description: onetOnly.description || `Occupational profile for ${onetOnly.title} retrieved from O*NET Web Services.`,
          alternativeLabels: [],
          essentialSkills: onetOnly.skills.filter((s) => s.importance === 'Essential'),
          essentialKnowledge: onetOnly.knowledge.filter((k) => k.importance === 'Essential'),
          optionalSkills: onetOnly.skills.filter((s) => s.importance === 'Optional'),
          optionalKnowledge: onetOnly.knowledge.filter((k) => k.importance === 'Optional'),
          source: {
            provider: 'O*NET Web Services API',
            endpoint: onetOnly.endpoint,
            occupationUrl: onetOnly.url,
            matchedViaQuery: displayRequestedTitle,
            fetchedAt: new Date().toISOString(),
            onetEnriched: true,
          },
          candidates: [],
        };
        const out: DynamicCareerResolutionResult = { matched: true, career: onetCareer };
        careerCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: out });
        return out;
      }

      const noMatch: DynamicCareerResolutionResult = {
        matched: false,
        query: displayRequestedTitle,
        message: `No matching career data was found in the ESCO or O*NET APIs for "${displayRequestedTitle}". Please choose one of the supported career roles or search using a standard occupation title.`,
        suggestions: getSuggestedSupportedRoles(displayRequestedTitle),
      };
      return noMatch;
    }

    selectedUri = best.item.uri;
    matchedViaQuery = best.viaQuery;
    candidates = ranked
      .filter((r) => r.score >= Math.max(25, minScore - 12))
      .slice(0, 6)
      .map((r) => ({
        uri: r.item.uri,
        title: r.item.title,
        code: r.item.code,
        description: r.item.description,
        source: 'ESCO' as const,
      }));
  }

  // Fetch the FULL live ESCO occupation resource (description, essential skills, essential knowledge, optional skills)
  const [escoDetail, onetData] = await Promise.all([
    fetchEscoOccupationDetail(selectedUri),
    fetchOnetEnrichment(displayRequestedTitle),
  ]);

  const officialTitle = escoDetail.preferredLabel?.en || escoDetail.title || displayRequestedTitle;
  const escoDesc = escoDetail.description?.en?.literal?.trim() || '';
  const essentialMapped = mapEscoLinks(escoDetail._links?.hasEssentialSkill, 'Essential');
  const optionalMapped = mapEscoLinks(escoDetail._links?.hasOptionalSkill, 'Optional');

  // Merge O*NET live skills/knowledge if O*NET credentials are configured and returned relevant data
  const mergedEssentialSkills = dedupeCompetencies([
    ...essentialMapped.skills,
    ...(onetData?.skills.filter((s) => s.importance === 'Essential') || []),
  ]);
  const mergedEssentialKnowledge = dedupeCompetencies([
    ...essentialMapped.knowledge,
    ...(onetData?.knowledge.filter((k) => k.importance === 'Essential') || []),
  ]);
  const mergedOptionalSkills = dedupeCompetencies([
    ...optionalMapped.skills,
    ...(onetData?.skills.filter((s) => s.importance === 'Optional') || []),
  ]);
  const mergedOptionalKnowledge = dedupeCompetencies([
    ...optionalMapped.knowledge,
    ...(onetData?.knowledge.filter((k) => k.importance === 'Optional') || []),
  ]);

  if (
    mergedEssentialSkills.length === 0 &&
    mergedEssentialKnowledge.length === 0 &&
    mergedOptionalSkills.length === 0
  ) {
    return {
      matched: false,
      query: displayRequestedTitle,
      message: `ESCO matched "${officialTitle}" but returned no competency records. Please select another supported career role.`,
      suggestions: getSuggestedSupportedRoles(displayRequestedTitle),
    };
  }

  const resolvedTitle = explicitUri && !options?.requestedTitleOverride ? officialTitle : displayRequestedTitle;
  const resolvedSlug = knownOption?.careerId || slugifyCareerTitle(resolvedTitle);

  const career: DynamicCareerData = {
    careerId: resolvedSlug,
    requestedTitle: resolvedTitle,
    officialTitle,
    code: onetData ? `${escoDetail.code || ''} / O*NET ${onetData.code}`.replace(/^ \/ /, '') : escoDetail.code,
    uri: escoDetail.uri || selectedUri,
    description:
      escoDesc ||
      onetData?.description ||
      `Official ESCO occupation profile for ${officialTitle}.`,
    alternativeLabels: (escoDetail.alternativeLabel?.en || []).slice(0, 12),
    essentialSkills: mergedEssentialSkills,
    essentialKnowledge: mergedEssentialKnowledge,
    optionalSkills: mergedOptionalSkills.slice(0, 24),
    optionalKnowledge: mergedOptionalKnowledge.slice(0, 16),
    source: {
      provider: onetData ? 'ESCO REST API + O*NET Web Services' : 'ESCO REST API (European Commission)',
      endpoint: `${ESCO_BASE}/resource/occupation?uri=${encodeURIComponent(selectedUri)}&language=en`,
      occupationUrl: escoDetail.uri || selectedUri,
      matchedViaQuery,
      fetchedAt: new Date().toISOString(),
      onetEnriched: Boolean(onetData),
    },
    candidates,
  };

  const result: DynamicCareerResolutionResult = { matched: true, career };
  careerCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: result });
  return result;
}

export async function searchEscoOccupations(query: string): Promise<{
  live: boolean;
  query: string;
  results: EscoSearchItem[];
  sourceUrl: string;
  note?: string;
}> {
  const safeQuery = query.trim().slice(0, 80);
  if (!safeQuery) {
    return {
      live: false,
      query: '',
      results: [],
      sourceUrl: 'https://esco.ec.europa.eu/',
      note: 'Provide a search keyword to query the ESCO API.',
    };
  }

  try {
    const slug = slugifyCareerTitle(safeQuery);
    const synonym = ESCO_SEARCH_SYNONYMS[slug];
    const searchText = synonym ? synonym.queries[0] : safeQuery;
    const items = await rawSearchEsco(searchText, 8);
    return {
      live: true,
      query: safeQuery,
      results: items,
      sourceUrl: 'https://esco.ec.europa.eu/en/use-esco/use-esco-services-api',
      note:
        synonym && searchText.toLowerCase() !== safeQuery.toLowerCase()
          ? `Matched ESCO taxonomy terminology using "${searchText}".`
          : undefined,
    };
  } catch (err) {
    return {
      live: false,
      query: safeQuery,
      results: [],
      sourceUrl: 'https://esco.ec.europa.eu/',
      note:
        err instanceof Error
          ? err.message
          : 'Could not reach live ESCO API from this environment.',
    };
  }
}

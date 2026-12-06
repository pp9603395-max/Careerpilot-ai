import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

let cachedClient: GoogleGenAI | null = null;
let cachedWorkingModel: string | null = null;
let discoveredModels: string[] | null = null;

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Render Environment Variables.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

function getCandidateModels(): string[] {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const ordered = [
    ...(cachedWorkingModel ? [cachedWorkingModel] : []),
    ...(envModel ? [envModel] : []),
    ...DEFAULT_FALLBACK_MODELS,
    ...(discoveredModels ?? []),
  ];
  return Array.from(new Set(ordered.filter(Boolean)));
}

async function discoverAvailableFlashModels(ai: GoogleGenAI): Promise<string[]> {
  if (discoveredModels !== null) return discoveredModels;
  try {
    const pager = await ai.models.list();
    const names: string[] = [];
    for await (const m of pager) {
      const name = typeof m.name === 'string' ? m.name.replace(/^models\//, '') : '';
      const actions = Array.isArray((m as { supportedActions?: string[] }).supportedActions)
        ? (m as { supportedActions?: string[] }).supportedActions!
        : [];
      const supportsGenerate =
        actions.length === 0 || actions.includes('generateContent');
      if (name && supportsGenerate && /gemini.*flash/i.test(name)) {
        names.push(name);
      }
    }
    // Prefer newest flash-lite / flash models first
    discoveredModels = names.sort((a, b) => b.localeCompare(a));
    if (discoveredModels.length > 0) {
      console.log('[Gemini AI] Auto-discovered models:', discoveredModels.slice(0, 5).join(', '));
    }
    return discoveredModels;
  } catch (err) {
    console.warn('[Gemini AI] Model auto-discovery skipped:', err instanceof Error ? err.message : String(err));
    discoveredModels = [];
    return [];
  }
}

function cleanJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

function isModelSwitchableError(msg: string): boolean {
  return (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('no longer available') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE')
  );
}

function isSchemaRejectError(msg: string): boolean {
  return (
    msg.includes('400') ||
    msg.includes('INVALID_ARGUMENT') ||
    msg.includes('responseSchema') ||
    msg.includes('schema')
  );
}

export interface StructuredGeminiOptions<T extends z.ZodTypeAny> {
  systemInstruction: string;
  prompt: string;
  schema: T;
  responseSchema?: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
}

async function callModel(
  ai: GoogleGenAI,
  model: string,
  systemInstruction: string,
  prompt: string,
  responseSchema?: Record<string, unknown>
): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        ...(responseSchema ? { responseSchema } : {}),
      },
    });
    const text = response.text;
    if (!text) throw new Error('Gemini returned an empty response.');
    return text;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // If a model rejects strict responseSchema with 400, retry with JSON mode only (Zod still validates)
    if (responseSchema && isSchemaRejectError(msg)) {
      const retryResp = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
      const text = retryResp.text;
      if (!text) throw new Error('Gemini returned an empty response.');
      return text;
    }
    throw err;
  }
}

async function generateWithFallback(
  ai: GoogleGenAI,
  systemInstruction: string,
  prompt: string,
  responseSchema?: Record<string, unknown>
): Promise<string> {
  let lastError: unknown;
  const tried = new Set<string>();

  const tryList = async (models: string[]): Promise<string | null> => {
    for (const model of models) {
      if (tried.has(model)) continue;
      tried.add(model);

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const text = await callModel(ai, model, systemInstruction, prompt, responseSchema);
          if (cachedWorkingModel !== model) {
            cachedWorkingModel = model;
            console.log(`[Gemini AI] Active working model locked: ${model}`);
          }
          return text;
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);

          // Transient 503/429: one short retry before moving to the next fallback model
          const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
          if (isTransient && attempt === 1) {
            await new Promise((r) => setTimeout(r, 700));
            continue;
          }

          if (isModelSwitchableError(msg)) {
            if (cachedWorkingModel === model) {
              cachedWorkingModel = null;
            }
            console.warn(`[Gemini AI] Switching away from ${model}: ${msg.slice(0, 160)}`);
            break;
          }

          throw err;
        }
      }
    }
    return null;
  };

  const firstPass = await tryList(getCandidateModels());
  if (firstPass !== null) return firstPass;

  // Last resort: auto-discover live models available to this API key
  const liveModels = await discoverAvailableFlashModels(ai);
  const secondPass = await tryList(liveModels);
  if (secondPass !== null) return secondPass;

  throw lastError ?? new Error('No available Gemini model succeeded.');
}

export async function generateStructuredJson<T extends z.ZodTypeAny>(
  options: StructuredGeminiOptions<T>
): Promise<z.infer<T>> {
  const ai = getClient();
  let lastValidationSummary = '';

  for (let formatAttempt = 1; formatAttempt <= 2; formatAttempt++) {
    const promptWithHint =
      formatAttempt === 1
        ? options.prompt
        : `${options.prompt}\n\nIMPORTANT FORMAT CORRECTION: Your previous JSON response failed schema validation (${lastValidationSummary}). Return strictly valid JSON matching every required field, type, and enum value.`;

    const rawText = await generateWithFallback(
      ai,
      options.systemInstruction,
      promptWithHint,
      options.responseSchema
    );

    const cleaned = cleanJsonText(rawText);
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      lastValidationSummary = 'Malformed JSON output';
      if (formatAttempt === 2) {
        throw new Error('Gemini returned malformed JSON. Please retry the request.');
      }
      continue;
    }

    const validated = options.schema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }

    lastValidationSummary = validated.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');

    console.error(
      `Zod validation error on Gemini output (attempt ${formatAttempt}):`,
      JSON.stringify(validated.error.issues.slice(0, 8))
    );

    if (formatAttempt === 2) {
      throw new Error('AI response did not match the expected structured format. Please retry.');
    }
  }

  throw new Error('AI response did not match the expected structured format. Please retry.');
}

export function formatGeminiHttpError(error: unknown): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeLogMessage = rawMessage
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .slice(0, 400);
  console.error('[Gemini AI Error]:', safeLogMessage);

  if (
    rawMessage.includes('GEMINI_API_KEY') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('403')
  ) {
    return {
      status: 503,
      message:
        'Gemini AI service is not authorized. Please verify GEMINI_API_KEY in server environment configuration.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'AI rate limit reached. Please wait a few seconds and try again.',
    };
  }
  if (
    rawMessage.includes('fetch failed') ||
    rawMessage.includes('ECONNREFUSED') ||
    rawMessage.includes('ETIMEDOUT') ||
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('503')
  ) {
    return {
      status: 503,
      message: 'Gemini AI service is temporarily unreachable. Please retry in a moment.',
    };
  }
  return {
    status: 502,
    message:
      rawMessage.includes('malformed JSON') ||
      rawMessage.includes('structured format') ||
      rawMessage.includes('empty response')
        ? rawMessage
        : 'Unable to complete AI request right now. Please try again.',
  };
}
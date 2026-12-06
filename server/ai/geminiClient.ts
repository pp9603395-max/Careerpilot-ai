import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

const MODEL_CANDIDATES = Array.from(
  new Set([
    process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
  ])
);
let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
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

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE');
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = Math.min(4000, 600 * Math.pow(2, attempt - 1));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export interface StructuredGeminiOptions<T extends z.ZodTypeAny> {
  systemInstruction: string;
  prompt: string;
  schema: T;
  responseSchema?: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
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

  const rawText = await withRetry(async () => {
      let lastModelError: unknown;
      for (const model of MODEL_CANDIDATES) {
        try {
          const supportsThinkingLevel = /^gemini-[34]/i.test(model);
          const response = await ai.models.generateContent({
            model,
            contents: promptWithHint,
            config: {
              systemInstruction: options.systemInstruction,
              responseMimeType: 'application/json',
              ...(options.responseSchema ? { responseSchema: options.responseSchema } : {}),
              ...(supportsThinkingLevel
                ? { thinkingConfig: { thinkingLevel: options.thinkingLevel ?? ThinkingLevel.LOW } }
                : {}),
            },
          });

          const text = response.text;
          if (!text) {
            throw new Error('Gemini returned an empty response.');
          }
          return text;
        } catch (err) {
          lastModelError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const canFallback =
            msg.includes('429') ||
            msg.includes('503') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('UNAVAILABLE');
          if (!canFallback) throw err;
        }
      }
      throw lastModelError;
    });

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
  const safeLogMessage = rawMessage.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').slice(0, 300);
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

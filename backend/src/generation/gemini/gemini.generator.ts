import { planJsonSchema, PLAN_VERSION } from '@siteforge/shared';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import type { GenerationInput, SiteGenerator } from '../generation.types';

export const GEMINI_SOURCE_PREFIX = 'gemini';
/** Used when `GEMINI_MODEL` is unset. Step 11 settles the model with the real prompt. */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/** The part of `GoogleGenAI` used here; tests pass a fake. */
export interface GeminiModelsClient {
  models: {
    generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
  };
}

/**
 * A generator failure with a message that is safe to log: it never contains the API key, the
 * request options or the SDK's own error text (which can echo the request).
 */
export class GeneratorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeneratorError';
  }
}

/** Maps any SDK error to a `GeneratorError` that keeps only the HTTP status. */
export function toSafeGeminiError(error: unknown): GeneratorError {
  const status =
    error && typeof error === 'object' && typeof (error as { status?: unknown }).status === 'number'
      ? (error as { status: number }).status
      : undefined;
  return new GeneratorError(
    status ? `Gemini request failed (HTTP ${status})` : 'Gemini request failed (no HTTP status)',
  );
}

/**
 * Skeleton of the Gemini prompt (T008). Step 11 (T027) writes the real one; this only gives the
 * business info and asks for JSON that fits `planJsonSchema` (structured output enforces it too).
 */
export function buildGeminiPrompt(input: GenerationInput): string {
  const { contact } = input;
  return [
    'Tu rédiges le contenu du site web d’une petite entreprise française, en français.',
    'Réponds uniquement avec un objet JSON conforme au schéma fourni.',
    `Nom : ${input.businessName}`,
    `Activité : ${input.activity}`,
    `Description : ${input.description}`,
    `Type de site : ${input.pack === 'ecommerce' ? 'boutique en ligne' : 'site vitrine'}`,
    `Style : ${input.style}`,
    `Coordonnées : ${[
      contact.email,
      contact.phone,
      contact.address,
      contact.postalCode,
      contact.city,
    ]
      .filter((value) => value.trim())
      .join(' · ')}`,
  ].join('\n');
}

/**
 * Generator backed by Gemini through `@google/genai`. It's built in `generation.provider.ts` from
 * `GEMINI_API_KEY`, read through `ConfigService` only; the key lives inside the SDK client and
 * is never stored on this object, logged or put in an error.
 */
export class GeminiGenerator implements SiteGenerator {
  readonly name = 'gemini';

  constructor(
    private readonly client: GeminiModelsClient,
    private readonly model: string,
  ) {}

  async generate(input: GenerationInput): Promise<unknown> {
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: buildGeminiPrompt(input),
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: planJsonSchema,
        },
      });
    } catch (error) {
      throw toSafeGeminiError(error);
    }

    const text = response.text;
    if (!text) return undefined;
    let output: unknown;
    try {
      output = JSON.parse(text);
    } catch {
      return text; // not JSON: validation rejects it and the service retries
    }
    if (!output || typeof output !== 'object' || Array.isArray(output)) return output;

    // Set by the server, not by the AI: the plan version, the site's palette (style or logo,
    // step 08) and `meta`.
    return {
      ...output,
      version: PLAN_VERSION,
      palette: { ...input.palette },
      meta: {
        generatedAt: new Date().toISOString(),
        pack: input.pack,
        style: input.style,
        usedLogo: input.hasLogo,
        source: `${GEMINI_SOURCE_PREFIX}:${this.model}`.slice(0, 80),
      },
    };
  }
}

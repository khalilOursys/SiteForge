import { Logger } from '@nestjs/common';
import {
  FinishReason,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import type { GenerationInput, SiteGenerator } from '../generation.types';
import {
  buildFaqPrompt,
  buildGeminiPrompt,
  GEMINI_FAQ_INSTRUCTION,
  GEMINI_SYSTEM_INSTRUCTION,
} from './prompt';
import {
  completeFaq,
  completeGeminiPlan,
  geminiFaqSchema,
  geminiResponseSchema,
  polishStrings,
} from './response-schema';

export const GEMINI_SOURCE_PREFIX = 'gemini';
/** Used when `GEMINI_MODEL` is unset (decision `gemini-model`). */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
/** Per attempt. The service makes at most two, so the client waits 90 s in the worst case. */
export const GEMINI_TIMEOUT_MS = 45_000;
/**
 * Caps the cost of one answer (thinking tokens count too). A plan is about 2,000 tokens; an
 * answer cut at the cap ends with `MAX_TOKENS` and is retried.
 */
export const GEMINI_MAX_OUTPUT_TOKENS = 8_192;

/** The part of `GoogleGenAI` used here; tests pass a fake. */
export interface GeminiModelsClient {
  models: {
    generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
  };
}

/**
 * A generator failure with a message that is safe to log: it never contains the API key, the
 * request options or the SDK's own error text (which can echo the request). `retryable` is false
 * when an immediate second attempt can only fail the same way (quota, bad key or model). `status`:
 * the HTTP status Gemini answered, when there was one (a 503 is worth a pause before asking again).
 */
export class GeneratorError extends Error {
  constructor(
    message: string,
    readonly retryable = true,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'GeneratorError';
  }
}

/** An API enum value (`RESOURCE_EXHAUSTED`, `SAFETY`…), or null for anything else. */
function apiCode(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Z][A-Z_]{0,39}$/.test(value) ? value : null;
}

/** The `error.status` code of a Gemini error body (`INVALID_ARGUMENT`…), never its message. */
function apiErrorStatus(message: unknown): string | null {
  if (typeof message !== 'string') return null;
  try {
    const body: unknown = JSON.parse(message);
    const error = (body as { error?: { status?: unknown } } | null)?.error;
    return apiCode(error?.status);
  } catch {
    return null;
  }
}

/**
 * Maps any SDK error to a `GeneratorError` that keeps only the HTTP status and the API's error
 * code. A timeout aborts the SDK's `fetch`, which rejects with an `AbortError` and no status.
 */
export function toSafeGeminiError(error: unknown, timeoutMs = GEMINI_TIMEOUT_MS): GeneratorError {
  const fields = (error && typeof error === 'object' ? error : {}) as {
    name?: unknown;
    status?: unknown;
    message?: unknown;
  };
  if (fields.name === 'AbortError' || fields.name === 'TimeoutError') {
    return new GeneratorError(`Gemini request timed out (no answer within ${timeoutMs} ms)`);
  }
  const status = typeof fields.status === 'number' ? fields.status : undefined;
  if (!status) return new GeneratorError('Gemini request failed (no HTTP status)');

  const code = apiErrorStatus(fields.message);
  const detail = code ? `HTTP ${status} ${code}` : `HTTP ${status}`;
  if (status === 429) {
    return new GeneratorError(`Gemini quota or rate limit exceeded (${detail})`, false, status);
  }
  if (status === 402) {
    return new GeneratorError(`Gemini prepaid balance exhausted (${detail})`, false, status);
  }
  // 5xx and 408 may pass on a second try; other 4xx (bad key, unknown model, schema refused) won't.
  return new GeneratorError(
    `Gemini request failed (${detail})`,
    status >= 500 || status === 408,
    status,
  );
}

/**
 * Generator backed by Gemini through `@google/genai` (T027). It's built in `generation.provider.ts`
 * from `GEMINI_API_KEY`, read through `ConfigService` only; the key lives inside the SDK client and
 * is never stored on this object, logged or put in an error.
 *
 * Request: the French system instruction and the business info (`prompt.ts`), structured output
 * with `geminiResponseSchema` (`response-schema.ts`), a timeout and an output token cap. No SDK
 * retries (the service retries once) and no thinking settings: 3.5 Flash-Lite defaults to
 * « minimal », which its guide recommends for structured JSON, and `temperature`/`topP` are
 * deprecated on it.
 */
export class GeminiGenerator implements SiteGenerator {
  readonly name = 'gemini';
  private readonly logger = new Logger(GeminiGenerator.name);

  constructor(
    private readonly client: GeminiModelsClient,
    private readonly model: string,
    private readonly timeoutMs = GEMINI_TIMEOUT_MS,
  ) {}

  async generate(input: GenerationInput): Promise<unknown> {
    const output = await this.request(
      buildGeminiPrompt(input),
      GEMINI_SYSTEM_INSTRUCTION,
      geminiResponseSchema,
    );
    if (!output || typeof output !== 'object' || Array.isArray(output)) return output;

    return completeGeminiPlan(output as Record<string, unknown>, input, {
      generatedAt: new Date().toISOString(),
      source: `${GEMINI_SOURCE_PREFIX}:${this.model}`,
    });
  }

  /**
   * A FAQ draft alone (step 38, T081): `{ faq }` with the strings polished and the invalid
   * questions dropped (`completeFaq()`); anything else is returned as is, for the service to refuse.
   */
  async generateFaq(input: GenerationInput): Promise<unknown> {
    const output = await this.request(
      buildFaqPrompt(input),
      GEMINI_FAQ_INSTRUCTION,
      geminiFaqSchema,
    );
    if (!output || typeof output !== 'object' || Array.isArray(output)) return output;
    const { faq } = polishStrings(output) as { faq?: unknown };
    return completeFaq(faq);
  }

  private request(
    contents: string,
    systemInstruction: string,
    responseJsonSchema: Record<string, unknown>,
  ): Promise<unknown> {
    return geminiJsonCall(this.client, this.logger, {
      model: this.model,
      contents,
      systemInstruction,
      responseJsonSchema,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
      timeoutMs: this.timeoutMs,
    });
  }
}

/** One request to Gemini (`geminiJsonCall()`). */
export interface GeminiJsonRequest {
  model: string;
  contents: string;
  systemInstruction: string;
  /**
   * Structured output with this schema; left out, a plain-text answer (the custom designs of step
   * 37: a whole HTML page inside a JSON string lost its escaping now and then, cutting the page).
   */
  responseJsonSchema?: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
}

/**
 * One call (the plans and the FAQ drafts as structured output, the custom designs of step 37 as
 * plain text): the parsed JSON, or the raw text when it isn't JSON or no schema was given. Every failure is a `GeneratorError` safe to log; the
 * log gets token counts and latency only, never the prompt or the answer.
 */
export async function geminiJsonCall(
  client: GeminiModelsClient,
  logger: Logger,
  request: GeminiJsonRequest,
): Promise<unknown> {
  const started = Date.now();
  let response: GenerateContentResponse;
  try {
    response = await client.models.generateContent({
      model: request.model,
      contents: request.contents,
      config: {
        systemInstruction: request.systemInstruction,
        ...(request.responseJsonSchema
          ? {
              responseMimeType: 'application/json',
              responseJsonSchema: request.responseJsonSchema,
            }
          : { responseMimeType: 'text/plain' }),
        maxOutputTokens: request.maxOutputTokens,
        httpOptions: { timeout: request.timeoutMs },
      },
    });
  } catch (error) {
    throw toSafeGeminiError(error, request.timeoutMs);
  }
  logUsage(logger, request.model, response, Date.now() - started);

  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason) {
    throw new GeneratorError(
      `Gemini blocked the prompt (${apiCode(blockReason) ?? 'unknown reason'})`,
      false,
    );
  }
  const finishReason = response.candidates?.[0]?.finishReason;
  if (finishReason && finishReason !== FinishReason.STOP) {
    throw new GeneratorError(`Gemini stopped early (${apiCode(finishReason) ?? 'unknown reason'})`);
  }

  const text = response.text;
  if (!text) throw new GeneratorError('Gemini returned no text');
  if (!request.responseJsonSchema) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text; // not JSON: validation rejects it and the service retries
  }
}

/** Token counts and latency only: never the prompt or the answer. */
function logUsage(
  logger: Logger,
  model: string,
  response: GenerateContentResponse,
  ms: number,
): void {
  const usage = response.usageMetadata;
  const count = (value: number | undefined) => (typeof value === 'number' ? value : '?');
  logger.log(
    usage
      ? `${model}: ${ms} ms, tokens in ${count(usage.promptTokenCount)}, out ${count(
          usage.candidatesTokenCount,
        )}, thinking ${usage.thoughtsTokenCount ?? 0}, total ${count(usage.totalTokenCount)}`
      : `${model}: ${ms} ms, no usage metadata`,
  );
}

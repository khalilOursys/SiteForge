import { Logger } from '@nestjs/common';
import { geminiJsonCall, type GeminiModelsClient } from '../../generation/gemini/gemini.generator';
import type { DesignGenerator, DesignInput, DesignRetry } from '../design-generator.types';
import { buildDesignPrompt, GEMINI_DESIGN_INSTRUCTION, parseDesignAnswer } from './design-prompt';

/** Used when `GEMINI_DESIGN_MODEL` is unset (decision `design-model`). */
export const DEFAULT_GEMINI_DESIGN_MODEL = 'gemini-3.5-flash';
/**
 * Per attempt: a design is 20–60 KB of output, far longer than a plan. The generation runs in the
 * background (`POST` answers 202), so the client only watches the Design tab's waiting state.
 */
export const GEMINI_DESIGN_TIMEOUT_MS = 180_000;
/**
 * Caps the cost of one answer, thinking included: the files' limits (200 KB + 100 KB) are far
 * above a good answer; one cut at the cap ends with `MAX_TOKENS` and is retried.
 */
export const GEMINI_DESIGN_MAX_OUTPUT_TOKENS = 65_536;

/**
 * Custom designs written by Gemini (step 37, T071), built in `design-generator.provider.ts` from
 * `GEMINI_API_KEY` and `GEMINI_DESIGN_MODEL`. Same request rules as the plans
 * (`geminiJsonCall()`: timeout, safe errors, usage logged without content), but a plain-text
 * answer, split into `{ html, css }` by `parseDesignAnswer()` and returned for `DesignsService` to
 * clean and check.
 */
export class GeminiDesignGenerator implements DesignGenerator {
  readonly name = 'gemini' as const;
  private readonly logger = new Logger(GeminiDesignGenerator.name);

  constructor(
    private readonly client: GeminiModelsClient,
    readonly model: string,
    private readonly timeoutMs = GEMINI_DESIGN_TIMEOUT_MS,
  ) {}

  async generate(input: DesignInput, retry?: DesignRetry): Promise<unknown> {
    const output = await geminiJsonCall(this.client, this.logger, {
      model: this.model,
      contents: buildDesignPrompt(input, retry),
      systemInstruction: GEMINI_DESIGN_INSTRUCTION,
      maxOutputTokens: GEMINI_DESIGN_MAX_OUTPUT_TOKENS,
      timeoutMs: this.timeoutMs,
    });
    return parseDesignAnswer(output);
  }
}

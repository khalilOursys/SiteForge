import { Logger } from '@nestjs/common';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  DESIGN_DEFINES,
  OPTIONAL_DESIGN_DEFINES,
  renameReservedClasses,
  type SiteDesignFiles,
} from '@siteforge/shared';
import {
  geminiJsonCall,
  GeneratorError,
  type GeminiModelsClient,
} from '../../generation/gemini/gemini.generator';
import type {
  DesignGenerator,
  DesignInput,
  DesignPartial,
  DesignRetry,
} from '../design-generator.types';
import {
  contractDefines,
  definesIn,
  designCalls,
  replaceDefines,
  withDefines,
  withoutDefines,
  type DesignCall,
} from './design-calls';
import {
  buildDesignCallPrompt,
  buildDesignRepairPrompt,
  buildModelsPrompt,
  GEMINI_DESIGN_INSTRUCTION,
  GEMINI_MODELS_INSTRUCTION,
  modelsJsonSchema,
  parseDesignAnswer,
} from './design-prompt';

/** Used when `GEMINI_DESIGN_MODEL` is unset (decision `design-model`). */
export const DEFAULT_GEMINI_DESIGN_MODEL = 'gemini-4-hydrogen';
/**
 * Every call of one `generate()` together (3 calls and their retries, or the repair): past it the
 * attempt fails without retry, so a generation (two attempts and their browser checks) stays well
 * under `STALE_GENERATION_MS`. It runs in the background (`POST` answers 202).
 */
export const GEMINI_DESIGN_BUDGET_MS = 9 * 60_000;
/** A call isn't started with less time than this left in the budget. */
export const GEMINI_DESIGN_MIN_CALL_MS = 30_000;
/** Tries per call: the first and one retry with the server's problems, or after a 5xx. */
export const DESIGN_CALL_ATTEMPTS = 2;
/**
 * After Gemini answers a 5xx (503 UNAVAILABLE: the model is overloaded), the same call is asked
 * again after each of these pauses, on top of `DESIGN_CALL_ATTEMPTS`: asked at once, it met the
 * same overload (part J's first runs), and 20 s then 60 s weren't always enough either. A 5xx is
 * not billed. Skipped when the budget can't hold the pause and one more call.
 */
export const DESIGN_SERVER_ERROR_PAUSES_MS: readonly number[] = [20_000, 60_000, 120_000];
/** The repair call (a design that failed only in the browser): CSS added, some blocks rewritten. */
/** The section models call (step 51): a short JSON answer. */
export const DESIGN_MODELS_LIMITS = { timeoutMs: 60_000, maxOutputTokens: 8_192 } as const;
export const DESIGN_REPAIR_LIMITS = { timeoutMs: 150_000, maxOutputTokens: 49_152 } as const;

/**
 * One call's answer merged into the design so far, or why it can't be. `renamed`: the `sf-` classes
 * of its markup renamed `dz-…` (`renameReservedClasses()`).
 */
export type DesignStepResult =
  | { ok: true; files: SiteDesignFiles; removed: string[]; renamed: string[] }
  | { ok: false; problems: string[] };

function answerFiles(output: unknown): { html: string; css: string } | null {
  const raw = (output && typeof output === 'object' ? output : {}) as {
    html?: unknown;
    css?: unknown;
  };
  return typeof raw.html === 'string' && typeof raw.css === 'string'
    ? { html: raw.html, css: raw.css }
    : null;
}

/** The text with the contract's block for every allowed block it doesn't write. */
export function withContractBlocks(html: string): string {
  const written = definesIn(html);
  const contract = contractDefines();
  return withDefines(
    html,
    // An optional block left out shows the platform's own, better than the contract's bare one.
    DESIGN_DEFINES.filter(
      (name) =>
        !written.has(name) && !(OPTIONAL_DESIGN_DEFINES as readonly string[]).includes(name),
    ).map((name) => contract.get(name) ?? ''),
  );
}

/** What the cleaning removed (it often explains a missing part, and the prompt keeps the first 20), then the problems. */
function refused(problems: string[], removed: string[]): DesignStepResult {
  return {
    ok: false,
    problems: [...removed.map((item) => `Removed by the cleaning: ${item}`), ...problems],
  };
}

/**
 * Merges one call's answer into the design so far: cleaned, only this call's blocks kept (the
 * skeleton call's page keeps its own blocks; the later calls' blocks go before `</body>`), its CSS
 * after the earlier CSS. Checked with `checkDesignTemplate()` with the contract's bare blocks in
 * place of those not written yet, so every problem is this call's.
 */
export function mergeDesignCall(
  call: DesignCall,
  done: SiteDesignFiles,
  output: unknown,
): DesignStepResult {
  const answer = answerFiles(output);
  if (!answer) {
    return {
      ok: false,
      problems: [
        call.id === 'skeleton'
          ? 'The answer must hold the two files, index.html then style.css, each after its own delimiter line, once'
          : 'The answer must hold blocs.html then style.css, each after its own delimiter line, once',
      ],
    };
  }
  const cleanHtml = cleanDesignHtml(answer.html);
  const cleanCss = cleanDesignCss(answer.css);
  const removed = [...cleanHtml.removed, ...cleanCss.removed];
  // The whole CSS so far: an earlier call's rule may style a class this answer renames.
  const { html, css, renamed } = renameReservedClasses(
    cleanHtml.text,
    done.css ? `${done.css}\n${cleanCss.text}` : cleanCss.text,
  );
  const written = definesIn(html);
  const problems = call.blocks
    .filter((name) => !written.has(name))
    .map((name) => `Missing {{#define ${name}}}…{{/define}}`);
  const merged: SiteDesignFiles = {
    html:
      call.id === 'skeleton'
        ? withoutDefines(html, (name) => call.blocks.includes(name)).trim() + '\n'
        : withDefines(
            done.html,
            call.blocks.flatMap((name) => written.get(name) ?? []),
          ),
    css,
  };
  if (call.id === 'skeleton' && !merged.css.trim()) problems.push('Empty style.css');
  problems.push(...checkDesignTemplate({ html: withContractBlocks(merged.html), css: merged.css }));
  return problems.length
    ? refused(problems, removed)
    : { ok: true, files: merged, removed, renamed };
}

/**
 * Merges the repair call's answer: its CSS after the design's, its blocks in place of those of the
 * same name (others are ignored: the skeleton can't change), then cleaned and checked.
 */
export function mergeDesignRepair(files: SiteDesignFiles, output: unknown): DesignStepResult {
  const answer = answerFiles(output);
  if (!answer) {
    return {
      ok: false,
      problems: [
        'The answer must hold style.css after its delimiter line, once, and blocs.html before it only to rewrite blocks',
      ],
    };
  }
  const cleanHtml = cleanDesignHtml(answer.html);
  const cleanCss = cleanDesignCss(answer.css);
  const removed = [...cleanHtml.removed, ...cleanCss.removed];
  const existing = definesIn(files.html);
  const rewritesBlock = [...definesIn(cleanHtml.text).keys()].some((name) => existing.has(name));
  if (!rewritesBlock && !cleanCss.text.trim()) {
    return refused(['The answer changes nothing'], removed);
  }
  const { html, css, renamed } = renameReservedClasses(
    cleanHtml.text,
    cleanCss.text.trim() ? `${files.css}\n${cleanCss.text}` : files.css,
  );
  const blocks = new Map([...definesIn(html)].filter(([name]) => existing.has(name)));
  const merged: SiteDesignFiles = {
    html: blocks.size ? replaceDefines(files.html, blocks) : files.html,
    css,
  };
  const problems = checkDesignTemplate(merged);
  return problems.length
    ? refused(problems, removed)
    : { ok: true, files: merged, removed, renamed };
}

/**
 * A call failed after some calls of the design were done: `partial` holds them, so the service's
 * next attempt goes on from there (`DesignRetry.partial`) instead of paying for them again.
 */
export class DesignCallError extends GeneratorError {
  constructor(
    error: GeneratorError,
    readonly partial: DesignPartial,
  ) {
    super(error.message, error.retryable, error.status);
    this.name = 'DesignCallError';
  }
}

export interface GeminiDesignOptions {
  /** `GEMINI_DESIGN_BUDGET_MS` by default. */
  budgetMs?: number;
  /** Replaces every call's own timeout (tests). */
  callTimeoutMs?: number;
  /** `DESIGN_SERVER_ERROR_PAUSES_MS` by default (tests: zeros). */
  serverErrorPausesMs?: readonly number[];
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Custom designs written by Gemini (step 37, T071, part I), built in `design-generator.provider.ts`
 * from `GEMINI_API_KEY` and `GEMINI_DESIGN_MODEL`. One design is 2 or 3 calls (`designCalls()`):
 * the skeleton with the design system and the showcase blocks, the shop blocks (Pack 2), the other
 * pages; each answer is merged, cleaned and checked at once (`mergeDesignCall()`), and a refused
 * or failed call is asked once more with its problems. A retry of a design that failed only in
 * the browser (`DesignRetry.files`) is one repair call instead. Same request rules as the plans
 * (`geminiJsonCall()`: timeout, safe errors, usage logged without content), plain-text answers.
 * Returns `{ html, css }` for `DesignsService` to clean and check again (it trusts no generator).
 */
export class GeminiDesignGenerator implements DesignGenerator {
  readonly name = 'gemini' as const;
  private readonly logger = new Logger(GeminiDesignGenerator.name);
  private readonly budgetMs: number;

  constructor(
    private readonly client: GeminiModelsClient,
    readonly model: string,
    private readonly options: GeminiDesignOptions = {},
  ) {
    this.budgetMs = options.budgetMs ?? GEMINI_DESIGN_BUDGET_MS;
  }

  async generate(input: DesignInput, retry?: DesignRetry): Promise<unknown> {
    const deadline = Date.now() + this.budgetMs;
    if (retry?.files) return this.repair(input, retry.files, retry.problems, deadline);
    const calls = designCalls(input.pack);
    // A previous attempt stopped midway: its finished calls stay, the next one is asked again.
    const resumed = retry?.partial && retry.partial.callsDone < calls.length ? retry.partial : null;
    let files: SiteDesignFiles = resumed?.files ?? { html: '', css: '' };
    for (let index = resumed?.callsDone ?? 0; index < calls.length; index++) {
      const call = calls[index];
      try {
        files = await this.step(
          call,
          (thisCall) =>
            buildDesignCallPrompt(
              input,
              call,
              { number: index + 1, of: calls.length, css: files.css },
              { thisCall, design: retry?.problems },
            ),
          (output) => mergeDesignCall(call, files, output),
          { timeoutMs: call.timeoutMs, maxOutputTokens: call.maxOutputTokens },
          deadline,
        );
      } catch (error) {
        if (index === 0 || !(error instanceof GeneratorError)) throw error;
        throw new DesignCallError(error, { files, callsDone: index });
      }
    }
    // A showcase design's shop blocks: the contract's bare markup (`designCalls()`).
    return { html: withContractBlocks(files.html), css: files.css };
  }

  /**
   * The hero's and services' section models (step 51): one short JSON call, enums only, no retry
   * (`DesignsService` picks itself when this throws or answers something else).
   */
  async pickModels(
    input: DesignInput,
    models: { hero: readonly string[]; services: readonly string[] },
  ): Promise<unknown> {
    return geminiJsonCall(this.client, this.logger, {
      model: this.model,
      contents: buildModelsPrompt(input, models),
      systemInstruction: GEMINI_MODELS_INSTRUCTION,
      responseJsonSchema: modelsJsonSchema(models),
      maxOutputTokens: DESIGN_MODELS_LIMITS.maxOutputTokens,
      timeoutMs: this.options.callTimeoutMs ?? DESIGN_MODELS_LIMITS.timeoutMs,
    });
  }

  private repair(
    input: DesignInput,
    files: SiteDesignFiles,
    problems: string[],
    deadline: number,
  ): Promise<SiteDesignFiles> {
    return this.step(
      { id: 'repair' },
      (previousTry) => buildDesignRepairPrompt(input, files, problems, previousTry),
      (output) => mergeDesignRepair(files, output),
      DESIGN_REPAIR_LIMITS,
      deadline,
    );
  }

  /**
   * One call, asked again once when refused or after a retryable failure, and after a pause on
   * each 5xx (`DESIGN_SERVER_ERROR_PAUSES_MS`, not counted as an attempt).
   */
  private async step(
    call: { id: string },
    prompt: (problems: string[]) => string,
    merge: (output: unknown) => DesignStepResult,
    limits: { timeoutMs: number; maxOutputTokens: number },
    deadline: number,
  ): Promise<SiteDesignFiles> {
    const pauses = this.options.serverErrorPausesMs ?? DESIGN_SERVER_ERROR_PAUSES_MS;
    let serverErrors = 0;
    let problems: string[] = [];
    for (let attempt = 1; attempt <= DESIGN_CALL_ATTEMPTS; attempt++) {
      let output: unknown;
      try {
        output = await this.ask(prompt(problems), limits, deadline, call.id === 'repair');
      } catch (error) {
        if (!(error instanceof GeneratorError) || !error.retryable) throw error;
        const wait = (error.status ?? 0) >= 500 ? pauses[serverErrors] : undefined;
        const minCall = Math.min(GEMINI_DESIGN_MIN_CALL_MS, this.budgetMs);
        if (wait !== undefined && deadline - Date.now() - wait >= minCall) {
          serverErrors++;
          this.logger.warn(
            `Design call "${call.id}", try ${attempt}: ${error.message}; asked again in ${Math.round(wait / 1000)} s`,
          );
          await pause(wait);
          attempt--;
          continue;
        }
        if (attempt === DESIGN_CALL_ATTEMPTS) throw error;
        this.logger.warn(`Design call "${call.id}", try ${attempt}: ${error.message}`);
        problems = [];
        continue;
      }
      const result = merge(output);
      if (result.ok) {
        if (result.renamed.length) {
          this.logger.log(
            `Design call "${call.id}", try ${attempt}: sf- classes renamed dz-: ${result.renamed.slice(0, 12).join(', ')}`,
          );
        }
        return result.files;
      }
      problems = result.problems;
      this.logger.warn(
        `Design call "${call.id}", try ${attempt}: refused, ${problems.length} problem(s): ${problems
          .slice(0, 3)
          .join('; ')}`,
      );
    }
    throw new GeneratorError(
      `Design call "${call.id}" refused twice: ${problems.slice(0, 5).join('; ')}`,
    );
  }

  private async ask(
    contents: string,
    limits: { timeoutMs: number; maxOutputTokens: number },
    deadline: number,
    htmlOptional: boolean,
  ): Promise<unknown> {
    const left = deadline - Date.now();
    // `<= 0` too: with a spent budget (0 ms in the tests) the minimum is 0 and `left` can be 0.
    if (left <= 0 || left < Math.min(GEMINI_DESIGN_MIN_CALL_MS, this.budgetMs)) {
      throw new GeneratorError(`The design took longer than ${this.budgetMs} ms`, false);
    }
    const output = await geminiJsonCall(this.client, this.logger, {
      model: this.model,
      contents,
      systemInstruction: GEMINI_DESIGN_INSTRUCTION,
      maxOutputTokens: limits.maxOutputTokens,
      timeoutMs: Math.min(this.options.callTimeoutMs ?? limits.timeoutMs, left),
    });
    return parseDesignAnswer(output, { htmlOptional });
  }
}

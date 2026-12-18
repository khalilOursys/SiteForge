import { createHash } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  DESIGN_MESSAGES,
  designActivateSchema,
  designNeedsConfirmation,
  type DesignRecipe,
  type ExtraDesignPrice,
  designRecipeSchema,
  designRequestSchema,
  DESIGNS_PER_DAY,
  detectSector,
  FREE_CUSTOM_DESIGNS,
  isSector,
  isSiteTheme,
  paletteSchema,
  parseTemplate,
  pickDesignRecipe,
  STYLE_PRESETS,
  themeForSector,
  type SiteDesignFiles,
  type SiteDesignSource,
  type SiteDesignsResponse,
  type StylePreset,
  sectionModelsOrPick,
  suitableSectionModels,
  type SectionModelPick,
} from '@siteforge/shared';
import { Prisma, type Site, type SiteDesign } from '../generated/prisma/client';
import { ExtraDesignsService, type ExtraDesignQuote } from '../billing/extra-designs.service';
import { parseBody } from '../catalogue/parse-body';
import { FilesService } from '../files/files.service';
import { GeneratorError } from '../generation/gemini/gemini.generator';
import { PrismaService } from '../prisma/prisma.service';
import {
  readSnapshot,
  readSnapshotDesign,
  type SnapshotDesign,
} from '../publishing/published-snapshot';
import { SitesService } from '../sites/sites.service';
import { STYLE_PALETTES } from '../sites/sites.types';
import {
  DESIGN_GENERATOR,
  MAX_DESIGN_ATTEMPTS,
  type DesignGenerator,
  type DesignInput,
  type DesignPartial,
} from './design-generator.types';
import { DesignCallError } from './gemini/gemini-design.generator';
import {
  DesignCheckUnavailableError,
  DesignQualityService,
  type DesignCheckReport,
} from './quality/design-quality.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Designs whose files stay in memory: they never change once written (decision `design-storage`). */
const FILES_CACHE_SIZE = 64;

/**
 * A `generating` row older than this is a run the server lost (a restart): it is marked failed
 * when met, so the site isn't blocked. Two Gemini attempts (each at most `GEMINI_DESIGN_BUDGET_MS`,
 * 9 minutes, then up to 1.5 minutes of browser checks) take at most about 21 minutes.
 */
export const STALE_GENERATION_MS = 25 * 60_000;

/** Gemini answered a 5xx: the model is overloaded (Google's side), nothing to do with the design. */
const isServerError = (error: unknown) =>
  error instanceof GeneratorError && (error.status ?? 0) >= 500;

/**
 * A failure reason that is only Gemini's overload (`GeneratorError` message « … (HTTP 5xx …) »):
 * the Design tab then says to try again in a few minutes (`DESIGN_MESSAGES.busy`).
 */
export const isBusyFailure = (reason: string | null) =>
  !!reason && /^Gemini request failed \(HTTP 5\d\d\b/.test(reason);

/** Longest `failure_reason` kept (English, for the logs and the admin). */
const FAILURE_REASON_MAX = 1_000;

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** A report as the `checks` column takes it. */
const checksJson = (report: DesignCheckReport | null) =>
  report ? (report as unknown as Prisma.InputJsonObject) : undefined;

/**
 * The layout recipe of a new design of `site` (step 44, T088, decision `design-recipe`): the
 * combination furthest from the recipes of the ready designs of every site of the same sector and
 * pack (oldest first), never one of this site's own. Failed designs never count; designs still
 * generating do (two shops asking at once get different recipes), unless lost. A transaction-wide
 * advisory lock per sector and pack makes concurrent requests of other sites wait for this pick.
 * Designs made before step 44 have no recipe and are ignored.
 */
async function pickRecipe(
  tx: Prisma.TransactionClient,
  site: Site,
  now: Date,
): Promise<DesignRecipe> {
  const group = `design-recipe:${site.sector ?? ''}:${site.pack}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${group}))`;
  const rows = await tx.siteDesign.findMany({
    where: {
      recipe: { not: Prisma.AnyNull },
      site: { sector: site.sector, pack: site.pack },
      OR: [
        { status: 'ready' },
        {
          status: 'generating',
          createdAt: { gte: new Date(now.getTime() - STALE_GENERATION_MS) },
        },
      ],
    },
    select: { recipe: true, siteId: true },
    orderBy: { createdAt: 'asc' },
  });
  const used: DesignRecipe[] = [];
  const siteUsed: DesignRecipe[] = [];
  for (const row of rows) {
    const parsed = designRecipeSchema.safeParse(row.recipe);
    if (!parsed.success) continue;
    used.push(parsed.data);
    if (row.siteId === site.id) siteUsed.push(parsed.data);
  }
  return pickDesignRecipe(used, siteUsed, site.id);
}

/**
 * Midnight in Paris of the day `now` falls in, as an instant: the « 10 per day » of
 * `custom-design-access` follows the French calendar day (« Réessayez demain »). The offset is the
 * one of `now`, which is off by an hour only on the two nights the clocks change.
 */
export function parisDayStart(now: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>;
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const offset = Math.round((wall - now.getTime()) / 60_000) * 60_000;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day) - offset);
}

/** The generator's input, from the site row (the theme in effect, the brief). */
export function toDesignInput(
  site: Site,
  brief: string | null,
  previousDesigns: number,
  recipe: DesignRecipe = pickDesignRecipe([], [], site.id),
): DesignInput {
  const text = [site.activity, site.description].filter(Boolean).join(' ') || site.name;
  const sector = isSector(site.sector) ? site.sector : detectSector(text);
  const style: StylePreset = (STYLE_PRESETS as readonly string[]).includes(site.style)
    ? (site.style as StylePreset)
    : 'moderne';
  const palette = paletteSchema.safeParse(site.palette);
  return {
    siteId: site.id,
    businessName: site.name,
    activity: site.activity ?? '',
    description: site.description ?? '',
    pack: site.pack,
    sector,
    theme: isSiteTheme(site.theme) ? site.theme : themeForSector(sector),
    palette: palette.success ? palette.data : { ...STYLE_PALETTES[style] },
    style,
    brief,
    previousDesigns,
    recipe,
  };
}

/** The checked output of one attempt, or why it can't be used. */
type AttemptResult =
  { ok: true; files: SiteDesignFiles; removed: string[] } | { ok: false; problems: string[] };

/**
 * The custom designs of a site (step 37, T071, decisions `site-design-files`, `design-storage`,
 * `custom-design-access`, `design-scope`): their list for the Step 6 « Design » tab, their
 * generation (one at a time per site, in the background), the choice of the design in use, the
 * active design of a draft and the files of a design (the published page, the Step 6 preview).
 */
@Injectable()
export class DesignsService {
  private readonly logger = new Logger(DesignsService.name);
  private readonly cache = new Map<string, SiteDesignFiles>();
  /** The generations running in this process, by design id (`settled()`, for the tests). */
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly sites: SitesService,
    private readonly quality: DesignQualityService,
    private readonly extra: ExtraDesignsService,
    @Inject(DESIGN_GENERATOR) private readonly generator: DesignGenerator,
  ) {}

  /** `GET /api/sites/:id/designs`. 404 for another client's site. */
  async list(clientId: string, siteId: string): Promise<SiteDesignsResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    return this.toResponse(site.id);
  }

  /**
   * `POST /api/sites/:id/designs` `{ brief?, confirm? }`: starts a generation and answers at once
   * (202, `generating: true`); the Design tab polls `GET`. 409 `alreadyGenerating` while one runs,
   * 429 `dailyLimit` after `DESIGNS_PER_DAY` requests today (every outcome counts), 409
   * `confirmRequired` from the 4th successful design without `confirm: true`. The checks and the
   * new row are one transaction holding the site's row lock, so two requests can't both pass.
   * An extra design (step 47, T095, spec § 7) is refused with 409 in the billing states
   * `past_due`, `canceled` and `blocked`, and with 503 when its Stripe price can't be read; it is
   * charged only once it is ready (`save()`).
   */
  async request(clientId: string, siteId: string, body: unknown): Promise<SiteDesignsResponse> {
    const { brief, confirm } = parseBody(designRequestSchema, body);
    const owned = await this.sites.findOwned(clientId, siteId);
    const now = new Date();
    // Read before the transaction (Stripe is a network call): only when it may be an extra one.
    const quote: ExtraDesignQuote | null =
      confirm || designNeedsConfirmation(owned.customDesignCount)
        ? await this.extra.quote(owned.id, now)
        : null;

    const { design, site, recipe, extraPrice } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM site WHERE id = ${owned.id}::uuid FOR UPDATE`;
      await tx.siteDesign.updateMany({
        where: {
          siteId: owned.id,
          status: 'generating',
          createdAt: { lt: new Date(now.getTime() - STALE_GENERATION_MS) },
        },
        data: { status: 'failed', failureReason: 'The generation was interrupted' },
      });
      if (await tx.siteDesign.count({ where: { siteId: owned.id, status: 'generating' } })) {
        throw new ConflictException(DESIGN_MESSAGES.alreadyGenerating);
      }
      const today = await tx.siteDesign.count({
        where: { siteId: owned.id, createdAt: { gte: parisDayStart(now) } },
      });
      if (today >= DESIGNS_PER_DAY) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            message: DESIGN_MESSAGES.dailyLimit,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const site = await tx.site.findUniqueOrThrow({ where: { id: owned.id } });
      const needsConfirmation = designNeedsConfirmation(site.customDesignCount);
      if (needsConfirmation && !confirm) {
        throw new ConflictException(DESIGN_MESSAGES.confirmRequired);
      }
      if (needsConfirmation) {
        const refusal = quote ? quote.refusal : 'unavailable';
        if (refusal && refusal !== 'unavailable') {
          throw new ConflictException(DESIGN_MESSAGES.extraRefused[refusal]);
        }
        if (!quote?.price) {
          throw new ServiceUnavailableException(DESIGN_MESSAGES.extraRefused.unavailable);
        }
      }
      const recipe = await pickRecipe(tx, site, now);
      const design = await tx.siteDesign.create({
        data: {
          siteId: site.id,
          source: this.generator.name,
          model: this.generator.model,
          brief,
          // Free until it is ready: only a successful design is charged (`save()`).
          billing: 'free',
          recipe,
        },
      });
      return {
        design,
        site,
        recipe,
        extraPrice: needsConfirmation ? (quote?.price ?? null) : null,
      };
    });

    const input = toDesignInput(site, brief, site.customDesignCount, recipe);
    const run = this.run(design, site, input, extraPrice).finally(() =>
      this.running.delete(design.id),
    );
    this.running.set(design.id, run);
    return this.toResponse(site.id);
  }

  /**
   * `POST /api/sites/:id/designs/active` `{ designId }`: the design the draft uses, or null for
   * the sector's standard template. Free (`custom-design-access`); the published site changes at
   * the next « Republier ». 404 for a design that isn't a ready one of this site.
   */
  async activate(clientId: string, siteId: string, body: unknown): Promise<SiteDesignsResponse> {
    const { designId } = parseBody(designActivateSchema, body);
    const site = await this.sites.findOwned(clientId, siteId);
    if (designId) {
      const ready = await this.prisma.siteDesign.findFirst({
        where: { id: designId.toLowerCase(), siteId: site.id, status: 'ready' },
        select: { id: true },
      });
      if (!ready) throw new NotFoundException(DESIGN_MESSAGES.notFound);
    }
    await this.prisma.site.update({
      where: { id: site.id },
      data: { activeDesignId: designId?.toLowerCase() ?? null },
    });
    return this.toResponse(site.id);
  }

  /** Resolves when every generation running in this process has ended (tests, shutdown). */
  async settled(): Promise<void> {
    while (this.running.size) await Promise.allSettled([...this.running.values()]);
  }

  /**
   * One generation (flow (4) of `design-storage`): up to `MAX_DESIGN_ATTEMPTS` tries, each output
   * cleaned and checked (`checkDesignTemplate()`, then in the browser: `DesignQualityService`,
   * decision `design-checks`), the problems sent back with the retry; a good one is written to its
   * folder (`wx`), then one transaction makes the row `ready` with the next number, adds 1 to
   * `custom_design_count` and makes it the draft's design. Otherwise the row is `failed` and no
   * file stays. Never throws: everything is logged (never the files or the prompt).
   */
  private async run(
    design: SiteDesign,
    site: Site,
    input: DesignInput,
    extraPrice: ExtraDesignPrice | null = null,
  ): Promise<void> {
    const label = `Site ${design.siteId}, design ${design.id}`;
    let problems: string[] = [];
    let attempts = 0;
    let result: AttemptResult | null = null;
    let checks: DesignCheckReport | null = null;
    // Files that passed `checkDesignTemplate()` but not the browser: the retry repairs them.
    let toRepair: SiteDesignFiles | undefined;
    // The calls a failed attempt finished (`DesignCallError`): the retry goes on from there.
    let partial: DesignPartial | undefined;
    // The last generator error, kept for the failure reason when it isn't a design problem.
    let lastError: string | undefined;
    try {
      for (let attempt = 1; attempt <= MAX_DESIGN_ATTEMPTS; attempt++) {
        attempts = attempt;
        let output: unknown;
        const retry =
          problems.length || partial ? { problems, files: toRepair, partial } : undefined;
        toRepair = undefined;
        partial = undefined;
        try {
          output = await this.generator.generate(input, retry);
        } catch (error) {
          const reason =
            error instanceof GeneratorError
              ? error.message
              : `unexpected ${error instanceof Error ? error.name : typeof error}`;
          this.logger.warn(
            `${label}, attempt ${attempt}: ${this.generator.name} failed: ${reason}`,
          );
          lastError = reason;
          if (error instanceof DesignCallError) partial = error.partial;
          // Gemini overloaded (5xx) says nothing about the design: the retry gets no problem.
          problems = isServerError(error) ? [] : [reason];
          if (error instanceof GeneratorError && !error.retryable) break;
          continue;
        }
        result = this.checkOutput(output);
        if (result.ok) {
          try {
            checks = await this.quality.check(site, result.files);
          } catch (error) {
            if (!(error instanceof DesignCheckUnavailableError)) throw error;
            this.logger.error(`${label}: ${error.message}`);
            problems = [error.message];
            result = null;
            break;
          }
          if (checks.passed) break;
          toRepair = result.files;
          result = { ok: false, problems: checks.problems };
        }
        problems = result.problems;
        this.logger.warn(
          `${label}, attempt ${attempt}: refused, ${problems.length} problem(s): ${problems
            .slice(0, 5)
            .join('; ')}`,
        );
      }

      if (!result?.ok) {
        await this.fail(
          design.id,
          attempts,
          problems.join('; ') || lastError || 'No usable answer',
          checks,
        );
        return;
      }
      const models = await this.pickModels(input, label);
      const charged = await this.save(design, result.files, attempts, checks, extraPrice, models);
      // With a running subscription, the extra design goes on its next invoice now (never throws).
      if (charged) await this.extra.pushPending(design.siteId);
      this.logger.log(
        `${label}: ready after ${attempts} attempt(s) (${this.generator.name}${
          result.removed.length ? `, ${result.removed.length} item(s) cleaned out` : ''
        })`,
      );
    } catch (error) {
      this.logger.error(
        `${label}: ${error instanceof Error ? error.name : typeof error} while saving`,
      );
      await this.fail(design.id, attempts, 'The design could not be saved').catch(() => undefined);
    }
  }

  /**
   * The hero's and services' section models of a new design (step 51, decisions
   * `section-models-design` and `section-models-ai`): the generator's choice among the models that
   * suit the site (`suitableSectionModels()`), else the server's pick by style, sector and site id.
   */
  private async pickModels(input: DesignInput, label: string): Promise<SectionModelPick> {
    const pickInput = {
      siteId: input.siteId,
      style: input.style,
      sector: input.sector,
      pack: input.pack,
    };
    let answer: unknown = null;
    if (this.generator.pickModels) {
      try {
        answer = await this.generator.pickModels(input, {
          hero: suitableSectionModels('hero', pickInput),
          services: suitableSectionModels('services', pickInput),
        });
      } catch (error) {
        this.logger.warn(
          `${label}: no section models from ${this.generator.name} (${
            error instanceof GeneratorError ? error.message : 'unexpected error'
          }), the server picks them`,
        );
      }
    }
    const { fromAnswer, ...models } = sectionModelsOrPick(answer, pickInput);
    this.logger.log(
      `${label}: section models hero ${models.hero}, services ${models.services} (${
        fromAnswer.length ? `${this.generator.name}: ${fromAnswer.join(', ')}` : 'server pick'
      })`,
    );
    return models;
  }

  /** Cleans and checks one raw answer. */
  private checkOutput(output: unknown): AttemptResult {
    const raw = (output && typeof output === 'object' ? output : {}) as {
      html?: unknown;
      css?: unknown;
    };
    if (typeof raw.html !== 'string' || typeof raw.css !== 'string') {
      return {
        ok: false,
        problems: [
          'The answer must hold the two files, index.html then style.css, each after its own delimiter line, once',
        ],
      };
    }
    const html = cleanDesignHtml(raw.html);
    const css = cleanDesignCss(raw.css);
    const files = { html: html.text, css: css.text };
    const removed = [...html.removed, ...css.removed];
    const problems = checkDesignTemplate(files);
    if (problems.length) {
      // The removals often explain a missing part: the retry gets both.
      return {
        ok: false,
        problems: [...problems, ...removed.map((item) => `Removed by the cleaning: ${item}`)],
      };
    }
    return { ok: true, files, removed };
  }

  /**
   * Writes the files, then the one transaction of `design-storage` (4); removes them if it fails.
   * An extra design (the free ones used, a price quoted at the request) becomes `pending`, « à
   * facturer », at the price shown in the modal (step 47). The site's hero and services take the
   * design's section models (step 51), in the same transaction as the activation. Returns whether
   * it is charged.
   */
  private async save(
    design: SiteDesign,
    files: SiteDesignFiles,
    attempts: number,
    checks: DesignCheckReport | null,
    extraPrice: ExtraDesignPrice | null,
    models: SectionModelPick,
  ): Promise<boolean> {
    const paths = await this.files.saveDesign(design.siteId, design.id, files.html, files.css);
    const template = parseTemplate(files.html);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM site WHERE id = ${design.siteId}::uuid FOR UPDATE`;
        const { customDesignCount } = await tx.site.findUniqueOrThrow({
          where: { id: design.siteId },
          select: { customDesignCount: true },
        });
        const charged = !!extraPrice && designNeedsConfirmation(customDesignCount);
        const last = await tx.siteDesign.aggregate({
          where: { siteId: design.siteId },
          _max: { number: true },
        });
        await tx.siteDesign.update({
          where: { id: design.id },
          data: {
            status: 'ready',
            number: (last._max.number ?? 0) + 1,
            attempts,
            ...paths,
            htmlHash: sha256(files.html),
            cssHash: sha256(files.css),
            markers: {
              defines: [...template.defines.keys()].sort(),
              parts: [...template.partials].sort(),
            },
            checks: checksJson(checks),
            readyAt: new Date(),
            ...(charged && extraPrice
              ? {
                  billing: 'pending' as const,
                  priceCents: extraPrice.amountCents,
                  currency: extraPrice.currency,
                }
              : {}),
          },
        });
        await tx.site.update({
          where: { id: design.siteId },
          data: { customDesignCount: { increment: 1 }, activeDesignId: design.id },
        });
        for (const type of ['hero', 'services'] as const) {
          await tx.section.updateMany({
            where: { type, page: { siteId: design.siteId } },
            data: { model: models[type] },
          });
        }
        return charged;
      });
    } catch (error) {
      await this.files.removeDesign(design.siteId, design.id).catch(() => undefined);
      throw error;
    }
  }

  /** Marks the row failed; `checks` is the last browser report, when one ran (for the admin). */
  private async fail(
    designId: string,
    attempts: number,
    reason: string,
    checks: DesignCheckReport | null = null,
  ): Promise<void> {
    await this.prisma.siteDesign.updateMany({
      where: { id: designId, status: 'generating' },
      data: {
        status: 'failed',
        attempts,
        failureReason: reason.slice(0, FAILURE_REASON_MAX),
        checks: checksJson(checks),
      },
    });
  }

  /** The Design tab's data for a site (its row already checked). */
  private async toResponse(siteId: string): Promise<SiteDesignsResponse> {
    const now = new Date();
    // The last attempt first, the list and the site after it: read side by side, a design's save
    // could commit between them, and the answer would say the last attempt is `ready` without
    // listing it (found by `e2e/custom-designs.spec.ts` under load). A status only moves forward
    // and `ready` commits with the number and the site's counters, so whatever the first read saw
    // is in the second. Not a transaction: under load Prisma's 2 s to start one ran out (P2028).
    const [last, today] = await Promise.all([
      this.prisma.siteDesign.findFirst({ where: { siteId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.siteDesign.count({ where: { siteId, createdAt: { gte: parisDayStart(now) } } }),
    ]);
    const [site, designs] = await Promise.all([
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: { activeDesignId: true, customDesignCount: true, publishedSnapshot: true },
      }),
      this.prisma.siteDesign.findMany({
        where: { siteId, status: 'ready' },
        orderBy: { number: 'asc' },
      }),
    ]);
    const stale = (row: SiteDesign) =>
      row.status === 'generating' && now.getTime() - row.createdAt.getTime() > STALE_GENERATION_MS;
    const lastStatus = last && stale(last) ? 'failed' : last?.status;
    const needsConfirmation = designNeedsConfirmation(site.customDesignCount);
    const [quote, extraDesigns] = await Promise.all([
      needsConfirmation ? this.extra.quote(siteId, now) : null,
      this.extra.summaryOf(siteId),
    ]);
    return {
      activeDesignId: site.activeDesignId,
      publishedDesignId: readSnapshot(site.publishedSnapshot)?.design?.id ?? null,
      designs: designs.map((row) => ({
        id: row.id,
        number: row.number ?? 0,
        source: row.source,
        brief: row.brief,
        billing: row.billing,
        readyAt: (row.readyAt ?? row.createdAt).toISOString(),
      })),
      generating: lastStatus === 'generating',
      lastAttempt:
        last && lastStatus
          ? {
              id: last.id,
              status: lastStatus,
              createdAt: last.createdAt.toISOString(),
              ...(last.status === 'failed' && isBusyFailure(last.failureReason)
                ? { busy: true }
                : {}),
            }
          : null,
      usedCount: site.customDesignCount,
      freeCount: FREE_CUSTOM_DESIGNS,
      todayCount: today,
      dailyLimit: DESIGNS_PER_DAY,
      needsConfirmation,
      extraPrice: quote?.price ?? null,
      extraRefusal: quote?.refusal ?? null,
      extraDesigns,
    };
  }

  /**
   * The draft's design (`site.active_design_id`), as a snapshot points to it; null for the
   * standard template, or a design that isn't ready (never set active that way).
   */
  async activeDesign(site: Pick<Site, 'id' | 'activeDesignId'>): Promise<SnapshotDesign | null> {
    if (!site.activeDesignId) return null;
    const row = await this.prisma.siteDesign.findFirst({
      where: { id: site.activeDesignId, siteId: site.id, status: 'ready' },
    });
    return row ? readSnapshotDesign(row) : null;
  }

  /**
   * A design's two files, read once and kept in memory. Null when they are missing or their hash
   * isn't the one saved (logged): the page then shows the standard template rather than nothing.
   */
  async filesOf(design: SnapshotDesign): Promise<SiteDesignFiles | null> {
    const cached = this.cache.get(design.id);
    if (cached) return cached;
    let files: SiteDesignFiles;
    try {
      files = await this.files.readDesign(design);
    } catch {
      this.logger.error(`Files of the design ${design.id} are missing`);
      return null;
    }
    if (sha256(files.html) !== design.htmlHash || sha256(files.css) !== design.cssHash) {
      this.logger.error(`Files of the design ${design.id} do not match their hashes`);
      return null;
    }
    this.cache.set(design.id, files);
    if (this.cache.size > FILES_CACHE_SIZE) {
      this.cache.delete(this.cache.keys().next().value as string);
    }
    return files;
  }

  /**
   * `GET /api/sites/:id/designs/:designId/source`: a ready design's files for the owner's Step 6
   * preview frame (never served raw, decision `design-storage`). 404 for another client's site, an
   * unknown, failed or running design, or missing files.
   */
  async source(clientId: string, siteId: string, designId: string): Promise<SiteDesignSource> {
    const site = await this.sites.findOwned(clientId, siteId);
    if (!UUID.test(designId)) throw new NotFoundException(DESIGN_MESSAGES.notFound);
    const row = await this.prisma.siteDesign.findFirst({
      where: { id: designId.toLowerCase(), siteId: site.id, status: 'ready' },
    });
    const design = row && readSnapshotDesign(row);
    const files = design && (await this.filesOf(design));
    if (!files) throw new NotFoundException(DESIGN_MESSAGES.notFound);
    return { id: row.id, html: files.html, css: files.css };
  }
}

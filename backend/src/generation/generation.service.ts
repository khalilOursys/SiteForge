import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FAQ_MESSAGES,
  faqSchema,
  findSection,
  IMAGE_SECTION_TYPES,
  paletteSchema,
  sitePlanSchema,
  STYLE_PRESETS,
  type FaqItem,
  type SitePlanV2,
  type StylePreset,
} from '@siteforge/shared';
import type { Site } from '../generated/prisma/client';
import { formatPlanIssues, PlanService } from '../plans/plan.service';
import { PrismaService } from '../prisma/prisma.service';
import { missingBusinessInfo, SitesService } from '../sites/sites.service';
import { STYLE_PALETTES } from '../sites/sites.types';
import { GeneratorError } from './gemini/gemini.generator';
import {
  GENERATION_FAILED_MESSAGE,
  MAX_GENERATION_ATTEMPTS,
  SITE_GENERATOR,
  type GenerationInput,
  type GenerationSimulation,
  type SiteGenerator,
} from './generation.types';

/** What `POST /api/generate-site` answers. */
export interface GenerationResult {
  /** The validated plan, as saved (sections carry their stored UUIDs). */
  plan: SitePlanV2;
  /** 1, or 2 when the first output was invalid and the retry succeeded. */
  attempts: number;
  /** The site's number of successful generations, this one included. */
  generationCount: number;
}

/** What the dev simulation returns instead of calling the generator (decision `generation-sim`). */
export const SIMULATED_INVALID_OUTPUT = { broken: true, palette: 'not-an-object', pages: null };

/** At most this many Zod issues per invalid attempt go to the log. */
const LOGGED_ISSUES = 5;

/** Longest `imageAlt` the plan schema accepts. */
const IMAGE_ALT_MAX = 250;

/**
 * Gives the hero (each slide) and about sections a text alternative when the generator left it blank (step 18,
 * T025): the section title, plus the business name. The prompt asks for one, but the schema allows
 * an empty string, so this is the guarantee. Mutates and returns `plan`.
 */
export function fillMissingImageAlts(plan: SitePlanV2, businessName: string): SitePlanV2 {
  const name = businessName.trim();
  const fill = (picture: { title: string; imageAlt: string }) => {
    if (picture.imageAlt.trim()) return;
    const title = picture.title.trim();
    const alt = name && !title.includes(name) ? `${title} — ${name}` : title;
    picture.imageAlt = alt.slice(0, IMAGE_ALT_MAX);
  };
  for (const type of IMAGE_SECTION_TYPES) {
    const section = findSection(plan, type);
    if (section) fill(section.content);
  }
  // The hero's slides 2 and 3 (step 38, decision `lina-hero-slides`).
  findSection(plan, 'hero')?.content.extraSlides?.forEach(fill);
  return plan;
}

/** The generator's input, from a site whose business info is complete. */
export function toGenerationInput(site: Site): GenerationInput {
  const style: StylePreset = (STYLE_PRESETS as readonly string[]).includes(site.style)
    ? (site.style as StylePreset)
    : 'moderne';
  const palette = paletteSchema.safeParse(site.palette);
  return {
    businessName: site.name,
    activity: site.activity ?? '',
    description: site.description ?? '',
    pack: site.pack,
    style,
    palette: palette.success ? palette.data : { ...STYLE_PALETTES[style] },
    hasLogo: Boolean(site.logoPath),
    contact: {
      email: site.email ?? '',
      phone: site.phone ?? '',
      address: site.address ?? '',
      city: site.city ?? '',
      postalCode: site.postalCode ?? '',
    },
  };
}

/**
 * Generation of a site plan (T008–T010): generate, validate with the shared `sitePlanSchema`,
 * retry once on invalid output or a generator error (unless the `GeneratorError` says it isn't
 * retryable), then 502 with a French message. Invalid output is never saved, so it can't reach
 * the preview.
 */
@Injectable()
export class GenerationService {
  private readonly logger = new Logger(GenerationService.name);

  constructor(
    @Inject(SITE_GENERATOR) private readonly generator: SiteGenerator,
    private readonly sites: SitesService,
    private readonly plans: PlanService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Generates and saves the plan of the client's site. 404 when it isn't theirs, 400 when its
   * business info is incomplete, 502 when both attempts fail (nothing is saved then).
   * `simulate` (dev only, ignored in production) forces invalid output.
   */
  async generateForSite(
    clientId: string,
    siteId: string,
    options: { simulate?: GenerationSimulation } = {},
  ): Promise<GenerationResult> {
    const site = await this.sites.findOwned(clientId, siteId);
    const missing = missingBusinessInfo(site);
    if (missing.length > 0) throw new BadRequestException(missing);

    const input = toGenerationInput(site);
    const simulate = this.isProduction() ? undefined : options.simulate;
    if (options.simulate && !simulate) {
      this.logger.warn('Ignored a generation simulation request in production');
    }

    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
      const label = `Site ${site.id}, attempt ${attempt}/${MAX_GENERATION_ATTEMPTS}`;
      let output: unknown;
      if (simulate === 'invalid-always' || (simulate === 'invalid-once' && attempt === 1)) {
        this.logger.log(`${label}: simulated invalid output (${simulate})`);
        output = SIMULATED_INVALID_OUTPUT;
      } else {
        try {
          output = await this.generator.generate(input);
        } catch (error) {
          // A GeneratorError message is safe; anything else is reduced to its class name, since
          // its text could echo request options.
          const reason =
            error instanceof GeneratorError
              ? error.message
              : `unexpected ${error instanceof Error ? error.name : typeof error}`;
          this.logger.warn(`${label}: ${this.generator.name} failed: ${reason}`);
          // A quota, an exhausted prepaid balance or a refused key fails the same way at once.
          if (error instanceof GeneratorError && !error.retryable) break;
          continue;
        }
      }

      const parsed = sitePlanSchema.safeParse(output);
      if (parsed.success) {
        const plan = await this.plans.savePlan(
          site.id,
          fillMissingImageAlts(parsed.data, site.name),
        );
        const { generationCount } = await this.prisma.site.update({
          where: { id: site.id },
          data: { generationCount: { increment: 1 } },
          select: { generationCount: true },
        });
        this.logger.log(`${label}: plan saved (${this.generator.name})`);
        return { plan, attempts: attempt, generationCount };
      }

      const issues = formatPlanIssues(parsed.error);
      this.logger.warn(
        `${label}: invalid output, ${issues.length} issue(s): ${issues.slice(0, LOGGED_ISSUES).join('; ')}`,
      );
    }

    throw new BadGatewayException(GENERATION_FAILED_MESSAGE);
  }

  /**
   * A FAQ draft for the client's site (step 38, T081, decision `shop-faq-source`), for a site
   * generated before the FAQ existed or whose owner removed it: the generator writes 4–6 questions
   * from the business info, checked with the shared `faqSchema`, with the same single retry. Not
   * saved: Step 6 puts it in the plan, and its autosave saves it (`PATCH …/faq`). 404 not their
   * site, 400 incomplete business info, 502 `FAQ_MESSAGES.draftFailed` after the retry.
   */
  async draftFaq(clientId: string, siteId: string): Promise<{ faq: FaqItem[] }> {
    const site = await this.sites.findOwned(clientId, siteId);
    const missing = missingBusinessInfo(site);
    if (missing.length > 0) throw new BadRequestException(missing);
    const input = toGenerationInput(site);

    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
      const label = `Site ${site.id}, FAQ draft ${attempt}/${MAX_GENERATION_ATTEMPTS}`;
      let output: unknown;
      try {
        output = await this.generator.generateFaq(input);
      } catch (error) {
        const reason =
          error instanceof GeneratorError
            ? error.message
            : `unexpected ${error instanceof Error ? error.name : typeof error}`;
        this.logger.warn(`${label}: ${this.generator.name} failed: ${reason}`);
        if (error instanceof GeneratorError && !error.retryable) break;
        continue;
      }
      const parsed = faqSchema.safeParse((output as { faq?: unknown } | null)?.faq);
      if (parsed.success) {
        this.logger.log(`${label}: ${parsed.data.length} question(s) (${this.generator.name})`);
        return { faq: parsed.data };
      }
      this.logger.warn(`${label}: invalid output`);
    }
    throw new BadGatewayException(FAQ_MESSAGES.draftFailed);
  }

  private isProduction(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }
}

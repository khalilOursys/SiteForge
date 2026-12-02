import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  sectionContentSchemas,
  sitePlanSchema,
  SECTION_TYPES,
  type PlanMeta,
  type PlanSection,
  type SectionType,
  type SitePlanV2,
} from '@siteforge/shared';
import { Prisma } from '../generated/prisma/client';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { isPublishedFile, sectionImageOf } from '../publishing/published-snapshot';

export const INVALID_PLAN_MESSAGE = 'Le plan du site est invalide.';
export const CORRUPTED_PLAN_MESSAGE = 'Le plan enregistré pour ce site est illisible.';
export const SECTION_NOT_FOUND_MESSAGE = 'Section introuvable.';
export const INVALID_SECTION_MESSAGE =
  'Le contenu de la section est invalide : vérifiez les champs obligatoires et leur longueur.';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSectionType(type: string): type is SectionType {
  return (SECTION_TYPES as readonly string[]).includes(type);
}

/** `pages.0.sections.1.content.title: Must not be blank`: one line per Zod issue. */
export function formatPlanIssues(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): string[] {
  return error.issues.map((issue) =>
    issue.path.length ? `${issue.path.map(String).join('.')}: ${issue.message}` : issue.message,
  );
}

/**
 * Stores a site plan v2 (`shared/src/plan.ts`) as Page and Section rows, and rebuilds it.
 * The plan header lives on the site: `businessName` is `site.name`, `palette` is `site.palette`,
 * `tagline` and `meta` have their own columns. Callers check site ownership first
 * (`SitesService.findOwned()`).
 */
@Injectable()
export class PlanService {
  private readonly logger = new Logger(PlanService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  /**
   * Validates `input` and replaces the site's pages and sections with it, in one transaction.
   * Section ids already used by this site are kept; any other id (e.g. `hero` from the
   * generator) gets a new UUID, since `section.id` is a UUID primary key.
   * Throws 400 with one message per problem when the plan is invalid; nothing is written then.
   */
  async savePlan(siteId: string, input: unknown): Promise<SitePlanV2> {
    const parsed = sitePlanSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [INVALID_PLAN_MESSAGE, ...formatPlanIssues(parsed.error)],
      });
    }
    const plan = parsed.data;

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.section.findMany({
        where: { page: { siteId } },
        select: { id: true },
      });
      const ownIds = new Set(existing.map((section) => section.id));

      await tx.site.update({
        where: { id: siteId },
        data: {
          name: plan.businessName,
          tagline: plan.tagline,
          palette: plan.palette,
          planMeta: plan.meta ?? Prisma.DbNull,
        },
      });
      // Cascades to the sections.
      await tx.page.deleteMany({ where: { siteId } });

      for (const [pageIndex, page] of plan.pages.entries()) {
        await tx.page.create({
          data: {
            siteId,
            slug: page.slug,
            title: page.title,
            position: pageIndex,
            sections: {
              create: page.sections.map((section, sectionIndex) => ({
                id: ownIds.has(section.id) ? section.id : randomUUID(),
                type: section.type,
                position: sectionIndex,
                content: section.content,
              })),
            },
          },
        });
      }
    });

    const saved = await this.loadPlan(siteId);
    if (!saved) throw new InternalServerErrorException(CORRUPTED_PLAN_MESSAGE);
    return saved;
  }

  /**
   * Replaces one section's content (T015), validated against the shared schema of that section's
   * type (`sectionContentSchemas`); unknown keys are dropped. The section must belong to the site
   * (404 otherwise, also for a malformed id). Also bumps the site's `updatedAt`.
   * 400 with the French message first, then one line per problem.
   */
  async updateSectionContent(
    siteId: string,
    sectionId: string,
    content: unknown,
  ): Promise<PlanSection> {
    if (!UUID_PATTERN.test(sectionId)) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
    const section = await this.prisma.section.findFirst({
      where: { id: sectionId, page: { siteId } },
      select: { id: true, type: true, content: true },
    });
    if (!section) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
    if (!isSectionType(section.type)) {
      this.logger.error(`Section ${section.id} of site ${siteId} has unknown type ${section.type}`);
      throw new InternalServerErrorException(CORRUPTED_PLAN_MESSAGE);
    }

    const parsed = sectionContentSchemas[section.type].safeParse(content);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [INVALID_SECTION_MESSAGE, ...formatPlanIssues(parsed.error)],
      });
    }

    await this.prisma.$transaction([
      this.prisma.section.update({ where: { id: section.id }, data: { content: parsed.data } }),
      this.prisma.site.update({ where: { id: siteId }, data: { updatedAt: new Date() } }),
    ]);
    // A replaced or removed section image uploaded to this site (step 12) is deleted from disk,
    // unless the published snapshot still shows it (step 13; deleted at the next publication).
    const pathFromUrl = (url: string | null) => this.files.pathFromUrl(url);
    const previous = pathFromUrl(sectionImageOf(section.content));
    if (
      previous?.includes(`/${siteId.toLowerCase()}/`) &&
      previous !== pathFromUrl(sectionImageOf(parsed.data))
    ) {
      const site = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { publishedSnapshot: true },
      });
      if (!site || !isPublishedFile(site, previous, pathFromUrl)) await this.files.remove(previous);
    }
    return { id: section.id, type: section.type, content: parsed.data } as PlanSection;
  }

  /**
   * Rebuilds the site's plan from its rows, ordered by position, and validates it.
   * Returns null when the site has no pages yet (never generated). Throws 500 when the stored
   * rows don't form a valid plan.
   */
  async loadPlan(siteId: string): Promise<SitePlanV2 | null> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: {
        pages: {
          orderBy: { position: 'asc' },
          include: { sections: { orderBy: { position: 'asc' } } },
        },
      },
    });
    if (site.pages.length === 0) return null;

    const candidate = {
      version: 2,
      businessName: site.name,
      tagline: site.tagline ?? '',
      palette: site.palette,
      ...(site.planMeta ? { meta: site.planMeta as unknown as PlanMeta } : {}),
      pages: site.pages.map((page) => ({
        slug: page.slug,
        title: page.title,
        sections: page.sections.map((section) => ({
          id: section.id,
          type: section.type,
          content: section.content,
        })),
      })),
    };

    const parsed = sitePlanSchema.safeParse(candidate);
    if (!parsed.success) {
      this.logger.error(
        `Stored plan of site ${siteId} is invalid: ${formatPlanIssues(parsed.error).join('; ')}`,
      );
      throw new InternalServerErrorException(CORRUPTED_PLAN_MESSAGE);
    }
    return parsed.data;
  }
}

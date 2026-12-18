import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BRAND_MESSAGES,
  brandsSchema,
  detectSector,
  faqSchema,
  FAQ_MESSAGES,
  insertIndexOf,
  isAddableSectionType,
  isLegalForm,
  newSection,
  SECTION_MESSAGES,
  sectionDeleteError,
  sectionOrderError,
  isSector,
  isSiteTheme,
  LEGAL_FIELD_LABELS,
  LEGAL_MESSAGES,
  LEGAL_TEXT_FIELDS,
  legalFieldError,
  legalInfoSchema,
  normalizeLegalInfo,
  reassuranceSchema,
  REASSURANCE_LIMITS,
  resolvePlanDesign,
  sectionContentSchemas,
  sitePlanSchema,
  SECTION_TYPES,
  SECTION_MODEL_VARIANTS,
  SECTION_VARIANTS,
  isSectionModel,
  type SectionModelType,
  themeForSector,
  type FaqItem,
  type PlanMeta,
  type PlanSection,
  type ReassuranceItem,
  type SectionType,
  type SiteBrand,
  type SiteLegalInfo,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';
import { Prisma } from '../generated/prisma/client';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  brandImagesOf,
  isPublishedFile,
  readSnapshot,
  sectionImagesOf,
  snapshotFiles,
} from '../publishing/published-snapshot';

export const INVALID_PLAN_MESSAGE = 'Le plan du site est invalide.';
export const CORRUPTED_PLAN_MESSAGE = 'Le plan enregistré pour ce site est illisible.';
export const SECTION_NOT_FOUND_MESSAGE = 'Section introuvable.';
export const INVALID_SECTION_MESSAGE =
  'Le contenu de la section est invalide : vérifiez les champs obligatoires et leur longueur.';
export const INVALID_VARIANT_MESSAGE = 'Cette mise en page n’existe pas pour ce type de section.';
export const INVALID_MODEL_MESSAGE = 'Ce modèle n’existe pas pour ce type de section.';
export const INVALID_THEME_MESSAGE = 'Ce thème n’existe pas.';
export const INVALID_REASSURANCE_MESSAGE = `Le bandeau de réassurance doit compter de ${REASSURANCE_LIMITS.minItems} à ${REASSURANCE_LIMITS.maxItems} arguments, chacun avec une icône de la liste, un titre (${REASSURANCE_LIMITS.title} caractères au plus) et une précision facultative (${REASSURANCE_LIMITS.text} caractères au plus).`;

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
 * A section image nothing uses is deleted only after this long (T069): enough for the editor to
 * save the section that will hold a fresh upload.
 */
export const ORPHAN_IMAGE_MIN_AGE_MS = 60 * 60 * 1000;

/**
 * Stores a site plan v2 (`shared/src/plan.ts`) as Page and Section rows, and rebuilds it.
 * The plan header lives on the site: `businessName` is `site.name`, `palette` is `site.palette`,
 * `tagline`, `sector`, `theme`, `reassurance` (step 38) and `meta` have their own columns; a section's `variant` is a
 * column of its row (step 35), and so is a hero's or services' section `model` (step 51). A null sector, theme or variant (saved before step 35) is filled in
 * on load by `resolvePlanDesign`, the sector from the site's activity and description. Callers check site ownership first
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
        select: { id: true, type: true, model: true },
      });
      const ownIds = new Set(existing.map((section) => section.id));
      // A new plan without models (the generator's, step 51) keeps the ones the design or the
      // client picked for its hero and services.
      const keptModels = new Map(
        existing.flatMap((section) => (section.model ? [[section.type, section.model]] : [])),
      );

      await tx.site.update({
        where: { id: siteId },
        data: {
          name: plan.businessName,
          tagline: plan.tagline,
          palette: plan.palette,
          sector: plan.sector ?? null,
          theme: plan.theme ?? null,
          reassurance: plan.reassurance ?? Prisma.DbNull,
          faq: plan.faq ?? Prisma.DbNull,
          // `legal` and `brands` are the owner's (Step 6), not the generator's: a new plan keeps them.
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
                variant: section.variant ?? null,
                model:
                  ('model' in section ? section.model : undefined) ??
                  keptModels.get(section.type) ??
                  null,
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
   * Edits one section from Step 6: replaces its content (T015), validated against the shared
   * schema of that section's type (`sectionContentSchemas`, unknown keys dropped), and/or sets its
   * layout variant (step 35, one of `SECTION_VARIANTS` of its type) and/or its section model (step
   * 51, one of `SECTION_MODEL_VARIANTS` of a hero or services). The section must belong to the
   * site (404 otherwise, also for a malformed id). Also bumps the site's `updatedAt`.
   * 400 with the French message first, then one line per problem.
   */
  async updateSection(
    siteId: string,
    sectionId: string,
    changes: { content?: unknown; variant?: string; model?: string },
  ): Promise<PlanSection> {
    if (!UUID_PATTERN.test(sectionId)) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
    const section = await this.prisma.section.findFirst({
      where: { id: sectionId, page: { siteId } },
      select: { id: true, type: true, content: true, variant: true, model: true },
    });
    if (!section) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
    if (!isSectionType(section.type)) {
      this.logger.error(`Section ${section.id} of site ${siteId} has unknown type ${section.type}`);
      throw new InternalServerErrorException(CORRUPTED_PLAN_MESSAGE);
    }

    const variants: readonly string[] = SECTION_VARIANTS[section.type];
    if (changes.variant !== undefined && !variants.includes(changes.variant)) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [INVALID_VARIANT_MESSAGE, `variant: expected one of ${variants.join(', ')}`],
      });
    }
    if (
      changes.model !== undefined &&
      !(isSectionModelType(section.type) && isSectionModel(section.type, changes.model))
    ) {
      const models: readonly string[] = isSectionModelType(section.type)
        ? SECTION_MODEL_VARIANTS[section.type]
        : [];
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [INVALID_MODEL_MESSAGE, `model: expected one of ${models.join(', ') || 'none'}`],
      });
    }
    let content: unknown = section.content;
    if (changes.content !== undefined) {
      const parsed = sectionContentSchemas[section.type].safeParse(changes.content);
      if (!parsed.success) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [INVALID_SECTION_MESSAGE, ...formatPlanIssues(parsed.error)],
        });
      }
      content = parsed.data;
    }
    const variant = changes.variant ?? section.variant;

    await this.prisma.$transaction([
      this.prisma.section.update({
        where: { id: section.id },
        data: {
          ...(changes.content !== undefined ? { content: content as Prisma.InputJsonValue } : {}),
          ...(changes.variant !== undefined ? { variant: changes.variant } : {}),
          ...(changes.model !== undefined ? { model: changes.model } : {}),
        },
      }),
      this.prisma.site.update({ where: { id: siteId }, data: { updatedAt: new Date() } }),
    ]);
    // A replaced or removed section image uploaded to this site (step 12; a hero slide's too, step
    // 38) is deleted from disk, unless the published snapshot still shows it (step 13; deleted at
    // the next publication).
    await this.removeDroppedImages(siteId, section.content, content);
    return {
      id: section.id,
      type: section.type,
      variant: variants.includes(variant ?? '') ? variant : variants[0],
      ...(section.type === 'hero' || section.type === 'services'
        ? modelOf(section.type, changes.model ?? section.model)
        : {}),
      content,
    } as PlanSection;
  }

  /**
   * The site's first page (the one the generated site renders) with its sections in order.
   * 400 when the site has no plan yet.
   */
  private async firstPage(
    tx: Prisma.TransactionClient,
    siteId: string,
  ): Promise<{ id: string; sections: { id: string; type: string; content: unknown }[] }> {
    const page = await tx.page.findFirst({
      where: { siteId },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        sections: {
          orderBy: { position: 'asc' },
          select: { id: true, type: true, content: true },
        },
      },
    });
    if (!page) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [SECTION_MESSAGES.noPlan],
      });
    }
    return page;
  }

  /**
   * Adds a section of `type` from Step 6 (step 21, T043): its default variant and the French
   * starting content of `defaultSectionContent()`, at the end of the first page, before the
   * footer. One section per type (decision `section-one-per-type`); the footer can't be added.
   * 400 for an unknown or footer type or a type the page already has. Returns the new section.
   */
  async addSection(siteId: string, type: string): Promise<PlanSection> {
    if (!isAddableSectionType(type)) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [type === 'footer' ? SECTION_MESSAGES.footerFixed : SECTION_MESSAGES.unknownType],
      });
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const page = await this.firstPage(tx, siteId);
      if (page.sections.some((section) => section.type === type)) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [SECTION_MESSAGES.duplicate],
        });
      }
      const site = await tx.site.update({
        where: { id: siteId },
        data: { updatedAt: new Date() },
        select: { name: true, tagline: true },
      });
      // The map link starts from the contact section's address (step 21).
      const contact = page.sections.find((s) => s.type === 'contact')?.content as
        { address?: unknown } | undefined;
      const section = newSection(type, randomUUID(), {
        businessName: site.name,
        tagline: site.tagline ?? '',
        address: typeof contact?.address === 'string' ? contact.address : '',
      });
      const at = insertIndexOf(page.sections as { type: SectionType }[]);
      const order = [...page.sections.map((s) => s.id)];
      order.splice(at, 0, section.id);
      await tx.section.create({
        data: {
          id: section.id,
          pageId: page.id,
          type: section.type,
          variant: section.variant,
          position: at,
          content: section.content as Prisma.InputJsonValue,
        },
      });
      await this.writePositions(tx, order);
      return section;
    });
    return created as PlanSection;
  }

  /**
   * Deletes a section from Step 6 (step 21, T043). Never the footer, never the last section
   * besides it (400). 404 for a section of another site or a malformed id. Its images uploaded to
   * this site are deleted from disk unless the published snapshot still shows them.
   */
  async deleteSection(siteId: string, sectionId: string): Promise<void> {
    if (!UUID_PATTERN.test(sectionId)) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
    const removed = await this.prisma.$transaction(async (tx) => {
      const page = await this.firstPage(tx, siteId);
      const section = page.sections.find((s) => s.id === sectionId);
      if (!section) throw new NotFoundException(SECTION_NOT_FOUND_MESSAGE);
      const error = sectionDeleteError(page.sections as PlanSection[], sectionId);
      if (error) {
        throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: [error] });
      }
      await tx.section.delete({ where: { id: sectionId } });
      await this.writePositions(
        tx,
        page.sections.filter((s) => s.id !== sectionId).map((s) => s.id),
      );
      await tx.site.update({ where: { id: siteId }, data: { updatedAt: new Date() } });
      return section;
    });
    await this.removeDroppedImages(siteId, removed.content, null);
  }

  /**
   * Reorders the first page's sections from Step 6 (step 21, T043, decision `section-order`):
   * `order` is the full list of their ids, the footer last; applied in one transaction. 400 when
   * the list doesn't match the page's sections or moves the footer. Returns the ids in order.
   */
  async reorderSections(siteId: string, order: string[]): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      const page = await this.firstPage(tx, siteId);
      const error = sectionOrderError(page.sections as PlanSection[], order);
      if (error) {
        throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: [error] });
      }
      await this.writePositions(tx, order);
      await tx.site.update({ where: { id: siteId }, data: { updatedAt: new Date() } });
      return order;
    });
  }

  /** Gives each section of `ids` its index as position. */
  private async writePositions(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
    for (const [position, id] of ids.entries()) {
      await tx.section.update({ where: { id }, data: { position } });
    }
  }

  /**
   * Deletes the images of a section's `before` content that its `after` content (null: the
   * section is gone) no longer uses, when they were uploaded to this site and the published
   * snapshot doesn't show them (step 13; deleted at the next publication). Then the orphans.
   */
  private async removeDroppedImages(siteId: string, before: unknown, after: unknown) {
    const pathFromUrl = (url: string | null) => this.files.pathFromUrl(url);
    const kept = new Set(after === null ? [] : sectionImagesOf(after).map(pathFromUrl));
    const dropped = sectionImagesOf(before)
      .map(pathFromUrl)
      .filter(
        (path): path is string => !!path?.includes(`/${siteId.toLowerCase()}/`) && !kept.has(path),
      );
    if (dropped.length > 0) {
      const site = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { publishedSnapshot: true },
      });
      for (const previous of new Set(dropped)) {
        if (!site || !isPublishedFile(site, previous, pathFromUrl))
          await this.files.remove(previous);
      }
    }
    await this.removeOrphanSectionImages(siteId);
  }

  /**
   * Deletes the section images uploaded to this site that nothing uses: neither a section of the
   * draft nor the published snapshot (T069: an upload whose section was never saved, e.g. the page
   * was closed in between). Only files older than `ORPHAN_IMAGE_MIN_AGE_MS`, so an image whose
   * section save is still on its way is kept. Runs after each section save.
   */
  private async removeOrphanSectionImages(siteId: string): Promise<void> {
    const now = Date.now();
    const old = (await this.files.listSiteFolder('images', siteId)).filter(
      (file) => now - file.modifiedAt >= ORPHAN_IMAGE_MIN_AGE_MS,
    );
    if (old.length === 0) return;
    const [sections, site] = await Promise.all([
      this.prisma.section.findMany({ where: { page: { siteId } }, select: { content: true } }),
      this.prisma.site.findUnique({
        where: { id: siteId },
        select: { publishedSnapshot: true, brands: true },
      }),
    ]);
    const pathFromUrl = (url: string | null) => this.files.pathFromUrl(url);
    const used = snapshotFiles(readSnapshot(site?.publishedSnapshot), pathFromUrl);
    // The draft's section images and partner brand photos (step 38, decision `lina-home-blocks`).
    for (const url of [
      ...sections.flatMap((section) => sectionImagesOf(section.content)),
      ...brandImagesOf(site?.brands),
    ]) {
      const path = pathFromUrl(url);
      if (path) used.add(path);
    }
    for (const file of old) {
      if (used.has(file.path)) continue;
      this.logger.log(`Deleting unused section image ${file.path}`);
      await this.files.remove(file.path);
    }
  }

  /**
   * Sets the site's theme from Step 6 (step 35): one of `SITE_THEMES`, or null to go back to the
   * sector's own theme. Also bumps `updatedAt`. 400 for an unknown theme. Returns the theme now in
   * effect (the sector's when `theme` is null).
   */
  async updateTheme(siteId: string, theme: string | null): Promise<SiteTheme> {
    if (theme !== null && !isSiteTheme(theme)) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [INVALID_THEME_MESSAGE],
      });
    }
    const site = await this.prisma.site.update({
      where: { id: siteId },
      data: { theme },
      select: { sector: true, activity: true, description: true, name: true, tagline: true },
    });
    if (theme !== null) return theme;
    const sector = isSector(site.sector)
      ? site.sector
      : detectSector([site.activity, site.description].filter(Boolean).join(' ') || site.name);
    return themeForSector(sector);
  }

  /**
   * Sets the plan's reassurance strip from Step 6 (step 38, T082): 3–4 items checked by the shared
   * `reassuranceSchema`, or null to go back to the sector's fixed set. Saved in the draft (a
   * published site changes at the next « Republier »). 400 with the French message first.
   * Returns the strip saved (null: the sector's).
   */
  async updateReassurance(siteId: string, input: unknown): Promise<ReassuranceItem[] | null> {
    let reassurance: ReassuranceItem[] | null = null;
    if (input !== null) {
      const parsed = reassuranceSchema.safeParse(input);
      if (!parsed.success) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [INVALID_REASSURANCE_MESSAGE, ...formatPlanIssues(parsed.error)],
        });
      }
      reassurance = parsed.data;
    }
    await this.prisma.site.update({
      where: { id: siteId },
      data: { reassurance: reassurance ?? Prisma.DbNull },
    });
    return reassurance;
  }

  /**
   * Sets the plan's FAQ from Step 6 (step 38, T081): 1–12 questions checked by the shared
   * `faqSchema`, or null to remove the FAQ page. Saved in the draft (a published site changes at the
   * next « Republier »). 400 with the French message first. Returns the FAQ saved.
   */
  async updateFaq(siteId: string, input: unknown): Promise<FaqItem[] | null> {
    let faq: FaqItem[] | null = null;
    if (input !== null) {
      const parsed = faqSchema.safeParse(input);
      if (!parsed.success) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [FAQ_MESSAGES.invalid, ...formatPlanIssues(parsed.error)],
        });
      }
      faq = parsed.data;
    }
    await this.prisma.site.update({
      where: { id: siteId },
      data: { faq: faq ?? Prisma.DbNull },
    });
    return faq;
  }

  /**
   * Sets the partner brands of a shop's home page from Step 6 (step 38, decision
   * `lina-home-blocks`): 1–10 brands checked by the shared `brandsSchema`, or null for none (no
   * carousel). Saved in the draft (a published site changes at the next « Republier »). A photo no
   * brand, section or the published site uses any more is deleted with the other orphan images.
   * 400 with the French message first. Returns the brands saved.
   */
  async updateBrands(siteId: string, input: unknown): Promise<SiteBrand[] | null> {
    let brands: SiteBrand[] | null = null;
    if (input !== null) {
      const parsed = brandsSchema.safeParse(input);
      if (!parsed.success) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [BRAND_MESSAGES.invalid, ...formatPlanIssues(parsed.error)],
        });
      }
      brands = parsed.data;
    }
    await this.prisma.site.update({
      where: { id: siteId },
      data: { brands: brands ?? Prisma.DbNull },
    });
    await this.removeOrphanSectionImages(siteId);
    return brands;
  }

  /**
   * Sets the company details of the legal page from Step 6 (step 38, T081): each field a string
   * (empty: « à compléter »), normalised by `normalizeLegalInfo()` then checked by the shared
   * `legalInfoSchema`; null clears them all. Saved in the draft. 400 with one French message per
   * bad field. Returns the details saved (null: none).
   */
  async updateLegal(siteId: string, input: unknown): Promise<SiteLegalInfo | null> {
    let legal: SiteLegalInfo | null = null;
    if (input !== null) {
      const fields = input as Record<string, unknown>;
      const raw: Record<string, string> = {};
      const errors: string[] = [];
      for (const field of ['legalForm', ...LEGAL_TEXT_FIELDS] as const) {
        const value = fields[field];
        if (value === undefined || value === null) continue;
        if (typeof value !== 'string') {
          errors.push(`${LEGAL_FIELD_LABELS[field]} : ${LEGAL_MESSAGES.invalid}`);
          continue;
        }
        raw[field] = value;
        const error =
          field === 'legalForm'
            ? value.trim() && !isLegalForm(value.trim())
              ? LEGAL_MESSAGES.legalForm
              : null
            : legalFieldError(field, value);
        if (error) errors.push(`${LEGAL_FIELD_LABELS[field]} : ${error}`);
      }
      const normalized = errors.length === 0 ? normalizeLegalInfo(raw) : null;
      const parsed = normalized ? legalInfoSchema.safeParse(normalized) : null;
      if (errors.length > 0 || (parsed && !parsed.success)) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [
            LEGAL_MESSAGES.invalid,
            ...errors,
            ...(parsed && !parsed.success ? formatPlanIssues(parsed.error) : []),
          ],
        });
      }
      legal = parsed?.success ? parsed.data : null;
    }
    await this.prisma.site.update({
      where: { id: siteId },
      data: { legal: legal ?? Prisma.DbNull },
    });
    return legal;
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
      // Unknown values (never written through the API) are dropped, then filled in below.
      ...(isSector(site.sector) ? { sector: site.sector } : {}),
      ...(isSector(site.theme) ? { theme: site.theme } : {}),
      // Checked by the schema below like the rest; null before step 38 (the sector's set then).
      ...(site.reassurance ? { reassurance: site.reassurance } : {}),
      // Null before step 38 or without questions (no FAQ page then).
      ...(site.faq ? { faq: site.faq } : {}),
      ...(site.legal ? { legal: site.legal } : {}),
      // Null before step 38's part N or without brands (no carousel then).
      ...(site.brands ? { brands: site.brands } : {}),
      ...(site.planMeta ? { meta: site.planMeta as unknown as PlanMeta } : {}),
      pages: site.pages.map((page) => ({
        slug: page.slug,
        title: page.title,
        sections: page.sections.map((section) => ({
          id: section.id,
          type: section.type,
          ...(section.variant ? { variant: section.variant } : {}),
          // Hero and services only; an unknown value (never written through the API) is dropped.
          ...(isSectionModelType(section.type) ? modelOf(section.type, section.model) : {}),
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
    return resolvePlanDesign(parsed.data, site);
  }
}

/** `{ model }` when `model` is one of `type`'s section models (step 51), else nothing. */
function modelOf(type: SectionModelType, model: string | null | undefined): { model?: string } {
  return isSectionModel(type, model) ? { model } : {};
}

function isSectionModelType(type: string): type is SectionModelType {
  return Object.hasOwn(SECTION_MODEL_VARIANTS, type);
}

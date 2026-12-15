import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  PUBLISH_MESSAGES,
  purgeDateOf,
  SUBDOMAIN_FALLBACK,
  missingImageAlts,
  isValidSubdomain,
  subdomainCandidate,
  subdomainSlug,
} from '@siteforge/shared';
import { Prisma, type Site } from '../generated/prisma/client';
import { billingSummaryOf } from '../billing/billing-row';
import { ExtraDesignsService } from '../billing/extra-designs.service';
import { BillingService } from '../billing/billing.service';
import { DesignsService } from '../designs/designs.service';
import { FilesService } from '../files/files.service';
import { PlanService } from '../plans/plan.service';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';
import { SitesService, toSiteResponse } from '../sites/sites.service';
import type { SiteResponse } from '../sites/sites.types';
import type { DashboardResponse } from './dashboard.types';
import {
  readSnapshot,
  snapshotFiles,
  snapshotsDiffer,
  takeSnapshot,
  type PublishedSnapshot,
} from './published-snapshot';

/** Attempts at writing a free subdomain when another site takes it at the same moment. */
const SUBDOMAIN_ATTEMPTS = 5;

/**
 * The slug a site's subdomain starts from (decision `subdomain-naming`): the label of the domain
 * chosen in the builder, else the business name, else `site`.
 */
export function subdomainBaseOf(site: Pick<Site, 'domainLabel' | 'name'>): string {
  return (
    subdomainSlug(site.domainLabel ?? '') || subdomainSlug(site.name ?? '') || SUBDOMAIN_FALLBACK
  );
}

/**
 * The first free candidate for `base` (`base`, `base-2`, `base-3`…), skipping `taken` and the
 * reserved words.
 */
export function firstFreeSubdomain(base: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const candidate = subdomainCandidate(base, n);
    if (!taken.has(candidate) && isValidSubdomain(candidate)) return candidate;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Publishing on a subdomain (step 13, T021–T022). Publish takes a snapshot of the draft
 * (decision `publish-model`); unpublish takes the site offline at once but keeps its subdomain.
 */
@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: SitesService,
    private readonly plans: PlanService,
    private readonly files: FilesService,
    private readonly urls: SitesUrlService,
    private readonly designs: DesignsService,
    private readonly billing: BillingService,
    private readonly extra: ExtraDesignsService,
  ) {}

  /**
   * Publishes the draft, or republishes a published site: a new snapshot of the plan, logo and
   * domain becomes what `<sub>.<base>` shows. The first publication gives the site its subdomain,
   * kept for good. 400 when the site has no plan yet, or an image or the logo has no text
   * alternative; 404 for another client's site.
   */
  async publish(clientId: string, siteId: string): Promise<SiteResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    const plan = await this.plans.loadPlan(site.id);
    if (!plan) throw new BadRequestException([PUBLISH_MESSAGES.planRequired]);
    // T025: every image of the published site has a text alternative.
    const altErrors = [
      ...(site.logoPath && !site.logoAlt?.trim() ? [PUBLISH_MESSAGES.logoAltRequired] : []),
      ...(missingImageAlts(plan).length > 0 ? [PUBLISH_MESSAGES.imageAltRequired] : []),
    ];
    if (altErrors.length > 0) throw new BadRequestException(altErrors);

    const previous = readSnapshot(site.publishedSnapshot);
    // The active custom design goes with it (step 37); its files are never copied nor removed.
    const snapshot = takeSnapshot(site, plan, await this.designs.activeDesign(site));
    const now = new Date();
    const data = {
      status: 'published',
      // The online period starts at the first publication; a republish keeps its start.
      publishedAt: site.status === 'published' && site.publishedAt ? site.publishedAt : now,
      lastPublishedAt: now,
      publishedSnapshot: snapshot as unknown as Prisma.InputJsonValue,
    } satisfies Prisma.SiteUpdateInput;

    const updated = site.subdomain
      ? await this.prisma.site.update({ where: { id: site.id }, data })
      : await this.updateWithNewSubdomain(site, data);
    // T091: the first publication starts the free trial; later ones leave it alone.
    await this.billing.startTrial(updated, now);

    // Files kept only for the previous snapshot (replaced in the draft since) can go now.
    await this.removeUnused(previous, this.filesOf(snapshot));
    return toSiteResponse(updated, this.urls);
  }

  /**
   * Takes the site offline (T022): status `draft`, no snapshot, so `<sub>.<base>` answers 404 at
   * once. The subdomain stays reserved to the site for its next publication. Idempotent.
   */
  async unpublish(clientId: string, siteId: string): Promise<SiteResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    const previous = readSnapshot(site.publishedSnapshot);
    const updated = await this.prisma.site.update({
      where: { id: site.id },
      data: {
        status: 'draft',
        publishedAt: null,
        lastPublishedAt: null,
        publishedSnapshot: Prisma.DbNull,
      },
    });
    // Files the snapshot kept but the draft no longer uses. When the draft's plan can't be read,
    // nothing is deleted rather than risk one of its images.
    if (previous) {
      try {
        const plan = await this.plans.loadPlan(site.id);
        const draft = this.filesOf(plan ? takeSnapshot(updated, plan) : null);
        if (updated.logoPath) draft.add(updated.logoPath);
        await this.removeUnused(previous, draft);
      } catch (error) {
        this.logger.error(`Unpublish of site ${site.id}: file cleanup skipped (${String(error)})`);
      }
    }
    return toSiteResponse(updated, this.urls);
  }

  /**
   * The client dashboard (step 22, T046): every site, most recently updated first, with whether a
   * published site's draft differs from what its public site shows, and the deleted sites still
   * restorable (T047).
   */
  async dashboard(clientId: string): Promise<DashboardResponse> {
    const [sites, deleted] = await Promise.all([
      this.prisma.site.findMany({
        where: { clientId, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        include: { subscription: true },
      }),
      this.sites.listDeleted(clientId),
    ]);
    // The extra AI designs to bill, on each card (step 47, decision `paid-design-display`).
    const extra = await this.extra.summaries(sites.map((site) => site.id));
    return {
      sites: await Promise.all(
        sites.map(async ({ subscription, ...site }) => ({
          ...toSiteResponse(site, this.urls),
          unpublishedChanges: await this.hasUnpublishedChanges(site),
          billing: billingSummaryOf(subscription, new Date(), extra.get(site.id)),
        })),
      ),
      deletedSites: deleted.map((site) => {
        const deletedAt = site.deletedAt as Date;
        return { ...toSiteResponse(site, this.urls), deletedAt, purgeAt: purgeDateOf(deletedAt) };
      }),
    };
  }

  /**
   * « Modifications non publiées »: the site is published and its draft (plan, header, logo,
   * domain, custom design) differs from the snapshot. Products, prices and stock are live, so they never count.
   * A draft plan that can't be read counts as changed.
   */
  private async hasUnpublishedChanges(site: Site): Promise<boolean> {
    if (site.status !== 'published') return false;
    try {
      const plan = await this.plans.loadPlan(site.id);
      return snapshotsDiffer(
        readSnapshot(site.publishedSnapshot),
        plan ? takeSnapshot(site, plan, await this.designs.activeDesign(site)) : null,
      );
    } catch (error) {
      this.logger.error(`Dashboard: draft of site ${site.id} unreadable (${String(error)})`);
      return true;
    }
  }

  /**
   * Writes `data` with the first free subdomain. Two sites publishing the same name at once both
   * pick it; the unique index refuses the second, which tries the next one.
   */
  private async updateWithNewSubdomain(site: Site, data: Prisma.SiteUpdateInput): Promise<Site> {
    const base = subdomainBaseOf(site);
    for (let attempt = 1; ; attempt += 1) {
      const taken = await this.prisma.site.findMany({
        where: { subdomain: { startsWith: base } },
        select: { subdomain: true },
      });
      const subdomain = firstFreeSubdomain(
        base,
        new Set(taken.map((row) => row.subdomain).filter((value) => value !== null)),
      );
      try {
        return await this.prisma.site.update({
          where: { id: site.id },
          data: { ...data, subdomain },
        });
      } catch (error) {
        if (!isUniqueViolation(error) || attempt >= SUBDOMAIN_ATTEMPTS) throw error;
        this.logger.warn(`Subdomain ${subdomain} taken meanwhile, retrying for site ${site.id}`);
      }
    }
  }

  /** Stored files a snapshot (or a draft taken as one) shows. */
  private filesOf(snapshot: PublishedSnapshot | null): Set<string> {
    return snapshotFiles(snapshot, (url) => this.files.pathFromUrl(url));
  }

  /** Deletes the files `previous` showed that aren't in `stillUsed`. */
  private async removeUnused(
    previous: PublishedSnapshot | null,
    stillUsed: ReadonlySet<string>,
  ): Promise<void> {
    const unused = [...this.filesOf(previous)].filter((path) => !stillUsed.has(path));
    await this.files.removeAll(unused);
  }
}

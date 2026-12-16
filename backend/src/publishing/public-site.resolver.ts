import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BILLING_RETURN_PARAM,
  BILLING_RETURN_PAY,
  PUBLISH_MESSAGES,
  resolvePlanDesign,
  SITE_SUSPENDED_CODE,
  visibleCatalogue,
  type PublicSite,
  type ShopCatalogue,
  type SiteDesignFiles,
  type SiteSuspendedBody,
} from '@siteforge/shared';
import { billingStateSelect, isBlocked } from '../billing/billing-row';
import { builderUrlOf, siteBillingUrl } from '../billing/builder-url';
import type { Site } from '../generated/prisma/client';
import { CatalogueService } from '../catalogue/catalogue.service';
import { DesignsService } from '../designs/designs.service';
import { FILES_URL_PREFIX } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';
import { readSnapshot, type PublishedSnapshot } from './published-snapshot';

export const PUBLIC_SITE_UNREADABLE_MESSAGE =
  'Ce site est momentanément indisponible. Veuillez réessayer plus tard.';

/** A published site found from a request's host, with its snapshot. */
export interface ResolvedSite {
  site: Site;
  snapshot: PublishedSnapshot;
}

/**
 * The site is published but blocked: its trial is over or its subscription ended unpaid (step 45,
 * T093). 503 with a neutral message; `ownerUrl` is the builder's payment step.
 */
export class SiteSuspendedException extends ServiceUnavailableException {
  constructor(readonly ownerUrl: string) {
    super({
      statusCode: 503,
      error: 'Service Unavailable',
      message: PUBLISH_MESSAGES.siteSuspended,
      code: SITE_SUSPENDED_CODE,
      ownerUrl,
    } satisfies SiteSuspendedBody);
  }
}

/**
 * Host → published site (step 13, T022–T023): `<sub>.<base>` → the site with that subdomain, only
 * while it is published. Drafts, unpublished sites, unknown subdomains and foreign hosts all get
 * the same 404 « Site introuvable. », so nothing tells them apart. A published site whose
 * subscription is unpaid throws `SiteSuspendedException` (503, T093) until it is paid: the state is
 * read at each request, so paying brings it back at once.
 */
@Injectable()
export class PublicSiteResolver {
  private readonly logger = new Logger(PublicSiteResolver.name);
  private readonly builderUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly urls: SitesUrlService,
    private readonly catalogue: CatalogueService,
    private readonly designs: DesignsService,
    config: ConfigService,
  ) {
    this.builderUrl = builderUrlOf(config);
  }

  /** The published site behind `host`, or null; `SiteSuspendedException` when it is blocked. */
  async find(host: string | undefined): Promise<ResolvedSite | null> {
    const subdomain = this.urls.subdomainOf(host);
    if (!subdomain) return null;
    const found = await this.prisma.site.findUnique({
      where: { subdomain },
      include: { subscription: { select: billingStateSelect } },
    });
    if (!found) return null;
    const { subscription, ...site } = found;
    // A deleted site is also unpublished (step 22); `deletedAt` is checked too, to be safe.
    if (site.deletedAt || site.status !== 'published' || !site.publishedSnapshot) {
      return null;
    }
    if (isBlocked(subscription)) {
      throw new SiteSuspendedException(
        siteBillingUrl(this.builderUrl, site.id, { [BILLING_RETURN_PARAM]: BILLING_RETURN_PAY }),
      );
    }
    const snapshot = readSnapshot(site.publishedSnapshot);
    if (!snapshot) {
      // Never written that way by the API: a manual edit or a bug. Logged, not shown.
      this.logger.error(`Published snapshot of site ${site.id} is unreadable`);
      throw new InternalServerErrorException(PUBLIC_SITE_UNREADABLE_MESSAGE);
    }
    return { site, snapshot };
  }

  /** Like `find()`, but 404 when there is no published site. */
  async resolve(host: string | undefined): Promise<ResolvedSite> {
    const resolved = await this.find(host);
    if (!resolved) throw new NotFoundException(PUBLISH_MESSAGES.siteNotFound);
    return resolved;
  }

  /** What a Pack 2 site's storefront shows now (`visibleCatalogue()`): live prices and stock. */
  async catalogueOf(site: Site): Promise<ShopCatalogue> {
    return visibleCatalogue(await this.catalogue.getCatalogue(site.id));
  }

  /**
   * The files of the custom design the snapshot was published with (step 37); null for the
   * standard template, or when they can't be read (logged): the site then shows the standard one.
   */
  async designOf({ snapshot }: ResolvedSite): Promise<SiteDesignFiles | null> {
    return snapshot.design ? this.designs.filesOf(snapshot.design) : null;
  }

  /**
   * `GET /api/public/site`: the snapshot (plan, logo, domain, design files) and, for a Pack 2 shop,
   * the live public catalogue (`visibleCatalogue()`).
   */
  async publicSite(host: string | undefined): Promise<PublicSite> {
    const resolved = await this.resolve(host);
    const { site } = resolved;
    const [catalogue, design] = await Promise.all([
      site.pack === 'ecommerce' ? this.catalogueOf(site) : null,
      this.designOf(resolved),
    ]);
    return { ...publishedContent(resolved), catalogue, design };
  }
}

/**
 * What a published site shows, from its snapshot (shared by `GET /api/public/site` and the page
 * the server renders, step 38). Snapshots taken before step 35 have no sector, theme nor
 * variants: filled in here, the sector from the site's activity.
 */
export function publishedContent({
  site,
  snapshot,
}: ResolvedSite): Omit<PublicSite, 'catalogue' | 'design'> {
  return {
    id: site.id,
    pack: site.pack,
    // `find()` looked the site up by its subdomain.
    subdomain: site.subdomain as string,
    domain: snapshot.domain,
    plan: resolvePlanDesign(snapshot.plan, site),
    logo: snapshot.logoPath
      ? {
          url: `${FILES_URL_PREFIX}${snapshot.logoPath}`,
          alt: snapshot.logoAlt || `Logo de ${snapshot.plan.businessName}`,
        }
      : null,
    publishedAt: (site.lastPublishedAt ?? site.publishedAt ?? new Date()).toISOString(),
    socials: snapshot.socials ?? null,
  };
}

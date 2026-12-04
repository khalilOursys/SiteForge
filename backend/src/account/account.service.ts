import { Injectable, Logger } from '@nestjs/common';
import type { ShopCatalogue, ShopOrder, SitePlanV2 } from '@siteforge/shared';
import { CatalogueService } from '../catalogue/catalogue.service';
import { OrdersService } from '../catalogue/orders.service';
import { PlanService } from '../plans/plan.service';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';
import { toSiteResponse } from '../sites/sites.service';
import type { SiteResponse } from '../sites/sites.types';

export const EXPORT_FORMAT = 'SiteForge — export RGPD (v1)';
export const EXPORT_NOTE =
  'Cet export contient les données de votre compte et de vos sites. Les mots de passe (hachés), les jetons de session et les secrets techniques en sont exclus. Les fichiers (logo, images) sont référencés par leur adresse.';

export interface ExportedContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface ExportedSite extends SiteResponse {
  tagline: string | null;
  plan: SitePlanV2 | null;
  catalogue: ShopCatalogue;
  orders: ShopOrder[];
  contactMessages: ExportedContactMessage[];
}

/** The whole `GET /api/me/export` document. */
export interface AccountExport {
  format: string;
  exportedAt: string;
  note: string;
  account: {
    id: string;
    name: string;
    email: string;
    termsAcceptedAt: Date | null;
    termsVersion: string | null;
    createdAt: Date;
    updatedAt: Date;
  };
  sites: ExportedSite[];
}

/**
 * GDPR export (step 12): everything the API stores for a client, minus the password hash and the
 * sessions. The browser keeps nothing else of the owner's since step 12 (a shop visitor's cart
 * belongs to the visitor, decision `cart-storage`).
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly catalogue: CatalogueService,
    private readonly orders: OrdersService,
    private readonly urls: SitesUrlService,
  ) {}

  async export(clientId: string): Promise<AccountExport> {
    const client = await this.prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      // Never passwordHash, never sessions.
      select: {
        id: true,
        name: true,
        email: true,
        termsAcceptedAt: true,
        termsVersion: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    // Deleted sites waiting for the purge are left out, like everywhere else (step 22).
    const sites = await this.prisma.site.findMany({
      where: { clientId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });

    const exported: ExportedSite[] = [];
    for (const site of sites) {
      const [plan, catalogue, orders, messages] = await Promise.all([
        this.plans.loadPlan(site.id).catch((error: unknown) => {
          // A corrupted plan shouldn't block the export of everything else.
          this.logger.error(`Export: plan of site ${site.id} unreadable (${String(error)})`);
          return null;
        }),
        this.catalogue.getCatalogue(site.id),
        this.orders.list(site.id),
        this.prisma.contactMessage.findMany({
          where: { siteId: site.id },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            email: true,
            message: true,
            readAt: true,
            createdAt: true,
          },
        }),
      ]);
      exported.push({
        ...toSiteResponse(site, this.urls),
        tagline: site.tagline,
        plan,
        catalogue,
        orders,
        contactMessages: messages,
      });
    }

    return {
      format: EXPORT_FORMAT,
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      account: client,
      sites: exported,
    };
  }
}

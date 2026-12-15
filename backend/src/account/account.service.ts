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
  'Cet export contient les données de votre compte, de vos abonnements, de vos sites et des comptes clients de vos boutiques. Les mots de passe (hachés), les jetons de session et les secrets techniques en sont exclus. Les fichiers (logo, images) sont référencés par leur adresse.';

export interface ExportedContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}

/** A shop customer account (step 38, T080): never the password hash or the sessions. */
export interface ExportedShopCustomer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  mustChangePassword: boolean;
  privacyAcceptedAt: Date;
  privacyVersion: string;
  /** The orders this customer placed while logged in (references). */
  orderReferences: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** A custom design of the site (step 37, T071): its record, not its files. */
export interface ExportedSiteDesign {
  id: string;
  number: number | null;
  status: string;
  source: string;
  model: string;
  /** The client's wish sent to the AI. */
  brief: string | null;
  billing: string;
  createdAt: Date;
  readyAt: Date | null;
}

export interface ExportedSite extends SiteResponse {
  tagline: string | null;
  plan: SitePlanV2 | null;
  catalogue: ShopCatalogue;
  orders: ShopOrder[];
  contactMessages: ExportedContactMessage[];
  /** The customer accounts of a Pack 2 shop (empty for a showcase site). */
  customers: ExportedShopCustomer[];
  /** The custom design in use (null: the sector's standard template) and every design made. */
  activeDesignId: string | null;
  customDesignCount: number;
  designs: ExportedSiteDesign[];
}

/**
 * One trial or subscription to SiteForge (step 45). Never card data: only Stripe holds it, and the
 * client reads their invoices in Stripe's portal.
 */
export interface ExportedSubscription {
  /** Null once the site is purged: the trial stays recorded (one per business name). */
  siteId: string | null;
  /** The business name the trial was given for, in lower case without accents. */
  trialKey: string;
  trialStartedAt: Date;
  trialEndsAt: Date;
  /** Stripe's status, null before any payment. */
  status: string | null;
  interval: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  stripeSubscriptionId: string | null;
  createdAt: Date;
  updatedAt: Date;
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
    /** The client's reference at Stripe, null before their first « Payer ». */
    stripeCustomerId: string | null;
    createdAt: Date;
    updatedAt: Date;
  };
  /** Every trial and subscription, those of deleted and purged sites included. */
  subscriptions: ExportedSubscription[];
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
        stripeCustomerId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    const subscriptions = await this.prisma.subscription.findMany({
      where: { clientId },
      orderBy: { createdAt: 'asc' },
      select: {
        siteId: true,
        trialKey: true,
        trialStartedAt: true,
        trialEndsAt: true,
        status: true,
        interval: true,
        currentPeriodEnd: true,
        cancelAtPeriodEnd: true,
        stripeSubscriptionId: true,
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
      const [plan, catalogue, orders, messages, customers, designs] = await Promise.all([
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
        this.exportCustomers(site.id),
        this.prisma.siteDesign.findMany({
          where: { siteId: site.id },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            number: true,
            status: true,
            source: true,
            model: true,
            brief: true,
            billing: true,
            createdAt: true,
            readyAt: true,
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
        customers,
        activeDesignId: site.activeDesignId,
        customDesignCount: site.customDesignCount,
        designs,
      });
    }

    return {
      format: EXPORT_FORMAT,
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      account: client,
      subscriptions,
      sites: exported,
    };
  }

  /** A site's shop customers, oldest first, field by field (never the hash or the sessions). */
  private async exportCustomers(siteId: string): Promise<ExportedShopCustomer[]> {
    const customers = await this.prisma.shopCustomer.findMany({
      where: { siteId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        address: true,
        postalCode: true,
        city: true,
        mustChangePassword: true,
        privacyAcceptedAt: true,
        privacyVersion: true,
        createdAt: true,
        updatedAt: true,
        orders: { select: { reference: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    return customers.map(({ orders, ...customer }) => ({
      ...customer,
      orderReferences: orders.map((order) => order.reference),
    }));
  }
}

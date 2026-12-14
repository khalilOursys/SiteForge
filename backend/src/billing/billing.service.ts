import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BILLING_MESSAGES,
  BILLING_RETURN_CANCEL,
  BILLING_RETURN_PARAM,
  BILLING_RETURN_SUCCESS,
  billingHasPortal,
  billingNeedsCheckout,
  isBillingInterval,
  siteBillingState,
  trialEndOf,
  trialKeyOf,
  type BillingInterval,
  type BillingPrice,
  type BillingRedirectResponse,
  type SiteBillingResponse,
  type SiteBillingRow,
  type SiteBillingSummary,
} from '@siteforge/shared';
import { Prisma, type Site, type Subscription } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SitesService } from '../sites/sites.service';
import {
  BillingNotConfiguredError,
  StripeGateway,
  type ProviderEvent,
  type ProviderSubscription,
} from './stripe.gateway';

/** Where the builder lives, for the payment page's return links. Default: the dev Vite server. */
export const DEFAULT_BUILDER_URL = 'http://localhost:3000';

/** Stripe statuses where a subscription still runs (a newer ended one never replaces it). */
const LIVE_STATUSES = new Set(['active', 'trialing', 'past_due']);

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** The row `siteBillingState()` reads. */
export function billingRowOf(sub: Subscription | null): SiteBillingRow | null {
  if (!sub) return null;
  return {
    trialEndsAt: sub.trialEndsAt,
    providerStatus: sub.status,
    currentPeriodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
  };
}

/** The dashboard card's billing summary (T091). */
export function billingSummaryOf(sub: Subscription | null, now = new Date()): SiteBillingSummary {
  return {
    state: siteBillingState(billingRowOf(sub), now),
    trialEndsAt: sub?.trialEndsAt.toISOString() ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
  };
}

/**
 * SiteForge's subscription billing (step 45, T091–T092, spec docs/spec/abonnement.md): the free
 * trial started by the first publication, « Payer » (Stripe Checkout), « Gérer mon abonnement »
 * (Stripe portal) and the webhooks that keep the `abonnement` row in step with Stripe.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly builderUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: SitesService,
    private readonly stripe: StripeGateway,
    config: ConfigService,
  ) {
    this.builderUrl = (config.get<string>('BUILDER_URL')?.trim() || DEFAULT_BUILDER_URL).replace(
      /\/+$/,
      '',
    );
  }

  /**
   * T091: the first publication starts the trial. Later publications, unpublishing and edits
   * never touch it. A site recreated under a business name the client already had a trial for
   * (decision `billing-scope`) takes that trial's dates, often already over.
   */
  async startTrial(site: Pick<Site, 'id' | 'clientId' | 'name'>, now = new Date()): Promise<void> {
    const existing = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    if (existing) return;
    const trialKey = trialKeyOf(site.name);
    const earlier = await this.prisma.subscription.findFirst({
      where: { clientId: site.clientId, trialKey },
      orderBy: { trialStartedAt: 'asc' },
    });
    try {
      await this.prisma.subscription.create({
        data: {
          siteId: site.id,
          clientId: site.clientId,
          trialKey,
          trialStartedAt: earlier?.trialStartedAt ?? now,
          trialEndsAt: earlier?.trialEndsAt ?? trialEndOf(now),
        },
      });
    } catch (error) {
      // Two publications at once: the other one created it.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  /** `GET /api/sites/:id/billing`. */
  async get(clientId: string, siteId: string, now = new Date()): Promise<SiteBillingResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    const sub = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    const interval = sub?.interval;
    return {
      ...billingSummaryOf(sub, now),
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
      interval: isBillingInterval(interval) ? interval : null,
      prices: await this.pricesOf(site),
      configured: this.stripe.isConfigured(),
    };
  }

  /** The two prices of the site's pack, read from Stripe; none when Stripe can't give them. */
  private async pricesOf(site: Site): Promise<BillingPrice[]> {
    if (!this.stripe.isConfigured()) return [];
    try {
      const prices = await Promise.all(
        (['month', 'year'] as const).map((interval) => this.stripe.price(site.pack, interval)),
      );
      return prices.map(({ interval, amountCents, currency }) => ({
        interval,
        amountCents,
        currency,
      }));
    } catch (error) {
      this.logger.error(`Prices of pack ${site.pack} unavailable: ${String(error)}`);
      return [];
    }
  }

  /**
   * `POST /api/sites/:id/billing/checkout` (T092): a Stripe Checkout page for the site's pack and
   * the chosen period. 400 before the first publication or without a period; 409 while a
   * subscription runs (the portal manages it); 503 when Stripe isn't configured or doesn't answer.
   */
  async checkout(
    clientId: string,
    siteId: string,
    interval: unknown,
  ): Promise<BillingRedirectResponse> {
    if (!isBillingInterval(interval))
      throw new BadRequestException([BILLING_MESSAGES.intervalRequired]);
    const site = await this.sites.findOwned(clientId, siteId);
    const sub = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    if (!sub) throw new BadRequestException([BILLING_MESSAGES.notPublished]);
    if (!billingNeedsCheckout(siteBillingState(billingRowOf(sub)))) {
      throw new ConflictException(BILLING_MESSAGES.alreadyActive);
    }
    return this.callStripe(async () => {
      const price = await this.stripe.price(site.pack, interval);
      const customerId = await this.customerOf(clientId);
      const url = await this.stripe.createCheckout({
        customerId,
        priceId: price.id,
        siteId: site.id,
        clientId,
        successUrl: this.returnUrl(site.id, BILLING_RETURN_SUCCESS),
        cancelUrl: this.returnUrl(site.id, BILLING_RETURN_CANCEL),
      });
      return { url };
    });
  }

  /**
   * `POST /api/sites/:id/billing/portal` (T092): the Stripe customer portal (card, cancellation,
   * invoices). 409 when the site has no subscription to manage.
   */
  async portal(clientId: string, siteId: string): Promise<BillingRedirectResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    const [sub, client] = await Promise.all([
      this.prisma.subscription.findUnique({ where: { siteId: site.id } }),
      this.prisma.client.findUniqueOrThrow({ where: { id: clientId } }),
    ]);
    const state = siteBillingState(billingRowOf(sub));
    if (!client.stripeCustomerId || !sub?.stripeSubscriptionId || !billingHasPortal(state)) {
      throw new ConflictException(BILLING_MESSAGES.noCustomer);
    }
    const customerId = client.stripeCustomerId;
    return this.callStripe(async () => ({
      url: await this.stripe.createPortal(customerId, this.returnUrl(site.id)),
    }));
  }

  /** Step 8 of the site, where the payment and the portal come back to. */
  private returnUrl(siteId: string, result?: string): string {
    const url = new URL(`${this.builderUrl}/`);
    url.searchParams.set('site', siteId);
    if (result) url.searchParams.set(BILLING_RETURN_PARAM, result);
    return url.toString();
  }

  /** The client's Stripe customer, created at their first « Payer » (one per account). */
  private async customerOf(clientId: string): Promise<string> {
    const client = await this.prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    if (client.stripeCustomerId) return client.stripeCustomerId;
    const id = await this.stripe.createCustomer({
      email: client.email,
      name: client.name,
      clientId: client.id,
    });
    await this.prisma.client.update({ where: { id: client.id }, data: { stripeCustomerId: id } });
    return id;
  }

  /** Stripe errors → 503 with a French message (logged without any key). */
  private async callStripe<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof BillingNotConfiguredError) {
        this.logger.warn(`Billing not configured: ${error.message}`);
        throw new ServiceUnavailableException(BILLING_MESSAGES.notConfigured);
      }
      this.logger.error(
        `Stripe call failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(BILLING_MESSAGES.providerError);
    }
  }

  /**
   * `POST /api/webhooks/billing` (T092), after the signature check: each event is handled once
   * (`evenement_facturation`); the subscription is re-read from Stripe, since events may come out
   * of order. Returns false for a replayed event. When handling fails, the event row is removed
   * so that Stripe's retry runs it again.
   */
  async handleEvent(event: ProviderEvent): Promise<boolean> {
    try {
      await this.prisma.billingEvent.create({ data: { id: event.id, type: event.type } });
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
    try {
      if (event.subscriptionId) await this.sync(event.subscriptionId, event.siteId);
      return true;
    } catch (error) {
      await this.prisma.billingEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      throw error;
    }
  }

  /** Copies a Stripe subscription onto its site's `abonnement` row. */
  private async sync(subscriptionId: string, siteIdHint: string | null): Promise<void> {
    const remote = await this.stripe.retrieveSubscription(subscriptionId);
    const siteId = remote.siteId ?? siteIdHint;
    const row =
      (await this.prisma.subscription.findUnique({ where: { stripeSubscriptionId: remote.id } })) ??
      (siteId ? await this.prisma.subscription.findUnique({ where: { siteId } }) : null);
    if (!row) {
      this.logger.warn(`Stripe subscription ${remote.id}: no site found (site ${siteId ?? '?'})`);
      return;
    }
    // A site paid again after its subscription ended gets a new one; an ended subscription never
    // replaces a running one.
    if (
      row.stripeSubscriptionId &&
      row.stripeSubscriptionId !== remote.id &&
      row.status &&
      LIVE_STATUSES.has(row.status) &&
      !LIVE_STATUSES.has(remote.status)
    ) {
      this.logger.warn(
        `Stripe subscription ${remote.id} ignored: site keeps ${row.stripeSubscriptionId}`,
      );
      return;
    }
    await this.prisma.subscription.update({
      where: { id: row.id },
      data: this.columnsOf(remote),
    });
    this.logger.log(
      `Site ${row.siteId ?? '(purged)'}: subscription ${remote.id} is ${remote.status}`,
    );
  }

  private columnsOf(remote: ProviderSubscription): Prisma.SubscriptionUpdateInput {
    return {
      stripeSubscriptionId: remote.id,
      stripePriceId: remote.priceId,
      interval: remote.interval satisfies BillingInterval | null,
      status: remote.status,
      currentPeriodEnd: remote.currentPeriodEnd,
      cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
    };
  }
}

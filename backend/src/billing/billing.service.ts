import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BILLING_MESSAGES,
  BILLING_RETURN_CANCEL,
  BILLING_RETURN_PARAM,
  BILLING_RETURN_REDIRECT,
  BILLING_RETURN_SUCCESS,
  billingHasPortal,
  billingNeedsCheckout,
  isBillingCheckoutUi,
  isBillingInterval,
  siteBillingState,
  canExtendTrial,
  extendedTrialEnd,
  trialEndOf,
  trialKeyOf,
  type BillingCheckoutResponse,
  type BillingCheckoutStatusResponse,
  type BillingPrice,
  type BillingRedirectResponse,
  type SiteBillingResponse,
} from '@siteforge/shared';
import { Prisma, type Site } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SitesService } from '../sites/sites.service';
import { LIVE_STATUSES, subscriptionColumns } from './billing-deletion.service';
import { billingRowOf, billingSummaryOf, intervalOf } from './billing-row';
import { builderUrlOf, siteBillingUrl } from './builder-url';
import { ExtraDesignsService } from './extra-designs.service';
import { BillingNotConfiguredError, StripeGateway, type ProviderEvent } from './stripe.gateway';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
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
    private readonly extra: ExtraDesignsService,
    config: ConfigService,
  ) {
    this.builderUrl = builderUrlOf(config);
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
      // The latest end: an admin may have extended one of them.
      orderBy: { trialEndsAt: 'desc' },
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

  /**
   * The admin panel's « Prolonger l'essai » (decision `billing-admin-extend`): the trial ends
   * `days` from now, or from its current end if that is later, so a blocked site is back at once.
   * Null when there is no trial to extend (never published, or a subscription runs).
   */
  async extendTrial(siteId: string, days: number, now = new Date()): Promise<Date | null> {
    const sub = await this.prisma.subscription.findUnique({ where: { siteId } });
    if (!sub || !canExtendTrial(siteBillingState(billingRowOf(sub), now))) return null;
    const trialEndsAt = extendedTrialEnd(sub.trialEndsAt, days, now);
    await this.prisma.subscription.update({ where: { id: sub.id }, data: { trialEndsAt } });
    return trialEndsAt;
  }

  /**
   * `GET /api/sites/:id/billing`. Also retries putting the site's pending extra designs on its
   * running subscription's next invoice (step 47, spec § 7).
   */
  async get(clientId: string, siteId: string, now = new Date()): Promise<SiteBillingResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    await this.extra.pushPending(site.id, now);
    const sub = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    const extraDesigns = await this.extra.summaryOf(site.id);
    return {
      ...billingSummaryOf(sub, now, extraDesigns),
      extraDesigns,
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
      interval: intervalOf(sub?.interval),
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
   * `POST /api/sites/:id/billing/checkout` `{ interval, ui? }` (T092, T100): a Stripe Checkout
   * session for the site's pack and the chosen period. `ui: 'elements'` (default, step 50) answers
   * what SiteForge's payment form needs (client secret, publishable key, Stripe's lines and
   * total); `ui: 'hosted'` answers Stripe's page (the fallback). The site's earlier session is
   * expired first if still open, so closing and reopening the form, or switching the period, never
   * leaves two payable sessions. 400 before the first publication, without a period or with an
   * unknown `ui`; 409 while a subscription runs (the portal manages it) or when the earlier session
   * was paid and its webhook hasn't come yet; 503 when Stripe isn't configured or doesn't answer.
   */
  async checkout(
    clientId: string,
    siteId: string,
    body: unknown,
  ): Promise<BillingCheckoutResponse> {
    const { interval, ui = 'elements' } = (body ?? {}) as { interval?: unknown; ui?: unknown };
    if (!isBillingInterval(interval))
      throw new BadRequestException([BILLING_MESSAGES.intervalRequired]);
    if (!isBillingCheckoutUi(ui)) throw new BadRequestException([BILLING_MESSAGES.invalidUi]);
    const site = await this.sites.findOwned(clientId, siteId);
    const sub = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    if (!sub) throw new BadRequestException([BILLING_MESSAGES.notPublished]);
    if (!billingNeedsCheckout(siteBillingState(billingRowOf(sub)))) {
      throw new ConflictException(BILLING_MESSAGES.alreadyActive);
    }
    return this.callStripe(async () => {
      // Read before anything is created at Stripe: a missing key creates no session.
      const publishableKey = ui === 'elements' ? this.stripe.publishableKey() : null;
      await this.closeEarlierCheckout(sub);
      const price = await this.stripe.price(site.pack, interval);
      const customerId = await this.customerOf(clientId);
      // The extra AI designs « à facturer » go on this first payment, one total (step 47, § 7).
      const extra = await this.extra.forCheckout(site.id);
      const base = {
        customerId,
        priceId: price.id,
        siteId: site.id,
        clientId,
        extraDesigns: extra.priceId
          ? { priceId: extra.priceId, quantity: extra.designIds.length }
          : null,
      };
      const session =
        ui === 'elements'
          ? await this.stripe.createCheckout({
              ...base,
              ui,
              returnUrl: this.returnUrl(site.id, BILLING_RETURN_REDIRECT),
            })
          : await this.stripe.createCheckout({
              ...base,
              ui,
              successUrl: this.returnUrl(site.id, BILLING_RETURN_SUCCESS),
              cancelUrl: this.returnUrl(site.id, BILLING_RETURN_CANCEL),
            });
      await this.extra.attachCheckout(extra.designIds, session.id);
      await this.prisma.subscription.update({
        where: { id: sub.id },
        data: { stripeCheckoutSessionId: session.id },
      });
      if (session.ui === 'hosted') return { ui: 'hosted', url: session.url };
      return {
        ui: 'elements',
        clientSecret: session.clientSecret,
        publishableKey: publishableKey as string,
        interval,
        lines: session.lines.map((line) => ({
          kind: line.priceId === price.id ? 'subscription' : 'extra-designs',
          description: line.description,
          quantity: line.quantity,
          amountCents: line.amountCents,
        })),
        totalCents: session.totalCents,
        currency: session.currency,
      };
    });
  }

  /**
   * The site's last « Payer » session, before a new one (step 50): still open, it is expired (its
   * designs are freed for the new one by `forCheckout()`); paid but its subscription not recorded
   * yet (the webhook is on its way), 409, never a second payment.
   */
  private async closeEarlierCheckout(sub: {
    stripeCheckoutSessionId: string | null;
    stripeSubscriptionId: string | null;
  }): Promise<void> {
    const id = sub.stripeCheckoutSessionId;
    if (!id) return;
    const earlier = await this.stripe.checkoutSession(id);
    if (earlier.status === 'open') await this.stripe.expireCheckout(id);
    else if (
      earlier.status === 'complete' &&
      earlier.subscriptionId &&
      earlier.subscriptionId !== sub.stripeSubscriptionId
    ) {
      throw new ConflictException(BILLING_MESSAGES.checkoutCompleted);
    }
  }

  /**
   * `GET /api/sites/:id/billing/checkout` (step 50): the status of the site's last « Payer »
   * session, read from Stripe, for Step 8 back from a bank's 3-D Secure page. The subscription
   * itself still becomes active only with the signed webhook.
   */
  async checkoutState(clientId: string, siteId: string): Promise<BillingCheckoutStatusResponse> {
    const site = await this.sites.findOwned(clientId, siteId);
    const sub = await this.prisma.subscription.findUnique({ where: { siteId: site.id } });
    const id = sub?.stripeCheckoutSessionId;
    if (!id) return { status: 'none' };
    return this.callStripe(async () => ({
      status: (await this.stripe.checkoutSession(id)).status,
    }));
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
    return siteBillingUrl(
      this.builderUrl,
      siteId,
      result ? { [BILLING_RETURN_PARAM]: result } : {},
    );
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

  /** Stripe errors → 503 with a French message (logged without any key or client secret). */
  private async callStripe<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      // Our own answers (the 409 of an earlier paid session) go through as they are.
      if (error instanceof HttpException) throw error;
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
      await this.settleExtraDesigns(event);
      return true;
    } catch (error) {
      await this.prisma.billingEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      throw error;
    }
  }

  /**
   * The extra AI designs an event pays (step 47, spec § 7): a completed Checkout pays exactly the
   * designs it carried; a paid invoice pays the designs whose line is on it (read from Stripe), and
   * a subscription that just became active takes the designs made since its Checkout opened.
   */
  private async settleExtraDesigns(event: ProviderEvent): Promise<void> {
    const paidCheckout =
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded';
    if (paidCheckout && event.checkoutSessionId) {
      await this.extra.onCheckoutCompleted(event.checkoutSessionId);
    }
    if (!paidCheckout && event.type !== 'invoice.paid') return;
    const siteId =
      (event.subscriptionId
        ? (
            await this.prisma.subscription.findUnique({
              where: { stripeSubscriptionId: event.subscriptionId },
              select: { siteId: true },
            })
          )?.siteId
        : null) ?? event.siteId;
    if (!siteId) return;
    if (event.type === 'invoice.paid') await this.extra.onInvoicePaid(siteId);
    else await this.extra.pushPending(siteId);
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
      LIVE_STATUSES.includes(row.status) &&
      !LIVE_STATUSES.includes(remote.status)
    ) {
      this.logger.warn(
        `Stripe subscription ${remote.id} ignored: site keeps ${row.stripeSubscriptionId}`,
      );
      return;
    }
    await this.prisma.subscription.update({
      where: { id: row.id },
      data: subscriptionColumns(remote),
    });
    this.logger.log(
      `Site ${row.siteId ?? '(purged)'}: subscription ${remote.id} is ${remote.status}`,
    );
  }
}

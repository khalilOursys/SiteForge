import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BillingInterval, BillingPrice } from '@siteforge/shared';
import Stripe from 'stripe';
import type { PackType } from '../generated/prisma/client';

/** The env variable holding each pack's price for each period (spec § 1). */
export const PRICE_ENV: Record<PackType, Record<BillingInterval, string>> = {
  showcase: { month: 'STRIPE_PRICE_SHOWCASE_MONTHLY', year: 'STRIPE_PRICE_SHOWCASE_YEARLY' },
  ecommerce: { month: 'STRIPE_PRICE_SHOP_MONTHLY', year: 'STRIPE_PRICE_SHOP_YEARLY' },
};

/** Prices are read from Stripe at most this often (a changed amount shows within 10 minutes). */
const PRICE_CACHE_MS = 10 * 60 * 1000;

/** A Stripe price ready to sell: its id and what the builder shows. */
export interface ResolvedPrice extends BillingPrice {
  id: string;
}

/** What the billing service keeps of a Stripe subscription. */
export interface ProviderSubscription {
  id: string;
  customerId: string;
  status: string;
  priceId: string | null;
  interval: BillingInterval | null;
  currentPeriodEnd: Date | null;
  /** Ends at `currentPeriodEnd` (`cancel_at_period_end`, or a `cancel_at` set by the portal). */
  cancelAtPeriodEnd: boolean;
  /** `metadata.siteId`, set by our Checkout session. */
  siteId: string | null;
}

/** The parts of a Stripe webhook event the service reads. */
export interface ProviderEvent {
  id: string;
  type: string;
  /** The subscription the event is about, when there is one. */
  subscriptionId: string | null;
  /** `metadata.siteId` / `client_reference_id` of a Checkout session or subscription. */
  siteId: string | null;
}

export class BillingNotConfiguredError extends Error {}
export class InvalidSignatureError extends Error {}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

function intervalOf(value: string | null | undefined): BillingInterval | null {
  return value === 'month' || value === 'year' ? value : null;
}

/** Stripe subscription → what we store (API ≥ 2025-03-31: the period end is on the items). */
export function toProviderSubscription(sub: Stripe.Subscription): ProviderSubscription {
  const item = sub.items.data[0];
  const periodEnd = item?.current_period_end ? item.current_period_end * 1000 : null;
  const cancelAt = sub.cancel_at ? sub.cancel_at * 1000 : null;
  const end =
    cancelAt !== null && (periodEnd === null || cancelAt < periodEnd) ? cancelAt : periodEnd;
  return {
    id: sub.id,
    customerId: idOf(sub.customer) ?? '',
    status: sub.status,
    priceId: item?.price?.id ?? null,
    interval: intervalOf(item?.price?.recurring?.interval),
    currentPeriodEnd: end === null ? null : new Date(end),
    cancelAtPeriodEnd: sub.cancel_at_period_end || cancelAt !== null,
    siteId: sub.metadata?.siteId || null,
  };
}

/** The subscription and site a webhook event is about (spec § 6: the events used). */
export function toProviderEvent(event: Stripe.Event): ProviderEvent {
  const base = { id: event.id, type: event.type };
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      return {
        ...base,
        subscriptionId: session.mode === 'subscription' ? idOf(session.subscription) : null,
        siteId: session.metadata?.siteId || session.client_reference_id || null,
      };
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return {
        ...base,
        subscriptionId: event.data.object.id,
        siteId: event.data.object.metadata?.siteId || null,
      };
    case 'invoice.paid':
    case 'invoice.payment_failed':
    case 'invoice.payment_succeeded': {
      const details = event.data.object.parent?.subscription_details;
      return {
        ...base,
        subscriptionId: idOf(details?.subscription),
        siteId: details?.metadata?.siteId || null,
      };
    }
    default:
      return { ...base, subscriptionId: null, siteId: null };
  }
}

/**
 * Stripe Billing (step 45, decision `billing-provider`): the only class that calls Stripe, so the
 * e2e tests replace it. Keys from `backend/.env` only (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
 * the four `STRIPE_PRICE_*`). Without a secret key billing is « not configured »: the trial still
 * runs and blocks, but « Payer » answers 503.
 */
@Injectable()
export class StripeGateway {
  private readonly logger = new Logger(StripeGateway.name);
  private readonly stripe: Stripe | null;
  private readonly webhookSecret: string | null;
  private readonly priceCache = new Map<string, { at: number; price: ResolvedPrice }>();

  constructor(private readonly config: ConfigService) {
    const key = config.get<string>('STRIPE_SECRET_KEY')?.trim();
    this.stripe = key ? new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000 }) : null;
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET')?.trim() || null;
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  private client(): Stripe {
    if (!this.stripe) throw new BillingNotConfiguredError('STRIPE_SECRET_KEY is not set');
    return this.stripe;
  }

  /**
   * The price of `pack` for `interval`. The env value is a price id (`price_…`), or a product id
   * (`prod_…`): then its default price, or its active recurring price of that period.
   */
  async price(pack: PackType, interval: BillingInterval): Promise<ResolvedPrice> {
    const name = PRICE_ENV[pack][interval];
    const ref = this.config.get<string>(name)?.trim();
    if (!ref) throw new BillingNotConfiguredError(`${name} is not set`);
    const cached = this.priceCache.get(ref);
    if (cached && Date.now() - cached.at < PRICE_CACHE_MS) return cached.price;

    const stripe = this.client();
    let price: Stripe.Price | null;
    if (ref.startsWith('prod_')) {
      const product = await stripe.products.retrieve(ref, { expand: ['default_price'] });
      const fallback = typeof product.default_price === 'object' ? product.default_price : null;
      if (fallback?.active && fallback.recurring?.interval === interval) price = fallback;
      else {
        const list = await stripe.prices.list({
          product: ref,
          active: true,
          type: 'recurring',
          limit: 20,
        });
        price = list.data.find((p) => p.recurring?.interval === interval) ?? null;
      }
    } else {
      price = await stripe.prices.retrieve(ref);
    }
    if (!price || price.recurring?.interval !== interval || price.unit_amount === null) {
      throw new BillingNotConfiguredError(`${name} is not an active ${interval}ly recurring price`);
    }
    const resolved: ResolvedPrice = {
      id: price.id,
      interval,
      amountCents: price.unit_amount,
      currency: price.currency,
    };
    this.priceCache.set(ref, { at: Date.now(), price: resolved });
    return resolved;
  }

  async createCustomer(input: { email: string; name: string; clientId: string }): Promise<string> {
    const customer = await this.client().customers.create(
      {
        email: input.email,
        name: input.name,
        preferred_locales: ['fr'],
        metadata: { clientId: input.clientId },
      },
      // One customer per client, even when two « Payer » clicks race.
      { idempotencyKey: `customer-${input.clientId}` },
    );
    return customer.id;
  }

  /** A subscription Checkout session (hosted page), cards only (decision `billing-provider`). */
  async createCheckout(input: {
    customerId: string;
    priceId: string;
    siteId: string;
    clientId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<string> {
    const metadata = { siteId: input.siteId, clientId: input.clientId };
    const session = await this.client().checkout.sessions.create({
      mode: 'subscription',
      customer: input.customerId,
      line_items: [{ price: input.priceId, quantity: 1 }],
      // Cards only for now (CB, Visa, Mastercard): a filter on what Stripe finds eligible.
      allowed_payment_method_types: ['card'],
      locale: 'fr',
      client_reference_id: input.siteId,
      metadata,
      subscription_data: { metadata },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });
    if (!session.url) throw new Error(`Checkout session ${session.id} has no url`);
    return session.url;
  }

  /** The Stripe customer portal (card, cancellation, invoices). */
  async createPortal(customerId: string, returnUrl: string): Promise<string> {
    const session = await this.client().billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      locale: 'fr',
    });
    return session.url;
  }

  async retrieveSubscription(id: string): Promise<ProviderSubscription> {
    return toProviderSubscription(await this.client().subscriptions.retrieve(id));
  }

  /** Asks for the end of a subscription at the end of its paid period, or takes that back. */
  async setCancelAtPeriodEnd(id: string, cancel: boolean): Promise<ProviderSubscription> {
    return toProviderSubscription(
      await this.client().subscriptions.update(id, { cancel_at_period_end: cancel }),
    );
  }

  /**
   * Ends a subscription at once, without a refund (the purge of a deleted site). One that Stripe
   * already ended is returned as it is.
   */
  async cancelNow(id: string): Promise<ProviderSubscription> {
    const current = await this.retrieveSubscription(id);
    if (current.status === 'canceled' || current.status === 'incomplete_expired') return current;
    return toProviderSubscription(await this.client().subscriptions.cancel(id));
  }

  /**
   * Checks the `Stripe-Signature` header against the raw body (`STRIPE_WEBHOOK_SECRET`) and returns
   * the event. `InvalidSignatureError` for a bad or missing signature.
   */
  parseWebhook(rawBody: Buffer, signature: string | undefined): ProviderEvent {
    if (!this.webhookSecret)
      throw new BillingNotConfiguredError('STRIPE_WEBHOOK_SECRET is not set');
    if (!signature) throw new InvalidSignatureError('missing Stripe-Signature');
    // The static helper needs no API key: the webhook can be checked even without one.
    let event: Stripe.Event;
    try {
      event = (this.stripe ?? new Stripe('sk_unused')).webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch (error) {
      this.logger.warn(`Webhook signature refused: ${String(error)}`);
      throw new InvalidSignatureError(String(error));
    }
    return toProviderEvent(event);
  }
}

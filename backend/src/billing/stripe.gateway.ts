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

/** The env variable holding the extra AI design's one-time price (step 47, spec § 7). */
export const EXTRA_DESIGN_PRICE_ENV = 'STRIPE_PRICE_EXTRA_DESIGN';

/** The metadata key that ties a Stripe invoice item to its design (never charged twice). */
export const DESIGN_METADATA_KEY = 'siteforge_design_id';

/** Prices are read from Stripe at most this often (a changed amount shows within 10 minutes). */
const PRICE_CACHE_MS = 10 * 60 * 1000;

/** A Stripe price ready to sell: its id and what the builder shows. */
export interface ResolvedPrice extends BillingPrice {
  id: string;
}

/** A one-time Stripe price (the extra AI design). */
export interface ResolvedOneTimePrice {
  id: string;
  amountCents: number;
  currency: string;
}

/** A Checkout session's status: `open` (can still be paid), `complete`, `expired`. */
export type CheckoutStatus = 'open' | 'complete' | 'expired';

/** A Checkout session's status and the subscription it created (null until paid). */
export interface CheckoutSessionState {
  status: CheckoutStatus;
  subscriptionId: string | null;
}

/** What `createCheckout()` needs: the form's return url, or the hosted page's two urls. */
export type CheckoutInput = {
  customerId: string;
  priceId: string;
  siteId: string;
  clientId: string;
  extraDesigns?: { priceId: string; quantity: number } | null;
} & (
  { ui: 'elements'; returnUrl: string } | { ui: 'hosted'; successUrl: string; cancelUrl: string }
);

/** One line of a Checkout session, from Stripe. */
export interface CheckoutLine {
  priceId: string | null;
  description: string;
  quantity: number;
  amountCents: number;
}

/** A created Checkout session: its lines and total, and its client secret or url. */
export type CreatedCheckout = {
  id: string;
  lines: CheckoutLine[];
  totalCents: number;
  currency: string;
} & ({ ui: 'elements'; clientSecret: string } | { ui: 'hosted'; url: string });

/** Where a design's invoice item stands: still pending, on an invoice (paid or not), or gone. */
export interface InvoiceItemState {
  /** The invoice it was put on, or null while pending. */
  invoiceId: string | null;
  /** That invoice is paid. */
  paid: boolean;
  /** The item no longer exists at Stripe (deleted). */
  deleted: boolean;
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
  /** The Checkout session of a `checkout.session.*` event (its extra designs, step 47). */
  checkoutSessionId?: string | null;
  /** The invoice of an `invoice.*` event. */
  invoiceId?: string | null;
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
        checkoutSessionId: session.id,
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
        invoiceId: event.data.object.id ?? null,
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
  private readonly oneTimeCache = new Map<string, { at: number; price: ResolvedOneTimePrice }>();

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

  /**
   * The extra AI design's price (`STRIPE_PRICE_EXTRA_DESIGN`, spec § 7): a one-time price id
   * (`price_…`), or a product id (`prod_…`): then its default price, or its active one-time price.
   * `BillingNotConfiguredError` when it isn't set or isn't an active one-time price.
   */
  async extraDesignPrice(): Promise<ResolvedOneTimePrice> {
    const ref = this.config.get<string>(EXTRA_DESIGN_PRICE_ENV)?.trim();
    if (!ref) throw new BillingNotConfiguredError(`${EXTRA_DESIGN_PRICE_ENV} is not set`);
    const cached = this.oneTimeCache.get(ref);
    if (cached && Date.now() - cached.at < PRICE_CACHE_MS) return cached.price;

    const stripe = this.client();
    let price: Stripe.Price | null;
    if (ref.startsWith('prod_')) {
      const product = await stripe.products.retrieve(ref, { expand: ['default_price'] });
      const fallback = typeof product.default_price === 'object' ? product.default_price : null;
      if (fallback?.active && fallback.type === 'one_time') price = fallback;
      else {
        const list = await stripe.prices.list({
          product: ref,
          active: true,
          type: 'one_time',
          limit: 1,
        });
        price = list.data[0] ?? null;
      }
    } else {
      price = await stripe.prices.retrieve(ref);
    }
    if (!price || !price.active || price.type !== 'one_time' || price.unit_amount === null) {
      throw new BillingNotConfiguredError(
        `${EXTRA_DESIGN_PRICE_ENV} is not an active one-time price`,
      );
    }
    const resolved = { id: price.id, amountCents: price.unit_amount, currency: price.currency };
    this.oneTimeCache.set(ref, { at: Date.now(), price: resolved });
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

  /**
   * Stripe's publishable key (`STRIPE_PUBLISHABLE_KEY`, step 50), the only key the browser gets.
   * Anything but a `pk_…` key is refused, so a secret key put there by mistake never leaves the
   * server. `BillingNotConfiguredError` when it is missing or wrong.
   */
  publishableKey(): string {
    const key = this.config.get<string>('STRIPE_PUBLISHABLE_KEY')?.trim();
    if (!key) throw new BillingNotConfiguredError('STRIPE_PUBLISHABLE_KEY is not set');
    if (!/^pk_(test|live)_[A-Za-z0-9]+$/.test(key)) {
      throw new BillingNotConfiguredError('STRIPE_PUBLISHABLE_KEY is not a publishable key (pk_…)');
    }
    return key;
  }

  /**
   * A subscription Checkout session, cards only (decisions `billing-provider`, `pay-form-wallets`).
   * The site's extra AI designs to bill, if any, are one one-time line (quantity = their number):
   * Stripe puts it on the first invoice only, so the form shows one total (spec § 7).
   *
   * `ui: 'elements'` (step 50) is SiteForge's own form with Stripe's Payment Element: it answers a
   * client secret, and `returnUrl` is where a bank's 3-D Secure page sends the browser back.
   * `ui: 'hosted'` is Stripe's page (step 45), kept as the fallback: it answers a url.
   */
  async createCheckout(input: CheckoutInput): Promise<CreatedCheckout> {
    const metadata = { siteId: input.siteId, clientId: input.clientId };
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: input.priceId, quantity: 1 },
    ];
    if (input.extraDesigns && input.extraDesigns.quantity > 0) {
      lineItems.push({ price: input.extraDesigns.priceId, quantity: input.extraDesigns.quantity });
    }
    const urls: Stripe.Checkout.SessionCreateParams =
      input.ui === 'elements'
        ? { ui_mode: 'elements', return_url: input.returnUrl }
        : { ui_mode: 'hosted_page', success_url: input.successUrl, cancel_url: input.cancelUrl };
    const session = await this.client().checkout.sessions.create({
      mode: 'subscription',
      customer: input.customerId,
      line_items: lineItems,
      // Cards only for now (CB, Visa, Mastercard): a filter on what Stripe finds eligible.
      allowed_payment_method_types: ['card'],
      locale: 'fr',
      client_reference_id: input.siteId,
      metadata,
      subscription_data: { metadata },
      ...urls,
      // The lines and amounts the form shows are Stripe's own.
      expand: ['line_items'],
    });
    const lines: CheckoutLine[] = (session.line_items?.data ?? []).map((item) => ({
      priceId: item.price?.id ?? null,
      description: item.description ?? '',
      quantity: item.quantity ?? 1,
      amountCents: item.amount_total,
    }));
    const created = {
      id: session.id,
      lines,
      totalCents: session.amount_total ?? lines.reduce((sum, l) => sum + l.amountCents, 0),
      currency: session.currency ?? 'eur',
    };
    if (input.ui === 'elements') {
      if (!session.client_secret) throw new Error(`Checkout session ${session.id} has no secret`);
      return { ...created, ui: 'elements', clientSecret: session.client_secret };
    }
    if (!session.url) throw new Error(`Checkout session ${session.id} has no url`);
    return { ...created, ui: 'hosted', url: session.url };
  }

  /** A Checkout session's status (an earlier « Payer » page that carried extra designs). */
  async checkoutStatus(id: string): Promise<CheckoutStatus> {
    return (await this.checkoutSession(id)).status;
  }

  /** A Checkout session's status and, once paid, the subscription it created. */
  async checkoutSession(id: string): Promise<CheckoutSessionState> {
    const session = await this.client().checkout.sessions.retrieve(id);
    const status: CheckoutStatus =
      session.status === 'open' ? 'open' : session.status === 'complete' ? 'complete' : 'expired';
    return { status, subscriptionId: idOf(session.subscription) };
  }

  /** Expires an open Checkout session, so it can't be paid any more (a new one replaces it). */
  async expireCheckout(id: string): Promise<void> {
    await this.client().checkout.sessions.expire(id);
  }

  /**
   * One extra AI design on the subscription's next invoice (spec § 7): a pending invoice item tied
   * to the customer and the subscription, at the extra design's price. The idempotency key and the
   * metadata come from the design id, so a retry never adds it twice.
   */
  async createDesignInvoiceItem(input: {
    customerId: string;
    subscriptionId: string;
    priceId: string;
    designId: string;
    siteId: string;
  }): Promise<string> {
    const item = await this.client().invoiceItems.create(
      {
        customer: input.customerId,
        subscription: input.subscriptionId,
        pricing: { price: input.priceId },
        quantity: 1,
        metadata: { [DESIGN_METADATA_KEY]: input.designId, siteId: input.siteId },
      },
      { idempotencyKey: `extra-design-${input.designId}` },
    );
    return item.id;
  }

  /**
   * The customer's pending invoice items made for designs, by design id: before a retry creates
   * one again (Stripe keeps idempotency keys only about 24 hours).
   */
  async pendingDesignInvoiceItems(customerId: string): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for await (const item of this.client().invoiceItems.list({
      customer: customerId,
      pending: true,
      limit: 100,
    })) {
      const designId = item.metadata?.[DESIGN_METADATA_KEY];
      if (designId) found.set(designId, item.id);
    }
    return found;
  }

  /** Where a design's invoice item stands (pending, on a paid or unpaid invoice, deleted). */
  async invoiceItemState(id: string): Promise<InvoiceItemState> {
    const item = (await this.client().invoiceItems.retrieve(id)) as
      Stripe.InvoiceItem | Stripe.DeletedInvoiceItem;
    if ('deleted' in item && item.deleted) return { invoiceId: null, paid: false, deleted: true };
    const invoiceId = idOf((item as Stripe.InvoiceItem).invoice);
    if (!invoiceId) return { invoiceId: null, paid: false, deleted: false };
    const invoice = await this.client().invoices.retrieve(invoiceId);
    return { invoiceId, paid: invoice.status === 'paid', deleted: false };
  }

  /** Deletes a pending invoice item (never billed). */
  async deleteInvoiceItem(id: string): Promise<void> {
    await this.client().invoiceItems.del(id);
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

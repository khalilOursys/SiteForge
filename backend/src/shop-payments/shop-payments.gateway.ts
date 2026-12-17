import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/** A connected account's state, as Stripe reports it. */
export interface ConnectedAccountState {
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

/** One line of a shop order's Checkout session: the server-computed name, unit price, quantity. */
export interface ShopCheckoutLine {
  name: string;
  unitAmountCents: number;
  quantity: number;
}

export interface ShopCheckoutInput {
  accountId: string;
  orderId: string;
  siteId: string;
  reference: string;
  customerEmail: string;
  lines: ShopCheckoutLine[];
  /** Takes `{CHECKOUT_SESSION_ID}`. */
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
}

export interface CreatedShopCheckout {
  id: string;
  url: string;
  expiresAt: Date;
}

/**
 * A shop order's Checkout session: `open`, `complete` or `expired`, and its payment status
 * (`paid`, `unpaid`, `no_payment_required`), with the PaymentIntent once there is one.
 */
export interface ShopCheckoutState {
  id: string;
  status: 'open' | 'complete' | 'expired';
  paid: boolean;
  paymentIntentId: string | null;
  orderId: string | null;
}

export class ShopPaymentsNotConfiguredError extends Error {}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

export function toCheckoutState(session: Stripe.Checkout.Session): ShopCheckoutState {
  return {
    id: session.id,
    status:
      session.status === 'open' ? 'open' : session.status === 'complete' ? 'complete' : 'expired',
    paid: session.payment_status === 'paid' || session.payment_status === 'no_payment_required',
    paymentIntentId: idOf(session.payment_intent),
    orderId: session.metadata?.orderId || session.client_reference_id || null,
  };
}

export function toAccountState(account: Stripe.Account): ConnectedAccountState {
  return {
    chargesEnabled: account.charges_enabled === true,
    payoutsEnabled: account.payouts_enabled === true,
    detailsSubmitted: account.details_submitted === true,
  };
}

/**
 * Stripe Connect for the shops' own sales (step 28, T057, decision `payment-provider`): the only
 * class that calls Stripe for them, so the tests replace it. Same `STRIPE_SECRET_KEY` as the
 * subscription (SiteForge's platform account), every payment call made **on the merchant's
 * connected account** (`stripeContext`: a direct charge, no application fee, decision
 * `platform-fee`). Docs read on 2026-12-17: Accounts v1 with controller properties (a Standard-like
 * account), Account Links, Checkout in `payment` mode (see `docs/steps/progress/28.md`).
 */
@Injectable()
export class ShopPaymentsGateway {
  private readonly logger = new Logger(ShopPaymentsGateway.name);
  private readonly stripe: Stripe | null;

  constructor(config: ConfigService) {
    const key = config.get<string>('STRIPE_SECRET_KEY')?.trim();
    this.stripe = key ? new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000 }) : null;
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  private client(): Stripe {
    if (!this.stripe) throw new ShopPaymentsNotConfiguredError('STRIPE_SECRET_KEY is not set');
    return this.stripe;
  }

  /**
   * A Standard-like connected account (decision `payment-provider`): Stripe-hosted onboarding and
   * KYC, the merchant pays Stripe's fees, Stripe bears the losses, full Stripe Dashboard. `type`
   * is never sent (deprecated in favour of `controller`). One per site, even when two clicks race.
   */
  async createAccount(input: { siteId: string; email: string | null }): Promise<string> {
    const account = await this.client().accounts.create(
      {
        country: 'FR',
        ...(input.email ? { email: input.email } : {}),
        controller: {
          stripe_dashboard: { type: 'full' },
          fees: { payer: 'account' },
          losses: { payments: 'stripe' },
          requirement_collection: 'stripe',
        },
        metadata: { siteId: input.siteId },
      },
      { idempotencyKey: `shop-account-${input.siteId}` },
    );
    this.logger.log(`Connected account created for site ${input.siteId}`);
    return account.id;
  }

  /**
   * Stripe's hosted onboarding (single use, a few minutes): `refreshUrl` must ask for a new link,
   * `returnUrl` carries no state (read the account afterwards).
   */
  async onboardingLink(accountId: string, refreshUrl: string, returnUrl: string): Promise<string> {
    const link = await this.client().accountLinks.create({
      account: accountId,
      type: 'account_onboarding',
      refresh_url: refreshUrl,
      return_url: returnUrl,
      collection_options: { fields: 'eventually_due' },
    });
    return link.url;
  }

  async accountState(accountId: string): Promise<ConnectedAccountState> {
    return toAccountState(await this.client().accounts.retrieve(accountId));
  }

  /**
   * A Checkout session for one shop order, as a direct charge on the merchant's account: lines
   * computed by the server (`price_data`, euros), no application fee, expiring at `expiresAt`
   * (the stock is held until then). Idempotent per order.
   */
  async createCheckout(input: ShopCheckoutInput): Promise<CreatedShopCheckout> {
    const metadata = { orderId: input.orderId, siteId: input.siteId, reference: input.reference };
    const session = await this.client().checkout.sessions.create(
      {
        mode: 'payment',
        line_items: input.lines.map((line) => ({
          price_data: {
            currency: 'eur',
            product_data: { name: line.name },
            unit_amount: line.unitAmountCents,
          },
          quantity: line.quantity,
        })),
        customer_email: input.customerEmail,
        client_reference_id: input.orderId,
        metadata,
        payment_intent_data: { metadata, description: `Commande ${input.reference}` },
        locale: 'fr',
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      },
      { stripeContext: input.accountId, idempotencyKey: `shop-order-${input.orderId}` },
    );
    if (!session.url) throw new Error(`Checkout session ${session.id} has no url`);
    return {
      id: session.id,
      url: session.url,
      expiresAt: new Date((session.expires_at ?? 0) * 1000 || input.expiresAt.getTime()),
    };
  }

  async checkoutState(accountId: string, sessionId: string): Promise<ShopCheckoutState> {
    return toCheckoutState(
      await this.client().checkout.sessions.retrieve(sessionId, {}, { stripeContext: accountId }),
    );
  }

  /**
   * Expires an open session (the customer went back to the cart): it can't be paid afterwards.
   * Answers the session's state; one already complete or expired is read, not changed.
   */
  async expireCheckout(accountId: string, sessionId: string): Promise<ShopCheckoutState> {
    const current = await this.checkoutState(accountId, sessionId);
    if (current.status !== 'open') return current;
    try {
      return toCheckoutState(
        await this.client().checkout.sessions.expire(sessionId, {}, { stripeContext: accountId }),
      );
    } catch (error) {
      // Paid or expired in the meantime: Stripe refuses; read what it became.
      this.logger.warn(`Checkout ${sessionId} could not be expired: ${String(error)}`);
      return this.checkoutState(accountId, sessionId);
    }
  }
}

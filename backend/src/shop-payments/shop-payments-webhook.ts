import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import {
  toAccountState,
  toCheckoutState,
  type ConnectedAccountState,
  type ShopCheckoutState,
} from './shop-payments.gateway';

/** The Connect events the shops' payments use (step 28, T058). */
export const SHOP_PAYMENT_EVENT_TYPES = [
  'account.updated',
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'charge.refunded',
] as const;

interface EventBase {
  id: string;
  type: string;
  /** The connected account the event happened on (`event.account`, `acct_…`). */
  accountId: string | null;
}

/** What one Connect webhook event says, in the shapes the services use. */
export type ShopPaymentEvent =
  | (EventBase & { kind: 'account'; state: ConnectedAccountState })
  | (EventBase & { kind: 'checkout'; session: ShopCheckoutState })
  | (EventBase & { kind: 'refund'; paymentIntentId: string | null; fullyRefunded: boolean })
  | (EventBase & { kind: 'other' });

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

export function toShopPaymentEvent(event: Stripe.Event): ShopPaymentEvent {
  const base: EventBase = { id: event.id, type: event.type, accountId: event.account ?? null };
  switch (event.type) {
    case 'account.updated':
      return { ...base, kind: 'account', state: toAccountState(event.data.object) };
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      return { ...base, kind: 'checkout', session: toCheckoutState(event.data.object) };
    case 'charge.refunded': {
      const charge = event.data.object;
      return {
        ...base,
        kind: 'refund',
        paymentIntentId: idOf(charge.payment_intent),
        // `charge.refunded` also comes for a partial refund: only a full one is « Remboursée ».
        fullyRefunded: charge.refunded === true,
      };
    }
    default:
      return { ...base, kind: 'other' };
  }
}

export class ShopWebhookNotConfiguredError extends Error {}
export class ShopWebhookSignatureError extends Error {}

/**
 * The Connect webhook's signature check (step 28, T058): its own secret,
 * `STRIPE_CONNECT_WEBHOOK_SECRET` (an endpoint with « Events from: Connected accounts », or
 * `stripe listen --forward-connect-to …` in development), never the subscription's. Kept apart
 * from `ShopPaymentsGateway` so the e2e tests replace the gateway and keep real signatures.
 */
@Injectable()
export class ShopPaymentsWebhookVerifier {
  private readonly logger = new Logger(ShopPaymentsWebhookVerifier.name);
  private readonly secret: string | null;
  // `constructEvent` needs no API key: the static helper of an unused client.
  private readonly stripe = new Stripe('sk_unused');

  constructor(config: ConfigService) {
    this.secret = config.get<string>('STRIPE_CONNECT_WEBHOOK_SECRET')?.trim() || null;
  }

  parse(rawBody: Buffer, signature: string | undefined): ShopPaymentEvent {
    if (!this.secret) {
      throw new ShopWebhookNotConfiguredError('STRIPE_CONNECT_WEBHOOK_SECRET is not set');
    }
    if (!signature) throw new ShopWebhookSignatureError('missing Stripe-Signature');
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.secret);
    } catch (error) {
      this.logger.warn(`Connect webhook signature refused: ${String(error)}`);
      throw new ShopWebhookSignatureError(String(error));
    }
    return toShopPaymentEvent(event);
  }
}

import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import {
  ShopPaymentsWebhookVerifier,
  ShopWebhookNotConfiguredError,
  ShopWebhookSignatureError,
  toShopPaymentEvent,
} from './shop-payments-webhook';

// Step 28, part B: the Connect events' mapping and the signature check's refusals.

const event = (type: string, object: Record<string, unknown>, account?: string) =>
  ({ id: 'evt_1', type, account, data: { object } }) as unknown as Stripe.Event;

describe('toShopPaymentEvent', () => {
  it('maps an account update with its connected account', () => {
    expect(
      toShopPaymentEvent(
        event(
          'account.updated',
          { charges_enabled: true, payouts_enabled: false, details_submitted: true },
          'acct_1',
        ),
      ),
    ).toEqual({
      id: 'evt_1',
      type: 'account.updated',
      accountId: 'acct_1',
      kind: 'account',
      state: { chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true },
    });
  });

  it('maps the Checkout session events', () => {
    for (const type of [
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
      'checkout.session.async_payment_failed',
      'checkout.session.expired',
    ]) {
      const mapped = toShopPaymentEvent(
        event(
          type,
          {
            id: 'cs_1',
            status: 'complete',
            payment_status: 'paid',
            payment_intent: { id: 'pi_1' },
            metadata: { orderId: 'o1' },
          },
          'acct_1',
        ),
      );
      expect(mapped).toMatchObject({
        kind: 'checkout',
        session: {
          id: 'cs_1',
          status: 'complete',
          paid: true,
          paymentIntentId: 'pi_1',
          orderId: 'o1',
        },
      });
    }
  });

  it('maps a refund, full or partial, and leaves other events alone', () => {
    expect(
      toShopPaymentEvent(event('charge.refunded', { payment_intent: 'pi_1', refunded: true }, 'a')),
    ).toMatchObject({ kind: 'refund', paymentIntentId: 'pi_1', fullyRefunded: true });
    expect(
      toShopPaymentEvent(event('charge.refunded', { payment_intent: 'pi_1', refunded: false })),
    ).toMatchObject({ kind: 'refund', accountId: null, fullyRefunded: false });
    expect(toShopPaymentEvent(event('payout.paid', {}))).toMatchObject({ kind: 'other' });
  });
});

describe('ShopPaymentsWebhookVerifier', () => {
  const secret = 'whsec_unit';
  const verifier = new ShopPaymentsWebhookVerifier(
    new ConfigService({ STRIPE_CONNECT_WEBHOOK_SECRET: secret }),
  );
  const payload = JSON.stringify({
    id: 'evt_2',
    object: 'event',
    type: 'payout.paid',
    data: { object: {} },
  });

  it('reads a signed event', () => {
    const signature = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload,
      secret,
    });
    expect(verifier.parse(Buffer.from(payload), signature)).toMatchObject({
      id: 'evt_2',
      kind: 'other',
    });
  });

  it('refuses a missing or wrong signature, and runs without a secret', () => {
    expect(() => verifier.parse(Buffer.from(payload), undefined)).toThrow(
      ShopWebhookSignatureError,
    );
    expect(() => verifier.parse(Buffer.from(payload), 't=1,v1=00')).toThrow(
      ShopWebhookSignatureError,
    );
    const unset = new ShopPaymentsWebhookVerifier(new ConfigService({}));
    expect(() => unset.parse(Buffer.from(payload), 't=1,v1=00')).toThrow(
      ShopWebhookNotConfiguredError,
    );
  });
});

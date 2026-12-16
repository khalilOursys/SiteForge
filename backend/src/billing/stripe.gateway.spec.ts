import type { ConfigService } from '@nestjs/config';
import { BillingNotConfiguredError, StripeGateway } from './stripe.gateway';

// Step 50 (T100): what the real gateway sends to Stripe for the payment form and the hosted page,
// and the publishable key guard. Stripe's client is replaced by a recording stub (no network).

function configOf(values: Record<string, string | undefined>): ConfigService {
  return { get: (name: string) => values[name] } as unknown as ConfigService;
}

/** A gateway whose Stripe client records `checkout.sessions.create` and answers `session`. */
function gatewayWith(session: Record<string, unknown>) {
  const calls: Record<string, unknown>[] = [];
  const gateway = new StripeGateway(configOf({ STRIPE_SECRET_KEY: 'sk_test_unit' }));
  const stub = {
    checkout: {
      sessions: {
        create: (params: Record<string, unknown>) => {
          calls.push(params);
          return Promise.resolve(session);
        },
      },
    },
  };
  Object.assign(gateway, { stripe: stub });
  return { gateway, calls };
}

const LINE_ITEMS = {
  data: [
    { price: { id: 'price_month' }, description: 'Pack Boutique', quantity: 1, amount_total: 4000 },
    { price: { id: 'price_extra' }, description: 'Design IA', quantity: 3, amount_total: 300 },
  ],
};

const INPUT = {
  customerId: 'cus_1',
  priceId: 'price_month',
  siteId: 'site-1',
  clientId: 'client-1',
  extraDesigns: { priceId: 'price_extra', quantity: 3 },
};

describe('StripeGateway (step 50)', () => {
  it('creates the payment form’s session with ui_mode elements and a return url', async () => {
    const { gateway, calls } = gatewayWith({
      id: 'cs_test_1',
      client_secret: 'cs_test_1_secret_abc',
      url: null,
      amount_total: 4300,
      currency: 'eur',
      line_items: LINE_ITEMS,
    });
    const created = await gateway.createCheckout({
      ...INPUT,
      ui: 'elements',
      returnUrl: 'http://localhost:3000/?site=site-1&paiement=retour',
    });
    expect(calls[0]).toMatchObject({
      mode: 'subscription',
      ui_mode: 'elements',
      return_url: 'http://localhost:3000/?site=site-1&paiement=retour',
      allowed_payment_method_types: ['card'],
      line_items: [
        { price: 'price_month', quantity: 1 },
        { price: 'price_extra', quantity: 3 },
      ],
      expand: ['line_items'],
    });
    expect(calls[0]).not.toHaveProperty('success_url');
    expect(calls[0]).not.toHaveProperty('cancel_url');
    expect(calls[0]).not.toHaveProperty('submit_type');
    expect(created).toEqual({
      ui: 'elements',
      id: 'cs_test_1',
      clientSecret: 'cs_test_1_secret_abc',
      totalCents: 4300,
      currency: 'eur',
      lines: [
        { priceId: 'price_month', description: 'Pack Boutique', quantity: 1, amountCents: 4000 },
        { priceId: 'price_extra', description: 'Design IA', quantity: 3, amountCents: 300 },
      ],
    });
  });

  it('keeps Stripe’s hosted page for the fallback', async () => {
    const { gateway, calls } = gatewayWith({
      id: 'cs_test_2',
      client_secret: null,
      url: 'https://checkout.stripe.com/c/pay/cs_test_2',
      amount_total: 4000,
      currency: 'eur',
      line_items: { data: [LINE_ITEMS.data[0]] },
    });
    const created = await gateway.createCheckout({
      ...INPUT,
      extraDesigns: null,
      ui: 'hosted',
      successUrl: 'http://localhost:3000/?site=site-1&paiement=succes',
      cancelUrl: 'http://localhost:3000/?site=site-1&paiement=annule',
    });
    expect(calls[0]).toMatchObject({
      ui_mode: 'hosted_page',
      success_url: 'http://localhost:3000/?site=site-1&paiement=succes',
      cancel_url: 'http://localhost:3000/?site=site-1&paiement=annule',
      line_items: [{ price: 'price_month', quantity: 1 }],
    });
    expect(calls[0]).not.toHaveProperty('return_url');
    expect(created).toMatchObject({
      ui: 'hosted',
      url: 'https://checkout.stripe.com/c/pay/cs_test_2',
    });
  });

  it('gives the browser only a publishable key', () => {
    const keyOf = (value: string | undefined) =>
      new StripeGateway(configOf({ STRIPE_PUBLISHABLE_KEY: value })).publishableKey();
    expect(keyOf(' pk_test_51Abc ')).toBe('pk_test_51Abc');
    expect(keyOf('pk_live_51Abc')).toBe('pk_live_51Abc');
    for (const wrong of [
      undefined,
      '',
      'sk_test_51Abc',
      'rk_live_51Abc',
      'whsec_abc',
      'pk_test_',
    ]) {
      expect(() => keyOf(wrong)).toThrow(BillingNotConfiguredError);
    }
  });
});

import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { BILLING_MESSAGES, TRIAL_DAYS, type BillingInterval } from '@siteforge/shared';
import Stripe from 'stripe';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import {
  StripeGateway,
  type ProviderSubscription,
  type ResolvedPrice,
} from '../src/billing/stripe.gateway';
import type { PackType } from '../src/generated/prisma/client';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 45 (T091–T092): the trial at the first publication, « Payer » (Checkout), the portal and
// the signed webhooks, against the local PostgreSQL 16. Stripe itself is replaced by a fake
// gateway (no network); the webhook signatures are real (`STRIPE_WEBHOOK_SECRET` set below).

const WEBHOOK_SECRET = 'whsec_e2e_billing_secret';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Stripe without the network: prices, customers, sessions and subscriptions in memory. */
class FakeStripeGateway extends StripeGateway {
  readonly subscriptions = new Map<string, ProviderSubscription>();
  readonly checkouts: Array<{
    customerId: string;
    priceId: string;
    siteId: string;
    successUrl: string;
    cancelUrl: string;
  }> = [];
  customersCreated = 0;
  /** Makes the next `retrieveSubscription()` throw (a Stripe outage while handling a webhook). */
  failNextRetrieve = false;

  async price(pack: PackType, interval: BillingInterval): Promise<ResolvedPrice> {
    const amountCents = (pack === 'ecommerce' ? 4000 : 2000) * (interval === 'year' ? 10 : 1);
    return { id: `price_${pack}_${interval}`, interval, amountCents, currency: 'eur' };
  }

  async createCustomer(): Promise<string> {
    this.customersCreated += 1;
    return `cus_e2e_${randomUUID().slice(0, 8)}`;
  }

  async createCheckout(input: {
    customerId: string;
    priceId: string;
    siteId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<string> {
    this.checkouts.push(input);
    return `https://checkout.stripe.test/c/pay/${this.checkouts.length}`;
  }

  async createPortal(customerId: string): Promise<string> {
    return `https://billing.stripe.test/p/session/${customerId}`;
  }

  async retrieveSubscription(id: string): Promise<ProviderSubscription> {
    if (this.failNextRetrieve) {
      this.failNextRetrieve = false;
      throw new Error('Stripe is down');
    }
    const sub = this.subscriptions.get(id);
    if (!sub) throw new Error(`No such subscription: ${id}`);
    return sub;
  }
}

describe('Subscription billing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let stripe: FakeStripeGateway;
  let dataDir: string;
  const signer = new Stripe('sk_test_e2e_signer');
  const emails: string[] = [];
  const eventIds: string[] = [];
  const run = randomUUID().slice(0, 8);
  const previousEnv = {
    DATA_DIR: process.env.DATA_DIR,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    BUILDER_URL: process.env.BUILDER_URL,
  };

  const http = () => request(app.getHttpServer());

  async function newClient(): Promise<{ cookie: string; clientId: string }> {
    const email = `billing-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client abonnement', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const cookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    return { cookie, clientId: res.body.id as string };
  }

  async function newSite(cookie: string, businessName: string, pack: PackType = 'showcase') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: businessName, pack })
      .expect(201);
    const siteId = res.body.id as string;
    await plans.savePlan(siteId, { ...v2Sample(), businessName });
    return siteId;
  }

  const publish = (cookie: string, siteId: string) =>
    http().post(`/api/sites/${siteId}/publish`).set('Cookie', cookie).expect(200);
  const billing = (cookie: string, siteId: string) =>
    http().get(`/api/sites/${siteId}/billing`).set('Cookie', cookie);
  const checkout = (cookie: string, siteId: string, interval: unknown = 'month') =>
    http().post(`/api/sites/${siteId}/billing/checkout`).set('Cookie', cookie).send({ interval });
  const portal = (cookie: string, siteId: string) =>
    http().post(`/api/sites/${siteId}/billing/portal`).set('Cookie', cookie);

  /** A Stripe event, signed like Stripe does, posted to the webhook. */
  function sendEvent(
    type: string,
    object: Record<string, unknown>,
    id = `evt_${run}_${randomUUID().slice(0, 8)}`,
  ) {
    eventIds.push(id);
    const payload = JSON.stringify({
      id,
      object: 'event',
      type,
      api_version: '2026-11-18.endive',
      created: Math.floor(Date.now() / 1000),
      data: { object },
    });
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return {
      id,
      post: () =>
        http()
          .post('/api/webhooks/billing')
          .set('Content-Type', 'application/json')
          .set('Stripe-Signature', signature)
          .send(payload),
    };
  }

  function remoteSubscription(
    siteId: string,
    patch: Partial<ProviderSubscription> = {},
  ): ProviderSubscription {
    const sub: ProviderSubscription = {
      id: `sub_${run}_${randomUUID().slice(0, 8)}`,
      customerId: 'cus_e2e',
      status: 'active',
      priceId: 'price_showcase_month',
      interval: 'month',
      currentPeriodEnd: new Date(Date.now() + 30 * DAY_MS),
      cancelAtPeriodEnd: false,
      siteId,
      ...patch,
    };
    stripe.subscriptions.set(sub.id, sub);
    return sub;
  }

  const checkoutCompleted = (siteId: string, subscriptionId: string) =>
    sendEvent('checkout.session.completed', {
      id: `cs_test_${randomUUID().slice(0, 8)}`,
      object: 'checkout.session',
      mode: 'subscription',
      subscription: subscriptionId,
      client_reference_id: siteId,
      metadata: { siteId },
    });

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    process.env.STRIPE_SECRET_KEY = 'sk_test_e2e_never_used';
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.BUILDER_URL = 'http://localhost:3000';
    stripe = new FakeStripeGateway(new ConfigService());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StripeGateway)
      .useValue(stripe)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await prisma.billingEvent.deleteMany({ where: { id: { in: eventIds } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('starts the trial at the first publication only, and shows it on the dashboard (T091)', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Fleurs ${run}`);

    const draft = await billing(cookie, siteId).expect(200);
    expect(draft.body).toMatchObject({ state: 'none', trialEndsAt: null, configured: true });

    const before = Date.now();
    await publish(cookie, siteId);
    const trial = await billing(cookie, siteId).expect(200);
    expect(trial.body.state).toBe('trial');
    const trialEnd = new Date(trial.body.trialEndsAt as string).getTime();
    expect(trialEnd).toBeGreaterThanOrEqual(before + TRIAL_DAYS * DAY_MS);
    expect(trialEnd).toBeLessThanOrEqual(Date.now() + TRIAL_DAYS * DAY_MS);
    // The pack's two prices, as Stripe gives them.
    expect(trial.body.prices).toEqual([
      { interval: 'month', amountCents: 2000, currency: 'eur' },
      { interval: 'year', amountCents: 20000, currency: 'eur' },
    ]);

    // Unpublish, edit, republish: the trial doesn't move.
    await http().post(`/api/sites/${siteId}/unpublish`).set('Cookie', cookie).expect(200);
    await http()
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({ tagline: 'Nouveau slogan' })
      .expect(200);
    await publish(cookie, siteId);
    await publish(cookie, siteId);
    const again = await billing(cookie, siteId).expect(200);
    expect(again.body.trialEndsAt).toBe(trial.body.trialEndsAt);

    const dashboard = await http().get('/api/dashboard').set('Cookie', cookie).expect(200);
    const card = (dashboard.body.sites as Array<{ id: string; billing: unknown }>).find(
      (s) => s.id === siteId,
    );
    expect(card?.billing).toEqual({
      state: 'trial',
      trialEndsAt: trial.body.trialEndsAt,
      currentPeriodEnd: null,
    });
  });

  it('gives no new trial to a site recreated under the same business name', async () => {
    const { cookie } = await newClient();
    const first = await newSite(cookie, `Boulangerie Lefèvre ${run}`);
    await publish(cookie, first);
    // The trial ended, then the client deletes the site and makes it again.
    await prisma.subscription.update({
      where: { siteId: first },
      data: { trialEndsAt: new Date(Date.now() - DAY_MS) },
    });
    await http().delete(`/api/sites/${first}`).set('Cookie', cookie).expect(204);
    const second = await newSite(cookie, `  BOULANGERIE   lefevre ${run}`);
    await publish(cookie, second);
    expect((await billing(cookie, second).expect(200)).body.state).toBe('blocked');

    // Another name is another trial.
    const other = await newSite(cookie, `Pâtisserie ${run}`);
    await publish(cookie, other);
    expect((await billing(cookie, other).expect(200)).body.state).toBe('trial');
  });

  it('opens Checkout for the pack and period, with one Stripe customer per client (T092)', async () => {
    const { cookie, clientId } = await newClient();
    const draft = await newSite(cookie, `Brouillon ${run}`);
    const res400 = await checkout(cookie, draft).expect(400);
    expect(res400.body.message).toEqual([BILLING_MESSAGES.notPublished]);

    const shop = await newSite(cookie, `Épicerie ${run}`, 'ecommerce');
    await publish(cookie, shop);
    expect((await checkout(cookie, shop, 'week').expect(400)).body.message).toEqual([
      BILLING_MESSAGES.intervalRequired,
    ]);
    const res = await checkout(cookie, shop, 'year').expect(200);
    expect(res.body.url).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    const sent = stripe.checkouts.at(-1)!;
    expect(sent).toMatchObject({ priceId: 'price_ecommerce_year', siteId: shop });
    expect(sent.successUrl).toBe(`http://localhost:3000/?site=${shop}&paiement=succes`);
    expect(sent.cancelUrl).toBe(`http://localhost:3000/?site=${shop}&paiement=annule`);

    const created = stripe.customersCreated;
    const stored = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect(stored.stripeCustomerId).toBe(sent.customerId);
    // A second site of the same client: same customer, none created.
    const showcase = await newSite(cookie, `Vitrine ${run}`);
    await publish(cookie, showcase);
    await checkout(cookie, showcase, 'month').expect(200);
    expect(stripe.customersCreated).toBe(created);
    expect(stripe.checkouts.at(-1)).toMatchObject({
      customerId: sent.customerId,
      priceId: 'price_showcase_month',
    });

    // No subscription yet: nothing to manage in the portal.
    expect((await portal(cookie, shop).expect(409)).body.message).toBe(BILLING_MESSAGES.noCustomer);
  });

  it('refuses another client’s site and logged-out requests', async () => {
    const owner = await newClient();
    const intruder = await newClient();
    const siteId = await newSite(owner.cookie, `Privé ${run}`);
    await publish(owner.cookie, siteId);
    await billing(intruder.cookie, siteId).expect(404);
    await checkout(intruder.cookie, siteId).expect(404);
    await portal(intruder.cookie, siteId).expect(404);
    await http().get(`/api/sites/${siteId}/billing`).expect(401);
  });

  it('refuses a webhook without a valid signature', async () => {
    const payload = JSON.stringify({
      id: `evt_${run}_forged`,
      object: 'event',
      type: 'invoice.paid',
      data: { object: {} },
    });
    await http()
      .post('/api/webhooks/billing')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(400);
    const forged = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_wrong',
    });
    const res = await http()
      .post('/api/webhooks/billing')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', forged)
      .send(payload)
      .expect(400);
    expect(res.body.message).toBe(BILLING_MESSAGES.invalidSignature);
    // A signed body changed afterwards is refused too.
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    await http()
      .post('/api/webhooks/billing')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload.replace('invoice.paid', 'invoice.payment_failed'))
      .expect(400);
  });

  it('follows the subscription from the signed webhooks: paid, replayed, failed, ended (T092)', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Garage ${run}`);
    await publish(cookie, siteId);

    // « Payer » (creates the Stripe customer), then paid.
    await checkout(cookie, siteId).expect(200);
    const sub = remoteSubscription(siteId);
    const paid = checkoutCompleted(siteId, sub.id);
    expect((await paid.post().expect(200)).body).toEqual({ received: true, duplicate: false });
    const active = await billing(cookie, siteId).expect(200);
    expect(active.body).toMatchObject({
      state: 'active',
      interval: 'month',
      cancelAtPeriodEnd: false,
    });
    expect(active.body.currentPeriodEnd).toBe(sub.currentPeriodEnd!.toISOString());
    expect((await checkout(cookie, siteId).expect(409)).body.message).toBe(
      BILLING_MESSAGES.alreadyActive,
    );
    expect((await portal(cookie, siteId).expect(200)).body.url).toMatch(
      /^https:\/\/billing\.stripe\.test\//,
    );

    // The same event again changes nothing, even though Stripe now says otherwise.
    stripe.subscriptions.set(sub.id, { ...sub, status: 'past_due' });
    expect((await paid.post().expect(200)).body).toEqual({ received: true, duplicate: true });
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('active');

    // A renewal fails: past_due, the site stays online.
    await sendEvent('invoice.payment_failed', {
      id: 'in_test_1',
      object: 'invoice',
      parent: {
        type: 'subscription_details',
        subscription_details: { subscription: sub.id, metadata: { siteId } },
      },
    })
      .post()
      .expect(200);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('past_due');

    // Cancelled in the portal: online until the end of the period.
    stripe.subscriptions.set(sub.id, { ...sub, status: 'active', cancelAtPeriodEnd: true });
    await sendEvent('customer.subscription.updated', {
      id: sub.id,
      object: 'subscription',
      metadata: { siteId },
    })
      .post()
      .expect(200);
    expect((await billing(cookie, siteId).expect(200)).body).toMatchObject({
      state: 'canceled',
      cancelAtPeriodEnd: true,
    });

    // Stripe gives up (or the period ends) after the trial: blocked.
    await prisma.subscription.update({
      where: { siteId },
      data: { trialEndsAt: new Date(Date.now() - DAY_MS) },
    });
    stripe.subscriptions.set(sub.id, { ...sub, status: 'canceled', cancelAtPeriodEnd: false });
    await sendEvent('customer.subscription.deleted', {
      id: sub.id,
      object: 'subscription',
      metadata: { siteId },
    })
      .post()
      .expect(200);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('blocked');

    // Paying again: a new subscription replaces the ended one, the site is back at once.
    await checkout(cookie, siteId).expect(200);
    const renewed = remoteSubscription(siteId, {
      interval: 'year',
      priceId: 'price_showcase_year',
    });
    await checkoutCompleted(siteId, renewed.id).post().expect(200);
    expect((await billing(cookie, siteId).expect(200)).body).toMatchObject({
      state: 'active',
      interval: 'year',
    });
    // A late event of the old, ended subscription doesn't take its place.
    await sendEvent('customer.subscription.deleted', {
      id: sub.id,
      object: 'subscription',
      metadata: { siteId },
    })
      .post()
      .expect(200);
    const row = await prisma.subscription.findUniqueOrThrow({ where: { siteId } });
    expect(row.stripeSubscriptionId).toBe(renewed.id);
  });

  it('lets Stripe retry an event whose handling failed', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Retry ${run}`);
    await publish(cookie, siteId);
    const sub = remoteSubscription(siteId);
    const event = checkoutCompleted(siteId, sub.id);
    stripe.failNextRetrieve = true;
    await event.post().expect(500);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('trial');
    expect((await event.post().expect(200)).body).toEqual({ received: true, duplicate: false });
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('active');
  });

  it('ignores events it doesn’t use and subscriptions of no known site', async () => {
    expect(
      (await sendEvent('customer.created', { id: 'cus_x', object: 'customer' }).post().expect(200))
        .body,
    ).toEqual({ received: true, duplicate: false });
    const stray = remoteSubscription(randomUUID());
    await sendEvent('customer.subscription.updated', {
      id: stray.id,
      object: 'subscription',
      metadata: {},
    })
      .post()
      .expect(200);
  });
});

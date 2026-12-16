import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  ADMIN_ACTION_MESSAGES,
  ADMIN_MESSAGES,
  BILLING_MESSAGES,
  NO_EXTRA_DESIGNS,
  PUBLISH_MESSAGES,
  SUSPENDED_RETRY_AFTER_SECONDS,
  TRIAL_DAYS,
} from '@siteforge/shared';
import Stripe from 'stripe';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import {
  BillingNotConfiguredError,
  StripeGateway,
  type ProviderSubscription,
} from '../src/billing/stripe.gateway';
import { BillingDeletionService } from '../src/billing/billing-deletion.service';
import { DeletionPurgeService } from '../src/deletion/deletion-purge.service';
import type { PackType } from '../src/generated/prisma/client';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { FakeStripeGateway } from './fake-stripe';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 45 (T091–T093): the trial at the first publication, « Payer » (Checkout), the portal, the
// signed webhooks, the blocked sites, deletions and the admin panel's extension, against the local PostgreSQL 16. Stripe itself is replaced by a fake
// gateway (no network); the webhook signatures are real (`STRIPE_WEBHOOK_SECRET` set below).

const WEBHOOK_SECRET = 'whsec_e2e_billing_secret';
const DAY_MS = 24 * 60 * 60 * 1000;

describe('Subscription billing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let stripe: FakeStripeGateway;
  let dataDir: string;
  const signer = new Stripe('sk_test_e2e_signer');
  const emails: string[] = [];
  const eventIds: string[] = [];
  const adminIds: string[] = [];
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
  const checkout = (cookie: string, siteId: string, interval: unknown = 'month', ui?: unknown) =>
    http()
      .post(`/api/sites/${siteId}/billing/checkout`)
      .set('Cookie', cookie)
      .send(ui === undefined ? { interval } : { interval, ui });
  const checkoutState = (cookie: string, siteId: string) =>
    http().get(`/api/sites/${siteId}/billing/checkout`).set('Cookie', cookie);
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

  /** A published site whose free trial is over, unpaid. */
  async function blockedSite(cookie: string, businessName: string, pack: PackType = 'showcase') {
    const siteId = await newSite(cookie, businessName, pack);
    const subdomain = (await publish(cookie, siteId)).body.subdomain as string;
    await endTrial(siteId);
    return { siteId, subdomain };
  }
  const endTrial = (siteId: string) =>
    prisma.subscription.update({
      where: { siteId },
      data: { trialEndsAt: new Date(Date.now() - DAY_MS) },
    });
  const onHost = (subdomain: string, path: string) =>
    http().get(path).set('Host', `${subdomain}.localhost:3000`);
  const publicSite = (subdomain: string) => onHost(subdomain, '/api/public/site');
  /** A published site with a running paid subscription, its trial over. */
  async function paidSite(cookie: string, businessName: string) {
    const site = await blockedSite(cookie, businessName);
    const sub = remoteSubscription(site.siteId);
    await checkoutCompleted(site.siteId, sub.id).post().expect(200);
    return { ...site, sub };
  }
  const subscriptionOf = (siteId: string) =>
    prisma.subscription.findUniqueOrThrow({ where: { siteId } });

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
    await removeTestAdmins(prisma, adminIds);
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
      extraDesigns: NO_EXTRA_DESIGNS,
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
    // Stripe's hosted page (step 50: the fallback when Stripe.js can't load).
    const res = await checkout(cookie, shop, 'year', 'hosted').expect(200);
    expect(res.body).toEqual({
      ui: 'hosted',
      url: expect.stringMatching(/^https:\/\/checkout\.stripe\.test\//),
    });
    const sent = stripe.checkouts.at(-1)!;
    expect(sent).toMatchObject({ ui: 'hosted', priceId: 'price_ecommerce_year', siteId: shop });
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
    await checkoutState(intruder.cookie, siteId).expect(404);
    await portal(intruder.cookie, siteId).expect(404);
    expect(stripe.checkouts.some((c) => c.siteId === siteId)).toBe(false);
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

  it('answers the payment form’s session: client secret, publishable key, Stripe’s lines (T100)', async () => {
    const { cookie } = await newClient();
    const shop = await newSite(cookie, `Fromagerie ${run}`, 'ecommerce');
    await publish(cookie, shop);
    expect((await checkoutState(cookie, shop).expect(200)).body).toEqual({ status: 'none' });
    expect((await checkout(cookie, shop, 'month', 'iframe').expect(400)).body.message).toEqual([
      BILLING_MESSAGES.invalidUi,
    ]);

    // No `ui`: the in-builder form (Stripe's `ui_mode: 'elements'`).
    const res = await checkout(cookie, shop, 'month').expect(200);
    const sent = stripe.checkouts.at(-1)!;
    expect(res.body).toEqual({
      ui: 'elements',
      clientSecret: sent.clientSecret,
      publishableKey: 'pk_test_e2eFakePublishableKey',
      interval: 'month',
      lines: [{ kind: 'subscription', description: 'Abonnement', quantity: 1, amountCents: 4000 }],
      totalCents: 4000,
      currency: 'eur',
    });
    expect(sent).toMatchObject({ ui: 'elements', priceId: 'price_ecommerce_month', siteId: shop });
    // A bank's 3-D Secure page comes back to Step 8; no success or cancel page.
    expect(sent.returnUrl).toBe(`http://localhost:3000/?site=${shop}&paiement=retour`);
    expect(sent.successUrl).toBeUndefined();
    expect(sent.cancelUrl).toBeUndefined();
    // Never a secret key in the answer (the fake gateway has none; the real one reads only
    // STRIPE_PUBLISHABLE_KEY, `pk_…`, see stripe.gateway.spec.ts).
    expect(JSON.stringify(res.body)).not.toMatch(/(sk|rk)_(test|live)_|whsec_/);
    expect((await checkoutState(cookie, shop).expect(200)).body).toEqual({ status: 'open' });
  });

  it('expires the earlier session when the form is reopened or the period switched (T100)', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Librairie ${run}`);
    await publish(cookie, siteId);
    const sessions = () => stripe.checkouts.filter((c) => c.siteId === siteId);

    await checkout(cookie, siteId, 'month').expect(200);
    await checkout(cookie, siteId, 'month').expect(200); // closed and reopened
    const year = await checkout(cookie, siteId, 'year').expect(200); // period switched
    expect(year.body.lines[0]).toMatchObject({ kind: 'subscription', amountCents: 20000 });
    await checkout(cookie, siteId, 'year', 'hosted').expect(200); // the fallback
    expect(sessions().map((c) => c.status)).toEqual(['expired', 'expired', 'expired', 'open']);
    const row = await prisma.subscription.findUniqueOrThrow({ where: { siteId } });
    expect(row.stripeCheckoutSessionId).toBe(sessions().at(-1)!.id);
  });

  it('never opens a second payment once the earlier session is paid (T100)', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Atelier ${run}`);
    await publish(cookie, siteId);
    await checkout(cookie, siteId).expect(200);
    const session = stripe.checkouts.at(-1)!;

    // Paid (3-D Secure passed, back on Step 8), the webhook not here yet.
    const sub = remoteSubscription(siteId);
    session.status = 'complete';
    session.subscriptionId = sub.id;
    expect((await checkoutState(cookie, siteId).expect(200)).body).toEqual({ status: 'complete' });
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('trial');
    expect((await checkout(cookie, siteId).expect(409)).body.message).toBe(
      BILLING_MESSAGES.checkoutCompleted,
    );
    expect(stripe.checkouts.filter((c) => c.siteId === siteId)).toHaveLength(1);

    // The webhook: active, and « Payer » is the portal's job.
    await checkoutCompleted(siteId, sub.id).post().expect(200);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('active');
    expect((await checkout(cookie, siteId).expect(409)).body.message).toBe(
      BILLING_MESSAGES.alreadyActive,
    );
  });

  it('answers 503 for the form without a publishable key, creating nothing at Stripe', async () => {
    const { cookie } = await newClient();
    const siteId = await newSite(cookie, `Sans clé ${run}`);
    await publish(cookie, siteId);
    const spy = jest.spyOn(stripe, 'publishableKey').mockImplementation(() => {
      throw new BillingNotConfiguredError('STRIPE_PUBLISHABLE_KEY is not set');
    });
    try {
      expect((await checkout(cookie, siteId).expect(503)).body.message).toBe(
        BILLING_MESSAGES.notConfigured,
      );
      expect(stripe.checkouts.some((c) => c.siteId === siteId)).toBe(false);
      // The hosted page doesn't need it.
      await checkout(cookie, siteId, 'month', 'hosted').expect(200);
    } finally {
      spy.mockRestore();
    }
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

  it('blocks every page and public route of a site whose trial ended unpaid (T093)', async () => {
    const { cookie } = await newClient();
    const { siteId, subdomain } = await blockedSite(cookie, `Primeur ${run}`, 'ecommerce');
    // The blocked site's link opens Step 8's payment modal at once (step 50).
    const ownerUrl = `http://localhost:3000/?site=${siteId}&paiement=payer`;

    const neutral = await publicSite(subdomain).expect(503);
    expect(neutral.body).toEqual({
      statusCode: 503,
      error: 'Service Unavailable',
      message: PUBLISH_MESSAGES.siteSuspended,
      code: 'site-unavailable',
      ownerUrl,
    });
    for (const path of [
      '/',
      '/contact',
      '/boutique',
      `/produit/${randomUUID()}`,
      '/panier',
      '/mentions-legales',
    ]) {
      const page = await onHost(subdomain, path).expect(503);
      expect(page.headers['retry-after']).toBe(String(SUSPENDED_RETRY_AFTER_SECONDS));
      expect(page.headers['cache-control']).toBe('no-store');
      expect(page.headers['content-security-policy']).toContain("default-src 'none'");
      expect(page.text).toContain('Ce site est momentanément indisponible');
      expect(page.text).toContain(
        `<a href="${ownerUrl.replace('&', '&amp;')}">Réactiver le site</a>`,
      );
      // Neutral: nothing about the client's billing, nor their business.
      expect(page.text).not.toMatch(/abonnement|impayé|Primeur/i);
    }

    // The public routes by site id: 404 like an unpublished site, but not for the owner's preview.
    const other = await newClient();
    const base = `/api/public/sites/${siteId}`;
    const message = { name: 'Zoé', email: 'zoe@example.com', message: 'Êtes-vous ouverts ?' };
    const contact = () => http().post(`/api/public/sites/${siteId}/contact`).send(message);
    await http().get(`${base}/catalogue`).expect(404);
    await http().get(`${base}/catalogue`).set('Cookie', other.cookie).expect(404);
    await http().post(`${base}/orders`).send({}).expect(404);
    await http()
      .post(`${base}/account/login`)
      .send({ email: 'zoe@example.com', password: 'motdepasse' })
      .expect(404);
    await contact().expect(404);
    await http().get(`${base}/catalogue`).set('Cookie', cookie).expect(200);
    await contact().set('Cookie', cookie).expect(201);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('blocked');

    // Republishing doesn't unblock it.
    await publish(cookie, siteId);
    await publicSite(subdomain).expect(503);

    // Paying does, at once and without publishing again.
    const sub = remoteSubscription(siteId);
    await checkoutCompleted(siteId, sub.id).post().expect(200);
    await publicSite(subdomain).expect(200);
    await http().get(`${base}/catalogue`).expect(200);
    await contact().expect(201);

    // The paid period ends without renewal: blocked again.
    stripe.subscriptions.set(sub.id, { ...sub, status: 'canceled' });
    await sendEvent('customer.subscription.deleted', {
      id: sub.id,
      object: 'subscription',
      metadata: { siteId },
    })
      .post()
      .expect(200);
    await publicSite(subdomain).expect(503);

    // Unpublished: « Site introuvable », like any draft.
    await http().post(`/api/sites/${siteId}/unpublish`).set('Cookie', cookie).expect(200);
    await publicSite(subdomain).expect(404);
  });

  it('cancels the subscription of a deleted site at the period end, and takes it back on restore', async () => {
    const { cookie } = await newClient();
    const { siteId, sub } = await paidSite(cookie, `Menuiserie ${run}`);
    const trialEndsAt = (await subscriptionOf(siteId)).trialEndsAt;
    const remove = () => http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);
    const restore = () =>
      http().post(`/api/sites/${siteId}/restore`).set('Cookie', cookie).expect(200);

    await remove();
    expect(stripe.subscriptions.get(sub.id)?.cancelAtPeriodEnd).toBe(true);
    expect(await subscriptionOf(siteId)).toMatchObject({
      cancelAtPeriodEnd: true,
      canceledByDeletion: true,
    });
    await restore();
    expect(stripe.subscriptions.get(sub.id)?.cancelAtPeriodEnd).toBe(false);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('active');
    // No new trial.
    expect((await subscriptionOf(siteId)).trialEndsAt).toEqual(trialEndsAt);

    // Cancelled by the client in the portal first: deleting and restoring leaves it cancelled.
    await stripe.setCancelAtPeriodEnd(sub.id, true);
    await sendEvent('customer.subscription.updated', {
      id: sub.id,
      object: 'subscription',
      metadata: { siteId },
    })
      .post()
      .expect(200);
    await remove();
    await restore();
    expect(stripe.subscriptions.get(sub.id)?.cancelAtPeriodEnd).toBe(true);
    expect((await billing(cookie, siteId).expect(200)).body.state).toBe('canceled');
  });

  it('restores an unpaid site without a new trial: still blocked once published', async () => {
    const { cookie } = await newClient();
    const { siteId, subdomain } = await blockedSite(cookie, `Serrurier ${run}`);
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);
    await http().post(`/api/sites/${siteId}/restore`).set('Cookie', cookie).expect(200);
    await publish(cookie, siteId);
    await publicSite(subdomain).expect(503);
  });

  it('does the same for a deleted and restored account', async () => {
    const { cookie, clientId } = await newClient();
    const kept = await paidSite(cookie, `Toiture ${run}`);
    const alone = await paidSite(cookie, `Peinture ${run}`);
    await http().delete(`/api/sites/${alone.siteId}`).set('Cookie', cookie).expect(204);
    const { email } = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    const password = 'motdepasse-solide';
    await http().delete('/api/auth/account').set('Cookie', cookie).send({ password }).expect(204);
    expect(stripe.subscriptions.get(kept.sub.id)?.cancelAtPeriodEnd).toBe(true);

    await http().post('/api/auth/restore').send({ email, password }).expect(200);
    expect(stripe.subscriptions.get(kept.sub.id)?.cancelAtPeriodEnd).toBe(false);
    // The site deleted on its own before stays deleted, and cancelled.
    expect(stripe.subscriptions.get(alone.sub.id)?.cancelAtPeriodEnd).toBe(true);
  });

  it('deletes a site while Stripe is down, then cancels later and before the purge', async () => {
    const { cookie } = await newClient();
    const { siteId, sub } = await paidSite(cookie, `Vitrier ${run}`);
    stripe.down = true;
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);
    expect((await subscriptionOf(siteId)).cancelAtPeriodEnd).toBe(false);

    // Past the recovery window, still down: the site waits, or its subscription would go on.
    await prisma.site.update({
      where: { id: siteId },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    const purge = app.get(DeletionPurgeService);
    await purge.purge();
    expect(await prisma.site.count({ where: { id: siteId } })).toBe(1);

    // Stripe answers again: the daily job cancels it, then the purge ends it and erases the site.
    stripe.down = false;
    const deletion = app.get(BillingDeletionService);
    expect(await deletion.cancelMissed()).toBeGreaterThanOrEqual(1);
    expect(stripe.subscriptions.get(sub.id)?.cancelAtPeriodEnd).toBe(true);
    await purge.purge();
    expect(await prisma.site.count({ where: { id: siteId } })).toBe(0);
    expect(stripe.subscriptions.get(sub.id)?.status).toBe('canceled');
    // The row stays, without its site: the business name keeps its used trial.
    const left = await prisma.subscription.findUniqueOrThrow({
      where: { stripeSubscriptionId: sub.id },
    });
    expect(left).toMatchObject({ siteId: null, status: 'canceled' });
  });

  it('shows the billing on the admin panel and extends a trial, logged (T093)', async () => {
    const admin = await createTestAdmin(prisma);
    adminIds.push(admin.id);
    const login = await http()
      .post('/api/admin/auth/login')
      .send({ email: admin.email, password: admin.password })
      .expect(200);
    const asAdmin = adminCookie(login);
    const { cookie, clientId } = await newClient();
    const { siteId, subdomain } = await blockedSite(cookie, `Cordonnier ${run}`);
    const extend = (id: string, body: object) =>
      http().post(`/api/admin/sites/${id}/extend-trial`).set('Cookie', asAdmin).send(body);

    const list = await http()
      .get(`/api/admin/sites?q=${encodeURIComponent(`Cordonnier ${run}`)}`)
      .set('Cookie', asAdmin)
      .expect(200);
    expect(list.body.items[0]).toMatchObject({ id: siteId, billingState: 'blocked' });

    // Admin session only, then the checks.
    await http()
      .post(`/api/admin/sites/${siteId}/extend-trial`)
      .set('Cookie', cookie)
      .send({ days: 3, reason: 'Essai' })
      .expect(401);
    for (const days of [0, 31, 1.5, '3', undefined]) {
      const res = await extend(siteId, { days, reason: 'Bêta' }).expect(400);
      expect(res.body.message).toContain(ADMIN_MESSAGES.extensionDaysInvalid);
    }
    expect((await extend(siteId, { days: 3, reason: '  ' }).expect(400)).body.message).toContain(
      ADMIN_MESSAGES.reasonRequired,
    );
    await extend(randomUUID(), { days: 3, reason: 'Bêta' }).expect(404);

    // Blocked since yesterday: 3 days from now, and the site is back at once.
    await publicSite(subdomain).expect(503);
    const before = Date.now();
    const card = await extend(siteId, { days: 3, reason: ' Cliente de la bêta ' }).expect(200);
    expect(card.body.billing).toMatchObject({ state: 'trial', subscriptionReference: null });
    const end = new Date(card.body.billing.trialEndsAt as string).getTime();
    expect(end).toBeGreaterThanOrEqual(before + 3 * DAY_MS);
    expect(end).toBeLessThanOrEqual(Date.now() + 3 * DAY_MS);
    await publicSite(subdomain).expect(200);
    // Still running: from its current end.
    const again = await extend(siteId, { days: 1, reason: 'Encore un jour' }).expect(200);
    expect(new Date(again.body.billing.trialEndsAt as string).getTime()).toBe(end + DAY_MS);

    const log = await prisma.adminAction.findMany({
      where: { adminId: admin.id, action: 'site.extend-trial' },
      orderBy: { createdAt: 'asc' },
    });
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({
      clientId,
      siteId,
      details: { reason: 'Cliente de la bêta', days: 3, trialEndsAt: new Date(end).toISOString() },
    });

    // Paid: Stripe's reference is shown, nothing left to extend.
    const sub = remoteSubscription(siteId);
    await checkoutCompleted(siteId, sub.id).post().expect(200);
    const page = await http()
      .get(`/api/admin/clients/${clientId}`)
      .set('Cookie', asAdmin)
      .expect(200);
    expect(page.body.sites[0].billing).toEqual({
      state: 'active',
      trialEndsAt: again.body.billing.trialEndsAt,
      currentPeriodEnd: sub.currentPeriodEnd!.toISOString(),
      interval: 'month',
      subscriptionReference: sub.id,
      extraDesigns: NO_EXTRA_DESIGNS,
    });
    expect((await extend(siteId, { days: 3, reason: 'Trop tard' }).expect(409)).body.message).toBe(
      ADMIN_ACTION_MESSAGES.noTrialToExtend,
    );
    // Never published, then deleted: refused too.
    const draft = await newSite(cookie, `Jamais ${run}`);
    await extend(draft, { days: 3, reason: 'Essai' }).expect(409);
    await http().delete(`/api/sites/${draft}`).set('Cookie', cookie).expect(204);
    expect((await extend(draft, { days: 3, reason: 'Essai' }).expect(409)).body.message).toBe(
      ADMIN_ACTION_MESSAGES.siteDeleted,
    );
  });
});

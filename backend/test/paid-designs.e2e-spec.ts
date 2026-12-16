import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  DESIGN_MESSAGES,
  FREE_CUSTOM_DESIGNS,
  type BillingCheckoutForm,
  type SiteBillingResponse,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import Stripe from 'stripe';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { BillingDeletionService } from '../src/billing/billing-deletion.service';
import { StripeGateway, type ProviderSubscription } from '../src/billing/stripe.gateway';
import { DESIGN_GENERATOR, type DesignGenerator } from '../src/designs/design-generator.types';
import { DesignsService } from '../src/designs/designs.service';
import { DesignQualityService } from '../src/designs/quality/design-quality.service';
import { StubDesignGenerator } from '../src/designs/stub/stub-design.generator';
import { GeneratorError } from '../src/generation/gemini/gemini.generator';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TERMS } from './auth-fixtures';
import { FakeStripeGateway } from './fake-stripe';
import { v2Sample } from './plan-fixtures';

// Step 47 (T095, spec docs/spec/abonnement.md § 7): from a site's 4th successful design, each AI
// design costs the Stripe price `STRIPE_PRICE_EXTRA_DESIGN`, on the subscription's invoice: the
// first « Payer » takes the pending ones as one Checkout line, a running subscription gets an
// invoice item per design for its next renewal. Stripe is the in-memory fake; the webhook
// signatures are real. Local PostgreSQL 16, DATA_DIR in a temporary folder.

const WEBHOOK_SECRET = 'whsec_e2e_paid_designs';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The stub's designs, unless a test makes the next generations fail. */
class SwitchableGenerator implements DesignGenerator {
  readonly name = 'stub' as const;
  readonly model = 'stub';
  readonly stub = new StubDesignGenerator();
  failing = false;

  generate(...args: Parameters<DesignGenerator['generate']>): Promise<unknown> {
    if (this.failing) return Promise.reject(new GeneratorError('Gemini request failed (HTTP 400)'));
    return this.stub.generate(args[0]);
  }
}

/** The browser checks always pass (the real ones run in `design-quality.spec.ts`). */
const quality = {
  check: () =>
    Promise.resolve({
      mode: 'browser',
      passed: true,
      runtime: true,
      checkedAt: new Date().toISOString(),
      durationMs: 1,
      pages: [],
      problems: [],
    }),
};

describe('Paid extra AI designs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let designs: DesignsService;
  let stripe: FakeStripeGateway;
  let dataDir: string;
  const generator = new SwitchableGenerator();
  const signer = new Stripe('sk_test_e2e_signer');
  const emails: string[] = [];
  const eventIds: string[] = [];
  const run = randomUUID().slice(0, 8);
  const previousEnv = {
    DATA_DIR: process.env.DATA_DIR,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  };

  const http = () => request(app.getHttpServer());

  /** A client and a site with a plan, whose 3 free designs are used. */
  async function siteWithFreeDesignsUsed(): Promise<{
    cookie: string;
    clientId: string;
    siteId: string;
  }> {
    const email = `paid-designs-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client designs', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const cookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    const name = `Fleuriste ${randomUUID().slice(0, 6)}`;
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name, pack: 'showcase' })
      .expect(201);
    const siteId = site.body.id as string;
    await plans.savePlan(siteId, { ...v2Sample(), businessName: name });
    await prisma.site.update({
      where: { id: siteId },
      data: { customDesignCount: FREE_CUSTOM_DESIGNS },
    });
    return { cookie, clientId: res.body.id as string, siteId };
  }

  const publish = (cookie: string, siteId: string) =>
    http().post(`/api/sites/${siteId}/publish`).set('Cookie', cookie).expect(200);

  /** One extra design, confirmed; waits until it is ready or failed. */
  async function extraDesign(cookie: string, siteId: string): Promise<SiteDesignsResponse> {
    await http()
      .post(`/api/sites/${siteId}/designs`)
      .set('Cookie', cookie)
      .send({ confirm: true })
      .expect(202);
    await designs.settled();
    return list(cookie, siteId);
  }

  async function list(cookie: string, siteId: string): Promise<SiteDesignsResponse> {
    return (await http().get(`/api/sites/${siteId}/designs`).set('Cookie', cookie).expect(200))
      .body as SiteDesignsResponse;
  }

  async function billing(cookie: string, siteId: string): Promise<SiteBillingResponse> {
    return (await http().get(`/api/sites/${siteId}/billing`).set('Cookie', cookie).expect(200))
      .body as SiteBillingResponse;
  }

  const checkout = (cookie: string, siteId: string) =>
    http()
      .post(`/api/sites/${siteId}/billing/checkout`)
      .set('Cookie', cookie)
      .send({ interval: 'month' })
      .expect(200);

  const billingOf = async (siteId: string) =>
    (
      await prisma.siteDesign.findMany({
        where: { siteId },
        orderBy: { createdAt: 'asc' },
        select: { status: true, billing: true, priceCents: true },
      })
    ).map((d) => `${d.status}:${d.billing}${d.priceCents === null ? '' : `:${d.priceCents}`}`);

  /** A Stripe event, signed like Stripe does, posted to the webhook. */
  function sendEvent(type: string, object: Record<string, unknown>) {
    const id = `evt_${run}_${randomUUID().slice(0, 8)}`;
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
    return () =>
      http()
        .post('/api/webhooks/billing')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(payload)
        .expect(200);
  }

  /** Stripe made the subscription of a paid Checkout session. */
  async function remoteSubscription(clientId: string, siteId: string) {
    const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    const sub: ProviderSubscription = {
      id: `sub_${run}_${randomUUID().slice(0, 8)}`,
      customerId: client.stripeCustomerId!,
      status: 'active',
      priceId: 'price_showcase_month',
      interval: 'month',
      currentPeriodEnd: new Date(Date.now() + 30 * DAY_MS),
      cancelAtPeriodEnd: false,
      siteId,
    };
    stripe.subscriptions.set(sub.id, sub);
    return sub;
  }

  const checkoutCompleted = (sessionId: string, siteId: string, subscriptionId: string) =>
    sendEvent('checkout.session.completed', {
      id: sessionId,
      object: 'checkout.session',
      mode: 'subscription',
      subscription: subscriptionId,
      client_reference_id: siteId,
      metadata: { siteId },
    });

  const invoicePaid = (invoiceId: string, siteId: string, subscriptionId: string) =>
    sendEvent('invoice.paid', {
      id: invoiceId,
      object: 'invoice',
      parent: {
        type: 'subscription_details',
        subscription_details: { subscription: subscriptionId, metadata: { siteId } },
      },
    });

  /** A published site paid through « Payer » (the first Checkout), with no extra design. */
  async function paidSite() {
    const site = await siteWithFreeDesignsUsed();
    await publish(site.cookie, site.siteId);
    await checkout(site.cookie, site.siteId);
    const session = stripe.checkouts.at(-1)!;
    const sub = await remoteSubscription(site.clientId, site.siteId);
    await checkoutCompleted(session.id, site.siteId, sub.id)();
    return { ...site, sub };
  }

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-paid-designs-'));
    process.env.DATA_DIR = dataDir;
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    stripe = new FakeStripeGateway(new ConfigService());
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StripeGateway)
      .useValue(stripe)
      .overrideProvider(DESIGN_GENERATOR)
      .useValue(generator)
      .overrideProvider(DesignQualityService)
      .useValue(quality)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    designs = app.get(DesignsService);
  });

  afterEach(() => {
    generator.failing = false;
    stripe.invoiceItemsDown = false;
    stripe.extraPrice = { id: 'price_extra_design', amountCents: 100, currency: 'eur' };
  });

  afterAll(async () => {
    await designs.settled();
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await prisma.billingEvent.deleteMany({ where: { id: { in: eventIds } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('charges only a successful extra design, and the trial takes it into the first « Payer »', async () => {
    const { cookie, clientId, siteId } = await siteWithFreeDesignsUsed();
    await publish(cookie, siteId);

    // The modal's price comes from Stripe; a failed try costs nothing.
    expect((await list(cookie, siteId)).extraPrice).toEqual({ amountCents: 100, currency: 'eur' });
    generator.failing = true;
    await extraDesign(cookie, siteId);
    generator.failing = false;
    await extraDesign(cookie, siteId);
    const after = await extraDesign(cookie, siteId);
    expect(await billingOf(siteId)).toEqual([
      'failed:free',
      'ready:pending:100',
      'ready:pending:100',
    ]);
    expect(after.usedCount).toBe(FREE_CUSTOM_DESIGNS + 2);
    expect(after.extraDesigns).toMatchObject({ toBill: 2, toBillCents: 200, invoiced: 0, paid: 0 });
    expect((await billing(cookie, siteId)).extraDesigns.toBill).toBe(2);
    // Nothing reaches Stripe during the trial.
    expect(stripe.invoiceItemCalls).toBe(0);

    // « Payer »: the subscription and the 2 designs, one Checkout total; the payment form
    // (step 50) shows Stripe's lines and total.
    const form = (await checkout(cookie, siteId)).body as BillingCheckoutForm;
    const session = stripe.checkouts.at(-1)!;
    expect(session.extraDesigns).toEqual({ priceId: 'price_extra_design', quantity: 2 });
    expect(form.lines).toEqual([
      { kind: 'subscription', description: 'Abonnement', quantity: 1, amountCents: 2000 },
      {
        kind: 'extra-designs',
        description: 'Design IA supplémentaire',
        quantity: 2,
        amountCents: 200,
      },
    ]);
    expect(form.totalCents).toBe(2200);
    expect(form.totalCents).toBe(session.totalCents);

    // A design made while the page is open isn't on it: it goes to the next invoice.
    await extraDesign(cookie, siteId);
    const sub = await remoteSubscription(clientId, siteId);
    const completed = checkoutCompleted(session.id, siteId, sub.id);
    await completed();
    expect(await billingOf(siteId)).toEqual([
      'failed:free',
      'ready:paid:100',
      'ready:paid:100',
      'ready:invoiced:100',
    ]);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);

    // The same event again changes nothing (`billing_event`).
    await completed();
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);
    expect((await billing(cookie, siteId)).extraDesigns).toMatchObject({
      toBill: 1,
      invoiced: 1,
      paid: 2,
    });
  });

  it('puts each extra design of a running subscription on its next renewal invoice, once', async () => {
    const { cookie, siteId, sub } = await paidSite();
    expect(stripe.checkouts.at(-1)!.extraDesigns).toBeNull();
    for (let i = 0; i < 3; i++) await extraDesign(cookie, siteId);
    expect(await billingOf(siteId)).toEqual(Array(3).fill('ready:invoiced:100'));
    const items = stripe.pendingItemsOf(sub.id);
    expect(items).toHaveLength(3);
    expect(items.every((i) => i.priceId === 'price_extra_design')).toBe(true);

    // Reading the billing again adds nothing.
    await billing(cookie, siteId);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(3);

    // The renewal: one invoice with the 3 lines, paid; the event twice.
    const { invoiceId } = stripe.renew(sub.id);
    const paid = invoicePaid(invoiceId, siteId, sub.id);
    await paid();
    await paid();
    expect(await billingOf(siteId)).toEqual(Array(3).fill('ready:paid:100'));

    // The next design goes on the following invoice.
    await extraDesign(cookie, siteId);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);
  });

  it('keeps a design pending while Stripe is down, then sends it once, without a duplicate', async () => {
    const { cookie, siteId, sub } = await paidSite();
    stripe.invoiceItemsDown = true;
    await extraDesign(cookie, siteId);
    expect(await billingOf(siteId)).toEqual(['ready:pending:100']);

    stripe.invoiceItemsDown = false;
    await billing(cookie, siteId);
    await billing(cookie, siteId);
    expect(await billingOf(siteId)).toEqual(['ready:invoiced:100']);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);

    // A retry that finds the item Stripe made (the idempotency key forgotten) reuses it.
    const design = await prisma.siteDesign.findFirstOrThrow({ where: { siteId } });
    await prisma.siteDesign.update({
      where: { id: design.id },
      data: { billing: 'pending', stripeInvoiceItemId: null },
    });
    const calls = stripe.invoiceItemCalls;
    await billing(cookie, siteId);
    expect(stripe.invoiceItemCalls).toBe(calls);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);
    expect(await billingOf(siteId)).toEqual(['ready:invoiced:100']);
  });

  it('frees the designs of an expired Checkout page, and a new « Payer » expires the open one', async () => {
    const { cookie, siteId } = await siteWithFreeDesignsUsed();
    await publish(cookie, siteId);
    await extraDesign(cookie, siteId);
    await checkout(cookie, siteId);
    const first = stripe.checkouts.at(-1)!;
    await checkout(cookie, siteId);
    const second = stripe.checkouts.at(-1)!;
    expect(first.status).toBe('expired');
    expect(second.extraDesigns).toEqual({ priceId: 'price_extra_design', quantity: 1 });
    // Reopened again (step 50: closing the payment form and opening it): still once, on the
    // newest session only.
    await checkout(cookie, siteId);
    const third = stripe.checkouts.at(-1)!;
    expect(second.status).toBe('expired');
    expect(third.extraDesigns).toEqual({ priceId: 'price_extra_design', quantity: 1 });
    expect(stripe.checkouts.filter((c) => c.siteId === siteId && c.status === 'open')).toEqual([
      third,
    ]);
    const design = await prisma.siteDesign.findFirstOrThrow({ where: { siteId, status: 'ready' } });
    expect(design.stripeCheckoutSessionId).toBe(third.id);
  });

  it('refuses an extra design in the past_due, canceled and blocked states, and without a price', async () => {
    const { cookie, siteId, sub } = await paidSite();
    const refused = async (status: number) =>
      (
        await http()
          .post(`/api/sites/${siteId}/designs`)
          .set('Cookie', cookie)
          .send({ confirm: true })
          .expect(status)
      ).body.message as string;

    await prisma.subscription.update({ where: { siteId }, data: { status: 'past_due' } });
    expect((await list(cookie, siteId)).extraRefusal).toBe('past_due');
    expect(await refused(409)).toBe(DESIGN_MESSAGES.extraRefused.past_due);

    await prisma.subscription.update({
      where: { siteId },
      data: { status: 'active', cancelAtPeriodEnd: true },
    });
    expect(await refused(409)).toBe(DESIGN_MESSAGES.extraRefused.canceled);

    // Ended, and the trial long over: blocked.
    await prisma.subscription.update({
      where: { siteId },
      data: {
        status: 'canceled',
        cancelAtPeriodEnd: false,
        trialEndsAt: new Date(Date.now() - DAY_MS),
      },
    });
    expect(await refused(409)).toBe(DESIGN_MESSAGES.extraRefused.blocked);

    await prisma.subscription.update({
      where: { siteId },
      data: { status: 'active', stripeSubscriptionId: sub.id },
    });
    stripe.extraPrice = null;
    expect((await list(cookie, siteId)).extraRefusal).toBe('unavailable');
    expect(await refused(503)).toBe(DESIGN_MESSAGES.extraRefused.unavailable);
    expect(await prisma.siteDesign.count({ where: { siteId } })).toBe(0);
  });

  it('deletes the lines Stripe never invoiced before the purge', async () => {
    const { cookie, siteId, sub } = await paidSite();
    await extraDesign(cookie, siteId);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(1);
    await expect(app.get(BillingDeletionService).beforePurge({ siteId })).resolves.toBe(true);
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(0);
  });

  it('moves lines left on an ended subscription to the reactivation « Payer »', async () => {
    const { cookie, siteId, sub } = await paidSite();
    await extraDesign(cookie, siteId);
    // The subscription ended unpaid, the trial is long over: blocked.
    stripe.subscriptions.set(sub.id, { ...stripe.subscriptions.get(sub.id)!, status: 'canceled' });
    await prisma.subscription.update({
      where: { siteId },
      data: { status: 'canceled', trialEndsAt: new Date(Date.now() - DAY_MS) },
    });
    expect((await billing(cookie, siteId)).state).toBe('blocked');

    await checkout(cookie, siteId);
    expect(stripe.checkouts.at(-1)!.extraDesigns).toEqual({
      priceId: 'price_extra_design',
      quantity: 1,
    });
    expect(stripe.pendingItemsOf(sub.id)).toHaveLength(0);
    expect(await billingOf(siteId)).toEqual(['ready:pending:100']);
  });
});

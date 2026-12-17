import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  SHOP_PAYMENT_MESSAGES,
  type ManageOrderDetail,
  type PlacedShopOrder,
} from '@siteforge/shared';
import Stripe from 'stripe';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShopPaymentsGateway } from '../src/shop-payments/shop-payments.gateway';
import { TERMS } from './auth-fixtures';
import { FakeShopGateway } from './fake-shop-gateway';

// Step 28, part B (T058): Stripe Connect's webhooks for the shops. The payloads are signed like
// Stripe does with a test secret; the gateway is the scripted fake, so `npm test` never reaches
// Stripe. Each event is handled once; an event of another connected account changes nothing.

const WEBHOOK_SECRET = 'whsec_e2e_shop_payments_secret';
const CUSTOMER = {
  name: 'Camille Durand',
  email: 'camille@example.fr',
  phone: '06 12 34 56 78',
  address: '12 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
};

describe('Shop payment webhooks (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const gateway = new FakeShopGateway();
  const signer = new Stripe('sk_test_signer_only');
  const emails: string[] = [];
  const eventIds: string[] = [];
  const previousSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  let cookie: string;
  let ip = 0;

  const http = () => request(app.getHttpServer());

  /** A Connect event on `account`, signed with `secret`. */
  function signed(
    type: string,
    object: Record<string, unknown>,
    account: string | null,
    options: { id?: string; secret?: string } = {},
  ) {
    const id = options.id ?? `evt_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
    eventIds.push(id);
    const payload = JSON.stringify({
      id,
      object: 'event',
      type,
      ...(account ? { account } : {}),
      api_version: '2026-11-18.endive',
      created: Math.floor(Date.now() / 1000),
      data: { object },
    });
    const signature = signer.webhooks.generateTestHeaderString({
      payload,
      secret: options.secret ?? WEBHOOK_SECRET,
    });
    return { id, payload, signature };
  }

  const post = (event: { payload: string; signature: string }) =>
    http()
      .post('/api/webhooks/shop-payments')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', event.signature)
      .send(event.payload);

  const send = (type: string, object: Record<string, unknown>, account: string | null) =>
    post(signed(type, object, account));

  const session = (id: string, fields: Record<string, unknown>) => ({
    id,
    object: 'checkout.session',
    mode: 'payment',
    status: 'complete',
    payment_status: 'paid',
    payment_intent: null,
    metadata: {},
    ...fields,
  });

  async function newClient(): Promise<string> {
    const email = `webhooks-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client webhooks', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /** A published shop taking online payments, one product (stock 5). */
  async function onlineShop() {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Épicerie Lumière', pack: 'ecommerce' })
      .expect(201);
    const siteId = res.body.id as string;
    const accountId = `acct_fake_${randomUUID().slice(0, 8)}`;
    await prisma.site.update({
      where: { id: siteId },
      data: {
        status: 'published',
        subdomain: `hook-${randomUUID().slice(0, 12)}`,
        stripeAccountId: accountId,
        stripeChargesEnabled: true,
        paymentOnlineEnabled: true,
      },
    });
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Épicerie' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Confiture', categoryId: category.body.id, price: 10.55, stock: 5 })
      .expect(201);
    return { siteId, accountId, productId: product.body.id as string };
  }

  /** An online order of 2, pending, with its Checkout session id. */
  async function pendingOrder(shop: { siteId: string; productId: string }) {
    const placed = (
      await http()
        .post(`/api/public/sites/${shop.siteId}/orders`)
        .set('X-Forwarded-For', `198.51.100.${++ip}`)
        .send({
          customer: CUSTOMER,
          items: [{ productId: shop.productId, quantity: 2 }],
          paymentMethod: 'online',
        })
        .expect(201)
    ).body as PlacedShopOrder;
    const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    return { orderId: placed.id, sessionId: row.stripeCheckoutSessionId! };
  }

  const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
  const stockOf = async (productId: string) =>
    (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock;

  beforeAll(async () => {
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ShopPaymentsGateway)
      .useValue(gateway)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    cookie = await newClient();
  });

  afterAll(async () => {
    await prisma.shopPaymentEvent.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    if (previousSecret === undefined) delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    else process.env.STRIPE_CONNECT_WEBHOOK_SECRET = previousSecret;
  });

  describe('signature', () => {
    it('refuses an unsigned event, a forged one and one signed with another secret', async () => {
      const { payload } = signed('account.updated', { id: 'acct_x' }, 'acct_x');
      await http()
        .post('/api/webhooks/shop-payments')
        .set('Content-Type', 'application/json')
        .send(payload)
        .expect(400)
        .expect((r) => expect(r.body.message).toBe(SHOP_PAYMENT_MESSAGES.invalidSignature));
      await post({ payload, signature: 't=1,v1=deadbeef' }).expect(400);
      // The subscription's endpoint secret is not this one.
      await post(
        signed('account.updated', { id: 'acct_x' }, 'acct_x', { secret: 'whsec_other' }),
      ).expect(400);
      // A signed body changed afterwards.
      const event = signed('account.updated', { id: 'acct_x' }, 'acct_x');
      await post({
        payload: event.payload.replace('acct_x', 'acct_y'),
        signature: event.signature,
      }).expect(400);
    });

    it('needs no session and answers 200 for an event it doesn’t use', async () => {
      const res = await send('payout.paid', { id: 'po_1' }, 'acct_unknown').expect(200);
      expect(res.body).toEqual({ received: true, duplicate: false });
    });
  });

  describe('payments', () => {
    it('marks the order paid once, whatever the replays', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      const event = signed(
        'checkout.session.completed',
        session(sessionId, { payment_intent: 'pi_test_paid' }),
        shop.accountId,
      );
      expect((await post(event).expect(200)).body).toEqual({ received: true, duplicate: false });
      const paid = await orderRow(orderId);
      expect(paid).toMatchObject({
        paymentStatus: 'paid',
        status: 'new',
        stripePaymentIntentId: 'pi_test_paid',
      });
      expect(paid.paidAt).not.toBeNull();

      // The same event again: nothing happens.
      expect((await post(event).expect(200)).body).toEqual({ received: true, duplicate: true });
      // Another event saying the same thing (Stripe's async event): the date stays.
      await send(
        'checkout.session.async_payment_succeeded',
        session(sessionId, { payment_intent: 'pi_test_paid' }),
        shop.accountId,
      ).expect(200);
      expect((await orderRow(orderId)).paidAt).toEqual(paid.paidAt);
      expect(await stockOf(shop.productId)).toBe(3);
    });

    it('ignores a session sent by another connected account', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      await send('checkout.session.completed', session(sessionId, {}), 'acct_someone_else').expect(
        200,
      );
      await send('checkout.session.completed', session(sessionId, {}), null).expect(200);
      expect((await orderRow(orderId)).paymentStatus).toBe('pending');
    });

    it('waits for a delayed payment, then marks it paid', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      await send(
        'checkout.session.completed',
        session(sessionId, { payment_status: 'unpaid' }),
        shop.accountId,
      ).expect(200);
      expect((await orderRow(orderId)).paymentStatus).toBe('pending');
      await send(
        'checkout.session.async_payment_succeeded',
        session(sessionId, { payment_intent: 'pi_test_sepa' }),
        shop.accountId,
      ).expect(200);
      expect(await orderRow(orderId)).toMatchObject({
        paymentStatus: 'paid',
        stripePaymentIntentId: 'pi_test_sepa',
      });
    });

    it('cancels the order and puts the stock back once when a delayed payment fails', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      const failed = session(sessionId, { payment_status: 'unpaid' });
      await send('checkout.session.async_payment_failed', failed, shop.accountId).expect(200);
      await send('checkout.session.async_payment_failed', failed, shop.accountId).expect(200);
      expect(await orderRow(orderId)).toMatchObject({
        paymentStatus: 'failed',
        status: 'cancelled',
      });
      expect(await stockOf(shop.productId)).toBe(5);
    });

    it('cancels the order and puts the stock back once when the session expires', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      const expired = session(sessionId, { status: 'expired', payment_status: 'unpaid' });
      await send('checkout.session.expired', expired, shop.accountId).expect(200);
      await send('checkout.session.expired', expired, shop.accountId).expect(200);
      expect(await orderRow(orderId)).toMatchObject({
        paymentStatus: 'failed',
        status: 'cancelled',
      });
      expect(await stockOf(shop.productId)).toBe(5);
      const history = await prisma.orderStatusChange.findMany({ where: { orderId } });
      expect(history).toHaveLength(1);
    });

    it('marks a fully refunded payment « Remboursée », not a partial refund', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      await send(
        'checkout.session.completed',
        session(sessionId, { payment_intent: `pi_${orderId.slice(0, 8)}` }),
        shop.accountId,
      ).expect(200);
      const charge = { id: 'ch_1', object: 'charge', payment_intent: `pi_${orderId.slice(0, 8)}` };
      await send('charge.refunded', { ...charge, refunded: false }, shop.accountId).expect(200);
      expect((await orderRow(orderId)).paymentStatus).toBe('paid');
      await send('charge.refunded', { ...charge, refunded: true }, 'acct_someone_else').expect(200);
      expect((await orderRow(orderId)).paymentStatus).toBe('paid');
      await send('charge.refunded', { ...charge, refunded: true }, shop.accountId).expect(200);
      // The processing status stays the owner's.
      expect(await orderRow(orderId)).toMatchObject({ paymentStatus: 'refunded', status: 'new' });
    });
  });

  describe('accounts', () => {
    it('stores the account’s state read again from Stripe', async () => {
      const shop = await onlineShop();
      gateway.account = { chargesEnabled: false, payoutsEnabled: true, detailsSubmitted: true };
      // The payload is stale: the state read from Stripe wins.
      await send(
        'account.updated',
        { id: shop.accountId, object: 'account', charges_enabled: true },
        shop.accountId,
      ).expect(200);
      expect(await prisma.site.findUniqueOrThrow({ where: { id: shop.siteId } })).toMatchObject({
        stripeChargesEnabled: false,
        stripePayoutsEnabled: true,
        stripeDetailsSubmitted: true,
      });
      // The shop stops offering online payment.
      const catalogue = await http()
        .get(`/api/public/sites/${shop.siteId}/catalogue`)
        .set('X-Forwarded-For', `198.51.100.${++ip}`)
        .expect(200);
      expect(catalogue.body.checkout).toMatchObject({ online: false, inPerson: true });
      gateway.account = { chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true };
    });

    it('ignores an account no shop uses, without asking Stripe', async () => {
      const before = gateway.accountReads;
      await send('account.updated', { id: 'acct_nobody', object: 'account' }, 'acct_nobody').expect(
        200,
      );
      expect(gateway.accountReads).toBe(before);
    });

    it('lets Stripe retry an event whose handling failed', async () => {
      const shop = await onlineShop();
      const event = signed('account.updated', { id: shop.accountId }, shop.accountId);
      gateway.failAccountRead = true;
      await post(event).expect(500);
      gateway.failAccountRead = false;
      expect(await prisma.shopPaymentEvent.findUnique({ where: { id: event.id } })).toBeNull();
      expect((await post(event).expect(200)).body).toEqual({ received: true, duplicate: false });
    });
  });

  describe('the owner cancels a pending online order', () => {
    it('expires its session, fails the payment and restocks once', async () => {
      const shop = await onlineShop();
      const { orderId, sessionId } = await pendingOrder(shop);
      const res = await http()
        .patch(`/api/sites/${shop.siteId}/orders/${orderId}/status`)
        .set('Cookie', cookie)
        .send({ status: 'cancelled', from: 'new' })
        .expect(200);
      expect(res.body as ManageOrderDetail).toMatchObject({
        status: 'cancelled',
        paymentStatus: 'failed',
      });
      expect(gateway.states.get(sessionId)?.status).toBe('expired');
      expect(await stockOf(shop.productId)).toBe(5);
      // Stripe's own `expired` event afterwards changes nothing.
      await send(
        'checkout.session.expired',
        session(sessionId, { status: 'expired', payment_status: 'unpaid' }),
        shop.accountId,
      ).expect(200);
      expect(await stockOf(shop.productId)).toBe(5);
    });
  });
});

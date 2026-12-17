import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  SHOP_PAYMENT_MESSAGES,
  type PlacedShopOrder,
  type PublicShopCatalogue,
  type ShopOrder,
  type ShopPaymentSettings,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { OrderPaymentsService } from '../src/catalogue/order-payments.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  ShopPaymentsGateway,
  type ShopCheckoutInput,
  type ShopCheckoutState,
} from '../src/shop-payments/shop-payments.gateway';
import { TERMS } from './auth-fixtures';

// Step 28, part A (T057): a shop's payment settings and Stripe onboarding, the VAT per product and
// on the orders, and the online order's Checkout session (held stock, success page, back to the
// cart, Stripe refusing, the sweep). Stripe is a scripted fake: `npm test` never reaches it.

const CUSTOMER = {
  name: 'Camille Durand',
  email: 'camille@example.fr',
  phone: '06 12 34 56 78',
  address: '12 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
};

class FakeShopGateway {
  configured = true;
  accounts = 0;
  checkouts: ShopCheckoutInput[] = [];
  failCheckout = false;
  /** What `checkoutState()` / `expireCheckout()` answer, per session id. */
  states = new Map<string, Partial<ShopCheckoutState>>();

  isConfigured() {
    return this.configured;
  }
  createAccount() {
    this.accounts++;
    return Promise.resolve(`acct_fake_${randomUUID().slice(0, 8)}`);
  }
  onboardingLink(accountId: string, refreshUrl: string, returnUrl: string) {
    return Promise.resolve(
      `https://connect.stripe.test/${accountId}?r=${encodeURIComponent(refreshUrl)}&b=${encodeURIComponent(returnUrl)}`,
    );
  }
  accountState() {
    return Promise.resolve({ chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true });
  }
  createCheckout(input: ShopCheckoutInput) {
    if (this.failCheckout) return Promise.reject(new Error('Stripe down'));
    this.checkouts.push(input);
    const id = `cs_test_${randomUUID().replace(/-/g, '')}`;
    return Promise.resolve({
      id,
      url: `https://checkout.stripe.test/${id}`,
      expiresAt: input.expiresAt,
    });
  }
  private state(id: string): ShopCheckoutState {
    return {
      id,
      status: 'open',
      paid: false,
      paymentIntentId: null,
      orderId: null,
      ...this.states.get(id),
    };
  }
  checkoutState(_account: string, id: string) {
    return Promise.resolve(this.state(id));
  }
  expireCheckout(_account: string, id: string) {
    const current = this.state(id);
    if (current.status !== 'open') return Promise.resolve(current);
    this.states.set(id, { ...current, status: 'expired' });
    return Promise.resolve(this.state(id));
  }
}

describe('Shop payments (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const gateway = new FakeShopGateway();
  const emails: string[] = [];
  let cookie: string;
  let ip = 0;

  const http = () => request(app.getHttpServer());
  // Each order from its own address, under the `order` limit (10 per 10 minutes per IP).
  const order = (siteId: string, body: Record<string, unknown>) =>
    http()
      .post(`/api/public/sites/${siteId}/orders`)
      .set('X-Forwarded-For', `203.0.113.${++ip}`)
      .send({ customer: CUSTOMER, ...body });

  async function newClient(): Promise<string> {
    const email = `payments-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client paiement', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /** A published shop with one product (stock 5), as the public routes need. */
  async function newShop(
    product: { price?: number; vatRateBp?: number } = {},
    pack: 'ecommerce' | 'showcase' = 'ecommerce',
  ) {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Épicerie Lumière', pack })
      .expect(201);
    const siteId = res.body.id as string;
    await prisma.site.update({
      where: { id: siteId },
      data: { status: 'published', subdomain: `pay-${randomUUID().slice(0, 12)}` },
    });
    if (pack === 'showcase') return { siteId, productId: '' };
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Épicerie' })
      .expect(201);
    const created = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Confiture', categoryId: category.body.id, price: 10.55, stock: 5, ...product })
      .expect(201);
    return { siteId, productId: created.body.id as string };
  }

  /** A shop whose Stripe account takes charges and whose owner turned online payment on. */
  async function onlineShop(inPerson = true) {
    const shop = await newShop();
    await prisma.site.update({
      where: { id: shop.siteId },
      data: {
        stripeAccountId: `acct_fake_${randomUUID().slice(0, 8)}`,
        stripeChargesEnabled: true,
        paymentOnlineEnabled: true,
        paymentInPersonEnabled: inPerson,
      },
    });
    return shop;
  }

  const stockOf = async (productId: string) =>
    (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ShopPaymentsGateway)
      .useValue(gateway)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    cookie = await newClient();
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  describe('settings and onboarding (owner)', () => {
    it('starts with payment in person only, under the franchise, without a Stripe account', async () => {
      const { siteId } = await newShop();
      const res = await http()
        .get(`/api/sites/${siteId}/payments`)
        .set('Cookie', cookie)
        .expect(200);
      expect(res.body as ShopPaymentSettings).toEqual({
        vatStatus: 'franchise',
        onlineEnabled: false,
        inPersonEnabled: true,
        inPersonMeans: [],
        stripe: {
          state: 'none',
          chargesEnabled: false,
          payoutsEnabled: false,
          detailsSubmitted: false,
        },
        checkout: { vatStatus: 'franchise', online: false, inPerson: true, inPersonMeans: [] },
        providerConfigured: true,
      });
    });

    it('saves the settings, orders the means, and keeps at least one method on', async () => {
      const { siteId } = await newShop();
      const res = await http()
        .patch(`/api/sites/${siteId}/payments`)
        .set('Cookie', cookie)
        .send({ vatStatus: 'subject', onlineEnabled: true, inPersonMeans: ['cheque', 'cash'] })
        .expect(200);
      expect(res.body).toMatchObject({
        vatStatus: 'subject',
        onlineEnabled: true,
        inPersonEnabled: true,
        inPersonMeans: ['cash', 'cheque'],
        // No Stripe account yet: the checkout still offers only the payment in person.
        checkout: { online: false, inPerson: true },
      });

      await http()
        .patch(`/api/sites/${siteId}/payments`)
        .set('Cookie', cookie)
        .send({ onlineEnabled: false, inPersonEnabled: false })
        .expect(400)
        .expect((r) => expect(r.body.message).toEqual([SHOP_PAYMENT_MESSAGES.noMethod]));
      for (const body of [{ vatStatus: 'exempt' }, { inPersonMeans: ['bitcoin'] }]) {
        await http()
          .patch(`/api/sites/${siteId}/payments`)
          .set('Cookie', cookie)
          .send(body)
          .expect(400);
      }
    });

    it('answers 404 for a showcase site and for another client', async () => {
      const { siteId: showcase } = await newShop({}, 'showcase');
      await http().get(`/api/sites/${showcase}/payments`).set('Cookie', cookie).expect(404);
      const { siteId } = await newShop();
      const other = await newClient();
      await http().get(`/api/sites/${siteId}/payments`).set('Cookie', other).expect(404);
      await http()
        .post(`/api/sites/${siteId}/payments/onboarding`)
        .set('Cookie', other)
        .expect(404);
      await http().get(`/api/sites/${siteId}/payments`).expect(401);
    });

    it('creates the Stripe account once, links to the onboarding, then reads its state', async () => {
      const { siteId } = await newShop();
      const before = gateway.accounts;
      const first = await http()
        .post(`/api/sites/${siteId}/payments/onboarding`)
        .set('Cookie', cookie)
        .expect(200);
      expect(first.body.url).toContain('https://connect.stripe.test/acct_fake_');
      // Back to the builder: `stripe=retour`, and `stripe=relancer` for an expired link.
      expect(decodeURIComponent(first.body.url)).toContain(`site=${siteId}&stripe=retour`);
      expect(decodeURIComponent(first.body.url)).toContain(`site=${siteId}&stripe=relancer`);
      await http()
        .post(`/api/sites/${siteId}/payments/onboarding`)
        .set('Cookie', cookie)
        .expect(200);
      expect(gateway.accounts).toBe(before + 1);

      const pending = await http()
        .get(`/api/sites/${siteId}/payments`)
        .set('Cookie', cookie)
        .expect(200);
      expect(pending.body.stripe.state).toBe('incomplete');
      const refreshed = await http()
        .get(`/api/sites/${siteId}/payments?refresh=true`)
        .set('Cookie', cookie)
        .expect(200);
      expect(refreshed.body.stripe).toEqual({
        state: 'active',
        chargesEnabled: true,
        payoutsEnabled: false,
        detailsSubmitted: true,
      });
    });

    it('answers 503 when Stripe isn’t set up', async () => {
      const { siteId } = await newShop();
      gateway.configured = false;
      try {
        const res = await http()
          .post(`/api/sites/${siteId}/payments/onboarding`)
          .set('Cookie', cookie)
          .expect(503);
        expect(res.body.message).toBe(SHOP_PAYMENT_MESSAGES.notConfigured);
      } finally {
        gateway.configured = true;
      }
    });
  });

  describe('VAT', () => {
    it('stores a VAT rate per product (20 % by default) and refuses an unknown one', async () => {
      const { siteId, productId } = await newShop({ vatRateBp: 550 });
      const catalogue = await http()
        .get(`/api/sites/${siteId}/catalogue`)
        .set('Cookie', cookie)
        .expect(200);
      expect(catalogue.body.products[0]).toMatchObject({ id: productId, vatRateBp: 550 });
      await http()
        .patch(`/api/sites/${siteId}/products/${productId}`)
        .set('Cookie', cookie)
        .send({ vatRateBp: 700 })
        .expect(400)
        .expect((r) => expect(r.body.message).toEqual([SHOP_PAYMENT_MESSAGES.invalidVatRate]));
      const { siteId: other } = await newShop();
      const plain = await http()
        .get(`/api/sites/${other}/catalogue`)
        .set('Cookie', cookie)
        .expect(200);
      expect(plain.body.products[0].vatRateBp).toBe(2000);
    });

    it('copies the rate onto the order lines, with the VAT only for a shop subject to it', async () => {
      const { siteId, productId } = await newShop({ vatRateBp: 550 });
      const franchise = (await order(siteId, { items: [{ productId, quantity: 2 }] }).expect(201))
        .body as PlacedShopOrder;
      expect(franchise).toMatchObject({
        vatStatus: 'franchise',
        vatTotal: 0,
        paymentMethod: 'in_person',
        paymentStatus: 'unpaid',
        checkoutUrl: null,
      });
      expect(franchise.items[0]).toMatchObject({ vatRateBp: 550, vat: 0, lineTotal: 21.1 });

      await prisma.site.update({ where: { id: siteId }, data: { vatStatus: 'subject' } });
      const subject = (await order(siteId, { items: [{ productId, quantity: 2 }] }).expect(201))
        .body as PlacedShopOrder;
      // 21,10 € TTC at 5,5 %: round(2110 × 550 / 10550) = 110 cents.
      expect(subject).toMatchObject({ vatStatus: 'subject', vatTotal: 1.1 });
      expect(subject.items[0]).toMatchObject({ vatRateBp: 550, vat: 1.1 });

      const publicCatalogue = (
        await http().get(`/api/public/sites/${siteId}/catalogue`).expect(200)
      ).body as PublicShopCatalogue;
      expect(publicCatalogue.checkout).toEqual({
        vatStatus: 'subject',
        online: false,
        inPerson: true,
        inPersonMeans: [],
      });
    });
  });

  describe('online payment', () => {
    it('refuses a method the shop doesn’t offer right now', async () => {
      const { siteId, productId } = await newShop();
      const res = await order(siteId, {
        items: [{ productId, quantity: 1 }],
        paymentMethod: 'online',
      }).expect(409);
      expect(res.body.message).toEqual([SHOP_PAYMENT_MESSAGES.methodUnavailable]);

      // Online only: an order in person is refused too.
      const online = await onlineShop(false);
      await order(online.siteId, { items: [{ productId: online.productId, quantity: 1 }] })
        .expect(409)
        .expect((r) => expect(r.body.message).toEqual([SHOP_PAYMENT_MESSAGES.methodUnavailable]));
      expect(await stockOf(online.productId)).toBe(5);
    });

    it('opens a Checkout session on the merchant’s account and holds the stock', async () => {
      const { siteId, productId } = await onlineShop();
      const placed = (
        await order(siteId, {
          items: [{ productId, quantity: 2 }],
          paymentMethod: 'online',
        }).expect(201)
      ).body as PlacedShopOrder;
      expect(placed).toMatchObject({
        paymentMethod: 'online',
        paymentStatus: 'pending',
        status: 'new',
      });
      expect(placed.checkoutUrl).toMatch(/^https:\/\/checkout\.stripe\.test\/cs_test_/);
      expect(await stockOf(productId)).toBe(3);

      const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
      const input = gateway.checkouts.at(-1)!;
      expect(input).toMatchObject({
        accountId: site.stripeAccountId,
        orderId: placed.id,
        reference: placed.reference,
        customerEmail: CUSTOMER.email,
        lines: [{ name: 'Confiture', unitAmountCents: 1055, quantity: 2 }],
      });
      expect(input.successUrl).toBe(
        `http://${site.subdomain}.localhost:3000/commande?paiement=ok&session_id={CHECKOUT_SESSION_ID}`,
      );
      expect(input.cancelUrl).toBe(
        `http://${site.subdomain}.localhost:3000/panier?paiement=annule&commande=${placed.id}`,
      );
      // At least Stripe's 30 minutes.
      expect(input.expiresAt.getTime() - Date.now()).toBeGreaterThan(30 * 60 * 1000);
      const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
      expect(row.stripeCheckoutSessionId).toMatch(/^cs_test_/);
    });

    it('marks the order paid on the success page, once', async () => {
      const { siteId, productId } = await onlineShop();
      const placed = (
        await order(siteId, {
          items: [{ productId, quantity: 1 }],
          paymentMethod: 'online',
        }).expect(201)
      ).body as PlacedShopOrder;
      const sessionId = (await prisma.order.findUniqueOrThrow({ where: { id: placed.id } }))
        .stripeCheckoutSessionId!;

      const open = (
        await http().get(`/api/public/sites/${siteId}/checkout/${sessionId}`).expect(200)
      ).body as ShopOrder;
      expect(open.paymentStatus).toBe('pending');

      gateway.states.set(sessionId, {
        status: 'complete',
        paid: true,
        paymentIntentId: 'pi_fake_1',
      });
      const paid = (
        await http().get(`/api/public/sites/${siteId}/checkout/${sessionId}`).expect(200)
      ).body as ShopOrder;
      expect(paid).toMatchObject({ id: placed.id, paymentStatus: 'paid', status: 'new' });
      expect(paid.paidAt).not.toBeNull();
      const again = (
        await http().get(`/api/public/sites/${siteId}/checkout/${sessionId}`).expect(200)
      ).body as ShopOrder;
      expect(again.paidAt).toBe(paid.paidAt);
      const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
      expect(row.stripePaymentIntentId).toBe('pi_fake_1');
      expect(await stockOf(productId)).toBe(4);

      await http().get(`/api/public/sites/${siteId}/checkout/cs_test_unknown`).expect(404);
      const { siteId: other } = await onlineShop();
      await http().get(`/api/public/sites/${other}/checkout/${sessionId}`).expect(404);
    });

    it('cancels the order and puts the stock back when the customer goes back to the cart', async () => {
      const { siteId, productId } = await onlineShop();
      const placed = (
        await order(siteId, {
          items: [{ productId, quantity: 3 }],
          paymentMethod: 'online',
        }).expect(201)
      ).body as PlacedShopOrder;
      expect(await stockOf(productId)).toBe(2);

      const cancel = () =>
        http().post(`/api/public/sites/${siteId}/orders/${placed.id}/cancel-payment`).expect(200);
      const cancelled = (await cancel()).body as ShopOrder;
      expect(cancelled).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
      expect(await stockOf(productId)).toBe(5);
      // Again: nothing more is put back.
      await cancel();
      expect(await stockOf(productId)).toBe(5);
      const history = await prisma.orderStatusChange.findMany({ where: { orderId: placed.id } });
      expect(history.map((h) => [h.fromStatus, h.toStatus])).toEqual([['new', 'cancelled']]);

      // An order paid in person can't be « cancelled » this way.
      const inPerson = (await order(siteId, { items: [{ productId, quantity: 1 }] }).expect(201))
        .body;
      await http()
        .post(`/api/public/sites/${siteId}/orders/${inPerson.id}/cancel-payment`)
        .expect(404);
    });

    it('keeps a payment made before the customer came back', async () => {
      const { siteId, productId } = await onlineShop();
      const placed = (
        await order(siteId, {
          items: [{ productId, quantity: 1 }],
          paymentMethod: 'online',
        }).expect(201)
      ).body as PlacedShopOrder;
      const sessionId = (await prisma.order.findUniqueOrThrow({ where: { id: placed.id } }))
        .stripeCheckoutSessionId!;
      gateway.states.set(sessionId, {
        status: 'complete',
        paid: true,
        paymentIntentId: 'pi_fake_2',
      });
      const res = await http()
        .post(`/api/public/sites/${siteId}/orders/${placed.id}/cancel-payment`)
        .expect(200);
      expect(res.body).toMatchObject({ status: 'new', paymentStatus: 'paid' });
      expect(await stockOf(productId)).toBe(4);
    });

    it('cancels the order and answers 503 when Stripe refuses to open the payment', async () => {
      const { siteId, productId } = await onlineShop();
      gateway.failCheckout = true;
      try {
        const res = await order(siteId, {
          items: [{ productId, quantity: 2 }],
          paymentMethod: 'online',
        }).expect(503);
        expect(res.body.message).toBe(SHOP_PAYMENT_MESSAGES.onlineUnavailable);
      } finally {
        gateway.failCheckout = false;
      }
      expect(await stockOf(productId)).toBe(5);
      const row = await prisma.order.findFirstOrThrow({ where: { siteId } });
      expect(row).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
    });

    it('settles the pending orders whose session ended (the sweep)', async () => {
      const { siteId, productId } = await onlineShop();
      const placed = (
        await order(siteId, {
          items: [{ productId, quantity: 2 }],
          paymentMethod: 'online',
        }).expect(201)
      ).body as PlacedShopOrder;
      await prisma.order.update({
        where: { id: placed.id },
        data: { paymentExpiresAt: new Date(Date.now() - 60 * 60 * 1000) },
      });
      await app.get(OrderPaymentsService).sweepExpired();
      const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
      expect(row).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
      expect(await stockOf(productId)).toBe(5);
    });
  });
});

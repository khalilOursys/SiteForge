import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CUSTOMER_LIMITS,
  CUSTOMER_MESSAGES,
  SHOP_PRIVACY_VERSION,
  type ManageCustomerList,
  type ShopCustomerAccount,
  type ShopOrder,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashToken } from '../src/auth/sessions.service';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { SHOP_NOT_FOUND_MESSAGE } from '../src/catalogue/catalogue.service';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';

// Step 38, part K (T080): customer accounts of the Pack 2 shops, against the local PostgreSQL 16
// (DATABASE_URL in backend/.env). Each request sends its own X-Forwarded-For (TRUST_PROXY trusts
// loopback), so the `customer-auth` and `order` limits only bite where a test means them to.

jest.setTimeout(60_000);

const PASSWORD = 'motdepasse-client';
const ORDER_CUSTOMER = {
  name: 'Claire Morvan',
  email: 'claire@exemple.fr',
  phone: '06 12 34 56 78',
  address: '3 rue des Lilas',
  postalCode: '75011',
  city: 'Paris',
};

describe('Shop customer accounts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];
  let ipCounter = 1;
  let owner: string;
  let shopA: string;
  let shopB: string;
  let productA: string;

  /** A fresh benchmarking address (198.18.0.0/15) per call: no rate-limit leaks. */
  const newIp = () => `198.19.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
  const http = () => request(app.getHttpServer());
  const account = (siteId: string, path = '') => `/api/public/sites/${siteId}/account${path}`;

  function cookieOf(res: request.Response, name: string): string {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    const cookie = header?.find((c) => c.startsWith(`${name}=`));
    if (!cookie) throw new Error(`No ${name} cookie`);
    return cookie;
  }
  const pair = (cookie: string) => cookie.split(';')[0];

  async function newOwner(): Promise<string> {
    const email = `customers-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Commerçant', email, password: 'motdepasse-solide' })
      .expect(201);
    return pair(cookieOf(res, SESSION_COOKIE));
  }

  /** A site marked published in the database (the public routes need it). */
  async function newSite(cookie: string, pack: 'ecommerce' | 'showcase' = 'ecommerce') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Boutique test', pack })
      .expect(201);
    await prisma.site.update({ where: { id: res.body.id }, data: { status: 'published' } });
    return res.body.id as string;
  }

  async function newProduct(cookie: string, siteId: string): Promise<string> {
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Bougies' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Bougie lin', price: 18, stock: 100, categoryId: category.body.id })
      .expect(201);
    return product.body.id as string;
  }

  const signupBody = (email: string, extra: Record<string, unknown> = {}) => ({
    firstName: 'Claire',
    lastName: 'Morvan',
    email,
    phone: '+33 6 12 34 56 78',
    password: PASSWORD,
    acceptPrivacy: true,
    privacyVersion: SHOP_PRIVACY_VERSION,
    ...extra,
  });

  /** Signs a new customer up on `siteId`; returns the cookie pair and the account. */
  async function signup(siteId: string, email = `c-${randomUUID()}@exemple.fr`) {
    const res = await http()
      .post(account(siteId, '/signup'))
      .set('X-Forwarded-For', newIp())
      .send(signupBody(email))
      .expect(201);
    return {
      cookie: pair(cookieOf(res, CUSTOMER_COOKIE)),
      account: res.body as ShopCustomerAccount,
      email,
    };
  }

  const login = (siteId: string, email: string, password: string) =>
    http()
      .post(account(siteId, '/login'))
      .set('X-Forwarded-For', newIp())
      .send({ email, password });

  const placeOrder = (
    siteId: string,
    cookie?: string,
    customer = ORDER_CUSTOMER,
    productId = productA,
  ) => {
    const req = http().post(`/api/public/sites/${siteId}/orders`).set('X-Forwarded-For', newIp());
    if (cookie) req.set('Cookie', cookie);
    return req.send({ customer, items: [{ productId, quantity: 1 }] }).expect(201);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    owner = await newOwner();
    shopA = await newSite(owner);
    shopB = await newSite(owner);
    productA = await newProduct(owner, shopA);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('signs a customer up: logged in at once, host-only httpOnly cookie, hashes only', async () => {
    const res = await http()
      .post(account(shopA, '/signup'))
      .set('X-Forwarded-For', newIp())
      .send(signupBody(' Claire.Signup@Exemple.FR '))
      .expect(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      firstName: 'Claire',
      lastName: 'Morvan',
      email: 'claire.signup@exemple.fr',
      phone: '06 12 34 56 78',
      address: null,
      mustChangePassword: false,
      orderCount: 0,
      createdAt: expect.any(String),
    });
    const cookie = cookieOf(res, CUSTOMER_COOKIE);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Domain=/i);
    expect(cookie).toMatch(/Max-Age=2592000/);
    // Not the builder's cookie.
    expect(res.headers['set-cookie']).toHaveLength(1);

    const token = pair(cookie).slice(CUSTOMER_COOKIE.length + 1);
    const row = await prisma.shopCustomer.findUniqueOrThrow({
      where: { id: res.body.id },
      include: { sessions: true },
    });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.privacyVersion).toBe(SHOP_PRIVACY_VERSION);
    expect(row.sessions.map((s) => s.tokenHash)).toEqual([hashToken(token)]);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|token/i);

    await http().get(account(shopA, '/me')).set('Cookie', pair(cookie)).expect(200);
  });

  it('refuses a missing consent, a non-French phone and a duplicate e-mail on the same shop', async () => {
    const email = `dup-${randomUUID()}@exemple.fr`;
    const refused = await http()
      .post(account(shopA, '/signup'))
      .set('X-Forwarded-For', newIp())
      .send(signupBody(email, { acceptPrivacy: false, phone: '+216 20 123 456' }))
      .expect(400);
    expect(refused.body.message).toEqual([
      CUSTOMER_MESSAGES.phoneInvalid,
      CUSTOMER_MESSAGES.privacyRequired,
    ]);
    await signup(shopA, email);
    const dup = await http()
      .post(account(shopA, '/signup'))
      .set('X-Forwarded-For', newIp())
      .send(signupBody(email.toUpperCase()))
      .expect(409);
    expect(dup.body.message).toBe(CUSTOMER_MESSAGES.duplicateEmail);
    // The same e-mail on another shop is another account.
    const other = await signup(shopB, email);
    expect(other.account.email).toBe(email);
  });

  it('logs in with one generic 401, and logs out', async () => {
    const { email } = await signup(shopA);
    const wrong = await login(shopA, email, 'mauvais-mot-de-passe').expect(401);
    const unknown = await login(shopA, `inconnu-${randomUUID()}@exemple.fr`, PASSWORD).expect(401);
    expect(wrong.body.message).toBe(CUSTOMER_MESSAGES.invalidCredentials);
    expect(unknown.body.message).toBe(wrong.body.message);
    // The account belongs to shop A only.
    await login(shopB, email, PASSWORD).expect(401);

    const res = await login(shopA, email, PASSWORD).expect(200);
    const cookie = pair(cookieOf(res, CUSTOMER_COOKIE));
    await http().get(account(shopA, '/me')).set('Cookie', cookie).expect(200);
    const out = await http().post(account(shopA, '/logout')).set('Cookie', cookie).expect(204);
    expect(cookieOf(out, CUSTOMER_COOKIE)).toMatch(/Expires=Thu, 01 Jan 1970/);
    const me = await http().get(account(shopA, '/me')).set('Cookie', cookie).expect(401);
    expect(me.body.message).toBe(CUSTOMER_MESSAGES.notLoggedIn);
  });

  it('keeps sessions apart: another shop, the builder and no cookie get 401', async () => {
    const a = await signup(shopA);
    await http().get(account(shopB, '/me')).set('Cookie', a.cookie).expect(401);
    await http().get(account(shopB, '/orders')).set('Cookie', a.cookie).expect(401);
    await http().get(account(shopA, '/me')).expect(401);
    // The builder's session opens no customer account…
    await http().get(account(shopA, '/me')).set('Cookie', owner).expect(401);
    // …and a customer token in the builder's cookie opens no builder route.
    const token = a.cookie.slice(CUSTOMER_COOKIE.length + 1);
    await http().get('/api/sites').set('Cookie', `${SESSION_COOKIE}=${token}`).expect(401);
    await http().get('/api/sites').set('Cookie', a.cookie).expect(401);
  });

  it('links an order to the logged-in customer only; guest orders stay unlinked', async () => {
    const a = await signup(shopA);
    const b = await signup(shopA);
    const guest = (await placeOrder(shopA)).body as ShopOrder;
    // A guest order with the account's e-mail is still nobody's.
    const guestSameEmail = (
      await placeOrder(shopA, undefined, { ...ORDER_CUSTOMER, email: a.email })
    ).body as ShopOrder;
    const mine = (await placeOrder(shopA, a.cookie)).body as ShopOrder;
    // A customer of another shop orders here as a guest.
    const foreign = await signup(shopB);
    const asForeign = (await placeOrder(shopA, foreign.cookie)).body as ShopOrder;

    const rows = await prisma.order.findMany({
      where: { id: { in: [guest.id, guestSameEmail.id, mine.id, asForeign.id] } },
      select: { id: true, customerId: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r.customerId]));
    expect(byId.get(mine.id)).toBe(a.account.id);
    expect(byId.get(guest.id)).toBeNull();
    expect(byId.get(guestSameEmail.id)).toBeNull();
    expect(byId.get(asForeign.id)).toBeNull();

    const list = await http().get(account(shopA, '/orders')).set('Cookie', a.cookie).expect(200);
    expect((list.body as ShopOrder[]).map((o) => o.id)).toEqual([mine.id]);
    const me = await http().get(account(shopA, '/me')).set('Cookie', a.cookie).expect(200);
    expect(me.body.orderCount).toBe(1);
    await http()
      .get(account(shopA, `/orders/${mine.id}`))
      .set('Cookie', a.cookie)
      .expect(200);
    // Nobody else's order, not even a guest order with the same e-mail.
    for (const id of [guest.id, guestSameEmail.id, 'pas-un-uuid']) {
      const res = await http()
        .get(account(shopA, `/orders/${id}`))
        .set('Cookie', a.cookie)
        .expect(404);
      expect(res.body.message).toBe(CUSTOMER_MESSAGES.orderNotFound);
    }
    await http()
      .get(account(shopA, `/orders/${mine.id}`))
      .set('Cookie', b.cookie)
      .expect(404);
    expect(
      (await http().get(account(shopA, '/orders')).set('Cookie', b.cookie).expect(200)).body,
    ).toEqual([]);
  });

  it('saves the delivery address and the details', async () => {
    const a = await signup(shopA);
    const bad = await http()
      .put(account(shopA, '/address'))
      .set('Cookie', a.cookie)
      .send({ address: '', postalCode: '1000', city: 'Paris' })
      .expect(400);
    expect(bad.body.message).toEqual([
      CUSTOMER_MESSAGES.addressRequired,
      CUSTOMER_MESSAGES.postalCodeInvalid,
    ]);
    const saved = await http()
      .put(account(shopA, '/address'))
      .set('Cookie', a.cookie)
      .send({ address: ' 3 rue des Lilas ', postalCode: '75 011', city: 'Paris' })
      .expect(200);
    expect(saved.body.address).toEqual({
      address: '3 rue des Lilas',
      postalCode: '75011',
      city: 'Paris',
    });

    const details = {
      firstName: 'Claire',
      lastName: 'Le Goff',
      email: a.email,
      phone: '0142000000',
    };
    const same = await http()
      .patch(account(shopA, '/details'))
      .set('Cookie', a.cookie)
      .set('X-Forwarded-For', newIp())
      .send(details)
      .expect(200);
    expect(same.body).toMatchObject({ lastName: 'Le Goff', phone: '01 42 00 00 00' });

    const newEmail = `nouveau-${randomUUID()}@exemple.fr`;
    const patch = (body: Record<string, unknown>) =>
      http()
        .patch(account(shopA, '/details'))
        .set('Cookie', a.cookie)
        .set('X-Forwarded-For', newIp())
        .send({ ...details, ...body });
    expect((await patch({ email: newEmail }).expect(400)).body.message).toEqual([
      CUSTOMER_MESSAGES.currentPasswordRequired,
    ]);
    expect(
      (await patch({ email: newEmail, currentPassword: 'faux' }).expect(403)).body.message,
    ).toBe(CUSTOMER_MESSAGES.wrongPassword);
    const taken = await signup(shopA);
    expect(
      (await patch({ email: taken.email, currentPassword: PASSWORD }).expect(409)).body.message,
    ).toBe(CUSTOMER_MESSAGES.duplicateEmail);
    await patch({ email: newEmail, currentPassword: PASSWORD }).expect(200);
    await login(shopA, newEmail, PASSWORD).expect(200);
  });

  it('runs the temporary password flow', async () => {
    const a = await signup(shopA);
    await placeOrder(shopA, a.cookie);

    const list = await http().get(`/api/sites/${shopA}/customers`).set('Cookie', owner).expect(200);
    const row = (list.body as ManageCustomerList).items.find((c) => c.id === a.account.id);
    expect(row).toMatchObject({ email: a.email, phone: '06 12 34 56 78', orderCount: 1 });
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|tokenHash|argon2|sessions/i);

    // Another owner, or a customer of another shop: 404.
    const stranger = await newOwner();
    await http().get(`/api/sites/${shopA}/customers`).set('Cookie', stranger).expect(404);
    await http()
      .post(`/api/sites/${shopA}/customers/${a.account.id}/temporary-password`)
      .set('Cookie', stranger)
      .expect(404);
    const foreign = await signup(shopB);
    const notHere = await http()
      .post(`/api/sites/${shopA}/customers/${foreign.account.id}/temporary-password`)
      .set('Cookie', owner)
      .expect(404);
    expect(notHere.body.message).toBe(CUSTOMER_MESSAGES.customerNotFound);
    await http()
      .post(`/api/sites/${shopA}/customers/${a.account.id}/temporary-password`)
      .expect(401);

    const res = await http()
      .post(`/api/sites/${shopA}/customers/${a.account.id}/temporary-password`)
      .set('Cookie', owner)
      .expect(201);
    const temporary = res.body.temporaryPassword as string;
    expect(temporary).toHaveLength(CUSTOMER_LIMITS.temporaryPasswordLength);
    expect(temporary).toMatch(/^[a-km-zA-HJ-NP-Z2-9]+$/);

    // Every session ended, the old password no longer works.
    await http().get(account(shopA, '/me')).set('Cookie', a.cookie).expect(401);
    await login(shopA, a.email, PASSWORD).expect(401);
    const logged = await login(shopA, a.email, temporary).expect(200);
    expect(logged.body.mustChangePassword).toBe(true);
    const cookie = pair(cookieOf(logged, CUSTOMER_COOKIE));

    // Only the password change is open until then.
    await http().get(account(shopA, '/me')).set('Cookie', cookie).expect(200);
    const blocked = await http().get(account(shopA, '/orders')).set('Cookie', cookie).expect(403);
    expect(blocked.body.message).toBe(CUSTOMER_MESSAGES.passwordChangeRequired);
    await http()
      .put(account(shopA, '/address'))
      .set('Cookie', cookie)
      .send({ address: '1 rue', postalCode: '75001', city: 'Paris' })
      .expect(403);

    const change = (body: Record<string, unknown>, from = cookie) =>
      http()
        .put(account(shopA, '/password'))
        .set('Cookie', from)
        .set('X-Forwarded-For', newIp())
        .send(body);
    await change({ currentPassword: 'faux', newPassword: 'nouveau-mdp' }).expect(403);
    expect(
      (await change({ currentPassword: temporary, newPassword: temporary }).expect(400)).body
        .message,
    ).toEqual([CUSTOMER_MESSAGES.newPasswordSame]);

    // A second session, ended by the change; the one that changes it stays.
    const second = pair(
      cookieOf(await login(shopA, a.email, temporary).expect(200), CUSTOMER_COOKIE),
    );
    const changed = await change({ currentPassword: temporary, newPassword: 'nouveau-mdp' }).expect(
      200,
    );
    expect(changed.body.mustChangePassword).toBe(false);
    await http().get(account(shopA, '/orders')).set('Cookie', cookie).expect(200);
    await http().get(account(shopA, '/me')).set('Cookie', second).expect(401);
    await login(shopA, a.email, 'nouveau-mdp').expect(200);
  });

  it('deletes an account: its orders stay for the shop, unlinked', async () => {
    const a = await signup(shopA);
    const order = (await placeOrder(shopA, a.cookie)).body as ShopOrder;
    const del = (password: string) =>
      http()
        .delete(account(shopA))
        .set('Cookie', a.cookie)
        .set('X-Forwarded-For', newIp())
        .send({ password });
    expect((await del('faux').expect(403)).body.message).toBe(CUSTOMER_MESSAGES.wrongPassword);
    const res = await del(PASSWORD).expect(204);
    expect(cookieOf(res, CUSTOMER_COOKIE)).toMatch(/Expires=Thu, 01 Jan 1970/);

    expect(await prisma.shopCustomer.findUnique({ where: { id: a.account.id } })).toBeNull();
    expect(await prisma.shopCustomerSession.count({ where: { customerId: a.account.id } })).toBe(0);
    const kept = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(kept.customerId).toBeNull();
    expect(kept.customerEmail).toBe(ORDER_CUSTOMER.email);
    await login(shopA, a.email, PASSWORD).expect(401);
    await http().get(account(shopA, '/me')).set('Cookie', a.cookie).expect(401);
  });

  it('answers only on a published shop (its owner reaches a draft)', async () => {
    const showcase = await newSite(owner, 'showcase');
    const res = await http()
      .post(account(showcase, '/signup'))
      .set('X-Forwarded-For', newIp())
      .send(signupBody(`v-${randomUUID()}@exemple.fr`))
      .expect(404);
    expect(res.body.message).toBe(SHOP_NOT_FOUND_MESSAGE);

    const draft = await newSite(owner);
    await prisma.site.update({ where: { id: draft }, data: { status: 'draft' } });
    for (const path of ['/signup', '/login', '/logout']) {
      const hidden = await http()
        .post(account(draft, path))
        .set('X-Forwarded-For', newIp())
        .send({})
        .expect(404);
      expect(hidden.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    }
    await http().get(account(draft, '/me')).expect(404);
    await http().get(account(draft, '/me')).set('Cookie', owner).expect(401);
    await http().get(account('pas-un-uuid', '/me')).expect(404);
  });

  it('exports the customers without hashes, and the site cascade removes them', async () => {
    const siteId = await newSite(owner);
    const product = await newProduct(owner, siteId);
    const a = await signup(siteId);
    await placeOrder(siteId, a.cookie, ORDER_CUSTOMER, product);
    await http()
      .put(account(siteId, '/address'))
      .set('Cookie', a.cookie)
      .send({ address: '3 rue des Lilas', postalCode: '75011', city: 'Paris' })
      .expect(200);

    const res = await http().get('/api/me/export').set('Cookie', owner).expect(200);
    const site = (res.body.sites as { id: string; customers: Record<string, unknown>[] }[]).find(
      (s) => s.id === siteId,
    )!;
    expect(site.customers).toEqual([
      expect.objectContaining({
        id: a.account.id,
        email: a.email,
        phone: '06 12 34 56 78',
        address: '3 rue des Lilas',
        postalCode: '75011',
        privacyVersion: SHOP_PRIVACY_VERSION,
        orderReferences: [expect.stringMatching(/^CMD-/)],
      }),
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash|argon2/);

    // The purge deletes the site row; its customers and their sessions go with it.
    await prisma.site.delete({ where: { id: siteId } });
    expect(await prisma.shopCustomer.count({ where: { siteId } })).toBe(0);
    expect(await prisma.shopCustomerSession.count({ where: { customerId: a.account.id } })).toBe(0);
  });

  it('limits sign-up and login attempts per address, shop and e-mail', async () => {
    const { email } = await signup(shopA);
    const ip = newIp();
    const attempt = () =>
      http()
        .post(account(shopA, '/login'))
        .set('X-Forwarded-For', ip)
        .send({ email, password: 'mauvais-mot-de-passe' });
    for (let i = 0; i < 5; i++) await attempt().expect(401);
    const limited = await attempt().expect(429);
    expect(limited.body.message).toBe(CUSTOMER_MESSAGES.tooManyAttempts);
    expect(limited.headers['retry-after']).toBeDefined();
    // Another shop, from the same address and e-mail, has its own counter.
    await http()
      .post(account(shopB, '/login'))
      .set('X-Forwarded-For', ip)
      .send({ email, password: 'mauvais-mot-de-passe' })
      .expect(401);
    // The builder's login has its own budget too.
    await http()
      .post('/api/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email, password: 'mauvais-mot-de-passe' })
      .expect(401);
  });
});

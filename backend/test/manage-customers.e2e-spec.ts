import { jest } from '@jest/globals';
import { createHash, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CUSTOMER_MESSAGES,
  MANAGE_MESSAGES,
  MANAGE_PAGE_SIZE,
  SHOP_PRIVACY_VERSION,
  type ManageCustomerDetail,
  type ManageCustomerList,
  type ManageOrderDetail,
  type ShopOrder,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';

// Step 49, part B (T098): the « Gérer » space's customers, against the local PostgreSQL 16
// (DATABASE_URL in backend/.env): the accounts and, per decision `guest-customers`, the buyers
// without an account grouped by e-mail; search, filters, sorts, pages and totals computed in SQL;
// a customer's page; the owner-only rule; a deleted account's orders. Each request sends its own
// X-Forwarded-For, so the `order` and `customer-auth` limits never bite.

jest.setTimeout(60_000);

const PASSWORD = 'motdepasse-client';

describe('« Gérer » space: customers (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];
  let ipCounter = 1;
  let owner: string;

  const newIp = () => `198.18.${Math.floor(ipCounter / 250) + 80}.${(ipCounter++ % 250) + 1}`;
  const http = () => request(app.getHttpServer());

  function cookiePair(res: request.Response, name: string): string {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    const cookie = header?.find((c) => c.startsWith(`${name}=`));
    if (!cookie) throw new Error(`No ${name} cookie`);
    return cookie.split(';')[0];
  }

  async function newOwner(): Promise<string> {
    const email = `manage-cust-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Commerçant', email, password: 'motdepasse-solide' })
      .expect(201);
    return cookiePair(res, SESSION_COOKIE);
  }

  /** A published shop with one product (price 10 €, plenty of stock). */
  async function newShop(cookie = owner): Promise<{ site: string; product: string }> {
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Boutique clients', pack: 'ecommerce' })
      .expect(201);
    await prisma.site.update({ where: { id: site.body.id }, data: { status: 'published' } });
    const category = await http()
      .post(`/api/sites/${site.body.id}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Savons' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${site.body.id}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Savon', price: 10, stock: 1000, categoryId: category.body.id })
      .expect(201);
    return { site: site.body.id as string, product: product.body.id as string };
  }

  async function signup(
    site: string,
    firstName: string,
    lastName: string,
    phone = '06 11 22 33 44',
  ): Promise<{ id: string; email: string; cookie: string }> {
    const email = `${firstName
      .normalize('NFD')
      .replace(/[^a-z]/gi, '')
      .toLowerCase()}-${randomUUID().slice(0, 8)}@exemple.fr`;
    const res = await http()
      .post(`/api/public/sites/${site}/account/signup`)
      .set('X-Forwarded-For', newIp())
      .send({
        firstName,
        lastName,
        email,
        phone,
        password: PASSWORD,
        acceptPrivacy: true,
        privacyVersion: SHOP_PRIVACY_VERSION,
      })
      .expect(201);
    return { id: res.body.id as string, email, cookie: cookiePair(res, CUSTOMER_COOKIE) };
  }

  async function order(
    site: string,
    product: string,
    quantity: number,
    customer: { name: string; email: string; phone?: string },
    cookie?: string,
  ): Promise<ShopOrder> {
    const req = http().post(`/api/public/sites/${site}/orders`).set('X-Forwarded-For', newIp());
    if (cookie) req.set('Cookie', cookie);
    const res = await req
      .send({
        customer: {
          phone: '07 98 76 54 32',
          address: '3 rue des Lilas',
          postalCode: '75011',
          city: 'Paris',
          ...customer,
        },
        items: [{ productId: product, quantity }],
      })
      .expect(201);
    return res.body as ShopOrder;
  }

  const list = (site: string, query = '', cookie = owner) =>
    http().get(`/api/sites/${site}/customers${query}`).set('Cookie', cookie);
  const body = (res: request.Response) => res.body as ManageCustomerList;
  const md5 = (text: string) => createHash('md5').update(text).digest('hex');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    owner = await newOwner();
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('lists accounts and guests with totals, search, filters and sorts', async () => {
    const { site, product } = await newShop();
    const zoe = await signup(site, 'Zoé', 'Bernard', '06 12 34 56 78');
    const adam = await signup(site, 'Adam', 'Roux');
    await signup(site, 'Marc', 'Lenoir'); // no order
    await order(site, product, 2, { name: 'Zoé Bernard', email: zoe.email }, zoe.cookie);
    const cancelled = await order(
      site,
      product,
      5,
      { name: 'Zoé B.', email: zoe.email },
      zoe.cookie,
    );
    await order(site, product, 1, { name: 'Adam Roux', email: adam.email }, adam.cookie);
    // Two guest orders with one e-mail: one « Client sans compte », named after the latest.
    await order(site, product, 3, { name: 'Gaëlle Old', email: 'gaelle@exemple.fr' });
    await order(site, product, 4, { name: 'Gaëlle Martin', email: 'gaelle@exemple.fr' });
    await http()
      .patch(`/api/sites/${site}/orders/${cancelled.id}/status`)
      .set('Cookie', owner)
      .send({ from: 'new', status: 'cancelled' })
      .expect(200);

    const all = body(await list(site).expect(200));
    expect(all.counts).toEqual({ all: 4, account: 3, guest: 1 });
    expect(all.total).toBe(4);
    expect(all.pageSize).toBe(MANAGE_PAGE_SIZE);
    expect(JSON.stringify(all)).not.toMatch(/passwordHash|argon2|tokenHash/i);
    const zoeRow = all.items.find((row) => row.id === zoe.id);
    // The cancelled order counts as an order, not in the total spent.
    expect(zoeRow).toMatchObject({
      kind: 'account',
      name: 'Zoé Bernard',
      orderCount: 2,
      totalSpent: 20,
    });
    const guest = all.items.find((row) => row.kind === 'guest');
    expect(guest).toMatchObject({
      id: md5('gaelle@exemple.fr'),
      name: 'Gaëlle Martin',
      email: 'gaelle@exemple.fr',
      phone: '07 98 76 54 32',
      orderCount: 2,
      totalSpent: 70,
      mustChangePassword: false,
    });
    // Newest first by default (decision `customer-sort-default`): the guest's first order came
    // after every sign-up.
    expect(all.items[0].kind).toBe('guest');
    expect(all.items.map((row) => row.name).slice(1)).toEqual([
      'Marc Lenoir',
      'Adam Roux',
      'Zoé Bernard',
    ]);

    const names = (res: request.Response) => body(res).items.map((row) => row.name);
    expect(names(await list(site, '?sort=name').expect(200))).toEqual([
      'Adam Roux',
      'Gaëlle Martin',
      'Marc Lenoir',
      'Zoé Bernard',
    ]);
    expect(names(await list(site, '?sort=spent').expect(200))).toEqual([
      'Gaëlle Martin',
      'Zoé Bernard',
      'Adam Roux',
      'Marc Lenoir',
    ]);
    expect(names(await list(site, '?sort=orders').expect(200)).slice(2)).toEqual([
      'Adam Roux',
      'Marc Lenoir',
    ]);

    // Filters, and the search on name, e-mail and phone (digits only), combined.
    expect(names(await list(site, '?type=guest').expect(200))).toEqual(['Gaëlle Martin']);
    const accounts = body(await list(site, '?type=account&sort=name').expect(200));
    expect(accounts.items.map((row) => row.kind)).toEqual(['account', 'account', 'account']);
    expect(accounts.total).toBe(3);
    expect(names(await list(site, '?q=ROUX').expect(200))).toEqual(['Adam Roux']);
    expect(names(await list(site, '?q=gaelle%40exemple').expect(200))).toEqual(['Gaëlle Martin']);
    expect(names(await list(site, `?q=${encodeURIComponent('0612 34')}`).expect(200))).toEqual([
      'Zoé Bernard',
    ]);
    const searched = body(await list(site, '?q=ar&type=guest').expect(200));
    expect(searched.counts).toEqual({ all: 3, account: 2, guest: 1 });
    expect(searched.total).toBe(1);
    // `%` and `_` are searched as text, not as wildcards.
    expect(body(await list(site, '?q=%25').expect(200)).total).toBe(0);
    expect(body(await list(site, '?q=_').expect(200)).total).toBe(0);
  });

  it('pages the list and refuses a bad parameter', async () => {
    const { site } = await newShop();
    const siteRow = await prisma.site.findUniqueOrThrow({ where: { id: site } });
    await prisma.order.createMany({
      data: Array.from({ length: MANAGE_PAGE_SIZE + 2 }, (_, i) => ({
        siteId: siteRow.id,
        reference: `CMD-PAGE${String(i).padStart(4, '0')}`,
        customerName: `Invité ${i}`,
        customerEmail: `invite-${i}@exemple.fr`,
        customerPhone: '06 00 00 00 00',
        customerAddress: '1 rue A',
        customerPostalCode: '75001',
        customerCity: 'Paris',
        totalCents: 100,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      })),
    });
    const first = body(await list(site).expect(200));
    expect(first.items).toHaveLength(MANAGE_PAGE_SIZE);
    expect(first.items[0].name).toBe(`Invité ${MANAGE_PAGE_SIZE + 1}`);
    const second = body(await list(site, '?page=2').expect(200));
    expect(second.items.map((row) => row.name)).toEqual(['Invité 1', 'Invité 0']);
    expect(second.total).toBe(MANAGE_PAGE_SIZE + 2);

    expect((await list(site, '?page=0').expect(400)).body.message).toEqual([
      MANAGE_MESSAGES.invalidPage,
    ]);
    expect((await list(site, '?type=vip').expect(400)).body.message).toEqual([
      MANAGE_MESSAGES.invalidFilter,
    ]);
    expect((await list(site, '?sort=age').expect(400)).body.message).toEqual([
      MANAGE_MESSAGES.invalidSort,
    ]);
  });

  it('shows an account’s page and a guest’s page, linked from their orders', async () => {
    const { site, product } = await newShop();
    const lea = await signup(site, 'Léa', 'Fontaine');
    await http()
      .put(`/api/public/sites/${site}/account/address`)
      .set('Cookie', lea.cookie)
      .send({ address: '8 avenue Foch', postalCode: '69006', city: 'Lyon' })
      .expect(200);
    const placed = await order(
      site,
      product,
      2,
      { name: 'Léa Fontaine', email: lea.email },
      lea.cookie,
    );
    const guestOrder = await order(site, product, 1, {
      name: 'Hugo Blanc',
      email: 'hugo@exemple.fr',
    });

    const page = (
      await http().get(`/api/sites/${site}/customers/${lea.id}`).set('Cookie', owner).expect(200)
    ).body as ManageCustomerDetail;
    expect(page).toMatchObject({
      kind: 'account',
      id: lea.id,
      name: 'Léa Fontaine',
      email: lea.email,
      address: { address: '8 avenue Foch', postalCode: '69006', city: 'Lyon' },
      orderCount: 1,
      totalSpent: 20,
      mustChangePassword: false,
    });
    expect(page.orders.map((row) => row.reference)).toEqual([placed.reference]);
    expect(page.lastOrderAt).toBe(page.orders[0].createdAt);
    expect(JSON.stringify(page)).not.toMatch(/passwordHash|argon2|privacy/i);

    // The guest order's page names its « Client sans compte » page.
    const detail = (
      await http()
        .get(`/api/sites/${site}/orders/${guestOrder.id}`)
        .set('Cookie', owner)
        .expect(200)
    ).body as ManageOrderDetail;
    expect(detail.customerId).toBeNull();
    expect(detail.guestKey).toBe(md5('hugo@exemple.fr'));
    const accountOrder = (
      await http().get(`/api/sites/${site}/orders/${placed.id}`).set('Cookie', owner).expect(200)
    ).body as ManageOrderDetail;
    expect(accountOrder).toMatchObject({ customerId: lea.id, guestKey: null });

    const guest = (
      await http()
        .get(`/api/sites/${site}/customers/guests/${detail.guestKey}`)
        .set('Cookie', owner)
        .expect(200)
    ).body as ManageCustomerDetail;
    expect(guest).toMatchObject({
      kind: 'guest',
      name: 'Hugo Blanc',
      email: 'hugo@exemple.fr',
      address: { address: '3 rue des Lilas', postalCode: '75011', city: 'Paris' },
      orderCount: 1,
      totalSpent: 10,
    });
    expect(guest.orders.map((row) => row.reference)).toEqual([guestOrder.reference]);
  });

  it('answers 404 to anyone but the owner and for another shop’s customer', async () => {
    const { site, product } = await newShop();
    const other = await newShop();
    const mine = await signup(site, 'Inès', 'Garnier');
    const foreign = await signup(other.site, 'Paul', 'Mercier');
    await order(other.site, other.product, 1, { name: 'Invitée', email: 'ailleurs@exemple.fr' });
    await order(site, product, 1, { name: 'Ici', email: 'ici@exemple.fr' });

    const stranger = await newOwner();
    expect((await list(site, '', stranger).expect(404)).body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    await http().get(`/api/sites/${site}/customers/${mine.id}`).set('Cookie', stranger).expect(404);
    await http().get(`/api/sites/${site}/customers`).expect(401);

    const notHere = async (path: string) =>
      expect(
        (await http().get(`/api/sites/${site}/customers/${path}`).set('Cookie', owner).expect(404))
          .body.message,
      ).toBe(CUSTOMER_MESSAGES.customerNotFound);
    await notHere(foreign.id);
    await notHere(`guests/${md5('ailleurs@exemple.fr')}`);
    await notHere('pas-un-uuid');
    await notHere('guests/pas-une-cle');
    await notHere(`guests/${md5('inconnu@exemple.fr')}`);
    // The other shop's buyers are never in this list.
    const names = body(await list(site).expect(200)).items.map((row) => row.name);
    expect(names.sort()).toEqual(['Ici', 'Inès Garnier']);
  });

  it('keeps a deleted account’s orders, without a customer, as a guest', async () => {
    const { site, product } = await newShop();
    const tom = await signup(site, 'Tom', 'Leroy');
    const placed = await order(
      site,
      product,
      2,
      { name: 'Tom Leroy', email: tom.email },
      tom.cookie,
    );
    await http()
      .delete(`/api/public/sites/${site}/account`)
      .set('Cookie', tom.cookie)
      .set('X-Forwarded-For', newIp())
      .send({ password: PASSWORD })
      .expect(204);

    await http().get(`/api/sites/${site}/customers/${tom.id}`).set('Cookie', owner).expect(404);
    const rows = body(await list(site).expect(200)).items;
    expect(rows).toEqual([
      expect.objectContaining({ kind: 'guest', email: tom.email, orderCount: 1, totalSpent: 20 }),
    ]);
    const detail = (
      await http().get(`/api/sites/${site}/orders/${placed.id}`).set('Cookie', owner).expect(200)
    ).body as ManageOrderDetail;
    expect(detail).toMatchObject({ customerId: null, guestKey: rows[0].id });
  });
});

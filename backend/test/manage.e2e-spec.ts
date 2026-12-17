import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MANAGE_MESSAGES,
  SHOP_PRIVACY_VERSION,
  type AdminOrderDetail,
  type AdminPage,
  type AdminOrderRow,
  type ManageOrderDetail,
  type ManageOrderList,
  type ManageOverview,
  type ShopOrder,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { SHOP_NOT_FOUND_MESSAGE } from '../src/catalogue/catalogue.service';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { ADMIN_PASSWORD, adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { TERMS } from './auth-fixtures';

// Step 49, part A (T054): the « Gérer » space's orders, against the local PostgreSQL 16
// (DATABASE_URL in backend/.env): the list's search, filters, sort and pages, the status workflow
// (decision `order-statuses`), the stock put back on cancel (`cancel-restock`), the overview, the
// owner-only rule, the customer's « Mes commandes » and the admin panel's read-only view. Each
// request sends its own X-Forwarded-For, so the `order` limit never bites.

jest.setTimeout(60_000);

const ORDER_CUSTOMER = {
  name: 'Claire Morvan',
  email: 'claire@exemple.fr',
  phone: '06 12 34 56 78',
  address: '3 rue des Lilas',
  postalCode: '75011',
  city: 'Paris',
};

describe('« Gérer » space: orders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];
  const adminIds: string[] = [];
  let ipCounter = 1;
  let owner: { id: string; cookie: string };
  let shop: string;
  let product: string;

  const newIp = () => `198.18.${Math.floor(ipCounter / 250) + 40}.${(ipCounter++ % 250) + 1}`;
  const http = () => request(app.getHttpServer());

  function cookiePair(res: request.Response, name: string): string {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    const cookie = header?.find((c) => c.startsWith(`${name}=`));
    if (!cookie) throw new Error(`No ${name} cookie`);
    return cookie.split(';')[0];
  }

  async function newOwner(): Promise<{ id: string; cookie: string }> {
    const email = `manage-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Commerçante', email, password: 'motdepasse-solide' })
      .expect(201);
    return { id: res.body.id as string, cookie: cookiePair(res, SESSION_COOKIE) };
  }

  async function newSite(cookie: string, pack: 'ecommerce' | 'showcase' = 'ecommerce') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Épicerie test', pack })
      .expect(201);
    await prisma.site.update({ where: { id: res.body.id }, data: { status: 'published' } });
    return res.body.id as string;
  }

  async function newProduct(cookie: string, siteId: string, stock = 50): Promise<string> {
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Confitures' })
      .expect(201);
    const created = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Confiture de figues', price: 6.5, stock, categoryId: category.body.id })
      .expect(201);
    return created.body.id as string;
  }

  async function placeOrder(
    siteId: string,
    productId: string,
    quantity: number,
    customer = ORDER_CUSTOMER,
    cookie?: string,
  ): Promise<ShopOrder> {
    const req = http().post(`/api/public/sites/${siteId}/orders`).set('X-Forwarded-For', newIp());
    if (cookie) req.set('Cookie', cookie);
    const res = await req.send({ customer, items: [{ productId, quantity }] }).expect(201);
    return res.body as ShopOrder;
  }

  const listOrders = (query = '', cookie = owner.cookie) =>
    http().get(`/api/sites/${shop}/orders${query}`).set('Cookie', cookie);

  const changeStatus = (orderId: string, body: Record<string, unknown>, cookie = owner.cookie) =>
    http().patch(`/api/sites/${shop}/orders/${orderId}/status`).set('Cookie', cookie).send(body);

  const stockOf = async (id: string) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    owner = await newOwner();
    shop = await newSite(owner.cookie);
    product = await newProduct(owner.cookie, shop);
  });

  afterAll(async () => {
    await removeTestAdmins(prisma, adminIds);
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('lists the orders with search, status filters, sorting, counts and pages', async () => {
    const a = await placeOrder(shop, product, 1, { ...ORDER_CUSTOMER, name: 'Aline Petit' });
    const b = await placeOrder(shop, product, 3, {
      ...ORDER_CUSTOMER,
      name: 'Bruno Lefèvre',
      email: 'bruno@exemple.fr',
    });
    await changeStatus(b.id, { from: 'new', status: 'confirmed' }).expect(200);

    const all = (await listOrders().expect(200)).body as ManageOrderList;
    expect(all.items.map((o) => o.id)).toEqual([b.id, a.id]);
    expect(all).toMatchObject({ total: 2, page: 1, pageSize: 25 });
    expect(all.counts).toMatchObject({ all: 2, 'to-handle': 2, new: 1, confirmed: 1 });
    expect(all.items[0]).toEqual({
      id: b.id,
      reference: b.reference,
      status: 'confirmed',
      createdAt: b.createdAt,
      customerName: 'Bruno Lefèvre',
      customerEmail: 'bruno@exemple.fr',
      customerId: null,
      itemCount: 3,
      total: 19.5,
      paymentMethod: 'in_person',
      paymentStatus: 'unpaid',
    });

    // Search: e-mail, name (case and accents as typed), reference; counts follow the search.
    const byEmail = (await listOrders('?q=BRUNO@').expect(200)).body as ManageOrderList;
    expect(byEmail.items.map((o) => o.id)).toEqual([b.id]);
    expect(byEmail.counts).toMatchObject({ all: 1, new: 0, confirmed: 1 });
    const byName = (await listOrders('?q=aline').expect(200)).body as ManageOrderList;
    expect(byName.items.map((o) => o.id)).toEqual([a.id]);
    const byRef = (await listOrders(`?q=${a.reference.slice(4).toLowerCase()}`).expect(200))
      .body as ManageOrderList;
    expect(byRef.items.map((o) => o.id)).toEqual([a.id]);

    // Filter, combined with the search and the sort.
    const confirmed = (await listOrders('?status=confirmed').expect(200)).body as ManageOrderList;
    expect(confirmed.items.map((o) => o.id)).toEqual([b.id]);
    expect(confirmed.counts.all).toBe(2);
    const none = (await listOrders('?status=confirmed&q=aline').expect(200))
      .body as ManageOrderList;
    expect(none).toMatchObject({ items: [], total: 0 });
    const cheapest = (await listOrders('?sort=total-asc').expect(200)).body as ManageOrderList;
    expect(cheapest.items.map((o) => o.id)).toEqual([a.id, b.id]);
    const oldest = (await listOrders('?sort=oldest').expect(200)).body as ManageOrderList;
    expect(oldest.items.map((o) => o.id)).toEqual([a.id, b.id]);
    const page2 = (await listOrders('?page=2').expect(200)).body as ManageOrderList;
    expect(page2).toMatchObject({ items: [], total: 2, page: 2 });

    // Bad parameters: 400 with French messages.
    for (const [query, message] of [
      ['?status=perdue', MANAGE_MESSAGES.invalidFilter],
      ['?sort=prix', MANAGE_MESSAGES.invalidSort],
      ['?page=0', MANAGE_MESSAGES.invalidPage],
      ['?page=abc', MANAGE_MESSAGES.invalidPage],
      [`?q=${'x'.repeat(101)}`, MANAGE_MESSAGES.searchTooLong],
    ]) {
      const res = await listOrders(query).expect(400);
      expect(res.body.message).toEqual([message]);
    }
  });

  it('moves an order through the workflow and records each change', async () => {
    const placed = await placeOrder(shop, product, 2);
    const confirmed = (
      await changeStatus(placed.id, { from: 'new', status: 'confirmed' }).expect(200)
    ).body as ManageOrderDetail;
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.history).toEqual([
      { from: 'new', to: 'confirmed', at: expect.any(String) as string },
    ]);

    // Never backwards, never from a final status; `from` must be the current status.
    const back = await changeStatus(placed.id, { from: 'confirmed', status: 'new' }).expect(400);
    expect(back.body.message).toEqual([MANAGE_MESSAGES.invalidTransition('confirmed', 'new')]);
    const stale = await changeStatus(placed.id, { from: 'new', status: 'shipped' }).expect(409);
    expect(stale.body.message).toEqual([MANAGE_MESSAGES.statusChanged]);
    const bad = await changeStatus(placed.id, { from: 'confirmed', status: 'perdue' }).expect(400);
    expect(bad.body.message).toEqual([MANAGE_MESSAGES.invalidStatus]);

    await changeStatus(placed.id, { from: 'confirmed', status: 'shipped' }).expect(200);
    const delivered = (
      await changeStatus(placed.id, { from: 'shipped', status: 'delivered' }).expect(200)
    ).body as ManageOrderDetail;
    expect(delivered.history.map((e) => `${e.from}>${e.to}`)).toEqual([
      'new>confirmed',
      'confirmed>shipped',
      'shipped>delivered',
    ]);
    const cancel = await changeStatus(placed.id, { from: 'delivered', status: 'cancelled' }).expect(
      400,
    );
    expect(cancel.body.message).toEqual([
      MANAGE_MESSAGES.invalidTransition('delivered', 'cancelled'),
    ]);

    // A step may be skipped forward (« nouvelle » straight to « livrée »).
    const pickup = await placeOrder(shop, product, 1);
    await changeStatus(pickup.id, { from: 'new', status: 'delivered' }).expect(200);

    const page = (
      await http()
        .get(`/api/sites/${shop}/orders/${placed.id}`)
        .set('Cookie', owner.cookie)
        .expect(200)
    ).body as ManageOrderDetail;
    expect(page).toMatchObject({ status: 'delivered', reference: placed.reference });
    expect(page.history).toHaveLength(3);
  });

  it('puts the stock back when an order is cancelled, once, and skips deleted products', async () => {
    const other = await newProduct(owner.cookie, shop, 10);
    const before = await stockOf(product);
    const placed = await placeOrder(shop, product, 4);
    expect(await stockOf(product)).toBe(before - 4);

    await changeStatus(placed.id, { from: 'new', status: 'cancelled' }).expect(200);
    expect(await stockOf(product)).toBe(before);
    // A second cancel (another tab) changes nothing.
    await changeStatus(placed.id, { from: 'new', status: 'cancelled' }).expect(409);
    expect(await stockOf(product)).toBe(before);

    // The product is gone: the cancel still works.
    const gone = await placeOrder(shop, other, 2);
    await http()
      .delete(`/api/sites/${shop}/products/${other}`)
      .set('Cookie', owner.cookie)
      .expect(204);
    await changeStatus(gone.id, { from: 'new', status: 'confirmed' }).expect(200);
    const res = await changeStatus(gone.id, { from: 'confirmed', status: 'cancelled' }).expect(200);
    expect(res.body.status).toBe('cancelled');
  });

  it('answers 404 to anyone but the owner, and for an order of another site', async () => {
    const placed = await placeOrder(shop, product, 1);
    const intruder = await newOwner();
    const routes = [
      http().get(`/api/sites/${shop}/orders`),
      http().get(`/api/sites/${shop}/orders/${placed.id}`),
      http()
        .patch(`/api/sites/${shop}/orders/${placed.id}/status`)
        .send({ from: 'new', status: 'confirmed' }),
      http().get(`/api/sites/${shop}/manage/overview`),
    ];
    for (const route of routes) {
      const res = await route.set('Cookie', intruder.cookie).expect(404);
      expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    }
    await http().get(`/api/sites/${shop}/orders`).expect(401);

    // The owner's other shop can't reach this order through its own id.
    const otherShop = await newSite(owner.cookie);
    await http()
      .get(`/api/sites/${otherShop}/orders/${placed.id}`)
      .set('Cookie', owner.cookie)
      .expect(404)
      .expect((res) => expect(res.body.message).toBe(MANAGE_MESSAGES.orderNotFound));
    await http()
      .patch(`/api/sites/${otherShop}/orders/${placed.id}/status`)
      .set('Cookie', owner.cookie)
      .send({ from: 'new', status: 'cancelled' })
      .expect(404);
    await http().get(`/api/sites/${shop}/orders/pas-un-id`).set('Cookie', owner.cookie).expect(404);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.id } })).status).toBe('new');
  });

  it('sums up the shop on the overview; a showcase site has none', async () => {
    const owner2 = await newOwner();
    const shop2 = await newSite(owner2.cookie);
    const product2 = await newProduct(owner2.cookie, shop2);
    const one = await placeOrder(shop2, product2, 2); // 13 €
    const two = await placeOrder(shop2, product2, 1); // 6,50 €, cancelled
    await placeOrder(shop2, product2, 4); // 26 €
    await http()
      .patch(`/api/sites/${shop2}/orders/${two.id}/status`)
      .set('Cookie', owner2.cookie)
      .send({ from: 'new', status: 'cancelled' })
      .expect(200);
    await http()
      .patch(`/api/sites/${shop2}/orders/${one.id}/status`)
      .set('Cookie', owner2.cookie)
      .send({ from: 'new', status: 'shipped' })
      .expect(200);
    // An order older than 30 days counts in the statuses only.
    const old = await placeOrder(shop2, product2, 1);
    await prisma.order.update({
      where: { id: old.id },
      data: { createdAt: new Date(Date.now() - 40 * 24 * 3600 * 1000) },
    });

    const overview = (
      await http()
        .get(`/api/sites/${shop2}/manage/overview`)
        .set('Cookie', owner2.cookie)
        .expect(200)
    ).body as ManageOverview;
    expect(overview.statusCounts).toEqual({
      new: 2,
      confirmed: 0,
      shipped: 1,
      delivered: 0,
      cancelled: 1,
    });
    expect(overview.last30Days).toEqual({ orders: 3, revenue: 39, newCustomers: 0 });
    expect(overview).toMatchObject({ customerCount: 0, productCount: 1, categoryCount: 1 });
    expect(overview.recentOrders).toHaveLength(4);
    expect(overview.recentOrders[3].id).toBe(old.id);

    const showcase = await newSite(owner2.cookie, 'showcase');
    const res = await http()
      .get(`/api/sites/${showcase}/manage/overview`)
      .set('Cookie', owner2.cookie)
      .expect(404);
    expect(res.body.message).toBe(SHOP_NOT_FOUND_MESSAGE);
  });

  it('shows the new status in the customer’s « Mes commandes »', async () => {
    const signup = await http()
      .post(`/api/public/sites/${shop}/account/signup`)
      .set('X-Forwarded-For', newIp())
      .send({
        firstName: 'Claire',
        lastName: 'Morvan',
        email: `c-${randomUUID()}@exemple.fr`,
        phone: '06 12 34 56 78',
        password: 'motdepasse-client',
        acceptPrivacy: true,
        privacyVersion: SHOP_PRIVACY_VERSION,
      })
      .expect(201);
    const customer = cookiePair(signup, CUSTOMER_COOKIE);
    const placed = await placeOrder(shop, product, 1, ORDER_CUSTOMER, customer);

    const row = ((await listOrders(`?q=${placed.reference}`).expect(200)).body as ManageOrderList)
      .items[0];
    expect(row.customerId).toBe(signup.body.id);

    await changeStatus(placed.id, { from: 'new', status: 'shipped' }).expect(200);
    const mine = await http()
      .get(`/api/public/sites/${shop}/account/orders/${placed.id}`)
      .set('Cookie', customer)
      .expect(200);
    expect(mine.body.status).toBe('shipped');
  });

  it('shows the status, filter and order detail on the admin panel, read-only and logged', async () => {
    const admin = await createTestAdmin(prisma);
    adminIds.push(admin.id);
    const login = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', newIp())
      .send({ email: admin.email, password: ADMIN_PASSWORD })
      .expect(200);
    const cookie = adminCookie(login);
    const placed = await placeOrder(shop, product, 1);
    await changeStatus(placed.id, { from: 'new', status: 'confirmed' }).expect(200);

    const filtered = (
      await http()
        .get(`/api/admin/clients/${owner.id}/orders?status=confirmed`)
        .set('Cookie', cookie)
        .expect(200)
    ).body as AdminPage<AdminOrderRow>;
    expect(filtered.items.length).toBeGreaterThan(0);
    expect(filtered.items.every((o) => o.status === 'confirmed')).toBe(true);
    expect(filtered.items.map((o) => o.id)).toContain(placed.id);
    await http()
      .get(`/api/admin/clients/${owner.id}/orders?status=perdue`)
      .set('Cookie', cookie)
      .expect(400);

    const detail = (
      await http()
        .get(`/api/admin/clients/${owner.id}/orders/${placed.id}`)
        .set('Cookie', cookie)
        .expect(200)
    ).body as AdminOrderDetail;
    expect(detail).toMatchObject({
      reference: placed.reference,
      status: 'confirmed',
      siteId: shop,
      siteName: 'Épicerie test',
      customer: { email: 'claire@exemple.fr', phone: '06 12 34 56 78', city: 'Paris' },
      // Step 28: paid in person, so no Stripe reference.
      paymentMethod: 'in_person',
      paymentStatus: 'unpaid',
      paymentReference: null,
    });
    expect(detail.history).toEqual([{ from: 'new', to: 'confirmed', at: expect.any(String) }]);

    // Another client's order through this client's page: 404. Each read is in the log.
    const stranger = await newOwner();
    await http()
      .get(`/api/admin/clients/${stranger.id}/orders/${placed.id}`)
      .set('Cookie', cookie)
      .expect(404);
    const views = await prisma.adminAction.findMany({
      where: { adminId: admin.id, action: 'client.view' },
      orderBy: { createdAt: 'asc' },
    });
    expect(views.map((v) => v.details)).toEqual([
      { part: 'orders', page: 1, status: 'confirmed' },
      { part: 'order', reference: placed.reference },
    ]);

    // The admin session changes nothing: the owner's route doesn't read it.
    await http()
      .patch(`/api/sites/${shop}/orders/${placed.id}/status`)
      .set('Cookie', cookie)
      .send({ from: 'confirmed', status: 'cancelled' })
      .expect(401);
  });
});

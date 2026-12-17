import { randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ADMIN_ACTION_MESSAGES,
  ADMIN_CLIENT_PAGE_ORDERS,
  ADMIN_MESSAGES,
  ADMIN_PAGE_SIZE,
  DELETION_MESSAGES,
  purgeDateOf,
  type AdminActionList,
  type AdminActionRow,
  type AdminClientList,
  type AdminClientPage,
  type AdminOverview,
  type AdminSiteList,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { DeletionPurgeService } from '../src/deletion/deletion-purge.service';
import { FilesService } from '../src/files/files.service';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_PASSWORD, adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { TERMS } from './auth-fixtures';
import { createReadyDesign } from './design-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 40 (T075), part B: the admin panel's routes (lists, client page, overview, log) and its
// actions (unpublish, restore a site or an account, GDPR export), each written to `admin_action`,
// and a log entry that outlives the purge of its client. Against the local PostgreSQL 16; every
// row created here is removed afterwards. Search terms carry this run's marker, so other test
// files writing to the same database don't show up in the lists checked here.

const PASSWORD = 'motdepasse-solide';
const DAY_MS = 24 * 60 * 60 * 1000;

// Argon2 hashes on every login: under the full suite's load a test can pass 5 s, like the
// heavy tests of account, auth and deletion.
jest.setTimeout(30_000);

describe('Admin panel routes (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let purge: DeletionPurgeService;
  let files: FilesService;
  let adminId: string;
  let cookie: string;
  const adminIds: string[] = [];
  const clientEmails: string[] = [];
  const run = randomUUID().slice(0, 8);
  const previousBaseUrl = process.env.SITES_BASE_URL;
  let ipCounter = 0;

  const http = () => request(app.getHttpServer());
  const get = (path: string) => http().get(path).set('Cookie', cookie);
  const post = (path: string, body: object = {}) =>
    http().post(path).set('Cookie', cookie).send(body);
  const visit = (subdomain: string) =>
    http().get('/api/public/site').set('Host', `${subdomain}.localhost:3000`);

  /** A client with this run's marker in its name and email, and its session cookie. */
  async function newClient(label: string) {
    const email = `admin-panel-${run}-${label}-${randomUUID().slice(0, 6)}@siteforge.test`;
    clientEmails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', `192.0.2.${++ipCounter}`)
      .send({ ...TERMS, name: `Client ${run} ${label}`, email, password: PASSWORD })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const clientCookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    return { id: res.body.id as string, email, cookie: clientCookie };
  }

  async function newSite(clientCookie: string, name: string, pack = 'showcase') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', clientCookie)
      .send({ name: `${name} ${run}`, pack })
      .expect(201);
    return res.body.id as string;
  }

  async function publishedSite(clientCookie: string, name: string, pack = 'showcase') {
    const siteId = await newSite(clientCookie, name, pack);
    await plans.savePlan(siteId, { ...v2Sample(), businessName: `${name} ${run}` });
    const res = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', clientCookie)
      .expect(200);
    return { siteId, subdomain: res.body.subdomain as string };
  }

  /**
   * Orders written straight to the database, the newest last, two items of 6.25 € each; the
   * newest one paid online (step 28).
   */
  async function addOrders(siteId: string, count: number) {
    const base = Date.now() - count * 60_000;
    for (let i = 0; i < count; i++) {
      await prisma.order.create({
        data: {
          siteId,
          reference: `CMD-${run.toUpperCase()}${i}`,
          customerName: `Acheteur ${i}`,
          customerEmail: `acheteur-${i}@exemple.test`,
          customerPhone: '0102030405',
          customerAddress: '1 rue de la Paix',
          customerPostalCode: '75001',
          customerCity: 'Paris',
          totalCents: 1250,
          createdAt: new Date(base + i * 60_000),
          ...(i === count - 1
            ? {
                paymentMethod: 'online' as const,
                paymentStatus: 'paid' as const,
                stripePaymentIntentId: `pi_admin_${run}`,
                paidAt: new Date(base + i * 60_000),
              }
            : {}),
          items: {
            create: [
              {
                productName: 'Pain',
                unitPriceCents: 625,
                quantity: 2,
                lineTotalCents: 1250,
                position: 0,
              },
            ],
          },
        },
      });
    }
  }

  const entriesOf = (where: { clientId?: string; siteId?: string; action?: string }) =>
    prisma.adminAction.findMany({ where: { adminId, ...where }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    process.env.SITES_BASE_URL = 'http://localhost:3000';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    purge = app.get(DeletionPurgeService);
    files = app.get(FilesService);

    const admin = await createTestAdmin(prisma);
    adminId = admin.id;
    adminIds.push(admin.id);
    const login = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', '203.0.113.40')
      .send({ email: admin.email, password: ADMIN_PASSWORD })
      .expect(200);
    cookie = adminCookie(login);
  });

  afterAll(async () => {
    await removeTestAdmins(prisma, adminIds);
    await prisma.client.deleteMany({ where: { email: { in: clientEmails } } });
    await app.close();
    if (previousBaseUrl === undefined) delete process.env.SITES_BASE_URL;
    else process.env.SITES_BASE_URL = previousBaseUrl;
  });

  it('opens no admin route without an admin session, nor with a client session', async () => {
    const client = await newClient('wall');
    const siteId = await newSite(client.cookie, 'Mur');
    const routes: [string, string][] = [
      ['get', '/api/admin/overview'],
      ['get', '/api/admin/clients'],
      ['get', `/api/admin/clients/${client.id}`],
      ['get', `/api/admin/clients/${client.id}/orders`],
      ['get', `/api/admin/clients/${client.id}/orders/${randomUUID()}`],
      ['post', `/api/admin/clients/${client.id}/restore`],
      ['post', `/api/admin/clients/${client.id}/export`],
      ['get', '/api/admin/sites'],
      ['post', `/api/admin/sites/${siteId}/unpublish`],
      ['post', `/api/admin/sites/${siteId}/restore`],
      ['get', '/api/admin/actions'],
    ];
    for (const [method, path] of routes) {
      const call = () => (method === 'get' ? http().get(path) : http().post(path).send({}));
      const none = await call().expect(401);
      expect(none.body.message).toBe(ADMIN_MESSAGES.notLoggedIn);
      await call().set('Cookie', client.cookie).expect(401);
    }
    // Nothing was logged for those refusals.
    expect(await prisma.adminAction.count({ where: { clientId: client.id } })).toBe(0);
  });

  it('lists clients: search, state chips with counts, paging, never a hash', async () => {
    const a = await newClient('liste-a');
    const b = await newClient('liste-b');
    await newSite(a.cookie, 'Site A1');
    await newSite(a.cookie, 'Site A2');
    await http()
      .delete('/api/auth/account')
      .set('Cookie', b.cookie)
      .send({ password: PASSWORD })
      .expect(204);

    const res = await get(`/api/admin/clients?q=${run}-liste`).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = res.body as AdminClientList;
    expect(list.counts).toEqual({ all: 2, active: 1, deleted: 1 });
    expect(list).toMatchObject({ total: 2, page: 1, pageSize: ADMIN_PAGE_SIZE });
    // Newest sign-up first.
    expect(list.items.map((c) => c.email)).toEqual([b.email, a.email]);
    const rowA = list.items.find((c) => c.id === a.id)!;
    expect(rowA).toMatchObject({ siteCount: 2, deletedAt: null, purgeAt: null });
    const rowB = list.items.find((c) => c.id === b.id)!;
    expect(rowB.purgeAt).toBe(purgeDateOf(rowB.deletedAt!).toISOString());
    expect(Object.keys(rowA).sort()).toEqual(
      ['createdAt', 'deletedAt', 'email', 'id', 'name', 'purgeAt', 'siteCount'].sort(),
    );
    expect(JSON.stringify(list)).not.toMatch(/argon2|passwordHash|password/i);

    const deleted = (await get(`/api/admin/clients?q=${run}-liste&state=deleted`).expect(200))
      .body as AdminClientList;
    expect(deleted.items.map((c) => c.id)).toEqual([b.id]);
    expect(deleted.total).toBe(1);
    // The search is case-insensitive and also matches the name.
    const byName = (await get(`/api/admin/clients?q=CLIENT%20${run}%20LISTE-A`).expect(200))
      .body as AdminClientList;
    expect(byName.items.map((c) => c.id)).toEqual([a.id]);
    // Beyond the last page: no rows, the same counts.
    const far = (await get(`/api/admin/clients?q=${run}-liste&page=2`).expect(200))
      .body as AdminClientList;
    expect(far.items).toEqual([]);
    expect(far.total).toBe(2);
  });

  it('refuses a bad filter, page or search with 400 and French messages', async () => {
    const state = await get('/api/admin/clients?state=supprime').expect(400);
    expect(state.body.message).toEqual([ADMIN_ACTION_MESSAGES.invalidFilter]);
    const page = await get('/api/admin/clients?page=0').expect(400);
    expect(page.body.message).toEqual([ADMIN_ACTION_MESSAGES.invalidPage]);
    await get('/api/admin/sites?page=deux').expect(400);
    await get('/api/admin/sites?status=online').expect(400);
    const long = await get(`/api/admin/clients?q=${'x'.repeat(101)}`).expect(400);
    expect(long.body.message).toEqual([ADMIN_ACTION_MESSAGES.searchTooLong]);
    await get('/api/admin/actions?action=client.delete').expect(400);
    await get('/api/admin/actions?adminId=pas-un-id').expect(400);
  });

  it('opens a client page: logged first, sites with order counts, newest orders, its log', async () => {
    const client = await newClient('fiche');
    const shop = await publishedSite(client.cookie, 'Boutique fiche', 'ecommerce');
    const draftId = await newSite(client.cookie, 'Brouillon fiche');
    await addOrders(shop.siteId, ADMIN_CLIENT_PAGE_ORDERS + 1);
    // The draft uses its second custom design (step 37).
    await createReadyDesign(prisma, files, draftId, { number: 1, active: false });
    await createReadyDesign(prisma, files, draftId, { number: 2 });
    await prisma.site.update({ where: { id: draftId }, data: { customDesignCount: 2 } });

    const res = await get(`/api/admin/clients/${client.id}`).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const page = res.body as AdminClientPage;
    expect(JSON.stringify(page)).not.toMatch(/argon2|passwordHash/i);
    expect(page.client).toMatchObject({
      id: client.id,
      email: client.email,
      deletedAt: null,
      restorable: false,
    });
    expect(page.client.termsAcceptedAt).toEqual(expect.any(String));

    // The visit is in the log, and the page says when.
    const views = await entriesOf({ clientId: client.id, action: 'client.view' });
    expect(views).toHaveLength(1);
    expect(page.viewedAt).toBe(views[0].createdAt.toISOString());
    expect(page.actions[0]).toMatchObject({
      action: 'client.view',
      clientId: client.id,
      client: { email: client.email },
      admin: { id: adminId },
    });

    expect(page.sites.map((s) => s.id)).toEqual([shop.siteId, draftId]);
    const [shopCard, draftCard] = page.sites;
    expect(shopCard).toMatchObject({
      status: 'published',
      pack: 'ecommerce',
      subdomain: shop.subdomain,
      publicUrl: `http://${shop.subdomain}.localhost:3000`,
      orderCount: ADMIN_CLIENT_PAGE_ORDERS + 1,
      activeDesignNumber: null,
      customDesignCount: 0,
      restorable: false,
      // Step 28: the shop's payments, read-only; no Stripe account yet.
      shopPayments: {
        onlineEnabled: false,
        inPersonEnabled: true,
        vatStatus: 'franchise',
        stripe: {
          state: 'none',
          accountReference: null,
          chargesEnabled: false,
          payoutsEnabled: false,
          detailsSubmitted: false,
        },
      },
    });
    expect(draftCard).toMatchObject({
      status: 'draft',
      publicUrl: null,
      orderCount: 0,
      activeDesignNumber: 2,
      customDesignCount: 2,
      shopPayments: null,
    });

    expect(page.orders.total).toBe(ADMIN_CLIENT_PAGE_ORDERS + 1);
    expect(page.orders.totalAmount).toBe(12.5 * (ADMIN_CLIENT_PAGE_ORDERS + 1));
    expect(page.orders.items).toHaveLength(ADMIN_CLIENT_PAGE_ORDERS);
    // Newest first: the last order written comes first.
    expect(page.orders.items[0]).toMatchObject({
      reference: `CMD-${run.toUpperCase()}${ADMIN_CLIENT_PAGE_ORDERS}`,
      customerName: `Acheteur ${ADMIN_CLIENT_PAGE_ORDERS}`,
      siteId: shop.siteId,
      itemCount: 2,
      total: 12.5,
      status: 'new',
      paymentMethod: 'online',
      paymentStatus: 'paid',
    });
    expect(page.orders.items[1]).toMatchObject({
      paymentMethod: 'in_person',
      paymentStatus: 'unpaid',
    });

    // « Afficher les N autres »: every order, each page read logged as a view of the orders.
    const orders = await get(`/api/admin/clients/${client.id}/orders?page=1`).expect(200);
    expect(orders.body.items).toHaveLength(ADMIN_CLIENT_PAGE_ORDERS + 1);
    expect(orders.body.total).toBe(ADMIN_CLIENT_PAGE_ORDERS + 1);
    const views2 = await entriesOf({ clientId: client.id, action: 'client.view' });
    expect(views2).toHaveLength(2);
    expect(views2[1].details).toEqual({ part: 'orders', page: 1 });
    // The order's detail shows the payment's Stripe reference, never card data.
    const paid = await get(
      `/api/admin/clients/${client.id}/orders/${page.orders.items[0].id}`,
    ).expect(200);
    expect(paid.body).toMatchObject({ paymentReference: `pi_admin_${run}`, paymentStatus: 'paid' });

    await get(`/api/admin/clients/${randomUUID()}`).expect(404);
    const malformed = await get('/api/admin/clients/pas-un-id').expect(404);
    expect(malformed.body.message).toBe(ADMIN_ACTION_MESSAGES.clientNotFound);
  });

  it('lists sites: search by name or subdomain, status chips with counts, owner', async () => {
    const client = await newClient('sites');
    const online = await publishedSite(client.cookie, 'Fleuriste sites');
    const draftId = await newSite(client.cookie, 'Garage sites');
    const goneId = await newSite(client.cookie, 'Ancien sites');
    await http().delete(`/api/sites/${goneId}`).set('Cookie', client.cookie).expect(204);

    const list = (await get(`/api/admin/sites?q=sites%20${run}`).expect(200)).body as AdminSiteList;
    expect(list.counts).toEqual({ all: 3, published: 1, draft: 1, deleted: 1 });
    const row = list.items.find((s) => s.id === online.siteId)!;
    expect(row).toMatchObject({
      subdomain: online.subdomain,
      status: 'published',
      clientId: client.id,
      ownerEmail: client.email,
      deletedAt: null,
      lastAdminAction: null,
    });
    expect(row.lastPublishedAt).toEqual(expect.any(String));
    const gone = list.items.find((s) => s.id === goneId)!;
    expect(gone.purgeAt).toBe(purgeDateOf(gone.deletedAt!).toISOString());

    const drafts = (await get(`/api/admin/sites?q=sites%20${run}&status=draft`).expect(200))
      .body as AdminSiteList;
    expect(drafts.items.map((s) => s.id)).toEqual([draftId]);
    const bySubdomain = (await get(`/api/admin/sites?q=${online.subdomain}`).expect(200))
      .body as AdminSiteList;
    expect(bySubdomain.items.map((s) => s.id)).toEqual([online.siteId]);
  });

  it('unpublishes a site through the publishing rules, with an optional reason in the log', async () => {
    const client = await newClient('depub');
    const site = await publishedSite(client.cookie, 'Depublier');
    await visit(site.subdomain).expect(200);

    const tooLong = await post(`/api/admin/sites/${site.siteId}/unpublish`, {
      reason: 'x'.repeat(501),
    }).expect(400);
    expect(tooLong.body.message).toEqual([ADMIN_MESSAGES.reasonTooLong]);

    const res = await post(`/api/admin/sites/${site.siteId}/unpublish`, {
      reason: '  Contenu signalé  ',
    }).expect(200);
    expect(res.body).toMatchObject({
      id: site.siteId,
      status: 'draft',
      subdomain: site.subdomain,
      publicUrl: null,
      lastPublishedAt: null,
    });
    // Offline at once, subdomain kept (step 13's rules).
    await visit(site.subdomain).expect(404);
    const row = await prisma.site.findUniqueOrThrow({ where: { id: site.siteId } });
    expect(row).toMatchObject({ status: 'draft', subdomain: site.subdomain });
    expect(row.publishedSnapshot).toBeNull();

    const entries = await entriesOf({ siteId: site.siteId });
    expect(entries.map((e) => [e.action, e.clientId, e.details])).toEqual([
      ['site.unpublish', client.id, { reason: 'Contenu signalé' }],
    ]);

    // The note under the row of « Sites ».
    const list = (await get(`/api/admin/sites?q=${site.subdomain}`).expect(200))
      .body as AdminSiteList;
    expect(list.items[0].lastAdminAction).toEqual({
      action: 'site.unpublish',
      createdAt: entries[0].createdAt.toISOString(),
    });

    // Already offline: 409, nothing more logged. Unknown: 404.
    const again = await post(`/api/admin/sites/${site.siteId}/unpublish`).expect(409);
    expect(again.body.message).toBe(ADMIN_ACTION_MESSAGES.notPublished);
    await post(`/api/admin/sites/${randomUUID()}/unpublish`).expect(404);
    expect(await entriesOf({ siteId: site.siteId })).toHaveLength(1);
  });

  it('restores a deleted site within the window, not past it, not before its account', async () => {
    const client = await newClient('resto-site');
    const siteId = await newSite(client.cookie, 'Restaurer');
    const notDeleted = await post(`/api/admin/sites/${siteId}/restore`).expect(409);
    expect(notDeleted.body.message).toBe(ADMIN_ACTION_MESSAGES.siteNotDeleted);

    await http().delete(`/api/sites/${siteId}`).set('Cookie', client.cookie).expect(204);
    const res = await post(`/api/admin/sites/${siteId}/restore`, {
      reason: 'Supprimé par erreur',
    }).expect(200);
    expect(res.body).toMatchObject({ id: siteId, status: 'draft', deletedAt: null });
    // The client sees it again.
    await http().get(`/api/sites/${siteId}`).set('Cookie', client.cookie).expect(200);
    const entries = await entriesOf({ siteId });
    expect(entries.map((e) => [e.action, e.details])).toEqual([
      ['site.restore', { reason: 'Supprimé par erreur' }],
    ]);

    // Past the recovery window: the site's own rule answers.
    await http().delete(`/api/sites/${siteId}`).set('Cookie', client.cookie).expect(204);
    await prisma.site.update({
      where: { id: siteId },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    const expired = await post(`/api/admin/sites/${siteId}/restore`).expect(404);
    expect(expired.body.message).toBe(DELETION_MESSAGES.restoreExpired);

    // A deleted site of a deleted account: restore the account first.
    const other = await newClient('resto-site-compte');
    const otherSite = await newSite(other.cookie, 'Compte supprime');
    await http().delete(`/api/sites/${otherSite}`).set('Cookie', other.cookie).expect(204);
    await http()
      .delete('/api/auth/account')
      .set('Cookie', other.cookie)
      .send({ password: PASSWORD })
      .expect(204);
    const first = await post(`/api/admin/sites/${otherSite}/restore`).expect(409);
    expect(first.body.message).toBe(ADMIN_ACTION_MESSAGES.accountDeletedFirst);
    expect(await entriesOf({ siteId })).toHaveLength(1);
  });

  it('restores a deleted account within the window: the client can log in again', async () => {
    const client = await newClient('resto-compte');
    const notDeleted = await post(`/api/admin/clients/${client.id}/restore`).expect(409);
    expect(notDeleted.body.message).toBe(ADMIN_ACTION_MESSAGES.accountNotDeleted);

    await http()
      .delete('/api/auth/account')
      .set('Cookie', client.cookie)
      .send({ password: PASSWORD })
      .expect(204);
    const res = await post(`/api/admin/clients/${client.id}/restore`, {
      reason: 'Demande par téléphone',
    }).expect(200);
    expect(res.body).toMatchObject({ id: client.id, deletedAt: null, restorable: false });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/i);
    await http()
      .post('/api/auth/login')
      .set('X-Forwarded-For', `192.0.2.${++ipCounter}`)
      .send({ email: client.email, password: PASSWORD })
      .expect(200);
    const entries = await entriesOf({ clientId: client.id });
    expect(entries.map((e) => [e.action, e.siteId, e.details])).toEqual([
      ['client.restore', null, { reason: 'Demande par téléphone' }],
    ]);

    // Past the window: refused.
    await prisma.client.update({
      where: { id: client.id },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    const expired = await post(`/api/admin/clients/${client.id}/restore`).expect(404);
    expect(expired.body.message).toBe(DELETION_MESSAGES.accountRestoreExpired);
    await post(`/api/admin/clients/${randomUUID()}/restore`).expect(404);
  });

  it("exports a client's data as a download, logged with the reason and the site count", async () => {
    const client = await newClient('export');
    await publishedSite(client.cookie, 'Export');
    const res = await post(`/api/admin/clients/${client.id}/export`, {
      reason: 'Demande d’accès RGPD',
    }).expect(200);
    expect(res.headers['content-disposition']).toMatch(
      new RegExp(
        `^attachment; filename="siteforge-export-${client.id.slice(0, 8)}-\\d{4}-\\d{2}-\\d{2}\\.json"$`,
      ),
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.account).toMatchObject({ id: client.id, email: client.email });
    expect(res.body.sites).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash|tokenHash/i);
    const entries = await entriesOf({ clientId: client.id });
    expect(entries.map((e) => [e.action, e.details])).toEqual([
      ['client.export', { reason: 'Demande d’accès RGPD', sites: 1 }],
    ]);
    await post(`/api/admin/clients/${randomUUID()}/export`).expect(404);
  });

  it('gives the overview: figures, soonest purges first, latest log entries, sign-ups, publications', async () => {
    const client = await newClient('vue');
    const site = await publishedSite(client.cookie, 'Vue');
    await get(`/api/admin/clients/${client.id}`).expect(200);

    const overview = (await get('/api/admin/overview').expect(200)).body as AdminOverview;
    const { figures } = overview;
    expect(figures.clients.total).toBeGreaterThanOrEqual(1);
    expect(figures.clients.newLast7Days).toBeGreaterThanOrEqual(1);
    expect(figures.sites.published).toBeGreaterThanOrEqual(1);
    expect(figures.sites.total).toBeGreaterThanOrEqual(figures.sites.published);
    expect(figures.sites.drafts).toBeLessThanOrEqual(figures.sites.total);
    for (const value of [
      figures.orders.last30Days,
      figures.orders.shops,
      figures.orders.today,
      figures.pendingPurge.sites,
      figures.pendingPurge.accounts,
    ]) {
      expect(Number.isInteger(value)).toBe(true);
    }
    expect(overview.purges.length).toBeLessThanOrEqual(5);
    const purgeTimes = overview.purges.map((p) => Date.parse(p.purgeAt));
    expect(purgeTimes).toEqual([...purgeTimes].sort((a, b) => a - b));
    expect(overview.actions.length).toBeLessThanOrEqual(5);
    expect(overview.actions.length).toBeGreaterThanOrEqual(1);
    expect(overview.signups.length).toBeLessThanOrEqual(4);
    expect(overview.publications.length).toBeLessThanOrEqual(4);
    // Other test files publish in parallel, so only the order is checked, not who is in the top 4.
    const published = overview.publications.map((p) => Date.parse(p.lastPublishedAt));
    expect(published).toEqual([...published].sort((a, b) => b - a));
    expect(published[0]).toBeGreaterThanOrEqual(
      Date.parse(
        (
          await prisma.site.findUniqueOrThrow({ where: { id: site.siteId } })
        ).lastPublishedAt!.toISOString(),
      ),
    );
    expect(JSON.stringify(overview)).not.toMatch(/argon2|passwordHash/i);
  });

  it('lists the log newest first, filtered by action, admin and target', async () => {
    const client = await newClient('journal');
    const site = await publishedSite(client.cookie, 'Journal');
    await get(`/api/admin/clients/${client.id}`).expect(200);
    await post(`/api/admin/sites/${site.siteId}/unpublish`, { reason: 'Test du journal' }).expect(
      200,
    );

    const mine = (await get(`/api/admin/actions?adminId=${adminId}`).expect(200))
      .body as AdminActionList;
    const times = mine.items.map((a) => Date.parse(a.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(mine.items.every((a) => a.admin.id === adminId)).toBe(true);
    expect(mine.admins.map((a) => a.id)).toContain(adminId);

    const byEmail = (
      await get(`/api/admin/actions?target=${encodeURIComponent(client.email)}`).expect(200)
    ).body as AdminActionList;
    expect(byEmail.items.map((a) => a.action)).toEqual(['site.unpublish', 'client.view']);
    expect(byEmail.items[0]).toMatchObject({
      siteId: site.siteId,
      site: { subdomain: site.subdomain },
      client: { email: client.email },
      details: { reason: 'Test du journal' },
    });

    const bySubdomain = (await get(`/api/admin/actions?target=${site.subdomain}`).expect(200))
      .body as AdminActionList;
    expect(bySubdomain.items.map((a) => a.action)).toEqual(['site.unpublish']);

    const byAction = (
      await get(
        `/api/admin/actions?action=client.view&target=${encodeURIComponent(client.email)}`,
      ).expect(200)
    ).body as AdminActionList;
    expect(byAction.items.map((a) => a.action)).toEqual(['client.view']);

    const byShortId = (await get(`/api/admin/actions?target=${client.id.slice(0, 8)}`).expect(200))
      .body as AdminActionList;
    expect(byShortId.items.every((a) => a.clientId === client.id || a.siteId)).toBe(true);
    expect(byShortId.items.filter((a) => a.clientId === client.id)).toHaveLength(2);

    const none = (await get(`/api/admin/actions?target=introuvable-${run}`).expect(200))
      .body as AdminActionList;
    expect(none).toMatchObject({ items: [], total: 0 });
  });

  it('keeps the log entries about a client after the purge erases the client', async () => {
    const client = await newClient('purge');
    const site = await publishedSite(client.cookie, 'Purge');
    await get(`/api/admin/clients/${client.id}`).expect(200);
    await post(`/api/admin/sites/${site.siteId}/unpublish`, { reason: 'Avant purge' }).expect(200);
    await post(`/api/admin/clients/${client.id}/export`).expect(200);

    await http()
      .delete('/api/auth/account')
      .set('Cookie', client.cookie)
      .send({ password: PASSWORD })
      .expect(204);
    // Moves the clock: deleted 31 days ago, so the daily purge erases it now.
    await prisma.client.update({
      where: { id: client.id },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    await purge.purge();
    expect(await prisma.client.findUnique({ where: { id: client.id } })).toBeNull();
    expect(await prisma.site.findUnique({ where: { id: site.siteId } })).toBeNull();

    const kept = await entriesOf({ clientId: client.id });
    expect(kept.map((e) => e.action)).toEqual(['client.view', 'site.unpublish', 'client.export']);

    // The journal still lists them, the target shown as purged (client and site null).
    const byId = (await get(`/api/admin/actions?target=${client.id}`).expect(200))
      .body as AdminActionList;
    expect(byId.items.map((a) => a.action)).toEqual([
      'client.export',
      'site.unpublish',
      'client.view',
    ]);
    for (const entry of byId.items as AdminActionRow[]) {
      expect(entry.clientId).toBe(client.id);
      expect(entry.client).toBeNull();
      expect(entry.site).toBeNull();
    }
    expect(byId.items[1].details).toEqual({ reason: 'Avant purge' });
    const byShortId = (await get(`/api/admin/actions?target=${client.id.slice(0, 8)}`).expect(200))
      .body as AdminActionList;
    expect(byShortId.items.filter((a) => a.clientId === client.id)).toHaveLength(3);
    // The client page of a purged client: 404, and no new entry.
    await get(`/api/admin/clients/${client.id}`).expect(404);
    expect(await entriesOf({ clientId: client.id })).toHaveLength(3);
  });
});

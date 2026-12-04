import { randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ADMIN_ACTION_MESSAGES, ADMIN_PAGE_SIZE, type AdminActionList } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { DeletionPurgeService } from '../src/deletion/deletion-purge.service';
import { PlanService } from '../src/plans/plan.service';
import type { DashboardResponse } from '../src/publishing/dashboard.types';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_PASSWORD, adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 41, part A: the admin panel's actions seen from the client's side (the rules of step 13
// and step 22 hold, the owner's dashboard and session), the export matching the client's own,
// nothing to restore after the purge, and the log (one entry per page opened, the IP, paging).
// Step 40's `admin.e2e-spec.ts` checks each route's own answers. Against the local PostgreSQL 16;
// everything created here is removed afterwards.

const PASSWORD = 'motdepasse-solide';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Every admin request comes from this address, so the log's `ip` can be checked. */
const ADMIN_IP = '198.19.0.1';

jest.setTimeout(60_000);

describe('Admin actions and log, from the client side (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let purge: DeletionPurgeService;
  let adminId: string;
  let cookie: string;
  const adminIds: string[] = [];
  const clientEmails: string[] = [];
  const run = randomUUID().slice(0, 8);
  const previousBaseUrl = process.env.SITES_BASE_URL;
  let ipCounter = 0;

  const http = () => request(app.getHttpServer());
  const adminGet = (path: string) =>
    http().get(path).set('Cookie', cookie).set('X-Forwarded-For', ADMIN_IP);
  const adminPost = (path: string, body: object = {}) =>
    http().post(path).set('Cookie', cookie).set('X-Forwarded-For', ADMIN_IP).send(body);
  const publicSite = (subdomain: string) =>
    http().get('/api/public/site').set('Host', `${subdomain}.localhost:3000`);
  const sitePage = (subdomain: string) =>
    http().get('/').set('Host', `${subdomain}.localhost:3000`);

  async function newClient(label: string) {
    const email = `admin-rules-${run}-${label}@siteforge.test`;
    clientEmails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', `198.19.1.${++ipCounter}`)
      .send({ ...TERMS, name: `Client ${run} ${label}`, email, password: PASSWORD })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const clientCookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    return { id: res.body.id as string, email, cookie: clientCookie };
  }

  async function publishedSite(clientCookie: string, name: string) {
    const created = await http()
      .post('/api/sites')
      .set('Cookie', clientCookie)
      .send({ name: `${name} ${run}`, pack: 'showcase' })
      .expect(201);
    const siteId = created.body.id as string;
    await plans.savePlan(siteId, { ...v2Sample(), businessName: `${name} ${run}` });
    const res = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', clientCookie)
      .expect(200);
    return { siteId, subdomain: res.body.subdomain as string };
  }

  const dashboard = async (clientCookie: string) =>
    (await http().get('/api/dashboard').set('Cookie', clientCookie).expect(200))
      .body as DashboardResponse;

  const entriesAbout = (where: { clientId?: string; siteId?: string }) =>
    prisma.adminAction.findMany({ where, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    process.env.SITES_BASE_URL = 'http://localhost:3000';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    purge = app.get(DeletionPurgeService);

    const admin = await createTestAdmin(prisma);
    adminId = admin.id;
    adminIds.push(admin.id);
    const login = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', ADMIN_IP)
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

  it("unpublishes: « Site introuvable » 404 on the subdomain, a draft on the owner's dashboard, and the owner may publish again", async () => {
    const owner = await newClient('depub');
    const site = await publishedSite(owner.cookie, 'Depublier');
    await publicSite(site.subdomain).expect(200);

    await adminPost(`/api/admin/sites/${site.siteId}/unpublish`, {
      reason: 'Contenu signalé',
    }).expect(200);

    const page = await sitePage(site.subdomain).expect(404);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect(page.text).toContain('Site introuvable');
    await publicSite(site.subdomain).expect(404);

    // The owner, still logged in, sees a draft that keeps its subdomain (and so its reserved
    // `publicUrl`, as after the owner's own unpublish in step 13).
    await http().get('/api/auth/me').set('Cookie', owner.cookie).expect(200);
    const mine = (await dashboard(owner.cookie)).sites.find((s) => s.id === site.siteId);
    expect(mine).toMatchObject({
      status: 'draft',
      publishedAt: null,
      lastPublishedAt: null,
      subdomain: site.subdomain,
      publicUrl: `http://${site.subdomain}.localhost:3000`,
      unpublishedChanges: false,
    });

    // The admin's unpublish is not a suspension (decision `admin-actions`): the owner can publish
    // again at once, on the same subdomain. The panel's « Sites » note shows the admin's action.
    const again = await http()
      .post(`/api/sites/${site.siteId}/publish`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(again.body).toMatchObject({ status: 'published', subdomain: site.subdomain });
    await publicSite(site.subdomain).expect(200);

    const entries = await entriesAbout({ siteId: site.siteId });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      adminId,
      action: 'site.unpublish',
      clientId: owner.id,
      siteId: site.siteId,
      details: { reason: 'Contenu signalé' },
      ip: ADMIN_IP,
    });
  });

  it("restores a deleted site: the owner sees it again as a draft, the owner's session untouched", async () => {
    const owner = await newClient('resto-site');
    const site = await publishedSite(owner.cookie, 'Restaurer');
    await http().delete(`/api/sites/${site.siteId}`).set('Cookie', owner.cookie).expect(204);
    const before = await dashboard(owner.cookie);
    expect(before.sites.map((s) => s.id)).not.toContain(site.siteId);
    expect(before.deletedSites.map((s) => s.id)).toContain(site.siteId);

    await adminPost(`/api/admin/sites/${site.siteId}/restore`, {
      reason: 'Supprimé par erreur',
    }).expect(200);

    const after = await dashboard(owner.cookie);
    expect(after.sites.find((s) => s.id === site.siteId)).toMatchObject({
      status: 'draft',
      subdomain: site.subdomain,
    });
    expect(after.deletedSites.map((s) => s.id)).not.toContain(site.siteId);
    const list = await http().get('/api/sites').set('Cookie', owner.cookie).expect(200);
    expect((list.body as { id: string }[]).map((s) => s.id)).toContain(site.siteId);
    // A restored site stays offline until its owner publishes it.
    await publicSite(site.subdomain).expect(404);

    const entries = await entriesAbout({ siteId: site.siteId });
    expect(entries.map((e) => [e.adminId, e.action, e.clientId, e.details, e.ip])).toEqual([
      [adminId, 'site.restore', owner.id, { reason: 'Supprimé par erreur' }, ADMIN_IP],
    ]);
  });

  it('restores a deleted account: the old session stays ended, the login works, the sites are drafts', async () => {
    const owner = await newClient('resto-compte');
    const site = await publishedSite(owner.cookie, 'Compte');
    await http()
      .delete('/api/auth/account')
      .set('Cookie', owner.cookie)
      .send({ password: PASSWORD })
      .expect(204);
    await publicSite(site.subdomain).expect(404);

    await adminPost(`/api/admin/clients/${owner.id}/restore`, {
      reason: 'Demande par téléphone',
    }).expect(200);

    // The admin opens no session for the client: the old cookie stays dead, a login works.
    await http().get('/api/auth/me').set('Cookie', owner.cookie).expect(401);
    const login = await http()
      .post('/api/auth/login')
      .set('X-Forwarded-For', `198.19.1.${++ipCounter}`)
      .send({ email: owner.email, password: PASSWORD })
      .expect(200);
    const header = login.headers['set-cookie'] as unknown as string[];
    const fresh = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    const mine = (await dashboard(fresh)).sites.find((s) => s.id === site.siteId);
    expect(mine).toMatchObject({ status: 'draft', subdomain: site.subdomain });
    await publicSite(site.subdomain).expect(404);

    const entries = await entriesAbout({ clientId: owner.id });
    expect(entries.map((e) => [e.adminId, e.action, e.siteId, e.details, e.ip])).toEqual([
      [adminId, 'client.restore', null, { reason: 'Demande par téléphone' }, ADMIN_IP],
    ]);
  });

  it('has nothing to restore once the purge has run: 404 for the site, the account, the export and the page, nothing logged', async () => {
    const owner = await newClient('purge-site');
    const site = await publishedSite(owner.cookie, 'Purge');
    await http().delete(`/api/sites/${site.siteId}`).set('Cookie', owner.cookie).expect(204);
    const gone = await newClient('purge-compte');
    await http()
      .delete('/api/auth/account')
      .set('Cookie', gone.cookie)
      .send({ password: PASSWORD })
      .expect(204);
    // Moves the clock: both deleted 31 days ago, so the daily purge erases them now.
    await prisma.site.update({
      where: { id: site.siteId },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    await prisma.client.update({
      where: { id: gone.id },
      data: { deletedAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    await purge.purge();
    expect(await prisma.site.findUnique({ where: { id: site.siteId } })).toBeNull();
    expect(await prisma.client.findUnique({ where: { id: gone.id } })).toBeNull();

    const siteRes = await adminPost(`/api/admin/sites/${site.siteId}/restore`).expect(404);
    expect(siteRes.body.message).toBe(ADMIN_ACTION_MESSAGES.siteNotFound);
    await adminPost(`/api/admin/clients/${gone.id}/restore`).expect(404);
    await adminPost(`/api/admin/clients/${gone.id}/export`).expect(404);
    await adminGet(`/api/admin/clients/${gone.id}`).expect(404);
    await adminGet(`/api/admin/clients/${gone.id}/orders`).expect(404);
    expect(await entriesAbout({ siteId: site.siteId })).toHaveLength(0);
    expect(await entriesAbout({ clientId: gone.id })).toHaveLength(0);
  });

  it("exports from the panel exactly what the client's own « Télécharger mes données » gives", async () => {
    const owner = await newClient('export');
    const site = await publishedSite(owner.cookie, 'Export');
    await http()
      .post(`/api/public/sites/${site.siteId}/contact`)
      .set('X-Forwarded-For', `198.19.1.${++ipCounter}`)
      .send({ name: 'Visiteur', email: 'visiteur@exemple.test', message: 'Bonjour, une question.' })
      .expect(201);

    const fromPanel = (
      await adminPost(`/api/admin/clients/${owner.id}/export`, { reason: 'Demande RGPD' }).expect(
        200,
      )
    ).body as Record<string, unknown>;
    const own = (await http().get('/api/me/export').set('Cookie', owner.cookie).expect(200))
      .body as Record<string, unknown>;
    expect(typeof fromPanel.exportedAt).toBe('string');
    const { exportedAt: _panelDate, ...panelRest } = fromPanel;
    const { exportedAt: _ownDate, ...ownRest } = own;
    expect(panelRest).toEqual(ownRest);
    expect((ownRest.sites as unknown[]).length).toBe(1);

    const entries = await entriesAbout({ clientId: owner.id });
    expect(entries.map((e) => [e.action, e.details, e.ip])).toEqual([
      ['client.export', { reason: 'Demande RGPD', sites: 1 }, ADMIN_IP],
    ]);
  });

  it('logs each client page opened and each orders page, and never the lists, the overview or the journal', async () => {
    const owner = await newClient('vues');
    const countMine = () => prisma.adminAction.count({ where: { adminId } });

    const before = await countMine();
    for (const path of [
      '/api/admin/overview',
      '/api/admin/clients',
      `/api/admin/clients?q=${run}`,
      '/api/admin/sites',
      '/api/admin/actions',
      '/api/admin/auth/me',
    ]) {
      await adminGet(path).expect(200);
    }
    expect(await countMine()).toBe(before);

    for (let i = 0; i < 3; i++) await adminGet(`/api/admin/clients/${owner.id}`).expect(200);
    await adminGet(`/api/admin/clients/${owner.id}/orders?page=1`).expect(200);
    const entries = await entriesAbout({ clientId: owner.id });
    expect(entries.map((e) => [e.adminId, e.action, e.details, e.ip])).toEqual([
      [adminId, 'client.view', null, ADMIN_IP],
      [adminId, 'client.view', null, ADMIN_IP],
      [adminId, 'client.view', null, ADMIN_IP],
      [adminId, 'client.view', { part: 'orders', page: 1 }, ADMIN_IP],
    ]);
  });

  it('pages the journal: 25 per page, newest first across pages, the total, and an empty page past the end', async () => {
    const owner = await newClient('journal');
    const views = ADMIN_PAGE_SIZE + 5;
    for (let i = 0; i < views; i++) await adminGet(`/api/admin/clients/${owner.id}`).expect(200);

    const page = async (n: number) =>
      (await adminGet(`/api/admin/actions?target=${owner.id}&page=${n}`).expect(200))
        .body as AdminActionList;
    const first = await page(1);
    const second = await page(2);
    const third = await page(3);
    expect([first.total, first.page, first.pageSize]).toEqual([views, 1, ADMIN_PAGE_SIZE]);
    expect(first.items).toHaveLength(ADMIN_PAGE_SIZE);
    expect(second.items).toHaveLength(5);
    expect(third).toMatchObject({ items: [], total: views, page: 3 });

    const all = [...first.items, ...second.items];
    expect(new Set(all.map((a) => a.id)).size).toBe(views);
    const times = all.map((a) => Date.parse(a.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(all.every((a) => a.action === 'client.view' && a.clientId === owner.id)).toBe(true);

    for (const bad of ['0', '-1', 'abc', '1.5']) {
      await adminGet(`/api/admin/actions?page=${bad}`).expect(400);
    }
    await adminGet('/api/admin/actions?action=client.delete').expect(400);
  });
});

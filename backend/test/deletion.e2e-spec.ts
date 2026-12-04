import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ACCOUNT_DELETED_CODE,
  DELETION_MESSAGES,
  RECOVERY_DAYS,
  isRestorable,
  purgeCutoff,
  purgeDateOf,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { INVALID_CREDENTIALS_MESSAGE } from '../src/auth/auth.service';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { DeletionPurgeService } from '../src/deletion/deletion-purge.service';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 22 (T047): deletion with a recovery window, against the local PostgreSQL 16 with DATA_DIR
// pointed at a temporary folder. The clock "moves" by backdating `deleted_at`: a purge with a
// future `now` would also erase other test files' rows running in parallel.

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'motdepasse-solide';

describe('Deletion with a recovery window (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let purge: DeletionPurgeService;
  let dataDir: string;
  const previousEnv = {
    DATA_DIR: process.env.DATA_DIR,
    SITES_BASE_URL: process.env.SITES_BASE_URL,
  };
  const emails: string[] = [];
  const run = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());
  const diskPath = (url: string) => join(dataDir, url.replace(/^\/api\/files\//, ''));
  const cookieOf = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[])
      .find((c) => c.startsWith(`${SESSION_COOKIE}=`))!
      .split(';')[0];

  async function newClient(): Promise<{ cookie: string; email: string }> {
    const email = `deletion-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client suppression', email, password: PASSWORD })
      .expect(201);
    return { cookie: cookieOf(res), email };
  }

  /**
   * A published Pack 2 site with a logo, a section image and a product image on disk. Returns its
   * id, subdomain and the stored files' URLs.
   */
  async function publishedShop(cookie: string, name: string) {
    const created = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name, pack: 'ecommerce' })
      .expect(201);
    const siteId = created.body.id as string;
    await plans.savePlan(siteId, { ...v2Sample(), businessName: name });
    const logo = await http()
      .post(`/api/sites/${siteId}/logo`)
      .set('Cookie', cookie)
      .field('alt', `Logo ${name}`)
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(200);
    const image = await http()
      .post(`/api/sites/${siteId}/images`)
      .set('Cookie', cookie)
      .attach('file', PNG, { filename: 'vitrine.png', contentType: 'image/png' })
      .expect(201);
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Plantes' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Monstera', categoryId: category.body.id, price: 29, status: 'active' })
      .expect(201);
    const withImage = await http()
      .post(`/api/sites/${siteId}/products/${product.body.id}/images`)
      .set('Cookie', cookie)
      .field('alt', 'Monstera en pot')
      .attach('file', PNG, { filename: 'monstera.png', contentType: 'image/png' })
      .expect(201);
    const published = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', cookie)
      .expect(200);
    const files = [logo.body.logoUrl, image.body.url, withImage.body.images[0].url] as string[];
    for (const url of files) expect(existsSync(diskPath(url))).toBe(true);
    return { siteId, subdomain: published.body.subdomain as string, files };
  }

  const visit = (subdomain: string) =>
    http().get('/api/public/site').set('Host', `${subdomain}.localhost:3000`);
  const dashboard = async (cookie: string) =>
    (await http().get('/api/dashboard').set('Cookie', cookie).expect(200)).body as {
      sites: { id: string; status: string }[];
      deletedSites: { id: string; deletedAt: string; purgeAt: string }[];
    };
  /** Moves the clock: the site was deleted `days` ago. */
  const deletedDaysAgo = (siteId: string, days: number) =>
    prisma.site.update({
      where: { id: siteId },
      data: { deletedAt: new Date(Date.now() - days * DAY_MS) },
    });

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    process.env.SITES_BASE_URL = 'http://localhost:3000';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    purge = app.get(DeletionPurgeService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('computes the recovery window from RECOVERY_DAYS', () => {
    expect(RECOVERY_DAYS).toBe(30);
    const deletedAt = new Date('2026-12-01T10:00:00.000Z');
    expect(purgeDateOf(deletedAt).toISOString()).toBe('2026-12-31T10:00:00.000Z');
    expect(isRestorable(deletedAt, new Date('2026-12-31T09:59:59.999Z'))).toBe(true);
    expect(isRestorable(deletedAt, new Date('2026-12-31T10:00:00.000Z'))).toBe(false);
    expect(purgeCutoff(new Date('2026-12-31T10:00:00.000Z')).toISOString()).toBe(
      deletedAt.toISOString(),
    );
  });

  it('takes a deleted site offline at once, lists it as restorable, and restores it as a draft', async () => {
    const { cookie } = await newClient();
    const { siteId, subdomain } = await publishedShop(cookie, `Corbeille ${run}`);
    await visit(subdomain).expect(200);

    const before = Date.now();
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);
    await visit(subdomain).expect(404);
    await http().get(`/api/sites/${siteId}`).set('Cookie', cookie).expect(404);
    await http().get(`/api/sites/${siteId}/catalogue`).set('Cookie', cookie).expect(404);
    // Even its owner no longer reaches its public routes.
    await http().get(`/api/public/sites/${siteId}/catalogue`).set('Cookie', cookie).expect(404);
    expect((await http().get('/api/sites').set('Cookie', cookie)).body).toEqual([]);

    const board = await dashboard(cookie);
    expect(board.sites).toEqual([]);
    expect(board.deletedSites).toHaveLength(1);
    const [deleted] = board.deletedSites;
    expect(deleted.id).toBe(siteId);
    expect(Date.parse(deleted.deletedAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(deleted.purgeAt) - Date.parse(deleted.deletedAt)).toBe(
      RECOVERY_DAYS * DAY_MS,
    );

    // Another client can't restore it.
    const intruder = await newClient();
    await http()
      .post(`/api/sites/${siteId}/restore`)
      .set('Cookie', intruder.cookie)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));

    const restored = await http()
      .post(`/api/sites/${siteId}/restore`)
      .set('Cookie', cookie)
      .expect(200);
    expect(restored.body).toMatchObject({ id: siteId, status: 'draft', subdomain });
    expect((await dashboard(cookie)).deletedSites).toEqual([]);
    await http().get(`/api/sites/${siteId}`).set('Cookie', cookie).expect(200);
    // Restoring again changes nothing; republishing puts it back on the same address.
    await http().post(`/api/sites/${siteId}/restore`).set('Cookie', cookie).expect(200);
    await http().post(`/api/sites/${siteId}/publish`).set('Cookie', cookie).expect(200);
    await visit(subdomain).expect(200);
  }, 60_000);

  it('restores just before the window ends; erases rows and files after the purge', async () => {
    const { cookie } = await newClient();
    const { siteId, files } = await publishedShop(cookie, `Purge ${run}`);
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);

    // Day 29: still restorable, and the purge leaves it alone.
    await deletedDaysAgo(siteId, RECOVERY_DAYS - 1);
    await purge.purge();
    expect(await prisma.site.count({ where: { id: siteId } })).toBe(1);
    await http().post(`/api/sites/${siteId}/restore`).set('Cookie', cookie).expect(200);
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);

    // Day 31: too late to restore, gone from the dashboard, then erased by the purge.
    await deletedDaysAgo(siteId, RECOVERY_DAYS + 1);
    await http()
      .post(`/api/sites/${siteId}/restore`)
      .set('Cookie', cookie)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(DELETION_MESSAGES.restoreExpired));
    expect((await dashboard(cookie)).deletedSites).toEqual([]);
    for (const url of files) expect(existsSync(diskPath(url))).toBe(true);

    await purge.purge();
    expect(await prisma.site.count({ where: { id: siteId } })).toBe(0);
    expect(await prisma.product.count({ where: { siteId } })).toBe(0);
    expect(await prisma.page.count({ where: { siteId } })).toBe(0);
    for (const url of files) expect(existsSync(diskPath(url))).toBe(false);
    await http().post(`/api/sites/${siteId}/restore`).set('Cookie', cookie).expect(404);
  }, 60_000);

  it('deletes an account: sites offline, login blocked, restorable by logging in again', async () => {
    const { cookie, email } = await newClient();
    const { siteId, subdomain } = await publishedShop(cookie, `Compte ${run}`);

    await http()
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({ password: 'pas-le-bon-mot-de-passe' })
      .expect(403)
      .expect((r) => expect(r.body.message).toBe(DELETION_MESSAGES.wrongPassword));
    await http()
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({})
      .expect(400)
      .expect((r) => expect(r.body.message).toContain(DELETION_MESSAGES.passwordRequired));
    await visit(subdomain).expect(200);

    await http()
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({ password: PASSWORD })
      .expect(204);
    await http().get('/api/auth/me').set('Cookie', cookie).expect(401);
    await visit(subdomain).expect(404);

    // Login: the right password says the account can be restored; a wrong one stays generic.
    const blocked = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(403);
    expect(blocked.body).toMatchObject({
      message: DELETION_MESSAGES.accountDeleted,
      code: ACCOUNT_DELETED_CODE,
    });
    expect(Date.parse(blocked.body.purgeAt)).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    expect(blocked.headers['set-cookie']).toBeUndefined();
    await http()
      .post('/api/auth/login')
      .send({ email, password: 'pas-le-bon-mot-de-passe' })
      .expect(401)
      .expect((r) => expect(r.body.message).toBe(INVALID_CREDENTIALS_MESSAGE));
    await http()
      .post('/api/auth/restore')
      .send({ email, password: 'pas-le-bon-mot-de-passe' })
      .expect(401);

    const restored = await http()
      .post('/api/auth/restore')
      .send({ email, password: PASSWORD })
      .expect(200);
    expect(restored.body.email).toBe(email);
    const again = cookieOf(restored);
    const board = await dashboard(again);
    expect(board.sites).toEqual([expect.objectContaining({ id: siteId, status: 'draft' })]);
    // Logged in again (the `auth` limit allows 5 tries per minute per email: no extra login here).
    await http().get('/api/auth/me').set('Cookie', again).expect(200);
  }, 60_000);

  it('purges an account past the window with its sites and files', async () => {
    const { cookie, email } = await newClient();
    const { siteId, files } = await publishedShop(cookie, `Fin ${run}`);
    await http()
      .delete('/api/auth/account')
      .set('Cookie', cookie)
      .send({ password: PASSWORD })
      .expect(204);

    await prisma.client.update({
      where: { email },
      data: { deletedAt: new Date(Date.now() - (RECOVERY_DAYS + 1) * DAY_MS) },
    });
    // Past the window: the same generic answer as an unknown account.
    await http().post('/api/auth/login').send({ email, password: PASSWORD }).expect(401);
    await http().post('/api/auth/restore').send({ email, password: PASSWORD }).expect(401);

    await purge.purge();
    expect(await prisma.client.count({ where: { email } })).toBe(0);
    expect(await prisma.site.count({ where: { id: siteId } })).toBe(0);
    expect(await prisma.session.count({ where: { client: { email } } })).toBe(0);
    for (const url of files) expect(existsSync(diskPath(url))).toBe(false);
  }, 60_000);
});

import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ADMIN_ACTION_MESSAGES, ADMIN_MESSAGES } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_PASSWORD, adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 31 part C (T061, T062, decision `export-admin-only`): `POST /api/admin/sites/:id/export`.
// Only an admin session exports; the zip holds one project folder (Pack 1 from the published
// version or the draft, Pack 2 from a published shop); each export is logged as `site.export`.
// Against the local PostgreSQL 16; every row created here is removed afterwards.

const PASSWORD = 'motdepasse-solide';

// Argon2 on every login, and a Pack 2 export reads the whole repository.
jest.setTimeout(60_000);

/** The files of a zip (stored or deflated entries), by name, read from its central directory. */
function unzip(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('Not a zip');
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30);
    const comment = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

/** Supertest keeps a binary body as a Buffer only with its own parser. */
const binary = (res: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Admin site export (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let adminId: string;
  let cookie: string;
  const adminIds: string[] = [];
  const clientEmails: string[] = [];
  const run = randomUUID().slice(0, 8);
  let ipCounter = 0;

  const http = () => request(app.getHttpServer());
  const exportSite = (siteId: string, body: object = {}) =>
    http()
      .post(`/api/admin/sites/${siteId}/export`)
      .set('Cookie', cookie)
      .send(body)
      .buffer(true)
      .parse(binary);
  const json = (res: request.Response) => JSON.parse((res.body as Buffer).toString('utf8'));

  async function newClient(label: string) {
    const email = `admin-export-${run}-${label}@siteforge.test`;
    clientEmails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', `198.51.100.${++ipCounter}`)
      .send({ ...TERMS, name: `Client ${run} ${label}`, email, password: PASSWORD })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const clientCookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    return { id: res.body.id as string, cookie: clientCookie };
  }

  async function newSite(clientCookie: string, name: string, pack = 'showcase') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', clientCookie)
      .send({ name: `${name} ${run}`, pack })
      .expect(201);
    return res.body.id as string;
  }

  async function publish(clientCookie: string, siteId: string, tagline: string) {
    await plans.savePlan(siteId, { ...v2Sample(), businessName: `Export ${run}`, tagline });
    const res = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', clientCookie)
      .expect(200);
    return res.body.subdomain as string;
  }

  const exportsOf = (siteId: string) =>
    prisma.adminAction.findMany({
      where: { adminId, siteId, action: 'site.export' },
      orderBy: { createdAt: 'asc' },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    const admin = await createTestAdmin(prisma);
    adminId = admin.id;
    adminIds.push(admin.id);
    const login = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', '203.0.113.131')
      .send({ email: admin.email, password: ADMIN_PASSWORD })
      .expect(200);
    cookie = adminCookie(login);
  });

  afterAll(async () => {
    await removeTestAdmins(prisma, adminIds);
    await prisma.client.deleteMany({ where: { email: { in: clientEmails } } });
    await app.close();
  });

  it('is an admin route only: no session or a client session gets 401, the client has none', async () => {
    const client = await newClient('wall');
    const siteId = await newSite(client.cookie, 'Mur');
    await publish(client.cookie, siteId, 'Mur');
    const none = await http().post(`/api/admin/sites/${siteId}/export`).send({}).expect(401);
    expect(none.body.message).toBe(ADMIN_MESSAGES.notLoggedIn);
    await http()
      .post(`/api/admin/sites/${siteId}/export`)
      .set('Cookie', client.cookie)
      .send({})
      .expect(401);
    // No export among the client's own routes.
    for (const path of [`/api/sites/${siteId}/export`, `/api/sites/${siteId}/exports`]) {
      await http().post(path).set('Cookie', client.cookie).send({}).expect(404);
      await http().get(path).set('Cookie', client.cookie).expect(404);
    }
    expect(await prisma.adminAction.count({ where: { siteId } })).toBe(0);
  });

  it('exports a showcase site as a React project, published or draft, and logs it', async () => {
    const client = await newClient('vitrine');
    const siteId = await newSite(client.cookie, 'Vitrine');
    const subdomain = await publish(client.cookie, siteId, 'Version publiée');
    // A later edit stays in the draft.
    await plans.savePlan(siteId, {
      ...v2Sample(),
      businessName: `Export ${run}`,
      tagline: 'Version brouillon',
    });

    const res = await exportSite(siteId, { reason: '  Demande du client  ' }).expect(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="${subdomain}-site-react.zip"`,
    );
    expect(res.headers['cache-control']).toBe('no-store');
    const files = unzip(res.body as Buffer);
    const folder = `${subdomain}-site-react/`;
    expect([...files.keys()].every((name) => name.startsWith(folder))).toBe(true);
    const site = JSON.parse(files.get(`${folder}src/site.json`)!.toString('utf8'));
    expect(site.plan.tagline).toBe('Version publiée');
    expect(site.templateId).toBe('classic');
    const manifest = JSON.parse(files.get(`${folder}package.json`)!.toString('utf8'));
    expect(manifest.name).toBe(`${subdomain}-site`);
    expect([...files.keys()].some((name) => name.startsWith(`${folder}src/engine/`))).toBe(true);
    expect([...files.keys()].some((name) => name.includes('node_modules'))).toBe(false);

    const draft = await exportSite(siteId, { source: 'draft' }).expect(200);
    const draftSite = JSON.parse(
      unzip(draft.body as Buffer)
        .get(`${folder}src/site.json`)!
        .toString('utf8'),
    );
    expect(draftSite.plan.tagline).toBe('Version brouillon');

    const entries = await exportsOf(siteId);
    expect(entries.map((e) => e.details)).toEqual([
      { reason: 'Demande du client', pack: 'pack1', source: 'published' },
      { pack: 'pack1', source: 'draft' },
    ]);
    expect(entries[0].clientId).toBe(client.id);
  });

  it('refuses what it cannot export: 409 not published, no content, deleted; 404; 400', async () => {
    const client = await newClient('refus');
    const empty = await newSite(client.cookie, 'Vide');
    const notPublished = await exportSite(empty).expect(409);
    expect(json(notPublished).message).toBe(ADMIN_ACTION_MESSAGES.exportNotPublished);
    const noContent = await exportSite(empty, { source: 'draft' }).expect(409);
    expect(json(noContent).message).toBe(ADMIN_ACTION_MESSAGES.exportNoContent);
    const badSource = await exportSite(empty, { source: 'autre' }).expect(400);
    expect(json(badSource).message).toEqual([ADMIN_ACTION_MESSAGES.exportSourceInvalid]);

    const shop = await newSite(client.cookie, 'Boutique brouillon', 'ecommerce');
    const draftShop = await exportSite(shop, { source: 'draft' }).expect(409);
    expect(json(draftShop).message).toBe(ADMIN_ACTION_MESSAGES.exportShopNotPublished);

    const gone = await newSite(client.cookie, 'Supprimé');
    await publish(client.cookie, gone, 'Supprimé');
    await http().delete(`/api/sites/${gone}`).set('Cookie', client.cookie).expect(204);
    const deleted = await exportSite(gone, { source: 'draft' }).expect(409);
    expect(json(deleted).message).toBe(ADMIN_ACTION_MESSAGES.siteDeleted);

    for (const id of [randomUUID(), 'pas-un-id']) {
      const unknown = await exportSite(id).expect(404);
      expect(json(unknown).message).toBe(ADMIN_ACTION_MESSAGES.siteNotFound);
    }
    // Nothing logged for a refused export.
    for (const id of [empty, shop, gone]) expect(await exportsOf(id)).toHaveLength(0);
  });

  it('exports a published shop as the whole application with its seed, never a secret', async () => {
    const client = await newClient('boutique');
    const siteId = await newSite(client.cookie, 'Boutique', 'ecommerce');
    const subdomain = await publish(client.cookie, siteId, 'Boutique');

    const res = await exportSite(siteId, { source: 'draft' }).expect(200);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="${subdomain}-boutique.zip"`,
    );
    const files = unzip(res.body as Buffer);
    const folder = `${subdomain}-boutique/`;
    const names = [...files.keys()].map((name) => name.slice(folder.length));
    expect(names).toEqual(
      expect.arrayContaining([
        'package.json',
        'package-lock.json',
        'README.md',
        'LICENCE.md',
        '.env.example',
        'seed/site.json',
        'backend/package.json',
        'shared/package.json',
        'frontend/.env.production',
      ]),
    );
    expect(names.filter((name) => /(^|\/)\.env$/.test(name))).toEqual([]);
    expect(names.some((name) => name.includes('node_modules'))).toBe(false);
    const seed = JSON.parse(files.get(`${folder}seed/site.json`)!.toString('utf8'));
    expect(seed.site.id).toBe(siteId);
    expect(seed.site).not.toHaveProperty('clientId');
    expect(files.get(`${folder}.env.example`)!.toString('utf8')).toContain(subdomain);

    // A shop is always its published version, whatever was asked.
    const entries = await exportsOf(siteId);
    expect(entries.map((e) => e.details)).toEqual([{ pack: 'pack2', source: 'published' }]);
  });
});

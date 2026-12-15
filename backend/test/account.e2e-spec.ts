import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PlanSection } from '@siteforge/shared';
import request from 'supertest';
import { EXPORT_FORMAT } from '../src/account/account.service';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { v2Sample } from './plan-fixtures';
import { TERMS } from './auth-fixtures';

// Step 12: GDPR export, site deletion, section images and the site status fields, against
// the local PostgreSQL 16, with DATA_DIR pointed at a temporary folder.

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Account export, site deletion and section images (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let dataDir: string;
  const previousDataDir = process.env.DATA_DIR;
  const emails: string[] = [];

  const http = () => request(app.getHttpServer());

  async function newClient(): Promise<string> {
    const email = `account-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client export', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  async function newSite(cookie: string, pack: 'showcase' | 'ecommerce' = 'ecommerce') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Fleurs de Lison', pack })
      .expect(201);
    return res.body.id as string;
  }

  const diskPath = (url: string) => join(dataDir, url.replace(/^\/api\/files\//, ''));

  const uploadImage = async (cookie: string, siteId: string) =>
    (
      await http()
        .post(`/api/sites/${siteId}/images`)
        .set('Cookie', cookie)
        .attach('file', PNG, { filename: 'vitrine.png', contentType: 'image/png' })
        .expect(201)
    ).body as { url: string };

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
  });

  it('exports the account and every site without the password hash or sessions', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    await plans.savePlan(siteId, v2Sample());
    const cat = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Bouquets' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Bouquet du marché', categoryId: cat.body.id, price: 35, stock: 4 })
      .expect(201);
    // The site is a draft: its public routes answer its owner only (the builder's preview).
    await http()
      .post(`/api/public/sites/${siteId}/orders`)
      .set('Cookie', cookie)
      .send({
        customer: {
          name: 'Léa Martin',
          email: 'lea@example.fr',
          phone: '0612345678',
          address: '3 place du Marché',
          postalCode: '35000',
          city: 'Rennes',
        },
        items: [{ productId: product.body.id, quantity: 1 }],
      })
      .expect(201);
    await http()
      .post(`/api/public/sites/${siteId}/contact`)
      .set('Cookie', cookie)
      .send({ name: 'Léa', email: 'lea@example.fr', message: 'Livrez-vous le dimanche matin ?' })
      .expect(201);

    // Step 37: a custom design's record is exported (not its files, paths or hashes).
    const design = await prisma.siteDesign.create({
      data: {
        siteId,
        status: 'ready',
        number: 1,
        source: 'stub',
        model: 'stub',
        brief: 'Plus moderne',
        htmlPath: `designs/${siteId}/x/index.html`,
        htmlHash: 'a'.repeat(64),
        readyAt: new Date(),
      },
    });
    await prisma.site.update({
      where: { id: siteId },
      data: { activeDesignId: design.id, customDesignCount: 1 },
    });

    // Step 45: the subscriptions are exported, the trial of a purged site included.
    const { clientId } = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    await prisma.client.update({
      where: { id: clientId },
      data: { stripeCustomerId: `cus_export_${siteId}` },
    });
    const trial = { trialStartedAt: new Date(), trialEndsAt: new Date(), clientId };
    await prisma.subscription.create({ data: { ...trial, siteId: null, trialKey: 'ancien site' } });
    await prisma.subscription.create({
      data: {
        ...trial,
        siteId,
        trialKey: 'fleurs',
        status: 'active',
        interval: 'month',
        stripeSubscriptionId: `sub_export_${siteId}`,
        stripePriceId: 'price_export',
      },
    });

    const res = await http()
      .get('/api/me/export')
      .set('Cookie', cookie)
      .expect(200)
      .expect('Content-Type', /application\/json/)
      .expect('Cache-Control', 'no-store');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="siteforge-mes-donnees-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(res.body.format).toBe(EXPORT_FORMAT);
    expect(res.body.account).toMatchObject({
      name: 'Client export',
      email: emails.at(-1),
      termsVersion: TERMS.termsVersion,
      termsAcceptedAt: expect.any(String),
    });
    expect(res.body.account.stripeCustomerId).toBe(`cus_export_${siteId}`);
    expect(res.body.subscriptions).toEqual([
      expect.objectContaining({ siteId: null, trialKey: 'ancien site', status: null }),
      expect.objectContaining({
        siteId,
        status: 'active',
        interval: 'month',
        stripeSubscriptionId: `sub_export_${siteId}`,
      }),
    ]);
    expect(res.body.sites).toHaveLength(1);
    const [site] = res.body.sites;
    expect(site.id).toBe(siteId);
    expect(site.plan.pages[0].sections.length).toBeGreaterThan(0);
    expect(site.catalogue.products[0]).toMatchObject({ name: 'Bouquet du marché', price: 35 });
    expect(site.orders[0]).toMatchObject({ total: 35, customer: { name: 'Léa Martin' } });
    expect(site.contactMessages[0]).toMatchObject({ message: 'Livrez-vous le dimanche matin ?' });
    expect(site).toMatchObject({ activeDesignId: design.id, customDesignCount: 1 });
    expect(site.designs).toEqual([
      expect.objectContaining({ id: design.id, number: 1, status: 'ready', brief: 'Plus moderne' }),
    ]);
    expect(site.designs[0]).not.toHaveProperty('htmlPath');
    expect(site.designs[0]).not.toHaveProperty('htmlHash');

    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/passwordHash|password_hash|\$argon2/);
    expect(text).not.toMatch(/tokenHash|token_hash|sessions/);

    await http().get('/api/me/export').expect(401);
  }, 30_000);

  it('deletes a site (recovery window: content and files kept until the purge); another client gets 404', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const logo = await http()
      .post(`/api/sites/${siteId}/logo`)
      .set('Cookie', cookie)
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(200);
    const image = await uploadImage(cookie, siteId);
    const cat = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Plantes' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Monstera', categoryId: cat.body.id, price: 29 })
      .expect(201);
    const withImage = await http()
      .post(`/api/sites/${siteId}/products/${product.body.id}/images`)
      .set('Cookie', cookie)
      .field('alt', 'Monstera en pot')
      .attach('file', PNG, { filename: 'monstera.png', contentType: 'image/png' })
      .expect(201);
    const files = [logo.body.logoUrl, image.url, withImage.body.images[0].url] as string[];
    for (const url of files) expect(existsSync(diskPath(url))).toBe(true);

    const intruder = await newClient();
    await http()
      .delete(`/api/sites/${siteId}`)
      .set('Cookie', intruder)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));

    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(204);
    await http().get(`/api/sites/${siteId}`).set('Cookie', cookie).expect(404);
    // Step 22: kept for the recovery window; the purge is tested in test/deletion.e2e-spec.ts.
    expect(await prisma.product.count({ where: { siteId } })).toBe(1);
    for (const url of files) expect(existsSync(diskPath(url))).toBe(true);
    await http().delete(`/api/sites/${siteId}`).set('Cookie', cookie).expect(404);
  }, 30_000);

  it('stores section images and deletes the old file when a section image changes', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie, 'showcase');
    const plan = await plans.savePlan(siteId, v2Sample());
    const hero = plan.pages[0].sections.find((s) => s.type === 'hero') as Extract<
      PlanSection,
      { type: 'hero' }
    >;

    const first = await uploadImage(cookie, siteId);
    expect(first.url).toMatch(new RegExp(`^/api/files/images/${siteId}/[0-9a-f-]{36}\\.png$`));
    await http().get(first.url).expect(200).expect('Content-Type', 'image/png');
    const save = (image: string) =>
      http()
        .patch(`/api/sites/${siteId}/sections/${hero.id}`)
        .set('Cookie', cookie)
        .send({ content: { ...hero.content, image } })
        .expect(200);
    await save(first.url);

    const second = await uploadImage(cookie, siteId);
    await save(second.url);
    expect(existsSync(diskPath(first.url))).toBe(false);
    expect(existsSync(diskPath(second.url))).toBe(true);
    await save('');
    expect(existsSync(diskPath(second.url))).toBe(false);

    const notImage = await http()
      .post(`/api/sites/${siteId}/images`)
      .set('Cookie', cookie)
      .attach('file', Buffer.from('texte'), { filename: 'a.png', contentType: 'image/png' })
      .expect(415);
    expect(notImage.body.message).toMatch(/Format non pris en charge/);
  }, 30_000);

  it('ignores a status sent to PATCH: publishing has its own routes since step 13', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie, 'showcase');
    const created = await http().get(`/api/sites/${siteId}`).set('Cookie', cookie).expect(200);
    expect(created.body).toMatchObject({
      status: 'draft',
      publishedAt: null,
      lastPublishedAt: null,
      subdomain: null,
      publicUrl: null,
      generationCount: 0,
    });

    await http()
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({ status: 'published' })
      .expect(200)
      .expect((r) => expect(r.body).toMatchObject({ status: 'draft', publishedAt: null }));
  }, 30_000);
});

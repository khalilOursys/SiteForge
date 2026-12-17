import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SHOP_PRIVACY_VERSION, SITE_RUNTIME_ENTRY } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  collectSiteData,
  importSiteData,
  parseShopOwner,
  OWNER_MESSAGES,
  siteDataFiles,
} from '../src/site-export/site-data';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 31 (T062): the Pack 2 export's seed and the single-site mode. A shop is built on the
// platform (catalogue with a picture, a customer account, an order), its rows are collected, the
// owner's client is deleted (cascade), the rows are imported again with an owner from `.env`, and
// a second app in single-site mode (SINGLE_SITE_SUBDOMAIN) serves it on any host, with the
// « Gérer » space and its owner's login.

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const BUNDLE_INDEX = '<!doctype html><title>builder</title><div id="root"></div>';

const cookieOf = (res: request.Response, name: string): string => {
  const header = res.headers['set-cookie'] as unknown as string[];
  return header.find((c) => c.startsWith(`${name}=`))!.split(';')[0];
};

describe('Pack 2 export: seed and single-site mode (e2e)', () => {
  let platform: INestApplication;
  let shop: INestApplication | undefined;
  let prisma: PrismaService;
  let dataDir: string;
  let bundleDir: string;
  const run = randomUUID().slice(0, 8);
  const emails: string[] = [];
  const previousEnv = {
    DATA_DIR: process.env.DATA_DIR,
    SITES_BASE_URL: process.env.SITES_BASE_URL,
    PUBLIC_SITE_DIR: process.env.PUBLIC_SITE_DIR,
    SINGLE_SITE_SUBDOMAIN: process.env.SINGLE_SITE_SUBDOMAIN,
  };

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-export-data-'));
    bundleDir = mkdtempSync(join(tmpdir(), 'siteforge-export-bundle-'));
    mkdirSync(join(bundleDir, '.vite'));
    writeFileSync(
      join(bundleDir, '.vite', 'manifest.json'),
      JSON.stringify({
        [SITE_RUNTIME_ENTRY]: { file: 'assets/site-runtime-abc.js', isEntry: true },
      }),
    );
    writeFileSync(join(bundleDir, 'index.html'), BUNDLE_INDEX);
    process.env.DATA_DIR = dataDir;
    process.env.SITES_BASE_URL = 'http://localhost:3000';
    process.env.PUBLIC_SITE_DIR = bundleDir;
    delete process.env.SINGLE_SITE_SUBDOMAIN;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    platform = moduleRef.createNestApplication();
    configureApp(platform);
    await platform.init();
    prisma = platform.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await shop?.close();
    await platform.close();
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(bundleDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('reads the owner from .env values', () => {
    expect(
      parseShopOwner({ OWNER_EMAIL: ' Moi@Exemple.FR ', OWNER_PASSWORD: 'motdepasse' }),
    ).toEqual({
      owner: { email: 'moi@exemple.fr', password: 'motdepasse' },
    });
    expect(parseShopOwner({ OWNER_EMAIL: 'moi', OWNER_PASSWORD: 'motdepasse' })).toEqual({
      error: OWNER_MESSAGES.email,
    });
    expect(parseShopOwner({ OWNER_EMAIL: 'moi@exemple.fr', OWNER_PASSWORD: 'court' })).toEqual({
      error: OWNER_MESSAGES.password,
    });
  });

  it('collects one shop, imports it again and serves it on any host', async () => {
    const http = () => request(platform.getHttpServer());
    // The shop on the platform.
    const ownerEmail = `export-${randomUUID()}@siteforge.test`;
    emails.push(ownerEmail);
    const registered = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client export', email: ownerEmail, password: 'motdepasse-solide' })
      .expect(201);
    const cookie = cookieOf(registered, SESSION_COOKIE);
    const created = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: `Boutique export ${run}`, pack: 'ecommerce' })
      .expect(201);
    const siteId = created.body.id as string;
    await platform
      .get(PlanService)
      .savePlan(siteId, { ...v2Sample(), businessName: `Boutique export ${run}` });
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Bougies' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({
        name: 'Bougie lin',
        price: 18,
        stock: 10,
        status: 'active',
        categoryId: category.body.id,
      })
      .expect(201);
    await http()
      .post(`/api/sites/${siteId}/products/${product.body.id}/images`)
      .set('Cookie', cookie)
      .field('alt', 'Bougie lin')
      .attach('file', PNG, 'bougie.png')
      .expect(201);
    const published = await http()
      .post(`/api/sites/${siteId}/publish`)
      .set('Cookie', cookie)
      .expect(200);
    const subdomain = published.body.subdomain as string;
    const signup = await http()
      .post(`/api/public/sites/${siteId}/account/signup`)
      .set('X-Forwarded-For', `10.31.0.${Math.floor(Math.random() * 200) + 1}`)
      .send({
        firstName: 'Claire',
        lastName: 'Morvan',
        email: `claire-${run}@exemple.fr`,
        phone: '06 12 34 56 78',
        password: 'motdepasse-client',
        acceptPrivacy: true,
        privacyVersion: SHOP_PRIVACY_VERSION,
      })
      .expect(201);
    const order = await http()
      .post(`/api/public/sites/${siteId}/orders`)
      .set('Cookie', cookieOf(signup, CUSTOMER_COOKIE))
      .send({
        customer: {
          name: 'Claire Morvan',
          email: `claire-${run}@exemple.fr`,
          phone: '06 12 34 56 78',
          address: '12 rue des Lilas',
          postalCode: '69003',
          city: 'Lyon',
        },
        items: [{ productId: product.body.id, quantity: 2 }],
      })
      .expect(201);

    // The seed: this site's rows only, never its owner.
    const data = JSON.parse(JSON.stringify(await collectSiteData(prisma, siteId))) as Awaited<
      ReturnType<typeof collectSiteData>
    >;
    expect(data.site.id).toBe(siteId);
    expect(data.site).not.toHaveProperty('clientId');
    expect(JSON.stringify(data)).not.toContain(ownerEmail);
    expect(data.products.map((p) => p.stock)).toEqual([8]);
    expect(data.customers).toHaveLength(1);
    expect(data.customers[0].passwordHash).toMatch(/^\$argon2id\$/);
    expect(data.orders.map((o) => o.reference)).toEqual([order.body.reference]);
    expect(data.orders[0].customerId).toBe(data.customers[0].id);
    expect(data.orderItems).toHaveLength(1);
    const files = siteDataFiles(data);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(new RegExp(`^products/${siteId}/[0-9a-f-]{36}\\.png$`));
    expect(existsSync(join(dataDir, files[0]))).toBe(true);

    // The platform's rows go (the client's cascade), then come back as the export's.
    await prisma.client.delete({ where: { email: ownerEmail } });
    expect(await prisma.site.findUnique({ where: { id: siteId } })).toBeNull();
    const shopOwner = `proprio-${randomUUID()}@siteforge.test`;
    emails.push(shopOwner);
    const owner = { email: shopOwner, password: 'mot-de-passe-boutique' };
    expect(await importSiteData(prisma, data, owner)).toEqual({ imported: true, siteId });
    expect(await importSiteData(prisma, data, owner)).toEqual({
      imported: false,
      siteId,
      passwordChanged: false,
    });
    expect(
      await importSiteData(prisma, data, { ...owner, password: 'nouveau-mot-de-passe' }),
    ).toEqual({ imported: false, siteId, passwordChanged: true });
    const imported = await prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      include: { client: true, orders: true, customers: true },
    });
    expect(imported.client.email).toBe(shopOwner);
    expect(imported.status).toBe('published');
    expect(imported.orders.map((o) => o.customerId)).toEqual([data.customers[0].id]);

    // The exported shop: single-site mode, any host.
    process.env.SINGLE_SITE_SUBDOMAIN = subdomain;
    process.env.SITES_BASE_URL = 'https://www.maboutique.test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    shop = moduleRef.createNestApplication();
    configureApp(shop);
    await shop.init();
    const visit = (path: string, host = 'www.maboutique.test') =>
      request(shop!.getHttpServer()).get(path).set('Host', host);

    const home = await visit('/boutique').expect(200);
    expect(home.text).toContain('Bougie lin');
    expect(home.text).toContain('https://www.maboutique.test');
    await visit('/', '127.0.0.1:3000').expect(200);
    const site = await visit('/api/public/site', 'autre-hote.test').expect(200);
    expect(site.body.id).toBe(siteId);

    await visit('/gerer').expect(302).expect('Location', `/sites/${siteId}/gerer`);
    const space = await visit(`/sites/${siteId}/gerer/commandes`).expect(200);
    expect(space.text).toBe(BUNDLE_INDEX);
    expect(space.headers['x-robots-tag']).toBe('noindex, nofollow');
    await visit(`/sites/${randomUUID()}/gerer`).expect(404);

    const login = await request(shop.getHttpServer())
      .post('/api/auth/login')
      .send({ email: shopOwner, password: 'nouveau-mot-de-passe' })
      .expect(200);
    const overview = await request(shop.getHttpServer())
      .get(`/api/sites/${siteId}/manage/overview`)
      .set('Cookie', cookieOf(login, SESSION_COOKIE))
      .expect(200);
    expect(JSON.stringify(overview.body)).toContain(order.body.reference);
  });
});

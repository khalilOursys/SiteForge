import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  platformCss,
  PUBLISH_MESSAGES,
  SECTION_VARIANTS,
  SITE_RUNTIME_ENTRY,
  SITE_THEMES,
  siteFontsEntry,
  type PlanSection,
  type PublicSite,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { FilesService } from '../src/files/files.service';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { v2Sample } from './plan-fixtures';
import { TERMS } from './auth-fixtures';
import { createReadyDesign, DESIGN_CSS, DESIGN_HTML } from './design-fixtures';

// Step 13: publish on a subdomain, unpublish, draft protection (T021–T023), against the local
// PostgreSQL 16, with DATA_DIR pointed at a temporary folder, SITES_BASE_URL at the dev value and
// PUBLIC_SITE_DIR at a fake frontend build.
// Business names carry a per-run id so subdomains don't collide with other runs' leftovers.

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const CUSTOMER = {
  name: 'Camille Durand',
  email: 'camille@example.fr',
  phone: '06 12 34 56 78',
  address: '12 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
};

describe('Publishing on a subdomain (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  let files: FilesService;
  let dataDir: string;
  let bundleDir: string;
  const previousEnv = {
    DATA_DIR: process.env.DATA_DIR,
    SITES_BASE_URL: process.env.SITES_BASE_URL,
    PUBLIC_SITE_DIR: process.env.PUBLIC_SITE_DIR,
  };
  /** The fake public bundle's page, recognisable in answers. */
  const emails: string[] = [];
  const run = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());
  const diskPath = (url: string) => join(dataDir, url.replace(/^\/api\/files\//, ''));

  async function newClient(): Promise<string> {
    const email = `publish-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client publication', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /** A site with a saved plan named `businessName` (the plan's name becomes the site's). */
  async function siteWithPlan(
    cookie: string,
    businessName: string,
    pack: 'showcase' | 'ecommerce' = 'showcase',
  ) {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: businessName, pack })
      .expect(201);
    const siteId = res.body.id as string;
    const plan = await plans.savePlan(siteId, { ...v2Sample(), businessName });
    const hero = plan.pages[0].sections.find((s) => s.type === 'hero') as Extract<
      PlanSection,
      { type: 'hero' }
    >;
    return { siteId, hero };
  }

  const publish = (cookie: string, siteId: string) =>
    http().post(`/api/sites/${siteId}/publish`).set('Cookie', cookie);
  const unpublish = (cookie: string, siteId: string) =>
    http().post(`/api/sites/${siteId}/unpublish`).set('Cookie', cookie);
  /** `GET /api/public/site` as a visitor of `<sub>.localhost:3000`. */
  const visit = (subdomain: string) =>
    http().get('/api/public/site').set('Host', `${subdomain}.localhost:3000`);
  /** A page of `<sub>.localhost:3000` itself, outside /api. */
  const page = (subdomain: string, path = '/') =>
    http().get(path).set('Host', `${subdomain}.localhost:3000`);

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    process.env.SITES_BASE_URL = 'http://localhost:3000';
    bundleDir = mkdtempSync(join(tmpdir(), 'siteforge-bundle-'));
    mkdirSync(join(bundleDir, 'assets'));
    // Vite's manifest (step 38): the platform runtime and each theme's fonts.
    mkdirSync(join(bundleDir, '.vite'));
    writeFileSync(
      join(bundleDir, '.vite', 'manifest.json'),
      JSON.stringify({
        [SITE_RUNTIME_ENTRY]: { file: 'assets/site-runtime-abc123.js', isEntry: true },
        ...Object.fromEntries(
          SITE_THEMES.map((theme) => [
            siteFontsEntry(theme),
            { file: `assets/site-fonts-${theme}-abc123.css`, isEntry: true },
          ]),
        ),
      }),
    );
    writeFileSync(join(bundleDir, 'assets', 'public-site-abc123.js'), 'console.log("site");');
    writeFileSync(join(bundleDir, '.env'), 'SECRET=1');
    process.env.PUBLIC_SITE_DIR = bundleDir;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    plans = app.get(PlanService);
    files = app.get(FilesService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(bundleDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('refuses to publish a site without a plan, and another client’s site', async () => {
    const cookie = await newClient();
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Sans plan', pack: 'showcase' })
      .expect(201);
    const noPlan = await publish(cookie, res.body.id).expect(400);
    expect(noPlan.body.message).toEqual([PUBLISH_MESSAGES.planRequired]);

    const { siteId } = await siteWithPlan(cookie, `Autre client ${run}`);
    const stranger = await newClient();
    await publish(stranger, siteId)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
    await unpublish(stranger, siteId).expect(404);
    await http().post(`/api/sites/${siteId}/publish`).expect(401);
  }, 30_000);

  it('refuses to publish an image without a text alternative (T025)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Sans alt ${run}`);
    const plan = v2Sample();
    const about = plan.pages[0].sections.find((s) => s.type === 'about') as Extract<
      PlanSection,
      { type: 'about' }
    >;
    about.content.image = 'https://example.com/equipe.jpg';
    about.content.imageAlt = '  ';
    await plans.savePlan(siteId, { ...plan, businessName: `Sans alt ${run}` });
    const refused = await publish(cookie, siteId).expect(400);
    expect(refused.body.message).toEqual([PUBLISH_MESSAGES.imageAltRequired]);

    about.content.imageAlt = 'L’équipe devant la boutique';
    // A hero slide's picture needs one too (step 38, decision `lina-hero-slides`).
    const hero = plan.pages[0].sections.find((s) => s.type === 'hero') as Extract<
      PlanSection,
      { type: 'hero' }
    >;
    const slide = {
      title: 'Nos bouquets',
      subtitle: '',
      ctaLabel: '',
      image: 'https://example.com/bouquet.jpg',
      imageAlt: '',
    };
    hero.content.extraSlides = [slide];
    await plans.savePlan(siteId, { ...plan, businessName: `Sans alt ${run}` });
    const slideRefused = await publish(cookie, siteId).expect(400);
    expect(slideRefused.body.message).toEqual([PUBLISH_MESSAGES.imageAltRequired]);

    hero.content.extraSlides = [{ ...slide, imageAlt: 'Un bouquet de pivoines' }];
    await plans.savePlan(siteId, { ...plan, businessName: `Sans alt ${run}` });
    await publish(cookie, siteId).expect(200);
  }, 30_000);

  it('publishes on its own subdomain and serves the snapshot from the host (T021)', async () => {
    const cookie = await newClient();
    const name = `Fleurs de Lison ${run}`;
    const { siteId } = await siteWithPlan(cookie, name);

    const res = await publish(cookie, siteId).expect(200);
    const subdomain = `fleurs-de-lison-${run}`;
    expect(res.body).toMatchObject({
      id: siteId,
      status: 'published',
      subdomain,
      publicUrl: `http://${subdomain}.localhost:3000`,
      publishedAt: expect.any(String),
      lastPublishedAt: res.body.publishedAt,
    });

    const site = await visit(subdomain).expect(200).expect('Cache-Control', 'no-store');
    const body = site.body as PublicSite;
    expect(body).toMatchObject({
      id: siteId,
      pack: 'showcase',
      subdomain,
      domain: null,
      logo: null,
      catalogue: null,
      publishedAt: res.body.lastPublishedAt,
    });
    expect(body.plan.businessName).toBe(name);
    expect(body.plan.pages[0].sections.length).toBeGreaterThan(0);

    // Case and a trailing dot don't matter; a trusted proxy's X-Forwarded-Host is honored.
    await http()
      .get('/api/public/site')
      .set('Host', `${subdomain.toUpperCase()}.LOCALHOST.:3000`)
      .expect(200);
    await http()
      .get('/api/public/site')
      .set('Host', 'localhost:3001')
      .set('X-Forwarded-Host', `${subdomain}.localhost:3000`)
      .expect(200);

    // The owner's sites list shows it too.
    const list = await http().get('/api/sites').set('Cookie', cookie).expect(200);
    expect(list.body[0]).toMatchObject({ id: siteId, subdomain, status: 'published' });
  }, 30_000);

  it('snapshots the sector, theme and variants, and still serves an older snapshot (step 35)', async () => {
    const cookie = await newClient();
    const name = `Garage Lison ${run}`;
    const { siteId } = await siteWithPlan(cookie, name);
    await http()
      .patch(`/api/sites/${siteId}/theme`)
      .set('Cookie', cookie)
      .send({ theme: 'sport' })
      .expect(200);
    const res = await publish(cookie, siteId).expect(200);
    const subdomain = res.body.subdomain as string;

    const row = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    const snapshot = row.publishedSnapshot as { plan: PublicSite['plan'] };
    // The site has no activity: the sector comes from the plan's texts (« Garage »).
    expect([snapshot.plan.sector, snapshot.plan.theme]).toEqual(['auto', 'sport']);
    expect(snapshot.plan.pages[0].sections.every((s) => typeof s.variant === 'string')).toBe(true);

    // A snapshot taken before step 35: no sector, theme nor variant. It still renders, with the
    // defaults (sector from the activity, first variant of each section).
    const old = structuredClone(snapshot);
    delete old.plan.sector;
    delete old.plan.theme;
    for (const section of old.plan.pages[0].sections) delete section.variant;
    await prisma.site.update({
      where: { id: siteId },
      data: { publishedSnapshot: old as object, activity: 'Salon de coiffure' },
    });
    const body = (await visit(subdomain).expect(200)).body as PublicSite;
    expect([body.plan.sector, body.plan.theme]).toEqual(['beauty', 'beauty']);
    expect(body.plan.pages[0].sections.map((s) => s.variant)).toEqual(
      body.plan.pages[0].sections.map((s) => SECTION_VARIANTS[s.type][0]),
    );
  });

  it('keeps edits in the draft until « Republier », with the same subdomain', async () => {
    const cookie = await newClient();
    const { siteId, hero } = await siteWithPlan(cookie, `Atelier Bois ${run}`);
    const first = await publish(cookie, siteId).expect(200);
    const subdomain = first.body.subdomain as string;

    await http()
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ content: { ...hero.content, title: 'Nouveau titre en brouillon' } })
      .expect(200);
    await http()
      .patch(`/api/sites/${siteId}/palette`)
      .set('Cookie', cookie)
      .send({ primary: '#123456', secondary: '#654321', accent: '#abcdef' })
      .expect(200);

    const heroTitle = (site: PublicSite) =>
      site.plan.pages[0].sections.find((s) => s.type === 'hero')?.content.title;
    const before = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(heroTitle(before)).toBe(hero.content.title);
    expect(before.plan.palette.primary).not.toBe('#123456');

    const again = await publish(cookie, siteId).expect(200);
    expect(again.body).toMatchObject({
      subdomain,
      status: 'published',
      publishedAt: first.body.publishedAt,
    });
    expect(Date.parse(again.body.lastPublishedAt)).toBeGreaterThanOrEqual(
      Date.parse(first.body.lastPublishedAt),
    );
    const after = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(heroTitle(after)).toBe('Nouveau titre en brouillon');
    expect(after.plan.palette.primary).toBe('#123456');
    expect(after.socials).toBeNull();

    // Social links (T082) wait for « Republier » too, then show in the footer and on /contact.
    await prisma.site.update({
      where: { id: siteId },
      data: { instagram: 'https://instagram.com/atelier_bois', whatsapp: '07 12 34 56 78' },
    });
    expect(((await visit(subdomain).expect(200)).body as PublicSite).socials).toBeNull();
    await publish(cookie, siteId).expect(200);
    const withSocials = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(withSocials.socials).toEqual({
      instagram: 'https://instagram.com/atelier_bois',
      whatsapp: '07 12 34 56 78',
    });
  }, 30_000);

  it('flags « modifications non publiées » on the dashboard until « Republier » (step 22)', async () => {
    const cookie = await newClient();
    const { siteId, hero } = await siteWithPlan(cookie, `Tableau ${run}`);
    const draft = await siteWithPlan(cookie, `Brouillon tableau ${run}`);
    const flags = async () => {
      const res = await http().get('/api/dashboard').set('Cookie', cookie).expect(200);
      const sites = res.body.sites as { id: string; status: string; unpublishedChanges: boolean }[];
      return Object.fromEntries(sites.map((s) => [s.id, [s.status, s.unpublishedChanges]]));
    };

    await publish(cookie, siteId).expect(200);
    expect(await flags()).toEqual({
      [siteId]: ['published', false],
      [draft.siteId]: ['draft', false],
    });

    await http()
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ content: { ...hero.content, title: 'Titre modifié' } })
      .expect(200);
    expect((await flags())[siteId]).toEqual(['published', true]);

    await publish(cookie, siteId).expect(200);
    expect((await flags())[siteId]).toEqual(['published', false]);

    // Another client sees none of them; no session is a 401.
    expect(
      (
        await http()
          .get('/api/dashboard')
          .set('Cookie', await newClient())
      ).body,
    ).toEqual({
      sites: [],
      deletedSites: [],
    });
    await http().get('/api/dashboard').expect(401);
  }, 30_000);

  it('answers 404 once unpublished, keeps the subdomain reserved, and republishes on it (T022)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Garage Central ${run}`);
    const subdomain = (await publish(cookie, siteId).expect(200)).body.subdomain as string;
    await visit(subdomain).expect(200);

    const res = await unpublish(cookie, siteId).expect(200);
    expect(res.body).toMatchObject({
      status: 'draft',
      publishedAt: null,
      lastPublishedAt: null,
      subdomain,
      publicUrl: `http://${subdomain}.localhost:3000`,
    });
    await visit(subdomain)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
    // Unpublishing twice is harmless.
    await unpublish(cookie, siteId).expect(200);

    // Another site with the same name can't take the reserved subdomain.
    const twinCookie = await newClient();
    const { siteId: twin } = await siteWithPlan(twinCookie, `Garage Central ${run}`);
    expect((await publish(twinCookie, twin).expect(200)).body.subdomain).toBe(`${subdomain}-2`);

    const back = await publish(cookie, siteId).expect(200);
    expect(back.body.subdomain).toBe(subdomain);
    await visit(subdomain).expect(200);
  }, 30_000);

  it('answers 404 for a draft, unknown or reserved subdomains and foreign hosts (T023)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Brouillon ${run}`);
    // Never published: no subdomain yet, and its would-be host is unknown.
    await visit(`brouillon-${run}`).expect(404);
    // A draft holding a subdomain (set directly) is still hidden.
    await prisma.site.update({ where: { id: siteId }, data: { subdomain: `brouillon-${run}` } });
    await visit(`brouillon-${run}`)
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
    // A published status without a snapshot (never through the API) is hidden too.
    await prisma.site.update({ where: { id: siteId }, data: { status: 'published' } });
    await visit(`brouillon-${run}`).expect(404);

    await visit(`inconnu-${run}`).expect(404);
    await visit('www').expect(404);
    await http().get('/api/public/site').set('Host', 'localhost:3000').expect(404);
    await http().get('/api/public/site').set('Host', `a.brouillon-${run}.localhost`).expect(404);
    await http().get('/api/public/site').set('Host', `brouillon-${run}.example.com`).expect(404);
  }, 30_000);

  it('serves a published site’s complete page from its host, and the French 404 page otherwise', async () => {
    const notFound = (res: request.Response) => {
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.text).toContain('Site introuvable');
    };
    const cookie = await newClient();
    const name = `Pages Publiques ${run}`;
    const { siteId } = await siteWithPlan(cookie, name);
    const subdomain = `pages-publiques-${run}`;
    // Never published (T023), then a draft holding the subdomain.
    await page(subdomain).expect(404).expect(notFound);
    await prisma.site.update({ where: { id: siteId }, data: { subdomain } });
    await page(subdomain).expect(404).expect(notFound);

    await publish(cookie, siteId).expect(200);
    const res = await page(subdomain).expect(200).expect('Cache-Control', 'no-store');
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    // Step 38: the complete HTML, rendered by the server from the snapshot.
    expect(res.text).toMatch(/^<!doctype html>/);
    expect(res.text).toContain(`<title>${name}`);
    expect(res.text).toContain('<meta property="og:title"');
    expect(res.text).toContain(`<link rel="canonical" href="http://${subdomain}.localhost:3000/">`);
    // Separate pages (T082): the menu links to them; the contact form is on /contact.
    expect(res.text).toContain('href="/contact" aria-current="false">Contact</a>');
    expect(res.text).not.toContain(`data-site="${siteId}"`);
    expect(res.text).not.toContain('class="sf-socials"');
    const contactPage = await page(subdomain, '/contact').expect(200);
    expect(contactPage.text).toContain(`data-site="${siteId}"`);
    expect(contactPage.text).toContain(
      `<link rel="canonical" href="http://${subdomain}.localhost:3000/contact">`,
    );
    const aboutPage = await page(subdomain, '/a-propos').expect(200);
    expect(aboutPage.text).toContain(`<title>À propos — ${name}</title>`);
    expect(aboutPage.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.text).toContain('<script type="module" src="/assets/site-runtime-abc123.js">');
    expect(res.text).toMatch(
      /<link rel="stylesheet" href="\/assets\/site-fonts-[a-z]+-abc123.css">/,
    );
    expect(res.text).not.toContain('{{');
    const csp = res.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toMatch(/style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    await page(subdomain, '/index.html').expect(200);
    await http().head('/').set('Host', `${subdomain}.localhost:3000`).expect(200);

    // The template's CSS, linked by the page with its version.
    const cssHref = /<link rel="stylesheet" href="(\/_sf\/[^"]+)">/.exec(res.text)?.[1] ?? '';
    expect(cssHref).toMatch(/^\/_sf\/classic\/[a-z]+\.css\?v=[0-9a-f]{12}$/);
    const css = await page(subdomain, cssHref.replace(/&amp;/g, '&')).expect(200);
    expect(css.headers['content-type']).toMatch(/^text\/css/);
    expect(css.headers['cache-control']).toContain('immutable');
    expect(css.text).toContain('.sf-header');
    const stale = await page(subdomain, '/_sf/classic/food.css?v=old').expect(200);
    expect(stale.headers['cache-control']).toBe('no-cache');
    await page(subdomain, '/_sf/classic/nope.css').expect(404).expect(notFound);
    await page(subdomain, '/_sf/other/food.css').expect(404).expect(notFound);

    // The build's assets, and nothing else from its folder.
    const asset = await page(subdomain, '/assets/public-site-abc123.js').expect(200);
    expect(asset.text).toContain('console.log');
    expect(asset.headers['cache-control']).toContain('immutable');
    await page(subdomain, '/assets/absent.js').expect(404).expect(notFound);
    await page(subdomain, '/assets/../.env').expect(404);
    await page(subdomain, '/assets/%2e%2e/.env').expect(404);
    await page(subdomain, '/.env').expect(404).expect(notFound);
    await page(subdomain, '/.vite/manifest.json').expect(404).expect(notFound);
    await page(subdomain, '/nous-contacter').expect(404).expect(notFound);
    await page(subdomain, '/public-site.html').expect(404).expect(notFound);
    // A showcase site has no shop pages.
    await page(subdomain, '/boutique').expect(404).expect(notFound);
    await page(subdomain, '/panier').expect(404).expect(notFound);
    await page(subdomain, '/commande').expect(404).expect(notFound);
    await http().post('/').set('Host', `${subdomain}.localhost:3000`).expect(404);
    // The API keeps answering on the site's host.
    await visit(subdomain).expect(200);

    // Without a build (no runtime), a published site is « momentanément indisponible » (503).
    renameSync(join(bundleDir, '.vite'), join(bundleDir, '.vite-off'));
    try {
      const down = await page(subdomain).expect(503);
      expect(down.text).toContain('momentanément indisponible');
    } finally {
      renameSync(join(bundleDir, '.vite-off'), join(bundleDir, '.vite'));
    }

    // Unpublished (T022): the same 404 page as an unknown or reserved subdomain.
    await unpublish(cookie, siteId).expect(200);
    await page(subdomain).expect(404).expect(notFound);
    await page(`inconnu-${run}`).expect(404).expect(notFound);
    await page('www', '/assets/public-site-abc123.js').expect(404);
    await page('www', '/_sf/classic/food.css').expect(404);
    // Other hosts (the builder, the base domain) never get these pages.
    const builder = await http().get('/').set('Host', 'localhost:3000').expect(404);
    expect(builder.text).not.toContain('Site introuvable');
  }, 30_000);

  it('serves a shop’s pages from its host with live prices and stock (step 38, shop-rendering)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Boutique Pages ${run}`, 'ecommerce');
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Linge de table' })
      .expect(201);
    const hidden = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Réserve', visible: false })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Nappe <lin>', categoryId: category.body.id, price: 30, stock: 4 })
      .expect(201);
    const secret = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Pièce cachée', categoryId: hidden.body.id, price: 10, stock: 1 })
      .expect(201);
    const subdomain = (await publish(cookie, siteId).expect(200)).body.subdomain as string;
    const productPath = `/produit/${product.body.id as string}`;

    // Home: « Explorez par catégorie », « Nos essentiels », the shop link and the cart link.
    const home = await page(subdomain).expect(200);
    expect(home.text).toContain('>Explorez par catégorie</h2>');
    expect(home.text).toContain('>Nos essentiels</h2>');
    expect(home.text).toContain(`href="${productPath}"`);
    expect(home.text).toContain('Nappe &lt;lin&gt;');
    // The cart icon: a link to /panier without the script, the mini-cart's opener with it (T081).
    expect(home.text).toContain(
      `href="/panier" data-sf="cart" data-sf-open="sf-minicart" data-site="${siteId}"`,
    );
    expect(home.text).toContain('id="sf-minicart"');
    expect(home.text).toContain('id="sf-search"');
    expect(home.text).not.toContain('Pièce cachée');

    const shop = await page(subdomain, '/boutique').expect(200).expect('Cache-Control', 'no-store');
    expect(shop.text).toContain('<h1 class="sf-pageband__title">Boutique</h1>');
    expect(shop.text).toContain(`href="${productPath}"`);
    expect(shop.text).toContain('href="/categorie/linge-de-table"');
    expect(shop.text).not.toContain('/categorie/reserve');
    expect(shop.headers['content-security-policy']).toContain("default-src 'none'");
    expect(shop.text).toContain(
      `<link rel="canonical" href="http://${subdomain}.localhost:3000/boutique">`,
    );

    // The search of the whole shop (the header's search, part J) filters /boutique too.
    const search = await page(subdomain, '/boutique?q=zzz-introuvable').expect(200);
    expect(search.text).toContain('Aucun produit ne correspond à vos filtres');
    expect(search.text).toContain('<meta name="robots" content="noindex">');

    const cat = await page(subdomain, '/categorie/linge-de-table?tri=prix-croissant').expect(200);
    expect(cat.text).toContain('<option value="prix-croissant" selected>');
    expect(cat.text).toContain(`href="${productPath}"`);
    const none = await page(subdomain, '/categorie/linge-de-table?q=zzz').expect(200);
    expect(none.text).toContain('Aucun produit ne correspond à vos filtres');

    const item = await page(subdomain, productPath).expect(200);
    expect(item.text).toContain(`<title>Nappe &lt;lin&gt; — `);
    expect(item.text).toContain(`data-product="${product.body.id as string}" data-stock="4"`);
    expect(item.text).toMatch(/30,00\s€/u);

    // Prices and stock are live: no republishing needed.
    await http()
      .patch(`/api/sites/${siteId}/products/${product.body.id as string}`)
      .set('Cookie', cookie)
      .send({ price: 25, stock: 0 })
      .expect(200);
    const live = await page(subdomain, productPath).expect(200);
    expect(live.text).toMatch(/25,00\s€/u);
    expect(live.text).toContain('type="submit" disabled>Indisponible</button>');

    const cart = await page(subdomain, '/panier').expect(200);
    expect(cart.text).toContain(`data-sf="cart-page" data-site="${siteId}"`);
    expect(cart.text).toContain('<meta name="robots" content="noindex">');
    const checkout = await page(subdomain, '/commande').expect(200);
    expect(checkout.text).toContain(`data-sf="checkout-page" data-site="${siteId}"`);
    expect(checkout.text).toContain('<meta name="robots" content="noindex">');

    // What doesn't show answers 404 with the shop's page; unknown paths the « Site introuvable ».
    const gone = await page(subdomain, `/produit/${secret.body.id as string}`).expect(404);
    expect(gone.text).toContain('Produit introuvable');
    expect(gone.text).not.toContain('Pièce cachée');
    await page(subdomain, '/categorie/reserve').expect(404);
    const unknown = await page(subdomain, '/produit/12').expect(404);
    expect(unknown.text).toContain('Site introuvable');

    // Unpublished: every page is the 404 page.
    await unpublish(cookie, siteId).expect(200);
    expect((await page(subdomain, '/boutique').expect(404)).text).toContain('Site introuvable');
  }, 60_000);

  it('gives colliding names -2, -3… and prefers the chosen domain’s label', async () => {
    const cookie = await newClient();
    const name = `Salon Coiffure ${run}`;
    const base = `salon-coiffure-${run}`;
    const subdomains: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { siteId } = await siteWithPlan(cookie, name);
      subdomains.push((await publish(cookie, siteId).expect(200)).body.subdomain as string);
    }
    expect(subdomains).toEqual([base, `${base}-2`, `${base}-3`]);

    const { siteId } = await siteWithPlan(cookie, `Nom commercial ${run}`);
    await http()
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({ domain: `maison-lefevre-${run}.fr` })
      .expect(200);
    expect((await publish(cookie, siteId).expect(200)).body.subdomain).toBe(
      `maison-lefevre-${run}`,
    );
  }, 60_000);

  it('serves a shop with its live public catalogue, and hides a draft shop’s public routes', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Boutique Lin ${run}`, 'ecommerce');
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Linge' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Nappe', categoryId: category.body.id, price: 30, stock: 4 })
      .expect(201);

    // Draft: visitors get 404 on every public route; the owner's preview still works.
    const contact = {
      name: 'Camille',
      email: 'camille@example.fr',
      message: 'Bonjour, livrez-vous à Lyon ?',
    };
    await http().get(`/api/public/sites/${siteId}/catalogue`).expect(404);
    await http()
      .post(`/api/public/sites/${siteId}/orders`)
      .send({ customer: CUSTOMER, items: [{ productId: product.body.id, quantity: 1 }] })
      .expect(404)
      .expect((r) => expect(r.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
    await http().post(`/api/public/sites/${siteId}/contact`).send(contact).expect(404);
    await http().get(`/api/public/sites/${siteId}/catalogue`).set('Cookie', cookie).expect(200);
    await http()
      .post(`/api/public/sites/${siteId}/contact`)
      .set('Cookie', cookie)
      .send(contact)
      .expect(201);
    // Another client's session is just a visitor.
    await http()
      .get(`/api/public/sites/${siteId}/catalogue`)
      .set('Cookie', await newClient())
      .expect(404);

    const subdomain = (await publish(cookie, siteId).expect(200)).body.subdomain as string;
    const site = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(site.pack).toBe('ecommerce');
    expect(site.catalogue?.products.map((p) => p.name)).toEqual(['Nappe']);

    // Products stay live: a price change shows at once, without republishing.
    await http()
      .patch(`/api/sites/${siteId}/products/${product.body.id}`)
      .set('Cookie', cookie)
      .send({ price: 25 })
      .expect(200);
    const live = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(live.catalogue?.products[0].price).toBe(25);

    // Published: visitors reach the public routes.
    await http().get(`/api/public/sites/${siteId}/catalogue`).expect(200);
    await http()
      .post(`/api/public/sites/${siteId}/orders`)
      .send({ customer: CUSTOMER, items: [{ productId: product.body.id, quantity: 1 }] })
      .expect(201);
    await http().post(`/api/public/sites/${siteId}/contact`).send(contact).expect(201);

    // Unpublished again: 404 for visitors on the host and the routes by id.
    await unpublish(cookie, siteId).expect(200);
    await visit(subdomain).expect(404);
    await http().get(`/api/public/sites/${siteId}/catalogue`).expect(404);
  }, 60_000);

  it('keeps the files the published site shows until the next publication', async () => {
    const cookie = await newClient();
    const { siteId, hero } = await siteWithPlan(cookie, `Studio Yoga ${run}`);
    const upload = async (route: 'logo' | 'images') =>
      (
        await http()
          .post(`/api/sites/${siteId}/${route}`)
          .set('Cookie', cookie)
          .attach('file', PNG, { filename: 'image.png', contentType: 'image/png' })
          .expect(route === 'logo' ? 200 : 201)
      ).body as { logoUrl?: string; url?: string };
    const saveHeroImage = (image: string) =>
      http()
        .patch(`/api/sites/${siteId}/sections/${hero.id}`)
        .set('Cookie', cookie)
        .send({ content: { ...hero.content, image } })
        .expect(200);

    const logo1 = (await upload('logo')).logoUrl!;
    const image1 = (await upload('images')).url!;
    await saveHeroImage(image1);
    const subdomain = (await publish(cookie, siteId).expect(200)).body.subdomain as string;
    const published = (await visit(subdomain).expect(200)).body as PublicSite;
    expect(published.logo).toEqual({ url: logo1, alt: expect.any(String) });

    // Replaced in the draft: the published site still shows the old files, so they stay.
    const logo2 = (await upload('logo')).logoUrl!;
    const image2 = (await upload('images')).url!;
    await saveHeroImage(image2);
    expect(existsSync(diskPath(logo1))).toBe(true);
    expect(existsSync(diskPath(image1))).toBe(true);
    expect(((await visit(subdomain).expect(200)).body as PublicSite).logo?.url).toBe(logo1);

    // A draft-only file that is replaced again goes at once.
    const image3 = (await upload('images')).url!;
    await saveHeroImage(image3);
    expect(existsSync(diskPath(image2))).toBe(false);

    // Republishing releases the old files.
    await publish(cookie, siteId).expect(200);
    expect(existsSync(diskPath(logo1))).toBe(false);
    expect(existsSync(diskPath(image1))).toBe(false);
    expect(existsSync(diskPath(logo2))).toBe(true);
    expect(existsSync(diskPath(image3))).toBe(true);

    // Unpublishing after another draft change releases what only the snapshot used.
    await http().delete(`/api/sites/${siteId}/logo`).set('Cookie', cookie).expect(200);
    expect(existsSync(diskPath(logo2))).toBe(true);
    await unpublish(cookie, siteId).expect(200);
    expect(existsSync(diskPath(logo2))).toBe(false);
    expect(existsSync(diskPath(image3))).toBe(true);
  }, 60_000);
  it('publishes the active custom design and keeps it until « Republier » (step 37)', async () => {
    const cookie = await newClient();
    const name = `Design Perso ${run}`;
    const { siteId } = await siteWithPlan(cookie, name);
    const subdomain = `design-perso-${run}`;
    const dashboardChanges = async () => {
      const res = await http().get('/api/dashboard').set('Cookie', cookie).expect(200);
      const site = (res.body.sites as { id: string; unpublishedChanges: boolean }[]).find(
        (s) => s.id === siteId,
      );
      return site?.unpublishedChanges;
    };
    await publish(cookie, siteId).expect(200);
    expect((await page(subdomain).expect(200)).text).not.toContain('dz-header');
    expect((await visit(subdomain).expect(200)).body.design).toBeNull();

    // A new active design stays in the draft: « modifications non publiées ».
    const designId = await createReadyDesign(prisma, files, siteId);
    expect(await dashboardChanges()).toBe(true);
    expect((await page(subdomain).expect(200)).text).not.toContain('dz-header');

    await publish(cookie, siteId).expect(200);
    expect(await dashboardChanges()).toBe(false);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect((stored.publishedSnapshot as { design?: { id: string } }).design?.id).toBe(designId);
    const home = await page(subdomain).expect(200);
    expect(home.text).toContain('class="dz-header"');
    expect(home.text).toContain('class="dz-hero"');
    expect(home.text).not.toContain('{{');
    // Its CSS is inlined over the platform's behaviour CSS alone (no standard stylesheet, decision
    // `design-full`), and allowed by its hash only.
    const designCss = `${platformCss()}\n\n${DESIGN_CSS}`;
    // Then the section models' CSS (step 51), in the same style element.
    const inlined = /<style>([\s\S]*?)<\/style>/.exec(home.text)?.[1] ?? '';
    expect(inlined.startsWith(`${designCss}\n`)).toBe(true);
    expect(inlined).toContain('.sf-sm-container');
    expect(home.text).not.toContain('/_sf/');
    const cssHash = createHash('sha256').update(inlined).digest('base64');
    expect(home.headers['content-security-policy']).toContain(`'sha256-${cssHash}'`);
    // It names the « food » theme's font: that stylesheet is linked too.
    expect(home.text).toContain('href="/assets/site-fonts-food-abc123.css"');
    // Every page comes from the design; the contact form is the platform's.
    const about = await page(subdomain, '/a-propos').expect(200);
    expect(about.text).toContain('class="dz-band"');
    expect(about.text).not.toContain('sf-about');
    expect((await page(subdomain, '/contact').expect(200)).text).toContain(`data-site="${siteId}"`);
    const site = await visit(subdomain).expect(200);
    expect((site.body as PublicSite).design).toEqual({ html: DESIGN_HTML, css: DESIGN_CSS });

    // Back to the standard template: still the design online until the next publication.
    await prisma.site.update({ where: { id: siteId }, data: { activeDesignId: null } });
    expect(await dashboardChanges()).toBe(true);
    expect((await page(subdomain).expect(200)).text).toContain('dz-header');
    await publish(cookie, siteId).expect(200);
    expect((await page(subdomain).expect(200)).text).not.toContain('dz-header');
    // Every design is kept (decision `design-storage`).
    expect(await prisma.siteDesign.count({ where: { siteId } })).toBe(1);
  });

  it('shows the standard template when a published design’s files are missing (step 37)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie, `Design Perdu ${run}`);
    const subdomain = `design-perdu-${run}`;
    const designId = await createReadyDesign(prisma, files, siteId);
    await publish(cookie, siteId).expect(200);
    rmSync(join(dataDir, 'designs', siteId, designId), { recursive: true, force: true });
    const home = await page(subdomain).expect(200);
    expect(home.text).not.toContain('dz-header');
    expect(home.text).toContain('class="sf-header"');
  });
});

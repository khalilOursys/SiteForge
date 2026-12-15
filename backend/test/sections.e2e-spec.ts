import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SECTION_MESSAGES, sitePlanSchema, type SitePlanV2 } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { PlanService, SECTION_NOT_FOUND_MESSAGE } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 21 (T043): the Step 6 editor adds, deletes and reorders a site's sections. One section per
// type (decision `section-one-per-type`), the footer last and fixed (decision `section-order`).
// Runs against the local PostgreSQL 16; the clients created here are deleted afterwards.

describe('Section management (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  const emails: string[] = [];

  async function newClient(): Promise<string> {
    const email = `sections-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client test', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  async function newSite(cookie: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'showcase', name: 'Atelier Rose' })
      .expect(201);
    return res.body.id as string;
  }

  /** A site of this client with the sample plan saved (hero, about, services, contact, footer). */
  async function siteWithPlan(cookie: string): Promise<{ siteId: string; plan: SitePlanV2 }> {
    const siteId = await newSite(cookie);
    return { siteId, plan: await plans.savePlan(siteId, v2Sample()) };
  }

  const sectionsOf = (plan: SitePlanV2) => plan.pages[0].sections;
  const typesOf = (plan: SitePlanV2) => sectionsOf(plan).map((s) => s.type);
  const idOf = (plan: SitePlanV2, type: string) =>
    sectionsOf(plan).find((s) => s.type === type)!.id;

  async function reload(siteId: string): Promise<SitePlanV2> {
    return (await plans.loadPlan(siteId))!;
  }

  beforeAll(async () => {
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
  });

  it('needs a session', async () => {
    const id = randomUUID();
    const server = app.getHttpServer();
    await request(server).post(`/api/sites/${id}/sections`).send({ type: 'about' }).expect(401);
    await request(server).put(`/api/sites/${id}/sections/order`).send({ order: [] }).expect(401);
    await request(server).delete(`/api/sites/${id}/sections/${randomUUID()}`).expect(401);
  });

  it('adds a missing type before the footer, with valid French content', async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    await request(server)
      .delete(`/api/sites/${siteId}/sections/${idOf(plan, 'about')}`)
      .set('Cookie', cookie)
      .expect(204);
    const before = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });

    const res = await request(server)
      .post(`/api/sites/${siteId}/sections`)
      .set('Cookie', cookie)
      .send({ type: 'about' })
      .expect(201);
    expect(res.body).toMatchObject({ type: 'about', variant: 'split' });
    expect(res.body.content.title).toBe('Notre histoire');

    const saved = await reload(siteId);
    expect(typesOf(saved)).toEqual(['hero', 'services', 'contact', 'about', 'footer']);
    expect(sitePlanSchema.safeParse(saved).success).toBe(true);
    expect(sectionsOf(saved)[3].id).toBe(res.body.id);
    const after = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
  });

  it('refuses a type the site has, the footer, an unknown type and a site without plan', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const add = (id: string, type: unknown) =>
      request(server).post(`/api/sites/${id}/sections`).set('Cookie', cookie).send({ type });

    expect((await add(siteId, 'about').expect(400)).body.message).toEqual([
      SECTION_MESSAGES.duplicate,
    ]);
    expect((await add(siteId, 'footer').expect(400)).body.message).toEqual([
      SECTION_MESSAGES.footerFixed,
    ]);
    expect((await add(siteId, 'gallery-xyz').expect(400)).body.message).toEqual([
      SECTION_MESSAGES.unknownType,
    ]);
    expect((await add(siteId, 42).expect(400)).body.message).toEqual([
      SECTION_MESSAGES.unknownType,
    ]);
    const empty = await newSite(cookie);
    expect((await add(empty, 'about').expect(400)).body.message).toEqual([SECTION_MESSAGES.noPlan]);
    expect(typesOf(await reload(siteId))).toEqual([
      'hero',
      'about',
      'services',
      'contact',
      'footer',
    ]);
  });

  it('reorders the sections in one go and keeps the footer last', async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const ids = sectionsOf(plan).map((s) => s.id);
    const order = [ids[2], ids[0], ids[3], ids[1], ids[4]];

    const res = await request(server)
      .put(`/api/sites/${siteId}/sections/order`)
      .set('Cookie', cookie)
      .send({ order })
      .expect(200);
    expect(res.body).toEqual({ order });
    const saved = await reload(siteId);
    expect(sectionsOf(saved).map((s) => s.id)).toEqual(order);
    // The content and variants move with their sections.
    expect(sectionsOf(saved)[0]).toEqual(sectionsOf(plan)[2]);
  });

  it('refuses an order that misses, repeats or invents a section, or moves the footer', async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const ids = sectionsOf(plan).map((s) => s.id);
    const put = (order: unknown) =>
      request(server)
        .put(`/api/sites/${siteId}/sections/order`)
        .set('Cookie', cookie)
        .send({ order });

    for (const order of [
      ids.slice(1),
      [ids[0], ...ids],
      [ids[0], ids[0], ids[2], ids[3], ids[4]],
      [randomUUID(), ids[1], ids[2], ids[3], ids[4]],
    ]) {
      expect((await put(order).expect(400)).body.message).toEqual([SECTION_MESSAGES.badOrder]);
    }
    expect((await put([ids[4], ids[0], ids[1], ids[2], ids[3]]).expect(400)).body.message).toEqual([
      SECTION_MESSAGES.footerFixed,
    ]);
    expect((await put('nope').expect(400)).body.message).toContain(SECTION_MESSAGES.badOrder);
    expect(sectionsOf(await reload(siteId)).map((s) => s.id)).toEqual(ids);
  });

  it('deletes a section, never the footer nor the last one besides it', async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const del = (id: string) =>
      request(server).delete(`/api/sites/${siteId}/sections/${id}`).set('Cookie', cookie);

    expect((await del(idOf(plan, 'footer')).expect(400)).body.message).toEqual([
      SECTION_MESSAGES.footerFixed,
    ]);
    for (const type of ['about', 'hero', 'contact']) await del(idOf(plan, type)).expect(204);
    let saved = await reload(siteId);
    expect(typesOf(saved)).toEqual(['services', 'footer']);
    expect(sitePlanSchema.safeParse(saved).success).toBe(true);

    expect((await del(idOf(plan, 'services')).expect(400)).body.message).toEqual([
      SECTION_MESSAGES.lastSection,
    ]);
    // A deleted section is gone for good: 404, and its type can be added again.
    expect((await del(idOf(plan, 'about')).expect(404)).body.message).toBe(
      SECTION_NOT_FOUND_MESSAGE,
    );
    await request(server)
      .post(`/api/sites/${siteId}/sections`)
      .set('Cookie', cookie)
      .send({ type: 'hero' })
      .expect(201);
    saved = await reload(siteId);
    expect(typesOf(saved)).toEqual(['services', 'hero', 'footer']);
  });

  it('answers 404 for another client’s site or section and for a malformed id', async () => {
    const owner = await newClient();
    const other = await newClient();
    const { siteId, plan } = await siteWithPlan(owner);
    const { siteId: otherSite } = await siteWithPlan(other);
    const server = app.getHttpServer();
    const aboutId = idOf(plan, 'about');

    const notYours = await request(server)
      .post(`/api/sites/${siteId}/sections`)
      .set('Cookie', other)
      .send({ type: 'about' })
      .expect(404);
    expect(notYours.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    await request(server)
      .put(`/api/sites/${siteId}/sections/order`)
      .set('Cookie', other)
      .send({ order: sectionsOf(plan).map((s) => s.id) })
      .expect(404);
    await request(server)
      .delete(`/api/sites/${siteId}/sections/${aboutId}`)
      .set('Cookie', other)
      .expect(404);
    // Its own site, someone else's section.
    await request(server)
      .delete(`/api/sites/${otherSite}/sections/${aboutId}`)
      .set('Cookie', other)
      .expect(404);
    await request(server)
      .delete(`/api/sites/${otherSite}/sections/not-a-uuid`)
      .set('Cookie', other)
      .expect(404);
    expect(typesOf(await reload(siteId))).toContain('about');
  });
});

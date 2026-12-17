import { randomUUID } from 'node:crypto';
import { utimes } from 'node:fs/promises';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BRAND_MESSAGES,
  FAQ_MESSAGES,
  findSection,
  LEGAL_MESSAGES,
  type SitePlanV2,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { FILES_URL_PREFIX, FilesService } from '../src/files/files.service';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import {
  INVALID_SECTION_MESSAGE,
  INVALID_REASSURANCE_MESSAGE,
  INVALID_THEME_MESSAGE,
  INVALID_VARIANT_MESSAGE,
  ORPHAN_IMAGE_MIN_AGE_MS,
  PlanService,
  SECTION_NOT_FOUND_MESSAGE,
} from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { snapshotFiles, takeSnapshot } from '../src/publishing/published-snapshot';
import { MESSAGES } from '../src/sites/dto';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { v2Sample } from './plan-fixtures';
import { TERMS } from './auth-fixtures';

// Step 08 (T013, T015, T016): the Step 6 editor saves the palette, a section's content and the
// tagline, then reads the plan back. Runs against the local PostgreSQL 16; the clients created
// here are deleted afterwards, with their sites and plans (cascade).

describe('Plan editing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let plans: PlanService;
  const emails: string[] = [];

  async function newClient(): Promise<string> {
    const email = `editing-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client test', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /** A site of this client with the sample plan saved (sections get their UUIDs). */
  async function siteWithPlan(cookie: string): Promise<{ siteId: string; plan: SitePlanV2 }> {
    const res = await request(app.getHttpServer())
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'showcase' })
      .expect(201);
    const siteId = res.body.id as string;
    const plan = await plans.savePlan(siteId, v2Sample());
    return { siteId, plan };
  }

  async function updatedAt(siteId: string): Promise<Date> {
    return (await prisma.site.findUniqueOrThrow({ where: { id: siteId } })).updatedAt;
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
    await request(server).get(`/api/sites/${id}/plan`).expect(401);
    await request(server).patch(`/api/sites/${id}/palette`).send({}).expect(401);
    await request(server)
      .patch(`/api/sites/${id}/sections/${randomUUID()}`)
      .send({ content: {} })
      .expect(401);
  });

  it('reads the plan, or null before generation', async () => {
    const cookie = await newClient();
    const server = app.getHttpServer();
    const empty = await request(server)
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'showcase' })
      .expect(201);
    const none = await request(server)
      .get(`/api/sites/${empty.body.id}/plan`)
      .set('Cookie', cookie)
      .expect(200);
    expect(none.body).toEqual({ plan: null });

    const { siteId, plan } = await siteWithPlan(cookie);
    const res = await request(server)
      .get(`/api/sites/${siteId}/plan`)
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.plan).toEqual(plan);
  });

  it('saves the palette (T016), lowercased, and the plan reads it back', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const before = await updatedAt(siteId);

    const res = await request(server)
      .patch(`/api/sites/${siteId}/palette`)
      .set('Cookie', cookie)
      .send({ primary: '#AD650E', secondary: '#14286e', accent: ' #1da39a ' })
      .expect(200);
    const palette = { primary: '#ad650e', secondary: '#14286e', accent: '#1da39a' };
    expect(res.body.palette).toEqual(palette);
    expect(new Date(res.body.updatedAt).getTime()).toBeGreaterThan(before.getTime());

    const read = await request(server)
      .get(`/api/sites/${siteId}/plan`)
      .set('Cookie', cookie)
      .expect(200);
    expect(read.body.plan.palette).toEqual(palette);
  });

  it('refuses an invalid or missing color (400, French)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    for (const body of [
      { primary: '#12345', secondary: '#000000', accent: '#000000' },
      { primary: 'red', secondary: '#000000', accent: '#000000' },
      { primary: '#000000', secondary: '#000000' },
    ]) {
      const res = await request(server)
        .patch(`/api/sites/${siteId}/palette`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(res.body.message).toContain(MESSAGES.invalidColor);
    }
  });

  it("saves a section's content (T015) and the plan reads it back", async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const hero = findSection(plan, 'hero')!;
    const before = await updatedAt(siteId);

    const content = {
      ...hero.content,
      title: 'Le meilleur pain de Bordeaux',
      subtitle: 'Cuit chaque matin au feu de bois.',
      extra: 'dropped',
    };
    const res = await request(server)
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ content })
      .expect(200);
    expect(res.body).toEqual({
      id: hero.id,
      type: 'hero',
      variant: 'centered',
      content: { ...hero.content, title: content.title, subtitle: content.subtitle },
    });
    expect((await updatedAt(siteId)).getTime()).toBeGreaterThan(before.getTime());

    const read = await request(server)
      .get(`/api/sites/${siteId}/plan`)
      .set('Cookie', cookie)
      .expect(200);
    const saved = findSection(read.body.plan as SitePlanV2, 'hero')!;
    expect(saved.content.title).toBe('Le meilleur pain de Bordeaux');
    expect(saved.content).not.toHaveProperty('extra');
    // The other sections are untouched.
    expect(findSection(read.body.plan as SitePlanV2, 'about')).toEqual(findSection(plan, 'about'));
  });

  it('deletes the section images nothing uses once they are an hour old (T069)', async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const files = app.get(FilesService);
    const bytes = Buffer.from('fake image bytes');
    const used = await files.saveImage('images', siteId, 'png', bytes);
    const oldOrphan = await files.saveImage('images', siteId, 'png', bytes);
    const freshOrphan = await files.saveImage('images', siteId, 'png', bytes);
    try {
      const hero = findSection(plan, 'hero')!;
      await request(server)
        .patch(`/api/sites/${siteId}/sections/${hero.id}`)
        .set('Cookie', cookie)
        .send({ content: { ...hero.content, image: `${FILES_URL_PREFIX}${used}` } })
        .expect(200);
      // Both old: the one the hero shows stays, the unused one goes at the next section save.
      const longAgo = new Date(Date.now() - ORPHAN_IMAGE_MIN_AGE_MS - 60_000);
      for (const file of [used, oldOrphan]) {
        await utimes(path.join(files.root, file), longAgo, longAgo);
      }
      const about = findSection(plan, 'about')!;
      await request(server)
        .patch(`/api/sites/${siteId}/sections/${about.id}`)
        .set('Cookie', cookie)
        .send({ content: { ...about.content, title: 'Notre histoire' } })
        .expect(200);
      const left = (await files.listSiteFolder('images', siteId)).map((f) => f.path).sort();
      expect(left).toEqual([used, freshOrphan].sort());
    } finally {
      await files.removeSiteFiles(siteId);
    }
  });

  it("validates the content against the section type's schema (400)", async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const hero = findSection(plan, 'hero')!;
    const services = findSection(plan, 'services')!;

    const blank = await request(server)
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ content: { ...hero.content, title: '   ' } })
      .expect(400);
    expect(blank.body.message[0]).toBe(INVALID_SECTION_MESSAGE);
    expect(blank.body.message).toContain('title: Must not be blank');

    // A hero's content sent to the services section: wrong shape for that type.
    await request(server)
      .patch(`/api/sites/${siteId}/sections/${services.id}`)
      .set('Cookie', cookie)
      .send({ content: hero.content })
      .expect(400);

    const notObject = await request(server)
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ content: 'texte' })
      .expect(400);
    expect(notObject.body.message).toContain(INVALID_SECTION_MESSAGE);

    const read = await plans.loadPlan(siteId);
    expect(findSection(read!, 'hero')).toEqual(hero);
  });

  it("saves a section's layout variant (step 35) and section model (step 51)", async () => {
    const cookie = await newClient();
    const { siteId, plan } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const services = findSection(plan, 'services')!;
    const before = await updatedAt(siteId);

    const res = await request(server)
      .patch(`/api/sites/${siteId}/sections/${services.id}`)
      .set('Cookie', cookie)
      .send({ variant: 'list' })
      .expect(200);
    expect(res.body).toEqual({ ...services, variant: 'list' });
    expect((await updatedAt(siteId)).getTime()).toBeGreaterThan(before.getTime());

    const both = await request(server)
      .patch(`/api/sites/${siteId}/sections/${services.id}`)
      .set('Cookie', cookie)
      .send({ variant: 'cards', content: { ...services.content, title: 'Nos pains' } })
      .expect(200);
    expect(both.body.variant).toBe('cards');
    expect(both.body.content.title).toBe('Nos pains');

    // A variant of another section type, an unknown one, or an empty body: 400.
    for (const body of [{ variant: 'split' }, { variant: 'grille' }, { variant: 3 }, {}]) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/sections/${services.id}`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(bad.body.message.length).toBeGreaterThan(0);
    }
    // The hero has one layout, Lina's banner: its retired « split » is refused too.
    const hero = findSection(plan, 'hero')!;
    await request(server)
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ variant: 'split' })
      .expect(400);
    const unknown = await request(server)
      .patch(`/api/sites/${siteId}/sections/${services.id}`)
      .set('Cookie', cookie)
      .send({ variant: 'grille' })
      .expect(400);
    expect(unknown.body.message[0]).toBe(INVALID_VARIANT_MESSAGE);

    const read = await plans.loadPlan(siteId);
    expect(findSection(read!, 'services')?.variant).toBe('cards');

    // Step 51: a hero's or services' section model, kept by a new plan.
    const about = findSection(plan, 'about')!;

    const withModel = await request(server)
      .patch(`/api/sites/${siteId}/sections/${hero.id}`)
      .set('Cookie', cookie)
      .send({ model: 'typo-minimal' })
      .expect(200);
    expect(withModel.body).toEqual({ ...hero, model: 'typo-minimal' });
    await request(server)
      .patch(`/api/sites/${siteId}/sections/${services.id}`)
      .set('Cookie', cookie)
      .send({ model: 'sticky-split', content: services.content })
      .expect(200);

    // A model of the other type, an unknown one, or on a section without models: 400.
    for (const [id, model] of [
      [hero.id, 'sticky-split'],
      [services.id, 'cards'],
      [about.id, 'split-image'],
      [services.id, 4],
    ] as const) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/sections/${id}`)
        .set('Cookie', cookie)
        .send({ model })
        .expect(400);
      expect(bad.body.message.length).toBeGreaterThan(0);
    }

    const withModels = await plans.loadPlan(siteId);
    expect(findSection(withModels!, 'hero')?.model).toBe('typo-minimal');
    expect(findSection(withModels!, 'services')?.model).toBe('sticky-split');
    expect(findSection(withModels!, 'about')).not.toHaveProperty('model');

    // A new plan without models (« Régénérer le plan ») keeps the ones picked.
    const fresh = structuredClone(withModels!);
    for (const page of fresh.pages)
      for (const section of page.sections) delete (section as { model?: string }).model;
    const saved = await plans.savePlan(siteId, fresh);
    expect(findSection(saved, 'hero')?.model).toBe('typo-minimal');
    expect(findSection(saved, 'services')?.model).toBe('sticky-split');
  });

  it('saves the theme (step 35): one of the 10, or null for the sector’s own', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    await prisma.site.update({ where: { id: siteId }, data: { activity: 'Boulangerie' } });

    const set = await request(server)
      .patch(`/api/sites/${siteId}/theme`)
      .set('Cookie', cookie)
      .send({ theme: 'tourism' })
      .expect(200);
    expect(set.body).toEqual({ theme: 'tourism' });
    expect((await plans.loadPlan(siteId))!.theme).toBe('tourism');

    const reset = await request(server)
      .patch(`/api/sites/${siteId}/theme`)
      .set('Cookie', cookie)
      .send({ theme: null })
      .expect(200);
    expect(reset.body).toEqual({ theme: 'food' });
    const read = (await plans.loadPlan(siteId))!;
    expect([read.sector, read.theme]).toEqual(['food', 'food']);

    for (const body of [{ theme: 'sombre' }, {}, { theme: 4 }]) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/theme`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(bad.body.message).toContain(INVALID_THEME_MESSAGE);
    }

    const other = await newClient();
    await request(server)
      .patch(`/api/sites/${siteId}/theme`)
      .set('Cookie', other)
      .send({ theme: 'food' })
      .expect(404);
    await request(server).patch(`/api/sites/${siteId}/theme`).send({ theme: 'food' }).expect(401);
  });

  it('saves the reassurance strip, or goes back to the sector’s (step 38)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const strip = [
      { icon: 'gift', title: 'Emballage cadeau', text: 'Sur demande' },
      { icon: 'leaf', title: 'Produits frais', text: '' },
      { icon: 'pin', title: 'Au village', text: 'Place de l’église' },
      { icon: 'phone', title: 'Joignable', text: 'Par téléphone' },
    ];
    const set = await request(server)
      .patch(`/api/sites/${siteId}/reassurance`)
      .set('Cookie', cookie)
      .send({ reassurance: strip })
      .expect(200);
    expect(set.body).toEqual({ reassurance: strip });
    expect((await plans.loadPlan(siteId))!.reassurance).toEqual(strip);

    const reset = await request(server)
      .patch(`/api/sites/${siteId}/reassurance`)
      .set('Cookie', cookie)
      .send({ reassurance: null })
      .expect(200);
    expect(reset.body).toEqual({ reassurance: null });
    expect((await plans.loadPlan(siteId))!.reassurance).toBeUndefined();

    for (const body of [
      {},
      { reassurance: 'Fait maison' },
      { reassurance: strip.slice(0, 2) },
      { reassurance: [...strip, strip[0]] },
      { reassurance: [...strip.slice(0, 3), { icon: 'rocket', title: 'Fusée', text: '' }] },
      { reassurance: [...strip.slice(0, 3), { icon: 'leaf', title: ' ', text: '' }] },
    ]) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/reassurance`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(bad.body.message).toContain(INVALID_REASSURANCE_MESSAGE);
    }
    expect((await plans.loadPlan(siteId))!.reassurance).toBeUndefined();

    const other = await newClient();
    await request(server)
      .patch(`/api/sites/${siteId}/reassurance`)
      .set('Cookie', other)
      .send({ reassurance: null })
      .expect(404);
    await request(server)
      .patch(`/api/sites/${siteId}/reassurance`)
      .send({ reassurance: null })
      .expect(401);
  });

  it('saves the FAQ, or removes it (step 38, T081)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const faq = [
      { topic: 'Commandes', question: 'Comment commander ?', answer: 'Depuis la boutique.' },
      { topic: 'Contact', question: 'Où êtes-vous ?', answer: 'Place de l’église.\n\nÀ Valois.' },
    ];
    const set = await request(server)
      .patch(`/api/sites/${siteId}/faq`)
      .set('Cookie', cookie)
      .send({ faq })
      .expect(200);
    expect(set.body).toEqual({ faq });
    expect((await plans.loadPlan(siteId))!.faq).toEqual(faq);

    for (const body of [
      {},
      { faq: 'Une question ?' },
      { faq: [] },
      { faq: Array.from({ length: 13 }, () => faq[0]) },
      { faq: [{ ...faq[0], answer: ' ' }] },
      { faq: [{ ...faq[0], question: 'x'.repeat(141) }] },
    ]) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/faq`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(bad.body.message).toContain(FAQ_MESSAGES.invalid);
    }
    expect((await plans.loadPlan(siteId))!.faq).toEqual(faq);

    const reset = await request(server)
      .patch(`/api/sites/${siteId}/faq`)
      .set('Cookie', cookie)
      .send({ faq: null })
      .expect(200);
    expect(reset.body).toEqual({ faq: null });
    expect((await plans.loadPlan(siteId))!.faq).toBeUndefined();

    const other = await newClient();
    await request(server)
      .patch(`/api/sites/${siteId}/faq`)
      .set('Cookie', other)
      .send({ faq: null })
      .expect(404);
    await request(server).patch(`/api/sites/${siteId}/faq`).send({ faq: null }).expect(401);
  });

  it('saves the legal details normalised, keeps them on a new plan, refuses bad ones (step 38)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const set = await request(server)
      .patch(`/api/sites/${siteId}/legal`)
      .set('Cookie', cookie)
      .send({
        legal: {
          legalForm: 'sarl',
          siret: '732 829 320 00074',
          registration: '  RCS Paris 732 829 320 ',
          vatNumber: 'fr 12 732829320',
          director: 'Camille Martin',
          registeredAddress: '',
          unknown: 'dropped',
        },
      })
      .expect(200);
    const legal = {
      legalForm: 'sarl',
      siret: '73282932000074',
      registration: 'RCS Paris 732 829 320',
      vatNumber: 'FR12732829320',
      director: 'Camille Martin',
    };
    expect(set.body).toEqual({ legal });
    expect((await plans.loadPlan(siteId))!.legal).toEqual(legal);

    // A new generation replaces the plan but keeps the owner's details.
    await plans.savePlan(siteId, v2Sample());
    expect((await plans.loadPlan(siteId))!.legal).toEqual(legal);

    for (const [body, message] of [
      [{ legal: { siret: '123 456 789 00012' } }, LEGAL_MESSAGES.siretChecksum],
      [{ legal: { siret: '1234' } }, LEGAL_MESSAGES.siretFormat],
      [{ legal: { vatNumber: 'BE0123456789' } }, LEGAL_MESSAGES.vatNumber],
      [{ legal: { legalForm: 'gmbh' } }, LEGAL_MESSAGES.legalForm],
      [{ legal: { director: 'x'.repeat(81) } }, LEGAL_MESSAGES.tooLong(80)],
      [{ legal: { director: 42 } }, LEGAL_MESSAGES.invalid],
      [{ legal: ['sarl'] }, LEGAL_MESSAGES.invalid],
      [{}, LEGAL_MESSAGES.invalid],
    ] as const) {
      const bad = await request(server)
        .patch(`/api/sites/${siteId}/legal`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect((bad.body.message as string[]).join(' ')).toContain(message);
    }
    expect((await plans.loadPlan(siteId))!.legal).toEqual(legal);

    // Every field blank, or null: nothing stored.
    const blank = await request(server)
      .patch(`/api/sites/${siteId}/legal`)
      .set('Cookie', cookie)
      .send({ legal: { legalForm: '', siret: ' ', director: '' } })
      .expect(200);
    expect(blank.body).toEqual({ legal: null });
    expect((await plans.loadPlan(siteId))!.legal).toBeUndefined();
    await request(server)
      .patch(`/api/sites/${siteId}/legal`)
      .set('Cookie', cookie)
      .send({ legal: null })
      .expect(200, { legal: null });

    const other = await newClient();
    await request(server)
      .patch(`/api/sites/${siteId}/legal`)
      .set('Cookie', other)
      .send({ legal: null })
      .expect(404);
    await request(server).patch(`/api/sites/${siteId}/legal`).send({ legal: null }).expect(401);
  });

  it('saves the partner brands, keeps their photos, refuses bad ones (step 38, lina-home-blocks)', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    const files = app.get(FilesService);
    const photo = await files.saveImage('images', siteId, 'png', Buffer.from('fake image bytes'));
    try {
      const brands = [
        {
          name: 'Maison Carthage',
          text: 'Maroquinerie cuir',
          place: 'Lyon',
          image: `${FILES_URL_PREFIX}${photo}`,
          imageAlt: 'Atelier de maroquinerie',
        },
        { name: 'Sahel', text: '', place: '', image: '', imageAlt: '' },
      ];
      const set = await request(server)
        .patch(`/api/sites/${siteId}/brands`)
        .set('Cookie', cookie)
        .send({ brands: [{ ...brands[0], extra: 'dropped' }, brands[1]] })
        .expect(200);
      expect(set.body).toEqual({ brands });
      const saved = (await plans.loadPlan(siteId))!;
      expect(saved.brands).toEqual(brands);

      // The published snapshot keeps the photo on disk; so does the draft once it is old.
      expect(
        snapshotFiles(
          takeSnapshot(await prisma.site.findUniqueOrThrow({ where: { id: siteId } }), saved),
          files.pathFromUrl.bind(files),
        ),
      ).toContain(photo);
      const longAgo = new Date(Date.now() - ORPHAN_IMAGE_MIN_AGE_MS - 60_000);
      await utimes(path.join(files.root, photo), longAgo, longAgo);
      await request(server)
        .patch(`/api/sites/${siteId}/brands`)
        .set('Cookie', cookie)
        .send({ brands })
        .expect(200);
      expect((await files.listSiteFolder('images', siteId)).map((f) => f.path)).toEqual([photo]);

      // A new generation replaces the plan but keeps the owner's brands.
      await plans.savePlan(siteId, v2Sample());
      expect((await plans.loadPlan(siteId))!.brands).toEqual(brands);

      const many = Array.from({ length: 11 }, (_, i) => ({ ...brands[1], name: `Marque ${i}` }));
      for (const body of [
        { brands: many },
        { brands: [{ ...brands[1], name: '  ' }] },
        { brands: [{ ...brands[1], text: 'x'.repeat(81) }] },
        { brands: [] },
        { brands: 'Sahel' },
        {},
      ]) {
        const bad = await request(server)
          .patch(`/api/sites/${siteId}/brands`)
          .set('Cookie', cookie)
          .send(body)
          .expect(400);
        expect(bad.body.message[0]).toBe(BRAND_MESSAGES.invalid);
      }
      expect((await plans.loadPlan(siteId))!.brands).toEqual(brands);

      // Null removes them; the photo nothing shows any more goes with the orphans.
      await request(server)
        .patch(`/api/sites/${siteId}/brands`)
        .set('Cookie', cookie)
        .send({ brands: null })
        .expect(200, { brands: null });
      expect((await plans.loadPlan(siteId))!.brands).toBeUndefined();
      expect(await files.listSiteFolder('images', siteId)).toEqual([]);

      const other = await newClient();
      await request(server)
        .patch(`/api/sites/${siteId}/brands`)
        .set('Cookie', other)
        .send({ brands: null })
        .expect(404);
      await request(server).patch(`/api/sites/${siteId}/brands`).send({ brands: null }).expect(401);
    } finally {
      await files.removeSiteFiles(siteId);
    }
  });

  it('saves the tagline through PATCH /api/sites/:id', async () => {
    const cookie = await newClient();
    const { siteId } = await siteWithPlan(cookie);
    const server = app.getHttpServer();
    await request(server)
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({ name: 'Boulangerie Martin & Fils', tagline: '  Le pain comme autrefois  ' })
      .expect(200);
    const read = await plans.loadPlan(siteId);
    expect(read!.businessName).toBe('Boulangerie Martin & Fils');
    expect(read!.tagline).toBe('Le pain comme autrefois');

    const tooLong = await request(server)
      .patch(`/api/sites/${siteId}`)
      .set('Cookie', cookie)
      .send({ tagline: 'x'.repeat(201) })
      .expect(400);
    expect(tooLong.body.message).toContain(MESSAGES.taglineTooLong);
  });

  it("answers 404 for another client's site, an unknown section or one of another site", async () => {
    const owner = await newClient();
    const other = await newClient();
    const { siteId, plan } = await siteWithPlan(owner);
    const { plan: otherPlan } = await siteWithPlan(other);
    const server = app.getHttpServer();
    const hero = findSection(plan, 'hero')!;

    for (const req of [
      request(server).get(`/api/sites/${siteId}/plan`),
      request(server)
        .patch(`/api/sites/${siteId}/palette`)
        .send({ primary: '#000000', secondary: '#000000', accent: '#000000' }),
      request(server)
        .patch(`/api/sites/${siteId}/sections/${hero.id}`)
        .send({ content: hero.content }),
    ]) {
      const res = await req.set('Cookie', other).expect(404);
      expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    }

    const otherHero = findSection(otherPlan, 'hero')!;
    for (const sectionId of [otherHero.id, randomUUID(), 'hero']) {
      const res = await request(server)
        .patch(`/api/sites/${siteId}/sections/${sectionId}`)
        .set('Cookie', owner)
        .send({ content: hero.content })
        .expect(404);
      expect(res.body.message).toBe(SECTION_NOT_FOUND_MESSAGE);
    }
  });
});

import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { RATE_LIMIT_MESSAGES } from '../src/rate-limit/rate-limit';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). One client and published
// site per run, deleted at the end (cascade to the messages). Drafts answer 404 to visitors since
// step 13: `test/publishing.e2e-spec.ts` checks that.
// The `contact` rate limit (5 per 10 min per IP) counts every request below, refused ones
// included, and the app (with its in-memory counters) is fresh for this file: the sixth call is
// the one over the limit.
describe('Contact form (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let clientId: string;
  let siteId: string;

  const valid = {
    name: '  Camille Martin ',
    email: 'Camille@Exemple.FR',
    message: 'Bonjour, faites-vous des gâteaux sur commande ?',
  };
  const url = (id: string) => `/api/public/sites/${id}/contact`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const client = await prisma.client.create({
      data: {
        email: `contact-${randomUUID()}@siteforge.test`,
        name: 'Client contact',
        passwordHash: 'test-placeholder',
        sites: {
          create: {
            name: 'Site contact',
            pack: 'showcase',
            status: 'published',
            style: 'moderne',
            palette: { primary: '#000000', secondary: '#ffffff', accent: '#ff0000' },
          },
        },
      },
      include: { sites: true },
    });
    clientId = client.id;
    siteId = client.sites[0].id;
  });

  afterAll(async () => {
    await prisma.client.delete({ where: { id: clientId } });
    await app.close();
  });

  it('saves a valid message without a session (1)', async () => {
    const res = await request(app.getHttpServer()).post(url(siteId)).send(valid).expect(201);
    expect(res.body).toEqual({ status: 'received' });

    const stored = await prisma.contactMessage.findMany({ where: { siteId } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      name: 'Camille Martin',
      email: 'camille@exemple.fr',
      message: valid.message,
      readAt: null,
    });
  });

  it('answers 201 to a filled honeypot but saves nothing (2)', async () => {
    await request(app.getHttpServer())
      .post(url(siteId))
      .send({ ...valid, website: 'https://spam.example' })
      .expect(201, { status: 'received' });
    expect(await prisma.contactMessage.count({ where: { siteId } })).toBe(1);
  });

  it('refuses invalid fields with French messages (3)', async () => {
    const res = await request(app.getHttpServer())
      .post(url(siteId))
      .send({ name: ' ', email: 'pas-un-email', message: 'court' })
      .expect(400);
    expect(res.body.message).toEqual([
      'Indiquez votre nom.',
      'Adresse e-mail invalide.',
      'Votre message doit contenir au moins 10 caractères.',
    ]);
    expect(await prisma.contactMessage.count({ where: { siteId } })).toBe(1);
  });

  it('answers 404 for an unknown or malformed site id (4, 5)', async () => {
    await request(app.getHttpServer())
      .post(url(randomUUID()))
      .send(valid)
      .expect(404)
      .expect((res) => expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
    await request(app.getHttpServer()).post(url('pas-un-id')).send(valid).expect(404);
  });

  it('limits one address to 5 messages per 10 minutes (6)', async () => {
    const res = await request(app.getHttpServer()).post(url(siteId)).send(valid).expect(429);
    expect(res.body.message).toBe(RATE_LIMIT_MESSAGES.contact);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

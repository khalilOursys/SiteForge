import { randomUUID } from 'node:crypto';
import { SOCIAL_MESSAGES } from '@siteforge/shared';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { NOT_LOGGED_IN_MESSAGE } from '../src/auth/auth.guard';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGES } from '../src/sites/dto';
import { INVALID_PHONE_MESSAGE } from '../src/sites/phone';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { STYLE_PALETTES } from '../src/sites/sites.types';
import { TERMS } from './auth-fixtures';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). The clients created here
// are deleted afterwards, and their sites go with the cascade.

const BUSINESS = {
  name: 'Boulangerie Martin',
  activity: 'Boulangerie artisanale',
  description: 'Pains au levain naturel, viennoiseries pur beurre et tartes de saison à Bordeaux.',
  email: 'Contact@Boulangerie-Martin.fr',
  phone: '05 56 00 12 34',
  address: '12 rue Sainte-Catherine',
  city: 'Bordeaux',
  postalCode: '33000',
};

describe('Sites (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];

  /** Registers a fresh client and returns its session cookie. */
  async function newClient(): Promise<string> {
    const email = `sites-${randomUUID()}@siteforge.test`;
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
      .send({ pack: 'showcase' })
      .expect(201);
    return res.body.id as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('needs a session', async () => {
    const res = await request(app.getHttpServer()).get('/api/sites').expect(401);
    expect(res.body.message).toBe(NOT_LOGGED_IN_MESSAGE);
  });

  it('creates a draft site, lists it and reads it back', async () => {
    const cookie = await newClient();
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: '  Atelier Valois ', pack: 'ecommerce', style: 'editorial' })
      .expect(201);
    expect(created.body).toMatchObject({
      id: expect.any(String),
      name: 'Atelier Valois',
      pack: 'ecommerce',
      status: 'draft',
      style: 'editorial',
      palette: STYLE_PALETTES.editorial,
      activity: null,
      email: null,
    });

    const list = await request(server).get('/api/sites').set('Cookie', cookie).expect(200);
    expect(list.body.map((s: { id: string }) => s.id)).toEqual([created.body.id]);

    const one = await request(server)
      .get(`/api/sites/${created.body.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(one.body.name).toBe('Atelier Valois');
  });

  it('defaults the name and style, and refuses an unknown pack in French', async () => {
    const cookie = await newClient();
    const server = app.getHttpServer();
    const res = await request(server)
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'showcase' })
      .expect(201);
    expect(res.body).toMatchObject({ name: 'Nouveau site', style: 'moderne' });

    const bad = await request(server)
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ pack: 'vitrine' })
      .expect(400);
    expect(bad.body.message).toContain(MESSAGES.invalidPack);
  });

  it('saves the business info form on the site record', async () => {
    const cookie = await newClient();
    const id = await newSite(cookie);
    const res = await request(app.getHttpServer())
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ ...BUSINESS, style: 'chaleureux', logoAlt: 'Logo de la Boulangerie Martin' })
      .expect(200);
    expect(res.body).toMatchObject({
      ...BUSINESS,
      email: 'contact@boulangerie-martin.fr',
      style: 'chaleureux',
      palette: STYLE_PALETTES.chaleureux,
      logoAlt: 'Logo de la Boulangerie Martin',
    });

    const stored = await prisma.site.findUniqueOrThrow({ where: { id } });
    expect(stored.activity).toBe(BUSINESS.activity);
    expect(stored.postalCode).toBe('33000');
    expect(stored.email).toBe('contact@boulangerie-martin.fr');
  });

  it('refuses a business info form without its required fields, in French', async () => {
    const cookie = await newClient();
    const id = await newSite(cookie);
    const server = app.getHttpServer();

    // Activity missing and neither email nor phone: checked on the merged site.
    const incomplete = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ description: BUSINESS.description, email: '', phone: '' })
      .expect(400);
    expect(incomplete.body.message).toEqual(
      expect.arrayContaining([MESSAGES.activityRequired, MESSAGES.contactRequired]),
    );

    // Sent but empty, or too short.
    const empty = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ ...BUSINESS, name: '   ', activity: '', description: 'Trop court' })
      .expect(400);
    expect(empty.body.message).toEqual(
      expect.arrayContaining([
        MESSAGES.nameRequired,
        MESSAGES.activityRequired,
        MESSAGES.descriptionTooShort,
      ]),
    );

    // Nothing was written.
    const stored = await prisma.site.findUniqueOrThrow({ where: { id } });
    expect(stored.description).toBeNull();
    expect(stored.name).toBe('Nouveau site');
  });

  it('accepts a phone alone, refuses malformed contact details and too-long text', async () => {
    const cookie = await newClient();
    const id = await newSite(cookie);
    const server = app.getHttpServer();

    const phoneOnly = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ ...BUSINESS, email: '', phone: '+33 6 12 34 56 78' })
      .expect(200);
    expect(phoneOnly.body.email).toBeNull();

    const bad = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({
        email: 'pas-une-adresse',
        phone: '12 34',
        postalCode: '3300',
        description: 'x'.repeat(1501),
      })
      .expect(400);
    expect(bad.body.message).toEqual(
      expect.arrayContaining([
        MESSAGES.invalidEmail,
        INVALID_PHONE_MESSAGE,
        MESSAGES.invalidPostalCode,
        MESSAGES.descriptionTooLong,
      ]),
    );

    // Clearing the phone of a site that has no email leaves no contact: refused.
    const noContact = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ phone: null })
      .expect(400);
    expect(noContact.body.message).toEqual([MESSAGES.contactRequired]);
  });

  it('saves, normalises and clears the social links, and refuses wrong ones (T082)', async () => {
    const cookie = await newClient();
    const id = await newSite(cookie);
    const server = app.getHttpServer();

    const saved = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({
        ...BUSINESS,
        facebook: ' www.Facebook.com/boulangerie.martin ',
        instagram: 'http://instagram.com/boulangerie_martin',
        tiktok: '',
        linkedin: 'https://fr.linkedin.com/company/boulangerie-martin',
        whatsapp: ' 06 12 34 56 78 ',
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      facebook: 'https://www.facebook.com/boulangerie.martin',
      instagram: 'https://instagram.com/boulangerie_martin',
      tiktok: null,
      linkedin: 'https://fr.linkedin.com/company/boulangerie-martin',
      whatsapp: '06 12 34 56 78',
    });

    const bad = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({
        ...BUSINESS,
        facebook: 'https://www.instagram.com/x',
        instagram: 'javascript:alert(1)',
        tiktok: 42,
        linkedin: 'https://linkedin.com.evil.fr/x',
        whatsapp: '05 56 00 12 34',
      })
      .expect(400);
    expect(bad.body.message).toEqual(
      expect.arrayContaining([
        SOCIAL_MESSAGES.invalidUrl('facebook'),
        SOCIAL_MESSAGES.invalidUrl('instagram'),
        SOCIAL_MESSAGES.invalidUrl('tiktok'),
        SOCIAL_MESSAGES.invalidUrl('linkedin'),
        SOCIAL_MESSAGES.invalidWhatsapp,
      ]),
    );

    const cleared = await request(server)
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ ...BUSINESS, facebook: '', whatsapp: null })
      .expect(200);
    expect(cleared.body).toMatchObject({ facebook: null, whatsapp: null });
    expect(cleared.body.instagram).toBe('https://instagram.com/boulangerie_martin');
  });

  it('lets a draft change its name, pack or style without the business info', async () => {
    const cookie = await newClient();
    const id = await newSite(cookie);
    const res = await request(app.getHttpServer())
      .patch(`/api/sites/${id}`)
      .set('Cookie', cookie)
      .send({ name: 'Menuiserie Moreau', pack: 'ecommerce' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Menuiserie Moreau', pack: 'ecommerce' });
  });

  it("answers 404 for another client's site and for a malformed id", async () => {
    const owner = await newClient();
    const other = await newClient();
    const id = await newSite(owner);
    const server = app.getHttpServer();

    for (const req of [
      request(server).get(`/api/sites/${id}`).set('Cookie', other),
      request(server).patch(`/api/sites/${id}`).set('Cookie', other).send(BUSINESS),
      request(server).get('/api/sites/pas-un-uuid').set('Cookie', owner),
    ]) {
      const res = await req.expect(404);
      expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    }

    const list = await request(server).get('/api/sites').set('Cookie', other).expect(200);
    expect(list.body).toEqual([]);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id } });
    expect(stored.activity).toBeNull();
  });
});

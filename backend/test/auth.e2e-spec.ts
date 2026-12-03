import { randomUUID } from 'node:crypto';
import { Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DUPLICATE_EMAIL_MESSAGE, INVALID_CREDENTIALS_MESSAGE } from '../src/auth/auth.service';
import { NOT_LOGGED_IN_MESSAGE } from '../src/auth/auth.guard';
import { CurrentClient } from '../src/auth/decorators';
import type { AuthClient } from '../src/auth/auth.types';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { hashToken } from '../src/auth/sessions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RATE_LIMIT_MESSAGES, RateLimit } from '../src/rate-limit/rate-limit';
import { TERMS } from './auth-fixtures';
import { TERMS_MESSAGES, TERMS_VERSION } from '@siteforge/shared';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). Every email is unique to the
// run and every client created here is deleted afterwards (sessions go with the cascade).
// Each describe builds its own app, so each starts with empty rate-limit counters.

/** Stands in for /api/generate-site (step 07), to exercise the `generation` rate limit. */
@Controller('test-generation')
class GenerationProbeController {
  @RateLimit('generation')
  @Post()
  generate(@CurrentClient() client: AuthClient): { clientId: string } {
    return { clientId: client.id };
  }
}

const PASSWORD = 'motdepasse-solide';

async function createApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [GenerationProbeController],
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

function uniqueEmail(): string {
  return `auth-${randomUUID()}@siteforge.test`;
}

/** The `sf_session=<token>` pair from a response, for the next request's Cookie header. */
function sessionCookie(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('No session cookie in the response');
  return cookie.split(';')[0];
}

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails: string[] = [];

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('registers a client, stores only an Argon2id hash and a hashed session token', async () => {
    const email = uniqueEmail();
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        ...TERMS,
        name: ' Boulangerie Martin ',
        email: `  ${email.toUpperCase()} `,
        password: PASSWORD,
      })
      .expect(201);

    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Boulangerie Martin',
      email,
      createdAt: expect.any(String),
    });
    const setCookie = (res.headers['set-cookie'] as unknown as string[]).join('; ');
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);

    const stored = await prisma.client.findUniqueOrThrow({
      where: { email },
      include: { sessions: true },
    });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toContain(PASSWORD);

    const token = sessionCookie(res).split('=')[1];
    expect(stored.sessions).toHaveLength(1);
    expect(stored.sessions[0].tokenHash).toBe(hashToken(token));
    expect(stored.sessions[0].tokenHash).not.toBe(token);
    expect(stored.termsVersion).toBe(TERMS_VERSION);
    expect(stored.termsAcceptedAt).toBeInstanceOf(Date);
    expect(Date.now() - stored.termsAcceptedAt!.getTime()).toBeLessThan(60_000);
  });

  it('refuses a sign-up without the CGU and privacy policy accepted (step 18, T026)', async () => {
    const server = app.getHttpServer();
    const base = { name: 'Sans CGU', email: uniqueEmail(), password: PASSWORD };
    for (const terms of [
      { termsVersion: TERMS_VERSION },
      { acceptTerms: false, termsVersion: TERMS_VERSION },
      { acceptTerms: 'true', termsVersion: TERMS_VERSION },
    ]) {
      const res = await request(server)
        .post('/api/auth/register')
        .send({ ...base, ...terms })
        .expect(400);
      expect(res.body.message).toContain(TERMS_MESSAGES.required);
    }
    const outdated = await request(server)
      .post('/api/auth/register')
      .send({ ...base, acceptTerms: true, termsVersion: '2020-01-01' })
      .expect(400);
    expect(outdated.body.message).toContain(TERMS_MESSAGES.outdated);
    expect(await prisma.client.count({ where: { email: base.email } })).toBe(0);
  });

  it('refuses a duplicate email with 409, whatever its case', async () => {
    const email = uniqueEmail();
    emails.push(email);
    const server = app.getHttpServer();
    await request(server)
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Premier', email, password: PASSWORD })
      .expect(201);
    const res = await request(server)
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Second', email: email.toUpperCase(), password: PASSWORD })
      .expect(409);
    expect(res.body.message).toBe(DUPLICATE_EMAIL_MESSAGE);
  });

  it('rejects a password shorter than 8 characters with a French message', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Court', email: uniqueEmail(), password: 'court' })
      .expect(400);
    expect(res.body.message).toContain('Le mot de passe doit contenir au moins 8 caractères.');
  });

  it('answers /me with 401 without a cookie', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    expect(res.body.message).toBe(NOT_LOGGED_IN_MESSAGE);
  });

  it('logs in, serves /me, then logs out and revokes the session', async () => {
    const email = uniqueEmail();
    emails.push(email);
    const server = app.getHttpServer();
    await request(server)
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Cycle', email, password: PASSWORD })
      .expect(201);

    const wrong = await request(server)
      .post('/api/auth/login')
      .send({ email, password: 'pas-le-bon-mot-de-passe' })
      .expect(401);
    const unknown = await request(server)
      .post('/api/auth/login')
      .send({ email: uniqueEmail(), password: PASSWORD })
      .expect(401);
    // Same message: the API doesn't reveal whether the email exists.
    expect(wrong.body.message).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(unknown.body.message).toBe(INVALID_CREDENTIALS_MESSAGE);

    const login = await request(server)
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const cookie = sessionCookie(login);

    const me = await request(server).get('/api/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.email).toBe(email);
    expect(me.body).not.toHaveProperty('passwordHash');

    await request(server).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await request(server).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('answers the 6th login attempt on one email within a minute with 429', async () => {
    const email = uniqueEmail();
    const server = app.getHttpServer();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await request(server)
        .post('/api/auth/login')
        .send({ email, password: 'mauvais-mot-de-passe' })
        .expect(401);
    }
    const res = await request(server)
      .post('/api/auth/login')
      .send({ email, password: 'mauvais-mot-de-passe' })
      .expect(429);
    expect(res.body.message).toBe(RATE_LIMIT_MESSAGES.auth);
  });
});

describe('Auth rate limit per IP (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows 20 auth requests per minute per IP, counting each IP behind the proxy apart', async () => {
    const server = app.getHttpServer();
    // trust proxy = loopback: supertest connects from 127.0.0.1, so X-Forwarded-For is believed.
    const login = (ip: string) =>
      request(server)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({ email: uniqueEmail(), password: PASSWORD });

    for (let attempt = 1; attempt <= 20; attempt++) {
      await login('203.0.113.10').expect(401);
    }
    const blocked = await login('203.0.113.10').expect(429);
    expect(blocked.body.message).toBe(RATE_LIMIT_MESSAGES.auth);
    await login('203.0.113.20').expect(401);
    // 21 logins, each an Argon2id verify against the dummy hash (~0.2 s): past Jest's 5 s default
    // when the other suites run in parallel.
  }, 30_000);
});

describe('Generation rate limit per client (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const emails = [uniqueEmail(), uniqueEmail()];

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('allows 10 generations per hour per client, each client counted apart', async () => {
    const server = app.getHttpServer();
    const [first, second] = await Promise.all(
      emails.map(async (email) =>
        sessionCookie(
          await request(server)
            .post('/api/auth/register')
            .send({ ...TERMS, name: 'Générateur', email, password: PASSWORD })
            .expect(201),
        ),
      ),
    );

    // Logged out: the AuthGuard answers first.
    await request(server).post('/api/test-generation').expect(401);

    for (let call = 1; call <= 10; call++) {
      await request(server).post('/api/test-generation').set('Cookie', first).expect(201);
    }
    const blocked = await request(server)
      .post('/api/test-generation')
      .set('Cookie', first)
      .expect(429);
    expect(blocked.body.message).toBe(RATE_LIMIT_MESSAGES.generation);

    // Same IP, other client: its own budget.
    await request(server).post('/api/test-generation').set('Cookie', second).expect(201);
  });
});

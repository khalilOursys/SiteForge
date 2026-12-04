import { randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ADMIN_MESSAGES, ADMIN_SESSION_HOURS } from '@siteforge/shared';
import * as argon2 from 'argon2';
import request from 'supertest';
import { ADMIN_SESSION_COOKIE } from '../src/admin/admin-cookie';
import { AdminController } from '../src/admin/admin.decorators';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { hashToken } from '../src/auth/sessions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  ADMIN_PASSWORD,
  adminCookie,
  adminSetCookie,
  createTestAdmin,
  removeTestAdmins,
} from './admin-fixtures';
import { TERMS } from './auth-fixtures';

// Step 40 (T075), part A: admin login, the `sf_admin` cookie, the wall between client and admin
// sessions, « Changer mon mot de passe » and the admin login limit. Against the local PostgreSQL 16;
// every admin and client created here is deleted afterwards. Each test sends its own
// X-Forwarded-For (trusted from loopback) so the strict admin limits don't leak between tests.

/** An admin route declared the wrong way (plain `@Controller`): must be refused (fail closed). */
@Controller('admin/probe-misdeclared')
class MisdeclaredAdminProbe {
  @Get()
  probe(): { ok: true } {
    return { ok: true };
  }
}

/** A correctly declared admin route, to check the guard with a second controller. */
@AdminController('probe')
class AdminProbe {
  @Get()
  probe(): { ok: true } {
    return { ok: true };
  }
}

const CLIENT_PASSWORD = 'motdepasse-solide';

// Argon2 hashes on every login: under the full suite's load a test can pass 5 s, like the
// heavy tests of account, auth and deletion.
jest.setTimeout(30_000);

describe('Admin auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const adminIds: string[] = [];
  const clientEmails: string[] = [];
  let ipCounter = 0;

  const http = () => request(app.getHttpServer());
  /** A fresh documentation address per test, so each one has its own rate-limit counters. */
  const newIp = () => `198.51.100.${++ipCounter}`;

  async function newAdmin() {
    const admin = await createTestAdmin(prisma);
    adminIds.push(admin.id);
    return admin;
  }

  function login(email: string, password: string, ip: string) {
    return http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email, password });
  }

  async function newClientCookie(): Promise<string> {
    const email = `admin-auth-client-${randomUUID()}@siteforge.test`;
    clientEmails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Client', email, password: CLIENT_PASSWORD })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [MisdeclaredAdminProbe, AdminProbe],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await removeTestAdmins(prisma, adminIds);
    await prisma.client.deleteMany({ where: { email: { in: clientEmails } } });
    await app.close();
  });

  it('logs in: 200 without the hash, a strict cookie on /api/admin, a hashed session, a log entry', async () => {
    const admin = await newAdmin();
    const res = await login(admin.email.toUpperCase(), ADMIN_PASSWORD, newIp()).expect(200);

    expect(Object.keys(res.body).sort()).toEqual(
      ['createdAt', 'email', 'id', 'passwordChangedAt', 'sessionExpiresAt'].sort(),
    );
    expect(res.body).toMatchObject({ id: admin.id, email: admin.email, passwordChangedAt: null });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);

    const setCookie = adminSetCookie(res)!;
    expect(setCookie).toMatch(/; Path=\/api\/admin(;|$)/);
    expect(setCookie).toMatch(/; HttpOnly/);
    expect(setCookie).toMatch(/; SameSite=Strict/);
    const maxAge = Number(/Max-Age=(\d+)/.exec(setCookie)?.[1]);
    expect(maxAge).toBeGreaterThan(ADMIN_SESSION_HOURS * 3600 - 60);
    expect(maxAge).toBeLessThanOrEqual(ADMIN_SESSION_HOURS * 3600);
    // No client cookie is ever set by the admin login.
    expect(String(res.headers['set-cookie'])).not.toContain(`${SESSION_COOKIE}=`);

    const token = adminCookie(res).slice(ADMIN_SESSION_COOKIE.length + 1);
    const session = await prisma.adminSession.findUniqueOrThrow({
      where: { tokenHash: hashToken(token) },
    });
    expect(session.adminId).toBe(admin.id);
    const hours = (session.expiresAt.getTime() - session.createdAt.getTime()) / 3_600_000;
    expect(hours).toBeCloseTo(ADMIN_SESSION_HOURS, 2);

    const entries = await prisma.adminAction.findMany({ where: { adminId: admin.id } });
    expect(entries.map((e) => e.action)).toEqual(['admin.login']);
    expect(JSON.stringify(entries)).not.toContain(token);

    const me = await http().get('/api/admin/auth/me').set('Cookie', adminCookie(res)).expect(200);
    expect(me.body).toMatchObject({ id: admin.id, email: admin.email });
    expect(me.body.sessionExpiresAt).toBe(res.body.sessionExpiresAt);
  });

  it('answers the same 401 for a wrong password and an unknown email, with no cookie', async () => {
    const admin = await newAdmin();
    const wrong = await login(admin.email, 'pas-le-bon-mot-de-passe', newIp()).expect(401);
    const unknown = await login(
      `inconnu-${randomUUID()}@siteforge.test`,
      ADMIN_PASSWORD,
      newIp(),
    ).expect(401);
    expect(wrong.body.message).toBe(ADMIN_MESSAGES.invalidCredentials);
    expect(unknown.body.message).toBe(ADMIN_MESSAGES.invalidCredentials);
    expect(adminSetCookie(wrong)).toBeUndefined();
    expect(await prisma.adminAction.count({ where: { adminId: admin.id } })).toBe(0);
  });

  it('does not let a client account log in to the admin panel', async () => {
    const email = `admin-auth-client-${randomUUID()}@siteforge.test`;
    clientEmails.push(email);
    await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Client', email, password: CLIENT_PASSWORD })
      .expect(201);
    const res = await login(email, CLIENT_PASSWORD, newIp()).expect(401);
    expect(adminSetCookie(res)).toBeUndefined();
  });

  it('refuses every admin route without an admin session, and with a client session', async () => {
    const clientCookie = await newClientCookie();
    for (const path of ['/api/admin/auth/me', '/api/admin/probe']) {
      const none = await http().get(path).expect(401);
      expect(none.body.message).toBe(ADMIN_MESSAGES.notLoggedIn);
      await http().get(path).set('Cookie', clientCookie).expect(401);
    }
    await http()
      .put('/api/admin/auth/password')
      .set('Cookie', clientCookie)
      .send({ currentPassword: CLIENT_PASSWORD, newPassword: 'nouveau-mot-de-passe' })
      .expect(401);
    // The client token sent under the admin cookie's name opens nothing either.
    const clientToken = clientCookie.slice(SESSION_COOKIE.length + 1);
    await http()
      .get('/api/admin/auth/me')
      .set('Cookie', `${ADMIN_SESSION_COOKIE}=${clientToken}`)
      .expect(401);
  });

  it('refuses every client route with an admin session', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    for (const path of ['/api/auth/me', '/api/sites', '/api/dashboard', '/api/me/export']) {
      await http().get(path).set('Cookie', cookie).expect(401);
    }
    await http().post('/api/sites').set('Cookie', cookie).send({ pack: 'showcase' }).expect(401);
    // The admin token sent under the client cookie's name opens nothing either.
    const token = cookie.slice(ADMIN_SESSION_COOKIE.length + 1);
    await http().get('/api/auth/me').set('Cookie', `${SESSION_COOKIE}=${token}`).expect(401);
  });

  it('opens a correctly declared admin route with an admin session only', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    await http().get('/api/admin/probe').set('Cookie', cookie).expect(200, { ok: true });
  });

  it('refuses a route under /api/admin declared without @AdminController(), whatever the session', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    const clientCookie = await newClientCookie();
    await http().get('/api/admin/probe-misdeclared').set('Cookie', clientCookie).expect(401);
    await http().get('/api/admin/probe-misdeclared').set('Cookie', cookie).expect(401);
    await http()
      .get('/api/ADMIN/probe-misdeclared')
      .set('Cookie', `${clientCookie}; ${cookie}`)
      .expect(401);
  });

  it('logs out: 204, the cookie cleared on its path and the session row gone', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    const res = await http().post('/api/admin/auth/logout').set('Cookie', cookie).expect(204);
    expect(adminSetCookie(res)).toMatch(/^sf_admin=;.*Path=\/api\/admin/);
    await http().get('/api/admin/auth/me').set('Cookie', cookie).expect(401);
    expect(await prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);
    // Without a cookie it still answers 204.
    await http().post('/api/admin/auth/logout').expect(204);
  });

  it('ends a session 8 hours after login (no sliding) and deletes it', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    await prisma.adminSession.updateMany({
      where: { adminId: admin.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await http().get('/api/admin/auth/me').set('Cookie', cookie).expect(401);
    expect(await prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);
  });

  it('changes the password: current one required, 12 characters, other sessions ended, logged', async () => {
    const admin = await newAdmin();
    const ip = newIp();
    const first = adminCookie(await login(admin.email, ADMIN_PASSWORD, ip).expect(200));
    const second = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    const change = (body: object) =>
      http().put('/api/admin/auth/password').set('Cookie', first).send(body);

    const wrong = await change({
      currentPassword: 'pas-le-bon-mot-de-passe',
      newPassword: 'un-nouveau-mot-de-passe',
    }).expect(403);
    expect(wrong.body.message).toBe(ADMIN_MESSAGES.currentPasswordWrong);
    const short = await change({
      currentPassword: ADMIN_PASSWORD,
      newPassword: 'court-11car',
    }).expect(400);
    expect(short.body.message).toEqual([ADMIN_MESSAGES.newPasswordTooShort]);
    const same = await change({
      currentPassword: ADMIN_PASSWORD,
      newPassword: ADMIN_PASSWORD,
    }).expect(400);
    expect(same.body.message).toEqual([ADMIN_MESSAGES.newPasswordSame]);
    await change({ newPassword: 'un-nouveau-mot-de-passe' }).expect(400);

    const next = 'un-nouveau-mot-de-passe';
    const ok = await change({ currentPassword: ADMIN_PASSWORD, newPassword: next }).expect(200);
    expect(ok.body.passwordChangedAt).toEqual(expect.any(String));
    expect(JSON.stringify(ok.body)).not.toMatch(/argon2|passwordHash/);

    const row = await prisma.admin.findUniqueOrThrow({ where: { id: admin.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(argon2.verify(row.passwordHash, next)).resolves.toBe(true);

    // This session stays, the other one is gone.
    await http().get('/api/admin/auth/me').set('Cookie', first).expect(200);
    await http().get('/api/admin/auth/me').set('Cookie', second).expect(401);
    await login(admin.email, ADMIN_PASSWORD, newIp()).expect(401);
    await login(admin.email, next, newIp()).expect(200);

    const actions = await prisma.adminAction.findMany({
      where: { adminId: admin.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual([
      'admin.login',
      'admin.login',
      'admin.password',
      'admin.login',
    ]);
    expect(JSON.stringify(actions)).not.toContain(next);
  });

  it('rate limits the admin login: the sixth attempt in 15 minutes from one IP and email gets 429', async () => {
    const admin = await newAdmin();
    const ip = newIp();
    for (let i = 0; i < 5; i++) {
      await login(admin.email, `mauvais-mot-de-passe-${i}`, ip).expect(401);
    }
    const limited = await login(admin.email, ADMIN_PASSWORD, ip).expect(429);
    expect(limited.body.message).toBe(ADMIN_MESSAGES.tooManyAttempts);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(14 * 60);
    expect(adminSetCookie(limited)).toBeUndefined();
    // The right password from another address still works.
    await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200);
  });

  it('rate limits one IP across emails: the eleventh attempt in 15 minutes gets 429', async () => {
    const ip = newIp();
    for (let i = 0; i < 10; i++) {
      await login(`inconnu-${randomUUID()}@siteforge.test`, 'mauvais-mot-de-passe', ip).expect(401);
    }
    await login(`inconnu-${randomUUID()}@siteforge.test`, 'mauvais-mot-de-passe', ip).expect(429);
  });

  it('rate limits the password change: the sixth attempt in 15 minutes gets 429', async () => {
    const admin = await newAdmin();
    const cookie = adminCookie(await login(admin.email, ADMIN_PASSWORD, newIp()).expect(200));
    for (let i = 0; i < 5; i++) {
      await http()
        .put('/api/admin/auth/password')
        .set('Cookie', cookie)
        .send({ currentPassword: `faux-${i}-mot-de-passe`, newPassword: 'un-nouveau-mot-de-passe' })
        .expect(403);
    }
    await http()
      .put('/api/admin/auth/password')
      .set('Cookie', cookie)
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: 'un-nouveau-mot-de-passe' })
      .expect(429);
  });

  it('offers no route that creates an admin', async () => {
    const tried: string[] = [];
    for (const path of ['/api/admin/auth/register', '/api/admin/admins', '/api/admin']) {
      const email = `admin-new-${randomUUID()}@siteforge.test`;
      tried.push(email);
      const res = await http().post(path).send({ email, password: 'un-mot-de-passe-solide' });
      expect([401, 404]).toContain(res.status);
    }
    expect(await prisma.admin.count({ where: { email: { in: tried } } })).toBe(0);
  });
});

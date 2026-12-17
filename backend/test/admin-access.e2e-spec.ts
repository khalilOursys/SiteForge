import { randomBytes, randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import { INestApplication, type LoggerService, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ADMIN_MESSAGES } from '@siteforge/shared';
import type { Response } from 'express';
import request from 'supertest';
import { ADMIN_SESSION_COOKIE, setAdminSessionCookie } from '../src/admin/admin-cookie';
import { ADMIN_PUBLIC_KEY, ADMIN_ROUTE_KEY } from '../src/admin/admin.decorators';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { NOT_LOGGED_IN_MESSAGE } from '../src/auth/auth.guard';
import { IS_PUBLIC_KEY, OPTIONAL_SESSION_KEY } from '../src/auth/decorators';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { hashToken } from '../src/auth/sessions.service';
import { PlanService } from '../src/plans/plan.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_PASSWORD, adminCookie, createTestAdmin, removeTestAdmins } from './admin-fixtures';
import { TERMS } from './auth-fixtures';
import { v2Sample } from './plan-fixtures';

// Step 41, part A: the wall between the admin and client sessions, checked route by route from
// the routes Nest actually serves (not a hand-written list), so a route added later is covered
// without editing this file. Also: the admin and client login limits kept apart, and no password,
// hash or token in any admin response or backend log line. Steps 25, 28 and 33 re-run it. Against
// the local PostgreSQL 16; everything created here is deleted afterwards.

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Route {
  method: Method;
  /** With the global prefix, e.g. `/api/admin/clients/:id`. */
  path: string;
  /** `Controller.handler`, for failure messages. */
  name: string;
  /** Declared with `@AdminController()`. */
  admin: boolean;
  /** `@AdminPublic()`: open without an admin session (login, logout). */
  adminPublic: boolean;
  /** `@Public()`: open without a client session. */
  isPublic: boolean;
  /** `@OptionalSession()`: public, but recognizes a logged-in client (the owner's preview). */
  optionalSession: boolean;
}

const METHODS: Partial<Record<RequestMethod, Method>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};

const CLIENT_PASSWORD = 'motdepasse-solide-etape41';
const ADMIN_NEW_PASSWORD = 'nouveau-mot-de-passe-etape41';

/** Bodies for the public routes that validate their body before looking at the site. */
const PUBLIC_SAMPLE_BODIES: Record<string, object> = {
  'post /api/public/sites/:id/contact': {
    name: 'Visiteur',
    email: 'visiteur@exemple.test',
    message: 'Bonjour, êtes-vous ouverts le dimanche ?',
  },
};

/** Key names an admin response may hold although they match the secret pattern. */
const ALLOWED_SECRET_LIKE_KEYS = new Set(['passwordChangedAt', 'sessionExpiresAt']);
const SECRET_KEY_PATTERN = /hash|token|secret|password|cookie/i;

function joinPath(...parts: string[]): string {
  return `/${parts
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')}`;
}

/** Every route of the app, read from the controllers' metadata through Nest's DiscoveryService. */
function nestRoutes(app: INestApplication): Route[] {
  const discovery = app.get(DiscoveryService);
  const scanner = app.get(MetadataScanner);
  const reflector = app.get(Reflector);
  const routes: Route[] = [];
  for (const wrapper of discovery.getControllers()) {
    const { instance, metatype } = wrapper;
    if (!instance || typeof metatype !== 'function') continue;
    const prefixes = [Reflect.getMetadata(PATH_METADATA, metatype) ?? ''].flat() as string[];
    const prototype = Object.getPrototypeOf(instance) as Record<string, unknown>;
    for (const key of scanner.getAllMethodNames(prototype)) {
      const handler = prototype[key] as (...args: unknown[]) => unknown;
      const paths = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;
      const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as
        RequestMethod | undefined;
      if (paths === undefined || requestMethod === undefined) continue;
      const method = METHODS[requestMethod];
      if (!method) {
        throw new Error(
          `${metatype.name}.${key}: method ${requestMethod} not handled by this test`,
        );
      }
      const flag = (metadataKey: string) =>
        Boolean(reflector.getAllAndOverride<boolean>(metadataKey, [handler, metatype]));
      for (const prefix of prefixes) {
        for (const path of [paths].flat()) {
          routes.push({
            method,
            path: joinPath('api', prefix, path),
            name: `${metatype.name}.${key}`,
            admin: flag(ADMIN_ROUTE_KEY),
            adminPublic: flag(ADMIN_PUBLIC_KEY),
            isPublic: flag(IS_PUBLIC_KEY),
            optionalSession: flag(OPTIONAL_SESSION_KEY),
          });
        }
      }
    }
  }
  return routes;
}

/** What Express actually serves (`METHOD path`), to check the Nest list misses nothing. */
function expressRoutes(app: INestApplication): string[] {
  // Express 5's router layers; its own typings don't declare `route.methods`.
  const instance = app.getHttpAdapter().getInstance() as unknown as {
    router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
  };
  return instance.router.stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods)
          .filter((method) => method !== '_all')
          .map((method) => `${method} ${layer.route!.path}`)
      : [],
  );
}

const key = (route: Route) => `${route.method} ${route.path}`;
const isAdminPath = (path: string) => /^\/api\/admin(\/|$)/i.test(path);

/** Every key name in a JSON value, at any depth. */
function keysOf(value: unknown, into: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => keysOf(item, into));
  else if (value && typeof value === 'object') {
    for (const [name, child] of Object.entries(value)) {
      into.push(name);
      keysOf(child, into);
    }
  }
  return into;
}

// Many requests per test, each admin login hashing with Argon2.
jest.setTimeout(120_000);

describe('Admin access, route by route (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let routes: Route[];
  const run = randomUUID().slice(0, 8);
  const adminIds: string[] = [];
  const clientEmails: string[] = [];
  /** Every secret this file creates: none may appear in a response or a log line. */
  const secrets: string[] = [ADMIN_PASSWORD, ADMIN_NEW_PASSWORD, CLIENT_PASSWORD];
  const logLines: string[] = [];
  let ipCounter = 0;

  /** A fresh benchmarking address (198.18.0.0/15) per call group: no rate-limit leaks. */
  const newIp = () => `198.18.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
  const http = () => request(app.getHttpServer());

  /** Records every backend log line (Nest's Logger), so the last test can search them. */
  const recorder: LoggerService = {
    log: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
    error: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
    warn: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
    debug: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
    verbose: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
    fatal: (...args: unknown[]) => void logLines.push(args.map(String).join(' ')),
  };

  // The fixtures, filled in beforeAll.
  let owner: { id: string; email: string; cookie: string };
  let draftShopId: string;
  let orderId: string;
  let checkoutSessionId: string;
  let publishedSiteId: string;
  let deletedSiteId: string;
  let deletedClient: { id: string; email: string };
  let admin: { id: string; email: string };
  let validCookie: string;
  /** Admin cookies that must open nothing, by label. */
  const endedAdminCookies: Record<string, string> = {};

  function cookieValue(res: request.Response, name: string): string {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    const line = header?.find((c) => c.startsWith(`${name}=`));
    if (!line) throw new Error(`No ${name} cookie in the response`);
    return line.split(';')[0];
  }

  async function newClient(label: string) {
    const email = `admin-access-${run}-${label}@siteforge.test`;
    clientEmails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: `Client ${run} ${label}`, email, password: CLIENT_PASSWORD })
      .expect(201);
    const cookie = cookieValue(res, SESSION_COOKIE);
    secrets.push(cookie.slice(SESSION_COOKIE.length + 1));
    return { id: res.body.id as string, email, cookie };
  }

  async function newSite(cookie: string, name: string, pack: 'showcase' | 'ecommerce') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: `${name} ${run}`, pack })
      .expect(201);
    return res.body.id as string;
  }

  async function adminLogin(email: string, password = ADMIN_PASSWORD): Promise<string> {
    const res = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', newIp())
      .send({ email, password })
      .expect(200);
    const cookie = adminCookie(res);
    secrets.push(cookie.slice(ADMIN_SESSION_COOKIE.length + 1));
    return cookie;
  }

  /** The route's path with real ids where they matter and random ones elsewhere. */
  function fill(route: Route, ids: Record<string, string> = {}): string {
    const defaults: Record<string, string> = {
      id: route.path.startsWith('/api/admin/clients') ? owner.id : draftShopId,
      orderId,
      sessionId: checkoutSessionId,
    };
    return route.path
      .replace(/:(\w+)/g, (_match, name: string) => ids[name] ?? defaults[name] ?? randomUUID())
      .replace(/\*\w+$/, 'aucun/fichier.png');
  }

  function call(route: Route, path: string, cookie?: string, body: object = {}) {
    let req = http()[route.method](path).set('X-Forwarded-For', newIp());
    if (cookie) req = req.set('Cookie', cookie);
    return route.method === 'get' ? req : req.send(body);
  }

  const adminRoutes = () => routes.filter((r) => r.admin && !r.adminPublic);
  const clientRoutes = () => routes.filter((r) => !r.admin && !r.isPublic);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = moduleRef.createNestApplication({ logger: recorder });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    routes = nestRoutes(app);

    // A client with a draft shop, a published site and a deleted site; another, deleted account.
    owner = await newClient('owner');
    draftShopId = await newSite(owner.cookie, 'Boutique brouillon', 'ecommerce');
    // An order of that shop (step 49): the `:orderId` of the owner's and the admin's order routes.
    orderId = (
      await prisma.order.create({
        data: {
          siteId: draftShopId,
          reference: `CMD-${run.toUpperCase()}`,
          customerName: 'Acheteur test',
          customerEmail: 'acheteur@exemple.fr',
          customerPhone: '06 12 34 56 78',
          customerAddress: '1 rue de test',
          customerPostalCode: '75001',
          customerCity: 'Paris',
          totalCents: 0,
          // Paid online (step 28): the owner reaches its Stripe return routes without Stripe.
          paymentMethod: 'online',
          paymentStatus: 'paid',
          stripeCheckoutSessionId: (checkoutSessionId = `cs_test_${run}`),
        },
      })
    ).id;
    publishedSiteId = await newSite(owner.cookie, 'Vitrine en ligne', 'showcase');
    await app
      .get(PlanService)
      .savePlan(publishedSiteId, { ...v2Sample(), businessName: `Vitrine ${run}` });
    await http()
      .post(`/api/sites/${publishedSiteId}/publish`)
      .set('Cookie', owner.cookie)
      .expect(200);
    deletedSiteId = await newSite(owner.cookie, 'Site supprimé', 'showcase');
    await http().delete(`/api/sites/${deletedSiteId}`).set('Cookie', owner.cookie).expect(204);
    const gone = await newClient('deleted');
    await http()
      .delete('/api/auth/account')
      .set('Cookie', gone.cookie)
      .send({ password: CLIENT_PASSWORD })
      .expect(204);
    deletedClient = { id: gone.id, email: gone.email };

    // The admin, its valid session, and admin sessions that have ended in every way.
    admin = await createTestAdmin(prisma);
    adminIds.push(admin.id);
    validCookie = await adminLogin(admin.email);

    const expired = await adminLogin(admin.email);
    await prisma.adminSession.update({
      where: { tokenHash: hashToken(expired.slice(ADMIN_SESSION_COOKIE.length + 1)) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    endedAdminCookies.expired = expired;

    const loggedOut = await adminLogin(admin.email);
    await http().post('/api/admin/auth/logout').set('Cookie', loggedOut).expect(204);
    endedAdminCookies['logged out'] = loggedOut;

    // A second admin changes the password in one session: its other session ends.
    const other = await createTestAdmin(prisma);
    adminIds.push(other.id);
    const keeper = await adminLogin(other.email);
    const replaced = await adminLogin(other.email);
    await http()
      .put('/api/admin/auth/password')
      .set('Cookie', keeper)
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: ADMIN_NEW_PASSWORD })
      .expect(200);
    endedAdminCookies['ended by a password change'] = replaced;

    endedAdminCookies.forged = `${ADMIN_SESSION_COOKIE}=${randomBytes(32).toString('base64url')}`;
  });

  afterAll(async () => {
    await removeTestAdmins(prisma, adminIds);
    await prisma.client.deleteMany({ where: { email: { in: clientEmails } } });
    await app.close();
  });

  it('reads the full route list from Nest: it matches what Express serves', () => {
    const fromNest = routes.map(key).sort();
    expect(new Set(fromNest).size).toBe(fromNest.length);
    expect(fromNest).toEqual([...new Set(expressRoutes(app))].sort());
    // Enough of each kind for the checks below to mean something.
    expect(adminRoutes().length).toBeGreaterThanOrEqual(10);
    expect(clientRoutes().length).toBeGreaterThanOrEqual(20);
    expect(routes.filter((r) => r.optionalSession).length).toBeGreaterThanOrEqual(3);
  });

  it('declares every route under /api/admin with @AdminController(), and only those', () => {
    for (const route of routes) {
      expect([route.name, isAdminPath(route.path)]).toEqual([route.name, route.admin]);
      // An admin route never also counts as a client route.
      if (route.admin) expect([route.name, route.isPublic]).toEqual([route.name, false]);
    }
  });

  it('opens only login and logout without an admin session (a new public admin route needs review)', () => {
    const open = routes.filter((r) => r.adminPublic).map(key);
    expect(open.sort()).toEqual(['post /api/admin/auth/login', 'post /api/admin/auth/logout']);
  });

  it('has no admin route that edits or deletes a log entry', () => {
    for (const route of routes.filter((r) => r.admin)) {
      expect([route.name, route.method]).not.toEqual([route.name, 'delete']);
      expect([route.name, route.method]).not.toEqual([route.name, 'patch']);
      if (/^\/api\/admin\/actions(\/|$)/.test(route.path)) {
        expect([route.name, route.method]).toEqual([route.name, 'get']);
      }
    }
  });

  it('refuses every admin route without an admin session, with a client session, and with an ended one', async () => {
    const clientToken = owner.cookie.slice(SESSION_COOKIE.length + 1);
    const refused: Record<string, string | undefined> = {
      'no cookie': undefined,
      'client cookie': owner.cookie,
      'client token as the admin cookie': `${ADMIN_SESSION_COOKIE}=${clientToken}`,
      ...endedAdminCookies,
    };
    for (const route of adminRoutes()) {
      const path = fill(route);
      for (const [label, cookie] of Object.entries(refused)) {
        const res = await call(route, path, cookie, { reason: 'Essai' });
        expect([route.name, label, res.status, res.body.message]).toEqual([
          route.name,
          label,
          401,
          ADMIN_MESSAGES.notLoggedIn,
        ]);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      if (route.method === 'get') {
        await http().head(path).set('X-Forwarded-For', newIp()).expect(401);
        // Other spellings of the same path: refused, or no route at all, never data.
        for (const variant of [path.replace('/api/admin', '/API/Admin'), `${path}/`]) {
          const res = await http().get(variant).set('Cookie', owner.cookie);
          expect([route.name, variant, res.status]).toEqual([route.name, variant, 401]);
        }
      }
    }
    // Nothing was logged about the clients and sites those requests aimed at.
    const logged = await prisma.adminAction.count({
      where: {
        OR: [
          { clientId: { in: [owner.id, deletedClient.id] } },
          { siteId: { in: [draftShopId, publishedSiteId, deletedSiteId] } },
        ],
      },
    });
    expect(logged).toBe(0);
  });

  it('opens every admin route with a valid admin session (the control for the test above)', async () => {
    for (const route of adminRoutes()) {
      // Reads on the real client and site; writes on unknown ids, so nothing changes.
      const path = route.method === 'get' ? fill(route) : fill(route, { id: randomUUID() });
      const res = await call(route, path, validCookie);
      expect([route.name, res.status === 401, res.status < 500]).toEqual([route.name, false, true]);
      if (route.method === 'get') expect([route.name, res.status]).toEqual([route.name, 200]);
    }
  });

  it('refuses every client route with an admin session', async () => {
    const adminToken = validCookie.slice(ADMIN_SESSION_COOKIE.length + 1);
    const refused: Record<string, string | undefined> = {
      'no cookie': undefined,
      'admin cookie': validCookie,
      'admin token as the client cookie': `${SESSION_COOKIE}=${adminToken}`,
      'both admin cookies': `${validCookie}; ${SESSION_COOKIE}=${adminToken}`,
    };
    for (const route of clientRoutes()) {
      const path = fill(route);
      for (const [label, cookie] of Object.entries(refused)) {
        const res = await call(route, path, cookie);
        expect([route.name, label, res.status, res.body.message]).toEqual([
          route.name,
          label,
          401,
          NOT_LOGGED_IN_MESSAGE,
        ]);
      }
    }
    // Control: the owner's own session opens the client reads.
    for (const route of clientRoutes().filter((r) => r.method === 'get')) {
      const res = await call(route, fill(route), owner.cookie);
      expect([route.name, res.status === 401]).toEqual([route.name, false]);
    }
    // Nothing changed on the owner's sites.
    const sites = await prisma.site.findMany({
      where: { clientId: owner.id },
      select: { id: true, status: true, deletedAt: true },
    });
    expect(sites.find((s) => s.id === publishedSiteId)).toMatchObject({ status: 'published' });
    expect(sites.find((s) => s.id === draftShopId)).toMatchObject({ deletedAt: null });
  });

  it('treats an admin session like no session on the public routes that open the owner a draft', async () => {
    const optional = routes.filter((r) => r.optionalSession);
    for (const route of optional) {
      const path = fill(route, { id: draftShopId });
      const body = PUBLIC_SAMPLE_BODIES[key(route)] ?? {};
      const anonymous = await call(route, path, undefined, body);
      const asAdmin = await call(route, path, validCookie, body);
      const asOwner = await call(route, path, owner.cookie, body);
      // The draft is hidden from a visitor, and from the admin the same way.
      expect([route.name, anonymous.status]).toEqual([route.name, 404]);
      expect([route.name, asAdmin.status, asAdmin.body]).toEqual([
        route.name,
        anonymous.status,
        anonymous.body,
      ]);
      // The owner reaches it (the builder's preview): the check above is not trivial.
      expect([route.name, asOwner.status === 404]).toEqual([route.name, false]);
    }
  });

  it('keeps the admin and client login limits apart, both ways', async () => {
    // One address and one email for both kinds of account (they are separate tables).
    const email = `admin-access-${run}-shared@siteforge.test`;
    clientEmails.push(email);
    await http()
      .post('/api/auth/register')
      .set('X-Forwarded-For', newIp())
      .send({ ...TERMS, name: 'Client partagé', email, password: CLIENT_PASSWORD })
      .expect(201);
    const shared = await createTestAdmin(prisma);
    adminIds.push(shared.id);
    await prisma.admin.update({ where: { id: shared.id }, data: { email } });

    const adminLoginFrom = (ip: string, password: string) =>
      http().post('/api/admin/auth/login').set('X-Forwarded-For', ip).send({ email, password });
    const clientLoginFrom = (ip: string, password: string) =>
      http().post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password });

    // The admin limit used up: the client login from the same address and email still works.
    const first = newIp();
    for (let i = 0; i < 5; i++) await adminLoginFrom(first, `faux-mot-de-passe-${i}`).expect(401);
    await adminLoginFrom(first, ADMIN_PASSWORD).expect(429);
    await clientLoginFrom(first, CLIENT_PASSWORD).expect(200);

    // The client limit used up: the admin login from the same address and email still works.
    const second = newIp();
    for (let i = 0; i < 5; i++) await clientLoginFrom(second, `faux-mot-de-passe-${i}`).expect(401);
    await clientLoginFrom(second, CLIENT_PASSWORD).expect(429);
    const ok = await adminLoginFrom(second, ADMIN_PASSWORD).expect(200);
    secrets.push(adminCookie(ok).slice(ADMIN_SESSION_COOKIE.length + 1));
  });

  it('marks the admin cookie Secure in production', () => {
    const calls: [string, string, Record<string, unknown>][] = [];
    const res = {
      cookie: (name: string, value: string, options: Record<string, unknown>) =>
        calls.push([name, value, options]),
    } as unknown as Response;
    setAdminSessionCookie(res, 'jeton', new Date(Date.now() + 3_600_000), true);
    expect(calls[0][2]).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: 'strict',
      path: '/api/admin',
    });
  });

  it('shows no password, hash or token in any admin response', async () => {
    // Real targets, so each route answers with data: the actions run on sites and an account
    // that can take them, and a reason is sent.
    const targets: Record<string, string> = {
      'AdminPanelController.unpublishSite': publishedSiteId,
      'AdminPanelController.restoreSite': deletedSiteId,
      'AdminPanelController.extendTrial': publishedSiteId,
      'AdminPanelController.restoreClient': deletedClient.id,
      // Step 31: unpublished by then (routes run in order), so its draft is exported.
      'AdminPanelController.exportSite': publishedSiteId,
    };
    const hashes = (
      await prisma.adminSession.findMany({ where: { adminId: { in: adminIds } } })
    ).map((s) => s.tokenHash);
    const bodies: [string, unknown][] = [];
    for (const route of adminRoutes()) {
      const id = targets[route.name];
      const res = await call(route, fill(route, id ? { id } : {}), validCookie, {
        reason: 'Vérification étape 41',
        ...(route.name === 'AdminPanelController.extendTrial' ? { days: 2 } : {}),
        ...(route.name === 'AdminPanelController.exportSite' ? { source: 'draft' } : {}),
      });
      expect([route.name, res.status < 500]).toEqual([route.name, true]);
      if (route.method !== 'put') expect([route.name, res.status]).toEqual([route.name, 200]);
      bodies.push([route.name, res.body]);
    }
    // The login answer too, and the journal now holding every action above.
    const login = await http()
      .post('/api/admin/auth/login')
      .set('X-Forwarded-For', newIp())
      .send({ email: admin.email, password: ADMIN_PASSWORD })
      .expect(200);
    secrets.push(adminCookie(login).slice(ADMIN_SESSION_COOKIE.length + 1));
    bodies.push(['login', login.body]);
    const journal = await http()
      .get(`/api/admin/actions?adminId=${admin.id}`)
      .set('Cookie', validCookie)
      .expect(200);
    expect(journal.body.total).toBeGreaterThanOrEqual(4);
    bodies.push(['journal', journal.body]);

    for (const [name, body] of bodies) {
      const text = JSON.stringify(body);
      expect([name, text]).not.toEqual([name, expect.stringMatching(/\$argon2/)]);
      for (const secret of [...secrets, ...hashes]) {
        expect([name, text.includes(secret)]).toEqual([name, false]);
      }
      const suspicious = keysOf(body).filter(
        (k) => SECRET_KEY_PATTERN.test(k) && !ALLOWED_SECRET_LIKE_KEYS.has(k),
      );
      expect([name, suspicious]).toEqual([name, []]);
    }
  });

  it('writes no password, hash or token to the backend log (failed logins and a password change included)', async () => {
    // This file has run failed admin and client logins, a password change, logouts and actions.
    expect(logLines.some((line) => line.includes('Failed admin login'))).toBe(true);
    expect(logLines.some((line) => line.includes('changed their password'))).toBe(true);
    const all = logLines.join('\n');
    expect(all).not.toMatch(/\$argon2/);
    for (const secret of secrets) expect(all.includes(secret)).toBe(false);
    // A failed admin login doesn't name the email tried (it can be a client's address).
    expect(all.includes(owner.email)).toBe(false);
  });
});

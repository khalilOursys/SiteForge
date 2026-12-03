import { randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AFNIC_FORBIDDEN_MESSAGE, DOMAIN_CACHE_TTL_MS } from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { DOMAIN_MESSAGES } from '../src/domains/dto';
import { RDAP_FETCH, type RdapFetch } from '../src/domains/rdap.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RATE_LIMIT_MESSAGES } from '../src/rate-limit/rate-limit';
import { MESSAGES } from '../src/sites/dto';
import { TERMS } from './auth-fixtures';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env). RDAP is never called: the
// fetch is a Jest mock. Every domain is unique to the run, and its `verification_domaine` rows and
// the clients are deleted afterwards.

/**
 * A Response as fetch returns it. The service asks the registry directly (.fr → rdap.nic.fr), so
 * `redirected` is false except for an extension that goes through rdap.org (.eu).
 */
function answer(status: number, body: string | null = null, redirected = false): Response {
  const response = new Response(body, { status });
  Object.defineProperty(response, 'redirected', { value: redirected });
  return response;
}
const TAKEN = () => answer(200, JSON.stringify({ objectClassName: 'domain' }));
const AVAILABLE = () => answer(404, '{"errorCode":404}');

describe('Domain check (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const fetchMock = jest.fn<RdapFetch>();
  const emails: string[] = [];
  const domains: string[] = [];
  let cookie: string;

  /** A domain no earlier run has cached. */
  function newDomain(tld = '.fr'): string {
    const domain = `sf-test-${randomUUID().slice(0, 8)}${tld}`;
    domains.push(domain);
    return domain;
  }

  async function newClient(): Promise<string> {
    const email = `domains-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client domaines', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  const check = (query: Record<string, string>) =>
    request(app.getHttpServer()).get('/api/domains/check').query(query).set('Cookie', cookie);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RDAP_FETCH)
      .useValue(fetchMock)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  // A fresh client per test: the `domain` limit (10/min) counts per client.
  beforeEach(async () => {
    cookie = await newClient();
    fetchMock.mockReset();
  });

  afterAll(async () => {
    await prisma.domainCheck.deleteMany({ where: { domain: { in: domains } } });
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('needs a session', async () => {
    await request(app.getHttpServer())
      .get('/api/domains/check')
      .query({ domain: newDomain() })
      .expect(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a missing or invalid domain and an extension not offered (400)', async () => {
    const missing = await check({}).expect(400);
    expect(missing.body.message).toContain(DOMAIN_MESSAGES.domainRequired);
    for (const domain of [
      'exemple.de',
      'www.exemple.fr',
      'mon site.fr',
      '-exemple.fr',
      'ab--cd.fr',
      'exemple',
    ]) {
      const res = await check({ domain }).expect(400);
      expect(res.body.message).toEqual([DOMAIN_MESSAGES.invalidDomain]);
    }
    const sim = await check({ domain: newDomain(), simulate: 'maybe' }).expect(400);
    expect(sim.body.message).toContain(DOMAIN_MESSAGES.invalidSimulation);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses the .fr names the AFNIC charter forbids, without asking RDAP (400)', async () => {
    for (const domain of ['co.fr', 'WWW.fr', 'mairie-gouv.fr']) {
      const res = await check({ domain }).expect(400);
      expect(res.body.message).toEqual([AFNIC_FORBIDDEN_MESSAGE]);
    }
    // The same labels are fine under another extension.
    fetchMock.mockResolvedValue(AVAILABLE());
    await check({ domain: 'co.com', fresh: 'true' }).expect(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    domains.push('co.com');
  });

  it('caches an available result: a recheck within the TTL does not call RDAP (T018)', async () => {
    const domain = newDomain();
    fetchMock.mockResolvedValue(AVAILABLE());

    const first = await check({ domain: domain.toUpperCase() }).expect(200);
    expect(first.body).toMatchObject({
      domain,
      status: 'available',
      httpStatus: 404,
      reason: null,
      fromCache: false,
      simulated: false,
    });
    const checkedAt = Date.parse(first.body.checkedAt);
    expect(Date.parse(first.body.expiresAt) - checkedAt).toBe(DOMAIN_CACHE_TTL_MS);

    const second = await check({ domain }).expect(200);
    expect(second.body).toMatchObject({
      domain,
      status: 'available',
      fromCache: true,
      checkedAt: first.body.checkedAt,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const rows = await prisma.domainCheck.findMany({ where: { domain } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'available', httpStatus: 404 });
  });

  it('caches a taken result too', async () => {
    const domain = newDomain('.com');
    fetchMock.mockResolvedValue(TAKEN());
    await check({ domain }).expect(200);
    const second = await check({ domain }).expect(200);
    expect(second.body).toMatchObject({ status: 'taken', httpStatus: 200, fromCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks RDAP again once the cached result has expired', async () => {
    const domain = newDomain();
    await prisma.domainCheck.create({
      data: {
        domain,
        status: 'available',
        httpStatus: 404,
        checkedAt: new Date(Date.now() - DOMAIN_CACHE_TTL_MS - 1000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    fetchMock.mockResolvedValue(TAKEN());
    const res = await check({ domain }).expect(200);
    expect(res.body).toMatchObject({ status: 'taken', fromCache: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never caches unknown, never turns it into available (T017)', async () => {
    const domain = newDomain();
    fetchMock.mockResolvedValueOnce(answer(503, 'maintenance'));
    const first = await check({ domain }).expect(200);
    expect(first.body).toMatchObject({
      status: 'unknown',
      httpStatus: 503,
      reason: 'unexpected-status',
      fromCache: false,
      expiresAt: null,
    });

    // « Réessayer »: RDAP is asked again, here it times out (network-level failure).
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const retry = await check({ domain }).expect(200);
    expect(retry.body).toMatchObject({ status: 'unknown', httpStatus: null, reason: 'network' });

    // .eu has no known registry, so rdap.org is asked: its own 404 (no redirect) is not « available ».
    const euDomain = newDomain('.eu');
    fetchMock.mockResolvedValueOnce(answer(404, null, false));
    const noRegistry = await check({ domain: euDomain }).expect(200);
    expect(noRegistry.body).toMatchObject({ status: 'unknown', reason: 'no-registry' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(`https://rdap.org/domain/${euDomain}`);

    // Unknown rows are kept for the record, already expired.
    const rows = await prisma.domainCheck.findMany({
      where: { domain: { in: [domain, euDomain] } },
    });
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.expiresAt.getTime()).toBe(row.checkedAt.getTime());
  });

  it('fresh=true skips the cache and caches the new result', async () => {
    const domain = newDomain();
    fetchMock.mockResolvedValueOnce(AVAILABLE()).mockResolvedValueOnce(TAKEN());
    await check({ domain }).expect(200);
    const fresh = await check({ domain, fresh: 'true' }).expect(200);
    expect(fresh.body).toMatchObject({ status: 'taken', fromCache: false });
    const cached = await check({ domain }).expect(200);
    expect(cached.body).toMatchObject({ status: 'taken', fromCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('simulates the RDAP answer in dev without calling RDAP or caching (domain-sim)', async () => {
    const domain = newDomain();
    const expected = {
      available: { status: 'available', httpStatus: 404 },
      taken: { status: 'taken', httpStatus: 200 },
      error: { status: 'unknown', httpStatus: 503, reason: 'unexpected-status' },
    };
    for (const [simulate, result] of Object.entries(expected)) {
      const res = await check({ domain, simulate }).expect(200);
      expect(res.body).toMatchObject({ ...result, simulated: true, fromCache: false });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await prisma.domainCheck.count({ where: { domain } })).toBe(0);
  });

  it('allows 10 checks per minute per client, then 429 (cached answers count)', async () => {
    const domain = newDomain();
    fetchMock.mockResolvedValue(AVAILABLE());
    for (let i = 0; i < 10; i++) await check({ domain }).expect(200);
    const limited = await check({ domain }).expect(429);
    expect(limited.body.message).toBe(RATE_LIMIT_MESSAGES.domain);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('saving the chosen domain on the site (PATCH /api/sites/:id)', () => {
    const newSite = async () => {
      const res = await request(app.getHttpServer())
        .post('/api/sites')
        .set('Cookie', cookie)
        .send({ pack: 'showcase', name: 'Boulangerie Martin' })
        .expect(201);
      return res.body.id as string;
    };
    const patch = (siteId: string, body: object) =>
      request(app.getHttpServer()).patch(`/api/sites/${siteId}`).set('Cookie', cookie).send(body);

    it('saves the domain with the status of its newest check, not a client claim', async () => {
      const siteId = await newSite();
      const domain = newDomain();
      fetchMock.mockResolvedValue(TAKEN());
      const checked = await check({ domain }).expect(200);

      // An unknown field such as `domainStatus` is stripped by the ValidationPipe (whitelist).
      const res = await patch(siteId, {
        domain: domain.toUpperCase(),
        afnicAcknowledged: true,
        domainStatus: 'available',
      }).expect(200);
      expect(res.body).toMatchObject({
        domain,
        domainStatus: 'taken',
        domainCheckedAt: checked.body.checkedAt,
        afnicAcknowledged: true,
      });
      const row = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
      expect(row).toMatchObject({
        domainLabel: domain.slice(0, -'.fr'.length),
        domainTld: '.fr',
        fullDomain: domain,
        domainStatus: 'taken',
      });
    });

    it('keeps an unknown result as unknown, and null when the domain was never checked live', async () => {
      const siteId = await newSite();
      const unknownDomain = newDomain();
      fetchMock.mockResolvedValue(answer(503));
      await check({ domain: unknownDomain }).expect(200);
      const unknown = await patch(siteId, { domain: unknownDomain }).expect(200);
      expect(unknown.body.domainStatus).toBe('unknown');

      const simulated = newDomain();
      await check({ domain: simulated, simulate: 'available' }).expect(200);
      const res = await patch(siteId, { domain: simulated }).expect(200);
      expect(res.body).toMatchObject({
        domain: simulated,
        domainStatus: null,
        domainCheckedAt: null,
      });
    });

    it('clears the domain, drops the AFNIC acknowledgement outside .fr, refuses a bad domain', async () => {
      const siteId = await newSite();
      const frDomain = newDomain();
      await patch(siteId, { domain: frDomain, afnicAcknowledged: true }).expect(200);

      const com = await patch(siteId, {
        domain: newDomain('.com'),
        afnicAcknowledged: true,
      }).expect(200);
      expect(com.body.afnicAcknowledged).toBe(false);

      const bad = await patch(siteId, { domain: 'www.exemple.fr' }).expect(400);
      expect(bad.body.message).toEqual([DOMAIN_MESSAGES.invalidDomain]);
      const forbidden = await patch(siteId, { domain: 'co.fr' }).expect(400);
      expect(forbidden.body.message).toEqual([AFNIC_FORBIDDEN_MESSAGE]);
      const badAck = await patch(siteId, { afnicAcknowledged: 'oui' }).expect(400);
      expect(badAck.body.message).toContain(MESSAGES.invalidAfnic);

      const cleared = await patch(siteId, { domain: '' }).expect(200);
      expect(cleared.body).toMatchObject({
        domain: null,
        domainStatus: null,
        domainCheckedAt: null,
        afnicAcknowledged: false,
      });
    });
  });
});

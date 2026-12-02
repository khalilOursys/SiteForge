import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import {
  AFNIC_FORBIDDEN_MESSAGE,
  domainPolicyError,
  isValidDomainLabel,
  parseDomain,
  sanitizeDomainLabel,
} from '@siteforge/shared';
import {
  RDAP_FALLBACK_URL,
  RDAP_PAUSE_DEFAULT_MS,
  RDAP_PAUSE_MAX_MS,
  RDAP_USER_AGENT,
  RdapService,
  rdapPauseMs,
  rdapUrlFor,
  type RdapFetch,
} from './rdap.service';

/** A Response as fetch returns it (`redirected` is a read-only getter: true after a redirect). */
function answer(
  status: number,
  body: string | null,
  redirected = false,
  headers?: Record<string, string>,
): Response {
  const response = new Response(body, { status, headers });
  Object.defineProperty(response, 'redirected', { value: redirected });
  return response;
}

/** A promise with its resolve function, to hold a fake RDAP answer until the test releases it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const DOMAIN_OBJECT = JSON.stringify({ objectClassName: 'domain', ldhName: 'google.com' });

describe('RdapService.lookup', () => {
  let fetchMock: jest.Mock<RdapFetch>;
  let service: RdapService;
  let warn: jest.SpiedFunction<Logger['warn']>;

  beforeEach(() => {
    fetchMock = jest.fn<RdapFetch>();
    service = new RdapService(fetchMock);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => warn.mockRestore());

  it('queries the registry of the extension directly, with its own User-Agent', async () => {
    fetchMock.mockResolvedValue(answer(200, DOMAIN_OBJECT));
    await service.lookup('google.com');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://rdap.verisign.com/com/v1/domain/google.com');
    expect(init.redirect).toBe('follow');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    // rdap.org's Cloudflare answers 403 to Node's default `User-Agent: node`.
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(RDAP_USER_AGENT);
  });

  it('200 with an RDAP domain object → taken', async () => {
    fetchMock.mockResolvedValue(answer(200, DOMAIN_OBJECT));
    await expect(service.lookup('google.com')).resolves.toEqual({
      status: 'taken',
      httpStatus: 200,
      reason: null,
    });
  });

  it('404 from the registry → available', async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}'));
    await expect(service.lookup('zzqx-libre.fr')).resolves.toEqual({
      status: 'available',
      httpStatus: 404,
      reason: null,
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://rdap.nic.fr/domain/zzqx-libre.fr');
  });

  it('an extension without a known registry (.eu) goes through rdap.org', async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}'));
    await service.lookup('europa.eu');
    expect(fetchMock.mock.calls[0][0]).toBe(`${RDAP_FALLBACK_URL}domain/europa.eu`);
  });

  it('404 from rdap.org itself (no registry for the extension, e.g. .eu) → unknown', async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}', false));
    await expect(service.lookup('europa.eu')).resolves.toEqual({
      status: 'unknown',
      httpStatus: 404,
      reason: 'no-registry',
    });
  });

  it("404 from a registry reached through rdap.org's redirect → available", async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}', true));
    await expect(service.lookup('zzqx-libre.eu')).resolves.toMatchObject({ status: 'available' });
  });

  it.each([500, 503, 429, 400, 302])('HTTP %i → unknown, never available', async (status) => {
    fetchMock.mockResolvedValue(answer(status, 'oops'));
    await expect(service.lookup('exemple.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: status,
      reason: 'unexpected-status',
    });
  });

  it.each([
    ['not JSON', '<html>maintenance</html>'],
    ['JSON but not a domain', JSON.stringify({ objectClassName: 'entity' })],
    ['a JSON array', '[]'],
    ['an empty body', ''],
  ])('200 with %s → unknown', async (_label, body) => {
    fetchMock.mockResolvedValue(answer(200, body));
    await expect(service.lookup('exemple.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: 200,
      reason: 'invalid-response',
    });
  });

  it('timeout → unknown (the request is aborted)', async () => {
    service.timeoutMs = 20;
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          signal = init.signal ?? undefined;
          signal?.addEventListener('abort', () =>
            reject(new DOMException('This operation was aborted', 'AbortError')),
          );
        }),
    );
    await expect(service.lookup('lent.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: null,
      reason: 'timeout',
    });
    expect(signal?.aborted).toBe(true);
  });

  it('network error → unknown', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(service.lookup('exemple.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: null,
      reason: 'network',
    });
  });

  it('logs the cause of an unknown result, never the response body', async () => {
    fetchMock.mockResolvedValue(answer(503, 'SECRET-BODY-CONTENT'));
    await service.lookup('exemple.fr');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('HTTP 503'));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET-BODY-CONTENT');
  });
});

describe('RdapService: one request at a time per registry', () => {
  let fetchMock: jest.Mock<RdapFetch>;
  let service: RdapService;
  let warn: jest.SpiedFunction<Logger['warn']>;

  beforeEach(() => {
    fetchMock = jest.fn<RdapFetch>();
    service = new RdapService(fetchMock);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => warn.mockRestore());

  it('a second query to the same registry waits for the first answer', async () => {
    const first = deferred<Response>();
    fetchMock.mockReturnValueOnce(first.promise).mockResolvedValueOnce(answer(200, DOMAIN_OBJECT));
    const a = service.lookup('premier.fr');
    const b = service.lookup('second.fr');
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    first.resolve(answer(404, null));
    await expect(a).resolves.toMatchObject({ status: 'available' });
    await expect(b).resolves.toMatchObject({ status: 'taken' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('different registries are queried at the same time', async () => {
    const fr = deferred<Response>();
    fetchMock.mockImplementation((url) =>
      url.startsWith('https://rdap.nic.fr/') ? fr.promise : Promise.resolve(answer(404, null)),
    );
    const a = service.lookup('lent.fr');
    await expect(service.lookup('rapide.com')).resolves.toMatchObject({ status: 'available' });
    fr.resolve(answer(404, null));
    await expect(a).resolves.toMatchObject({ status: 'available' });
  });

  it('waiting in the queue counts in the time limit (unknown, never called)', async () => {
    // `timeoutMs` is read when a lookup starts: the queued one gets the shorter limit, so its timer
    // fires while the first query still holds the registry.
    service.timeoutMs = 200;
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('This operation was aborted', 'AbortError')),
          );
        }),
    );
    const a = service.lookup('bloque.fr');
    service.timeoutMs = 20;
    const b = service.lookup('attend.fr');
    await expect(b).resolves.toMatchObject({ status: 'unknown', reason: 'timeout' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(a).resolves.toMatchObject({ status: 'unknown', reason: 'timeout' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('after a 429, the registry is left alone for its Retry-After (unknown, HTTP 429)', async () => {
    let now = 1_000_000;
    service.now = () => now;
    fetchMock.mockResolvedValueOnce(answer(429, 'busy', false, { 'Retry-After': '30' }));
    await expect(service.lookup('un.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: 429,
      reason: 'unexpected-status',
    });

    now += 29_000;
    await expect(service.lookup('deux.fr')).resolves.toEqual({
      status: 'unknown',
      httpStatus: 429,
      reason: 'unexpected-status',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Another registry isn't paused.
    fetchMock.mockResolvedValueOnce(answer(404, null));
    await expect(service.lookup('trois.com')).resolves.toMatchObject({ status: 'available' });

    now += 1_000;
    fetchMock.mockResolvedValueOnce(answer(404, null));
    await expect(service.lookup('quatre.fr')).resolves.toMatchObject({ status: 'available' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('caps the pause: AFNIC sends Retry-After: 3600', async () => {
    let now = 0;
    service.now = () => now;
    fetchMock.mockResolvedValueOnce(answer(429, null, false, { 'Retry-After': '3600' }));
    await service.lookup('un.fr');
    now += RDAP_PAUSE_MAX_MS;
    fetchMock.mockResolvedValueOnce(answer(404, null));
    await expect(service.lookup('deux.fr')).resolves.toMatchObject({ status: 'available' });
  });

  it.each([
    ['10', 10_000],
    ['3600', RDAP_PAUSE_MAX_MS],
    ['0', RDAP_PAUSE_DEFAULT_MS],
    [null, RDAP_PAUSE_DEFAULT_MS],
    ['bientôt', RDAP_PAUSE_DEFAULT_MS],
    [new Date(20_000).toUTCString(), 20_000],
  ])('rdapPauseMs(%p) → %i ms', (retryAfter, expected) => {
    expect(rdapPauseMs(retryAfter, 0)).toBe(expected);
  });
});

describe('domain helpers (shared)', () => {
  it('rdapUrlFor picks the registry of each offered extension', () => {
    expect(rdapUrlFor('exemple.fr')).toEqual({
      url: 'https://rdap.nic.fr/domain/exemple.fr',
      direct: true,
    });
    expect(rdapUrlFor('exemple.org').url).toBe(
      'https://rdap.publicinterestregistry.org/rdap/domain/exemple.org',
    );
    expect(rdapUrlFor('exemple.eu')).toEqual({
      url: 'https://rdap.org/domain/exemple.eu',
      direct: false,
    });
  });

  it('isValidDomainLabel refuses « -- » in 3rd and 4th position, except xn--', () => {
    expect(isValidDomainLabel('ab--cd')).toBe(false);
    expect(isValidDomainLabel('xn--caf-dma')).toBe(true);
    expect(isValidDomainLabel('abc--d')).toBe(true);
    expect(isValidDomainLabel('a')).toBe(true);
  });

  it('domainPolicyError refuses the .fr names the AFNIC charter forbids', () => {
    for (const label of ['co', 'bl', 'www', 'nic', 'officeenregistrement', 'mairie-gouv']) {
      expect(domainPolicyError(label, '.fr')).toBe(AFNIC_FORBIDDEN_MESSAGE);
    }
    expect(domainPolicyError('co', '.com')).toBeNull();
    expect(domainPolicyError('boulangerie-martin', '.fr')).toBeNull();
    expect(domainPolicyError('gouvernail', '.fr')).toBeNull();
  });

  it('sanitizeDomainLabel turns a business name into a label', () => {
    expect(sanitizeDomainLabel('Boulangerie Martin')).toBe('boulangeriemartin');
    expect(sanitizeDomainLabel('  -Café-Crème- ')).toBe('cafe-creme');
    expect(sanitizeDomainLabel('a'.repeat(80))).toHaveLength(63);
  });

  it('parseDomain accepts one label under an offered extension', () => {
    expect(parseDomain(' Boulangerie-Martin.FR ')).toEqual({
      domain: 'boulangerie-martin.fr',
      label: 'boulangerie-martin',
      tld: '.fr',
    });
    expect(parseDomain('exemple.shop')?.tld).toBe('.shop');
  });

  it.each([
    'exemple',
    '.fr',
    'exemple.de',
    'exemple.co.uk',
    'www.exemple.fr',
    '-exemple.fr',
    'exemple-.fr',
    'café.fr',
    'mon site.fr',
    'ab--cd.fr',
    `${'a'.repeat(64)}.fr`,
    '',
  ])('parseDomain rejects %p', (raw) => {
    expect(parseDomain(raw)).toBeNull();
  });
});

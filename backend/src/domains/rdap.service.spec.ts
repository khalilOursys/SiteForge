import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { parseDomain, sanitizeDomainLabel } from '@siteforge/shared';
import { RDAP_BASE_URL, RDAP_USER_AGENT, RdapService, type RdapFetch } from './rdap.service';

/** A Response as fetch returns it after following redirects (`redirected` is a read-only getter). */
function answer(status: number, body: string | null, redirected = true): Response {
  const response = new Response(body, { status });
  Object.defineProperty(response, 'redirected', { value: redirected });
  return response;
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

  it('queries rdap.org for the domain with its own User-Agent and follows the redirect', async () => {
    fetchMock.mockResolvedValue(answer(200, DOMAIN_OBJECT));
    await service.lookup('google.com');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${RDAP_BASE_URL}google.com`);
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

  it("404 from the registry (after rdap.org's redirect) → available", async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}', true));
    await expect(service.lookup('zzqx-libre.fr')).resolves.toEqual({
      status: 'available',
      httpStatus: 404,
      reason: null,
    });
  });

  it('404 from rdap.org itself (no registry for the extension, e.g. .eu) → unknown', async () => {
    fetchMock.mockResolvedValue(answer(404, '{"errorCode":404}', false));
    await expect(service.lookup('europa.eu')).resolves.toEqual({
      status: 'unknown',
      httpStatus: 404,
      reason: 'no-registry',
    });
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

describe('domain helpers (shared)', () => {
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
    `${'a'.repeat(64)}.fr`,
    '',
  ])('parseDomain rejects %p', (raw) => {
    expect(parseDomain(raw)).toBeNull();
  });
});

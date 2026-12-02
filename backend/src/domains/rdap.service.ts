import { Inject, Injectable, Logger } from '@nestjs/common';
import type { DomainCheckStatus, DomainUnknownReason } from '@siteforge/shared';

/** Public RDAP bootstrap service: it redirects to the registry of the extension (AFNIC for .fr). */
export const RDAP_BASE_URL = 'https://rdap.org/domain/';
export const RDAP_TIMEOUT_MS = 5_000;
/**
 * rdap.org sits behind Cloudflare, which answers 403 to Node's default `User-Agent: node`, so the
 * service names itself (a generic client name, nothing about the user).
 */
export const RDAP_USER_AGENT = 'SiteForge/1.0 (domain availability check)';

/** The `fetch` the service calls; a provider so the tests can replace it. */
export const RDAP_FETCH = Symbol('RDAP_FETCH');
export type RdapFetch = (url: string, init: RequestInit) => Promise<Response>;

/** What one live RDAP query says about a domain. */
export interface RdapLookup {
  status: DomainCheckStatus;
  /** HTTP status of the final answer; null on a timeout or a network error. */
  httpStatus: number | null;
  reason: DomainUnknownReason | null;
}

/**
 * Live RDAP query (T017). The rule is « never `available` by mistake »:
 * - 200 with an RDAP domain object → `taken`;
 * - 404 from the registry (rdap.org redirected to it) → `available`;
 * - anything else → `unknown`: another status (429, 5xx...), a 404 from rdap.org itself (it knows
 *   no registry for the extension, as for .eu), a 200 that isn't an RDAP domain, a timeout
 *   (5 s, body included) or a network error.
 * Logs give the domain and the cause, never the response body.
 */
@Injectable()
export class RdapService {
  private readonly logger = new Logger(RdapService.name);
  /** Time limit for the whole query, redirects and body included. Lowered by the tests. */
  timeoutMs = RDAP_TIMEOUT_MS;

  constructor(@Inject(RDAP_FETCH) private readonly fetchFn: RdapFetch) {}

  async lookup(domain: string): Promise<RdapLookup> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchFn(RDAP_BASE_URL + encodeURIComponent(domain), {
        method: 'GET',
        headers: {
          Accept: 'application/rdap+json, application/json',
          'User-Agent': RDAP_USER_AGENT,
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      const httpStatus = response.status;

      if (httpStatus === 404) {
        // rdap.org answers 404 itself when no registry is known for the extension: that says
        // nothing about the domain. Only a registry's 404 (after the redirect) means « not found ».
        await response.body?.cancel().catch(() => undefined);
        if (response.redirected) return { status: 'available', httpStatus, reason: null };
        return this.unknown(domain, httpStatus, 'no-registry', 'rdap.org has no registry for it');
      }

      if (httpStatus === 200) {
        const body = await response.text();
        if (isRdapDomain(body)) return { status: 'taken', httpStatus, reason: null };
        return this.unknown(domain, httpStatus, 'invalid-response', 'not an RDAP domain object');
      }

      await response.body?.cancel().catch(() => undefined);
      return this.unknown(domain, httpStatus, 'unexpected-status', `HTTP ${httpStatus}`);
    } catch (error) {
      if (controller.signal.aborted) {
        return this.unknown(domain, null, 'timeout', `no answer within ${this.timeoutMs} ms`);
      }
      const cause = error instanceof Error ? error.name : typeof error;
      return this.unknown(domain, null, 'network', `network error (${cause})`);
    } finally {
      clearTimeout(timer);
    }
  }

  private unknown(
    domain: string,
    httpStatus: number | null,
    reason: DomainUnknownReason,
    cause: string,
  ): RdapLookup {
    this.logger.warn(`RDAP ${domain}: unknown, ${cause}`);
    return { status: 'unknown', httpStatus, reason };
  }
}

/** True for a JSON object whose `objectClassName` is `domain` (RFC 9083 § 5.3). */
function isRdapDomain(body: string): boolean {
  try {
    const data: unknown = JSON.parse(body);
    return (
      typeof data === 'object' &&
      data !== null &&
      String((data as { objectClassName?: unknown }).objectClassName).toLowerCase() === 'domain'
    );
  } catch {
    return false;
  }
}

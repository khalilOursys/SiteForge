import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  isDomainTld,
  type DomainCheckStatus,
  type DomainTld,
  type DomainUnknownReason,
} from '@siteforge/shared';

/**
 * RDAP server of each offered extension, copied from the IANA bootstrap file
 * https://data.iana.org/rdap/dns.json (publication of 2026-11-20; study in docs/spec/rdap-afnic.md).
 * The service asks the registry directly (decision `rdap-fixes`): rdap.org allows only 10 requests
 * per 10 s per IP, and every SiteForge user checks from the server's one IP. `null` means no RDAP
 * server is known (.eu today): rdap.org is asked instead, so a registry that later publishes one is
 * picked up without a code change. Check the IANA file again when an extension is added.
 */
export const RDAP_REGISTRIES: Record<DomainTld, string | null> = {
  '.fr': 'https://rdap.nic.fr/',
  '.com': 'https://rdap.verisign.com/com/v1/',
  '.net': 'https://rdap.verisign.com/net/v1/',
  '.org': 'https://rdap.publicinterestregistry.org/rdap/',
  '.shop': 'https://rdap.gmoregistry.net/rdap/',
  '.eu': null,
};
/** Public RDAP redirector, for an extension without a known registry. */
export const RDAP_FALLBACK_URL = 'https://rdap.org/';
export const RDAP_TIMEOUT_MS = 5_000;
/** Pause after a 429 without a usable `Retry-After` (missing, zero or unreadable). */
export const RDAP_PAUSE_DEFAULT_MS = 10_000;
/** Longest pause after a 429: AFNIC sends `Retry-After: 3600` but lifts its penalty in minutes. */
export const RDAP_PAUSE_MAX_MS = 60_000;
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
  /**
   * HTTP status of the final answer; null on a timeout or a network error. 429 also when the query
   * was skipped because the registry answered 429 a moment ago.
   */
  httpStatus: number | null;
  reason: DomainUnknownReason | null;
}

/** The RDAP URL for a parsed, lowercased domain, and whether it is the registry itself. */
export function rdapUrlFor(domain: string): { url: string; direct: boolean } {
  const tld = domain.slice(domain.indexOf('.'));
  const registry = isDomainTld(tld) ? RDAP_REGISTRIES[tld] : null;
  const base = registry ?? RDAP_FALLBACK_URL;
  return { url: `${base}domain/${encodeURIComponent(domain)}`, direct: registry !== null };
}

/**
 * Live RDAP query (T017), against the registry of the extension (`RDAP_REGISTRIES`). The rule is
 * « never `available` by mistake »:
 * - 200 with an RDAP domain object → `taken`;
 * - 404 from the registry → `available`. Through rdap.org, only a 404 reached after its redirect
 *   counts: its own 404 means it knows no registry for the extension (.eu) → `unknown`;
 * - anything else → `unknown`: another status (429, 5xx...), a 200 that isn't an RDAP domain, a
 *   timeout (5 s, waiting in the queue and reading the body included) or a network error.
 *
 * Registries limit clients per IP (docs/spec/rdap-afnic.md): AFNIC answers 429 to parallel
 * connections and then slows every query to about 5 s for minutes. So the service sends at most
 * one request at a time to each server (`SerialGate`), and after a 429 it stops calling that server
 * for its `Retry-After` (capped at `RDAP_PAUSE_MAX_MS`), answering `unknown` (HTTP 429) meanwhile.
 * Both are per process, like the rate limits.
 * Logs give the domain and the cause, never the response body.
 */
@Injectable()
export class RdapService {
  private readonly logger = new Logger(RdapService.name);
  private readonly gates = new Map<string, SerialGate>();
  /** Server host → time (ms) until which it isn't called, after a 429. */
  private readonly pausedUntil = new Map<string, number>();
  /** Time limit for the whole query, queue, redirects and body included. Lowered by the tests. */
  timeoutMs = RDAP_TIMEOUT_MS;
  /** Clock for the 429 pauses; replaced by the tests. */
  now: () => number = () => Date.now();

  constructor(@Inject(RDAP_FETCH) private readonly fetchFn: RdapFetch) {}

  async lookup(domain: string): Promise<RdapLookup> {
    const { url, direct } = rdapUrlFor(domain);
    const host = new URL(url).host;

    const pausedUntil = this.pausedUntil.get(host) ?? 0;
    if (pausedUntil > this.now()) {
      const left = Math.ceil((pausedUntil - this.now()) / 1000);
      return this.unknown(
        domain,
        429,
        'unexpected-status',
        `${host} paused after a 429 (${left} s left)`,
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.gate(host).run(controller.signal, () =>
        this.query(domain, url, host, direct, controller.signal),
      );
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

  private async query(
    domain: string,
    url: string,
    host: string,
    direct: boolean,
    signal: AbortSignal,
  ): Promise<RdapLookup> {
    const response = await this.fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/rdap+json, application/json',
        'User-Agent': RDAP_USER_AGENT,
      },
      redirect: 'follow',
      signal,
    });
    const httpStatus = response.status;

    if (httpStatus === 404) {
      await response.body?.cancel().catch(() => undefined);
      if (direct || response.redirected) return { status: 'available', httpStatus, reason: null };
      return this.unknown(domain, httpStatus, 'no-registry', 'rdap.org has no registry for it');
    }

    if (httpStatus === 200) {
      const body = await response.text();
      if (isRdapDomain(body)) return { status: 'taken', httpStatus, reason: null };
      return this.unknown(domain, httpStatus, 'invalid-response', 'not an RDAP domain object');
    }

    await response.body?.cancel().catch(() => undefined);
    if (httpStatus === 429) {
      const pauseMs = rdapPauseMs(response.headers.get('retry-after'), this.now());
      this.pausedUntil.set(host, this.now() + pauseMs);
      return this.unknown(
        domain,
        httpStatus,
        'unexpected-status',
        `HTTP 429, ${host} paused ${pauseMs / 1000} s`,
      );
    }
    return this.unknown(domain, httpStatus, 'unexpected-status', `HTTP ${httpStatus}`);
  }

  private gate(host: string): SerialGate {
    let gate = this.gates.get(host);
    if (!gate) {
      gate = new SerialGate();
      this.gates.set(host, gate);
    }
    return gate;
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

/**
 * How long to leave a server alone after its 429: `Retry-After` in seconds or as an HTTP date,
 * capped at `RDAP_PAUSE_MAX_MS`; `RDAP_PAUSE_DEFAULT_MS` when it is missing, zero or unreadable.
 */
export function rdapPauseMs(retryAfter: string | null, now: number): number {
  const value = retryAfter?.trim() ?? '';
  let ms = Number.NaN;
  if (/^\d+$/.test(value)) ms = Number(value) * 1000;
  else if (value) ms = Date.parse(value) - now;
  if (!Number.isFinite(ms) || ms <= 0) return RDAP_PAUSE_DEFAULT_MS;
  return Math.min(ms, RDAP_PAUSE_MAX_MS);
}

/**
 * Runs one task at a time, in arrival order. A waiter whose signal aborts leaves the queue at once
 * (its promise rejects with the abort reason), and the next one still waits for the running task.
 */
export class SerialGate {
  private tail: Promise<void> = Promise.resolve();

  async run<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    const done = new Promise<void>((resolve) => (release = resolve));
    this.tail = previous.then(() => done);
    try {
      await untilSettled(previous, signal);
      return await task();
    } finally {
      release();
    }
  }
}

/** Resolves when `previous` settles (it never rejects), or rejects when `signal` aborts first. */
function untilSettled(previous: Promise<void>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }
    const onAbort = () => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
    void previous.then(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    });
  });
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

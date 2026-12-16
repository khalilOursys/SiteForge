import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isValidSubdomain, subdomainFromHost } from '@siteforge/shared';

/** Dev default: published sites at `http://<sub>.localhost:3000` (Vite), resolved by browsers. */
export const DEFAULT_SITES_BASE_URL = 'http://localhost:3000';

/**
 * `SITES_BASE_URL` as a URL: http(s), a host, nothing else (no path, query, credentials).
 * Throws at boot with a readable message otherwise.
 */
export function parseSitesBaseUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`SITES_BASE_URL is not a URL: ${JSON.stringify(raw)}`);
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(
      `SITES_BASE_URL must be http(s)://<base domain>[:port] with no path: ${JSON.stringify(raw)}`,
    );
  }
  return url;
}

/**
 * `SINGLE_SITE_SUBDOMAIN` (step 31, a Pack 2 export, decision `pack2-export-backend`): the one
 * site's subdomain, or null on the platform. Throws at boot when it isn't a valid subdomain.
 */
export function parseSingleSiteSubdomain(raw: string | undefined): string | null {
  const value = raw?.trim() ?? '';
  if (!value) return null;
  if (!isValidSubdomain(value)) {
    throw new Error(`SINGLE_SITE_SUBDOMAIN is not a site's subdomain: ${JSON.stringify(raw)}`);
  }
  return value;
}

/**
 * Where published sites live (step 13, decision `sites-base-domain`): `<sub>.<base>`, from
 * `SITES_BASE_URL` (`http://localhost:3000` in dev; the production base domain is chosen in
 * step 15). The base domain is the URL's hostname; the scheme and port only shape public URLs.
 *
 * Single-site mode (step 31, the exported Pack 2 shop): with `SINGLE_SITE_SUBDOMAIN` set, every
 * host is that one site (the shop runs on its own domain) and `SITES_BASE_URL` is its address.
 */
@Injectable()
export class SitesUrlService {
  readonly baseUrl: URL;
  /** The exported shop's subdomain (single-site mode), or null on the platform. */
  readonly singleSiteSubdomain: string | null;

  constructor(config: ConfigService) {
    this.baseUrl = parseSitesBaseUrl(
      config.get<string>('SITES_BASE_URL')?.trim() || DEFAULT_SITES_BASE_URL,
    );
    this.singleSiteSubdomain = parseSingleSiteSubdomain(
      config.get<string>('SINGLE_SITE_SUBDOMAIN'),
    );
  }

  /** `localhost`, `sites.mondomaine.fr`… */
  get baseDomain(): string {
    return this.baseUrl.hostname;
  }

  /**
   * `http://boulangerie.localhost:3000`, or null without a subdomain. In single-site mode, the
   * shop's own address (`SITES_BASE_URL`, `https://www.maboutique.fr`).
   */
  publicUrl(subdomain: string | null): string | null {
    if (!subdomain) return null;
    if (this.singleSiteSubdomain) return this.baseUrl.origin;
    return `${this.baseUrl.protocol}//${subdomain}.${this.baseUrl.host}`;
  }

  /** The subdomain a request's host names under the base domain, or null; any host in single-site mode. */
  subdomainOf(host: string | undefined): string | null {
    if (this.singleSiteSubdomain) return this.singleSiteSubdomain;
    return subdomainFromHost(host, this.baseDomain);
  }
}

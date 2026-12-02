import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { subdomainFromHost } from '@siteforge/shared';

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
 * Where published sites live (step 13, decision `sites-base-domain`): `<sub>.<base>`, from
 * `SITES_BASE_URL` (`http://localhost:3000` in dev; the production base domain is chosen in
 * step 15). The base domain is the URL's hostname; the scheme and port only shape public URLs.
 */
@Injectable()
export class SitesUrlService {
  readonly baseUrl: URL;

  constructor(config: ConfigService) {
    this.baseUrl = parseSitesBaseUrl(
      config.get<string>('SITES_BASE_URL')?.trim() || DEFAULT_SITES_BASE_URL,
    );
  }

  /** `localhost`, `sites.mondomaine.fr`… */
  get baseDomain(): string {
    return this.baseUrl.hostname;
  }

  /** `http://boulangerie.localhost:3000`, or null without a subdomain. */
  publicUrl(subdomain: string | null): string | null {
    return subdomain ? `${this.baseUrl.protocol}//${subdomain}.${this.baseUrl.host}` : null;
  }

  /** The subdomain a request's host names under the base domain, or null. */
  subdomainOf(host: string | undefined): string | null {
    return subdomainFromHost(host, this.baseDomain);
  }
}

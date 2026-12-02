// Domain names offered by the builder (wizard step 3) and the result of a domain check
// (`GET /api/domains/check`, step 09). Single source of truth for the frontend and the backend.

/** Extensions the builder offers, with their leading dot. */
export const DOMAIN_TLDS = ['.fr', '.com', '.eu', '.net', '.org', '.shop'] as const;
export type DomainTld = (typeof DOMAIN_TLDS)[number];

/** Result of a check, in English (decision `enum-values`); the UI shows libre, pris, inconnu. */
export const DOMAIN_STATUSES = ['available', 'taken', 'unknown'] as const;
export type DomainCheckStatus = (typeof DOMAIN_STATUSES)[number];

/** Why a check ended as `unknown` (null for `available` and `taken`). */
export const DOMAIN_UNKNOWN_REASONS = [
  /** No answer within the time limit. */
  'timeout',
  /** Network error, DNS failure, refused connection... */
  'network',
  /** An HTTP status other than 200 or 404 (429 rate limit, 5xx...). */
  'unexpected-status',
  /** A 200 whose body isn't an RDAP domain object. */
  'invalid-response',
  /** rdap.org knows no registry for this extension (its own 404, without a redirect). */
  'no-registry',
] as const;
export type DomainUnknownReason = (typeof DOMAIN_UNKNOWN_REASONS)[number];

/** Dev-only simulation of the RDAP answer (decision `domain-sim`); ignored in production. */
export const DOMAIN_SIMULATIONS = ['available', 'taken', 'error'] as const;
export type DomainSimulation = (typeof DOMAIN_SIMULATIONS)[number];

/** Lifetime of a cached `available` or `taken` result (decision `domain-cache-ttl`). */
export const DOMAIN_CACHE_TTL_MS = 10 * 60 * 1000;

/** Answer of `GET /api/domains/check`. Dates are ISO strings. */
export interface DomainCheckResult {
  /** Full domain, lowercased, e.g. `boulangerie-martin.fr`. */
  domain: string;
  status: DomainCheckStatus;
  /** HTTP status of the RDAP answer (404, 200, 503...); null on a timeout or a network error. */
  httpStatus: number | null;
  reason: DomainUnknownReason | null;
  /** True when the result comes from a check made less than the TTL ago (no RDAP call). */
  fromCache: boolean;
  /** True for a dev-only simulated answer (never cached). */
  simulated: boolean;
  checkedAt: string;
  /** Until when this result is reused; null when it isn't cached (`unknown`, simulations). */
  expiresAt: string | null;
}

/**
 * Turns free text into a domain label: lowercase, accents dropped, only a-z, 0-9 and hyphens, no
 * hyphen at either end, at most 63 characters. « Boulangerie Martin » → `boulangeriemartin`.
 */
export function sanitizeDomainLabel(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

/** A valid label: 1 to 63 of a-z, 0-9 and hyphens, not starting or ending with a hyphen. */
export function isValidDomainLabel(label: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}

export function isDomainTld(tld: string): tld is DomainTld {
  return (DOMAIN_TLDS as readonly string[]).includes(tld);
}

export interface ParsedDomain {
  /** `label + tld`, lowercased. */
  domain: string;
  label: string;
  tld: DomainTld;
}

/**
 * Parses a full domain typed or built by the builder (`Boulangerie-Martin.FR` → label
 * `boulangerie-martin`, tld `.fr`). Only one label under an offered extension is accepted: no
 * subdomain, no accent or space (the builder sanitizes the label first). Null when invalid.
 */
export function parseDomain(raw: string): ParsedDomain | null {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  const dot = value.indexOf('.');
  if (dot <= 0) return null;
  const label = value.slice(0, dot);
  const tld = value.slice(dot);
  if (!isValidDomainLabel(label) || !isDomainTld(tld)) return null;
  return { domain: label + tld, label, tld };
}

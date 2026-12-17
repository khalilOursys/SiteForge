import { SetMetadata } from '@nestjs/common';
import { ADMIN_MESSAGES, CUSTOMER_MESSAGES } from '@siteforge/shared';
import { isIPv6 } from 'node:net';
import type { AuthRequest } from '../auth/auth.types';

/**
 * Rate limits (decision `rate-limits`). Opt-in: a route is limited only when it's marked
 * `@RateLimit('auth' | 'generation' | 'contact' | 'domain' | 'catalogue' | 'order' | 'public-site'
 * | 'admin-auth' | 'admin-password' | 'admin-export' | 'customer-auth' | 'customer-reset'
 * | 'billing')`, and then by
 * every rule of that group. Counters are shared by all the routes of a group (register and login
 * draw on one budget).
 */
export type RateLimitGroup =
  | 'auth'
  | 'generation'
  | 'contact'
  | 'domain'
  | 'catalogue'
  | 'order'
  | 'public-site'
  | 'admin-auth'
  | 'admin-password'
  | 'admin-export'
  | 'customer-auth'
  | 'customer-reset'
  | 'billing';

export interface RateLimitRule {
  /** Prefix of the counter key; unique across rules. */
  name: string;
  limit: number;
  windowMs: number;
  /** What one counter tracks: an IP, an IP + email, a client... */
  tracker: (req: AuthRequest) => string;
}

export const RATE_LIMIT_GROUP_KEY = 'rateLimitGroup';

/** Applies the rules of `group` to a route or a controller. */
export const RateLimit = (group: RateLimitGroup) => SetMetadata(RATE_LIMIT_GROUP_KEY, group);

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const RATE_LIMIT_MESSAGES: Record<RateLimitGroup, string> = {
  auth: 'Trop de tentatives. Veuillez patienter une minute avant de réessayer.',
  generation: 'Vous avez atteint la limite de générations. Veuillez réessayer plus tard.',
  contact: 'Trop de messages envoyés. Veuillez réessayer dans quelques minutes.',
  domain:
    'Limite de 10 vérifications par minute atteinte. Patientez quelques secondes avant de réessayer.',
  catalogue:
    'Trop de requêtes. Veuillez patienter quelques secondes avant de recharger la boutique.',
  order: 'Trop de commandes envoyées. Veuillez réessayer dans quelques minutes.',
  'public-site':
    'Trop de requêtes. Veuillez patienter quelques secondes avant de recharger la page.',
  'admin-auth': ADMIN_MESSAGES.tooManyAttempts,
  'admin-password': ADMIN_MESSAGES.tooManyAttempts,
  'admin-export':
    'Trop d’exports demandés. Veuillez patienter quelques minutes avant de réessayer.',
  'customer-auth': CUSTOMER_MESSAGES.tooManyAttempts,
  'customer-reset':
    'Trop de demandes de lien. Veuillez patienter quelques minutes avant de réessayer.',
  billing: 'Trop de demandes de paiement. Veuillez patienter quelques minutes avant de réessayer.',
};

/**
 * The address a counter keys on. IPv4-mapped IPv6 becomes plain IPv4, and IPv6 is cut to its /64
 * prefix, because one subscriber usually holds a whole /64.
 */
export function normalizeIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/** The submitted email, normalized like the DTOs do (guards run before validation pipes). */
export function emailOf(req: AuthRequest): string {
  const email = (req.body as Record<string, unknown> | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '';
}

/** The `:id` route parameter (a site id on the public routes of generated sites). */
export function siteIdOf(req: AuthRequest): string {
  return String((req.params as Record<string, unknown> | undefined)?.id ?? '');
}

/** The logged-in admin's id (set by `AdminSessionGuard`, which runs first), else the IP. */
export function adminOrIp(req: AuthRequest): string {
  const admin = (req as AuthRequest & { admin?: { id: string } }).admin;
  return admin ? `admin:${admin.id}` : `ip:${normalizeIp(req.ip)}`;
}

/** The logged-in client's id (set by `AuthGuard`, which runs first), else the IP. */
export function clientOrIp(req: AuthRequest): string {
  return req.client ? `client:${req.client.id}` : `ip:${normalizeIp(req.ip)}`;
}

export const RATE_LIMIT_RULES: Record<RateLimitGroup, RateLimitRule[]> = {
  // « Payer » and « Gérer mon abonnement » (step 45) each create a Stripe session, and since step 50
  // so do opening the payment form and switching its period (and reading the session's status
  // after a bank's page): 60 per hour per client.
  billing: [{ name: 'billing', limit: 60, windowMs: HOUR_MS, tracker: clientOrIp }],
  auth: [
    // Brute force on one account: 5 per minute per IP + email.
    {
      name: 'auth-ip-email',
      limit: 5,
      windowMs: MINUTE_MS,
      tracker: (req) => `${normalizeIp(req.ip)}|${emailOf(req)}`,
    },
    // Credential stuffing from one address: 20 per minute per IP.
    { name: 'auth-ip', limit: 20, windowMs: MINUTE_MS, tracker: (req) => normalizeIp(req.ip) },
  ],
  generation: [
    // AI cost: 10 per hour per client (POST /api/generate-site, step 07).
    { name: 'generation', limit: 10, windowMs: HOUR_MS, tracker: clientOrIp },
  ],
  // Public contact form of a generated site (step 06; not part of decision `rate-limits`, which
  // predates it): spam from one address, and a flood on one site from many addresses.
  contact: [
    {
      name: 'contact-ip',
      limit: 5,
      windowMs: 10 * MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
    {
      name: 'contact-site',
      limit: 30,
      windowMs: HOUR_MS,
      tracker: (req) => String((req.params as Record<string, unknown> | undefined)?.id ?? ''),
    },
  ],
  // Domain checks (step 09, GET /api/domains/check): 10 per minute per client, as in the
  // prototype. Cached answers count too. It doesn't protect the RDAP registries, whose limits are
  // per server IP: `RdapService` handles those (one request at a time, pause after a 429).
  domain: [{ name: 'domain', limit: 10, windowMs: MINUTE_MS, tracker: clientOrIp }],
  // Public storefront of a Pack 2 site (step 12, chosen with the endpoints). Reading the catalogue
  // is generous (a visitor loads it once per visit); it stops scraping from one address.
  catalogue: [
    {
      name: 'catalogue-ip',
      limit: 60,
      windowMs: MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
  ],
  // Placing an order writes rows and takes stock: spam from one address, a flood on one shop.
  order: [
    {
      name: 'order-ip',
      limit: 10,
      windowMs: 10 * MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
    {
      name: 'order-site',
      limit: 100,
      windowMs: HOUR_MS,
      tracker: (req) => String((req.params as Record<string, unknown> | undefined)?.id ?? ''),
    },
  ],
  // A published site's visitors (step 13, GET /api/public/site): one call per page load, so the
  // budget is wide; it stops one address from hammering the database.
  'public-site': [
    {
      name: 'public-site-ip',
      limit: 120,
      windowMs: MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
  ],
  // Admin login (step 40, decision `admin-2fa`: password only, so a strict limit). Stricter than
  // the client login: 5 per 15 minutes per IP + email, 10 per 15 minutes per IP.
  'admin-auth': [
    {
      name: 'admin-auth-ip-email',
      limit: 5,
      windowMs: 15 * MINUTE_MS,
      tracker: (req) => `${normalizeIp(req.ip)}|${emailOf(req)}`,
    },
    {
      name: 'admin-auth-ip',
      limit: 10,
      windowMs: 15 * MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
  ],
  // « Changer mon mot de passe » checks the current password: 5 per 15 minutes per admin.
  'admin-password': [
    { name: 'admin-password', limit: 5, windowMs: 15 * MINUTE_MS, tracker: adminOrIp },
  ],
  // The site export (step 31): each one reads and zips a whole project; 20 per hour per admin.
  'admin-export': [{ name: 'admin-export', limit: 20, windowMs: HOUR_MS, tracker: adminOrIp }],
  // Shop customer accounts (step 38, T080): the `auth` limits of decision `rate-limits`, with
  // counters of their own (a shop's visitors never use up the builder's budget). Sign-up, login
  // and the routes that check a password (details, password change, account deletion).
  'customer-auth': [
    {
      name: 'customer-auth-ip-email',
      limit: 5,
      windowMs: MINUTE_MS,
      tracker: (req) => `${normalizeIp(req.ip)}|${siteIdOf(req)}|${emailOf(req)}`,
    },
    {
      name: 'customer-auth-ip',
      limit: 20,
      windowMs: MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
  ],
  // « Mot de passe oublié ? » (step 28): each request may send an e-mail, so 3 per 15 minutes per
  // IP + shop + address (no mailbox flooded) and 10 per 15 minutes per IP.
  'customer-reset': [
    {
      name: 'customer-reset-ip-email',
      limit: 3,
      windowMs: 15 * MINUTE_MS,
      tracker: (req) => `${normalizeIp(req.ip)}|${siteIdOf(req)}|${emailOf(req)}`,
    },
    {
      name: 'customer-reset-ip',
      limit: 10,
      windowMs: 15 * MINUTE_MS,
      tracker: (req) => normalizeIp(req.ip),
    },
  ],
};

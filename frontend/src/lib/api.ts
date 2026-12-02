import type {
  ContactMessageInput,
  DomainCheckResult,
  DomainCheckStatus,
  DomainSimulation,
  PlanSection,
  SitePalette,
  SitePlanV2,
} from '@siteforge/shared';
import type { PackType, StylePreset } from '../types/builder';

/**
 * Client for the SiteForge API (NestJS, under /api; Vite proxies it to :3001 in dev).
 * The session lives in an httpOnly cookie set by the API, so the browser never sees the token:
 * every call sends `credentials: 'include'`.
 */

/** The logged-in client as the API returns it (backend `src/auth/auth.types.ts`). */
export interface AuthClient {
  id: string;
  name: string;
  email: string;
  /** ISO date. */
  createdAt: string;
}

/** Same rule as the API's RegisterDto (decision `password-min-length`). */
export const PASSWORD_MIN_LENGTH = 8;

const NETWORK_ERROR_MESSAGE =
  'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.';
const GENERIC_ERROR_MESSAGE = 'Une erreur est survenue. Veuillez réessayer.';

/** A failed API call. `message` is the French message from the API, ready to show. */
export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the server couldn't be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The French message of a failed call (`ApiError`), else `fallback`. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Nest errors carry `message` as a string, or a string[] for validation errors (first one shown). */
function messageOf(body: unknown): string | null {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return null;
}

async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      // FormData sets its own multipart Content-Type (with the boundary).
      headers:
        body === undefined || body instanceof FormData
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    // A 5xx from the Vite proxy (backend down) has no JSON body.
    const fallback = res.status >= 500 ? NETWORK_ERROR_MESSAGE : GENERIC_ERROR_MESSAGE;
    throw new ApiError(res.status, messageOf(data) ?? fallback);
  }
  return data as T;
}

export function register(data: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthClient> {
  return apiRequest<AuthClient>('POST', '/auth/register', data);
}

export function login(data: { email: string; password: string }): Promise<AuthClient> {
  return apiRequest<AuthClient>('POST', '/auth/login', data);
}

export async function logout(): Promise<void> {
  await apiRequest<null>('POST', '/auth/logout');
}

/** The logged-in client, or null when there's no valid session (401). Other errors throw. */
export async function fetchCurrentClient(): Promise<AuthClient | null> {
  try {
    return await apiRequest<AuthClient>('GET', '/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/* Sites (step 05). The wizard mirrors its local site on the API; the rest stays local until step 12. */

/** Pack values on the API (decision `enum-values`); the prototype keeps its French values. */
export type ApiPack = 'showcase' | 'ecommerce';

export function toApiPack(pack: PackType): ApiPack {
  return pack === 'vitrine' ? 'showcase' : 'ecommerce';
}

/** A site as the API returns it (backend `src/sites/sites.types.ts`). */
export interface ApiSite {
  id: string;
  name: string;
  pack: ApiPack;
  status: 'draft' | 'published';
  style: StylePreset;
  palette: { primary: string; secondary: string; accent: string };
  activity: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  logoAlt: string | null;
  /** `/api/files/logos/…`, or null. */
  logoUrl: string | null;
  /** The chosen domain (`label.tld`), or null (step 09). */
  domain: string | null;
  /** The API's newest live check of `domain` when it was saved; null when never checked live. */
  domainStatus: DomainCheckStatus | null;
  domainCheckedAt: string | null;
  afnicAcknowledged: boolean;
  createdAt: string;
  updatedAt: string;
}

/** PATCH body: a field left out is unchanged; an empty optional field is cleared by the API. */
export interface ApiSitePatch {
  name?: string;
  pack?: ApiPack;
  style?: StylePreset;
  activity?: string;
  description?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  logoAlt?: string;
  /** The plan's tagline (step 08); an empty string clears it. */
  tagline?: string;
  /** The chosen domain (step 09); null clears it. The API sets its status from its own checks. */
  domain?: string | null;
  afnicAcknowledged?: boolean;
}

export function createSite(data: { name?: string; pack: ApiPack; style?: StylePreset }) {
  return apiRequest<ApiSite>('POST', '/sites', data);
}

/** 400 with French messages when the business info is incomplete; 404 if the site is gone. */
export function updateSite(id: string, patch: ApiSitePatch) {
  return apiRequest<ApiSite>('PATCH', `/sites/${encodeURIComponent(id)}`, patch);
}

/**
 * Uploads the logo (multipart `file` + `alt`). The API checks the real type, sanitizes SVG and
 * refuses with a French message: 413 over 2 MB, 415 wrong type, 400 broken file.
 */
export function uploadLogo(siteId: string, file: File, alt: string) {
  const form = new FormData();
  form.append('alt', alt);
  form.append('file', file);
  return apiRequest<ApiSite>('POST', `/sites/${encodeURIComponent(siteId)}/logo`, form);
}

export function deleteLogo(siteId: string) {
  return apiRequest<ApiSite>('DELETE', `/sites/${encodeURIComponent(siteId)}/logo`);
}

/* Plan editing (step 08): the Step 6 editor autosaves through these. */

/** The saved plan, or null when the site was never generated on the API. */
export async function fetchSitePlan(siteId: string): Promise<SitePlanV2 | null> {
  const res = await apiRequest<{ plan: SitePlanV2 | null }>(
    'GET',
    `/sites/${encodeURIComponent(siteId)}/plan`,
  );
  return res.plan;
}

/** 400 « Couleur invalide… » unless all three colors are `#rrggbb`. */
export function updateSitePalette(siteId: string, palette: SitePalette) {
  return apiRequest<ApiSite>('PATCH', `/sites/${encodeURIComponent(siteId)}/palette`, palette);
}

/** 400 when the content doesn't match the section type's schema; 404 unknown section. */
export function updateSectionContent(siteId: string, section: PlanSection) {
  return apiRequest<PlanSection>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/sections/${encodeURIComponent(section.id)}`,
    { content: section.content },
  );
}

/**
 * A visitor's message from a generated site's contact form (public route, no session needed;
 * decision `contact-form-action`). Rejects with an `ApiError` carrying the API's French message:
 * 400 invalid fields, 404 unknown site, 429 too many messages.
 */
export function sendContactMessage(siteId: string, message: ContactMessageInput) {
  return apiRequest<{ status: 'received' }>(
    'POST',
    `/public/sites/${encodeURIComponent(siteId)}/contact`,
    message,
  );
}

/** Dev-only simulation of invalid AI output (decision `generation-sim`); production ignores it. */
export type GenerationSimulation = 'invalid-once' | 'invalid-always';

/** Answer of `POST /api/generate-site` (backend `GenerationResult`). */
export interface GenerationResult {
  /** The validated plan, as the API saved it. */
  plan: SitePlanV2;
  /** 1, or 2 when the first output was invalid and the automatic retry succeeded. */
  attempts: number;
  /** The site's successful generations, this one included. */
  generationCount: number;
}

/**
 * Generates the site plan on the server (the AI key never reaches the browser). The API
 * validates the output, retries once, and saves the plan. Rejects with an `ApiError`: 400
 * incomplete business info, 404 unknown site, 429 generation limit, 502 both attempts failed.
 */
export function generateSite(siteId: string, simulate?: GenerationSimulation) {
  return apiRequest<GenerationResult>('POST', '/generate-site', {
    siteId,
    ...(simulate ? { simulate } : {}),
  });
}

/* Domain check (step 09). The server queries RDAP, caches the result 10 minutes and limits
   checks to 10 per minute per client. */

/**
 * `GET /api/domains/check`. `fresh` skips the server cache; `simulate` is dev only (decision
 * `domain-sim`). Rejects with an `ApiError`: 400 invalid domain, 429 over the limit.
 */
export function checkDomain(
  domain: string,
  options: { fresh?: boolean; simulate?: DomainSimulation } = {},
) {
  const query = new URLSearchParams({ domain });
  if (options.fresh) query.set('fresh', 'true');
  if (options.simulate) query.set('simulate', options.simulate);
  return apiRequest<DomainCheckResult>('GET', `/domains/check?${query.toString()}`);
}

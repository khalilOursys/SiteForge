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

/** Nest errors carry `message` as a string, or a string[] for validation errors (first one shown). */
function messageOf(body: unknown): string | null {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return null;
}

async function apiRequest<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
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

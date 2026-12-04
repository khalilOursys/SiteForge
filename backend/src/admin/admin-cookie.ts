import { ADMIN_SESSION_HOURS } from '@siteforge/shared';
import type { CookieOptions, Response } from 'express';

/** Every admin route lives under this path, and the admin cookie is sent only there. */
export const ADMIN_API_PATH = '/api/admin';
export const ADMIN_SESSION_COOKIE = 'sf_admin';
/** Fixed expiry from login, no sliding (decision `admin-2fa`). */
export const ADMIN_SESSION_TTL_MS = ADMIN_SESSION_HOURS * 60 * 60 * 1000;

/**
 * Scoped to /api/admin, so the browser never sends it to client routes or pages; SameSite=Strict,
 * so no other site can make the browser send it.
 */
function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'strict', secure, path: ADMIN_API_PATH };
}

export function setAdminSessionCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  res.cookie(ADMIN_SESSION_COOKIE, token, {
    ...cookieOptions(secure),
    maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
  });
}

export function clearAdminSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(ADMIN_SESSION_COOKIE, cookieOptions(secure));
}

/** The raw admin session token from the request cookies (parsed by cookie-parser), if any. */
export function readAdminSessionCookie(cookies: unknown): string | undefined {
  const value = (cookies as Record<string, unknown> | undefined)?.[ADMIN_SESSION_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Whether a request targets the admin API (path only, case-insensitive like Express routing). */
export function isAdminApiPath(url: string | undefined): boolean {
  const path = (url ?? '').split('?')[0].toLowerCase();
  return path === ADMIN_API_PATH || path.startsWith(`${ADMIN_API_PATH}/`);
}

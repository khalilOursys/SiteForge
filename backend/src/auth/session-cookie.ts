import type { CookieOptions, Response } from 'express';

export const SESSION_COOKIE = 'sf_session';
/** 30-day sliding expiry (decision `session-strategy`). */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/' };
}

export function setSessionCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(secure), maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(secure));
}

/** The raw session token from the request cookies (parsed by cookie-parser), if any. */
export function readSessionCookie(cookies: unknown): string | undefined {
  const value = (cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

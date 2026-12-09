import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CUSTOMER_SESSION_DAYS } from '@siteforge/shared';
import type { CookieOptions, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { hashToken } from '../auth/sessions.service';
import type { ShopCustomer } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The shop customer's cookie (step 38, T080). Host-only (no `Domain`), so it stays on the shop
 * site's host, and a name of its own, so it never mixes with the builder's `sf_session` or the
 * admin's cookie.
 */
export const CUSTOMER_COOKIE = 'sf_customer';
export const CUSTOMER_SESSION_TTL_MS = CUSTOMER_SESSION_DAYS * 24 * 60 * 60 * 1000;
/** The expiry is pushed back at most once a day, like the builder's sessions. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

export interface CustomerSession {
  sessionId: string;
  customer: ShopCustomer;
}

/**
 * Sessions of shop customers: a 32-byte random token in the httpOnly cookie `sf_customer`, only its
 * SHA-256 in `session_client_boutique`. A session opens only the shop its customer belongs to.
 */
@Injectable()
export class CustomerSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Opens a session for this customer and sets the cookie. */
  async open(res: Response, customerId: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    // Housekeeping: drop this customer's expired sessions.
    await this.prisma.shopCustomerSession.deleteMany({
      where: { customerId, expiresAt: { lt: new Date(now) } },
    });
    await this.prisma.shopCustomerSession.create({
      data: {
        customerId,
        tokenHash: hashToken(token),
        expiresAt: new Date(now + CUSTOMER_SESSION_TTL_MS),
      },
    });
    res.cookie(CUSTOMER_COOKIE, token, {
      ...this.cookieOptions(),
      maxAge: CUSTOMER_SESSION_TTL_MS,
    });
  }

  /**
   * The customer of the request's cookie when it belongs to this shop, or null (no cookie, unknown
   * or expired token, or a customer of another shop). Applies the sliding expiry and then sends
   * the cookie again.
   */
  async fromRequest(siteId: string, req: Request, res: Response): Promise<CustomerSession | null> {
    const token = readCustomerCookie(req.cookies);
    if (!token) return null;
    const session = await this.prisma.shopCustomerSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { customer: true },
    });
    if (!session) return null;
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) {
      await this.prisma.shopCustomerSession.deleteMany({ where: { id: session.id } });
      return null;
    }
    if (session.customer.siteId !== siteId) return null;

    if (session.expiresAt.getTime() - now < CUSTOMER_SESSION_TTL_MS - REFRESH_AFTER_MS) {
      await this.prisma.shopCustomerSession.update({
        where: { id: session.id },
        data: { expiresAt: new Date(now + CUSTOMER_SESSION_TTL_MS) },
      });
      res.cookie(CUSTOMER_COOKIE, token, {
        ...this.cookieOptions(),
        maxAge: CUSTOMER_SESSION_TTL_MS,
      });
    }
    return { sessionId: session.id, customer: session.customer };
  }

  /** « Déconnexion »: ends the session of the request's cookie, if any, and clears the cookie. */
  async close(req: Request, res: Response): Promise<void> {
    await this.revoke(req);
    this.clearCookie(res);
  }

  /**
   * Ends the session of the request's cookie, if any, without touching the cookie: a login or a
   * sign-up then sets the new one (a single `Set-Cookie`).
   */
  async revoke(req: Request): Promise<void> {
    const token = readCustomerCookie(req.cookies);
    if (token) {
      await this.prisma.shopCustomerSession.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
  }

  clearCookie(res: Response): void {
    res.clearCookie(CUSTOMER_COOKIE, this.cookieOptions());
  }

  /** Ends every session of this customer, except `keepSessionId` (the one changing the password). */
  async endAll(customerId: string, keepSessionId?: string): Promise<void> {
    await this.prisma.shopCustomerSession.deleteMany({
      where: { customerId, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
    });
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<string>('NODE_ENV') === 'production',
      path: '/',
    };
  }
}

/** The raw customer token from the request cookies (parsed by cookie-parser), if any. */
export function readCustomerCookie(cookies: unknown): string | undefined {
  const value = (cookies as Record<string, unknown> | undefined)?.[CUSTOMER_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

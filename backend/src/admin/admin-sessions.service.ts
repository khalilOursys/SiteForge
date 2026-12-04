import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hashToken } from '../auth/sessions.service';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_SESSION_TTL_MS } from './admin-cookie';
import type { AuthAdmin } from './admin.types';

const USER_AGENT_MAX_LENGTH = 512;

export interface AdminSessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface ValidAdminSession {
  sessionId: string;
  admin: AuthAdmin;
  expiresAt: Date;
}

export const authAdminSelect = {
  id: true,
  email: true,
  createdAt: true,
  passwordChangedAt: true,
} as const;

/**
 * Admin sessions (`admin_session`), like the client ones but separate: a 32-byte random token in
 * the `sf_admin` cookie, only its SHA-256 stored, and a fixed 8-hour expiry (no sliding).
 */
@Injectable()
export class AdminSessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a session and returns the raw token for the cookie, with its expiry. */
  async create(
    adminId: string,
    meta: AdminSessionMeta,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const expiresAt = new Date(now + ADMIN_SESSION_TTL_MS);
    // Housekeeping: drop this admin's expired sessions.
    await this.prisma.adminSession.deleteMany({
      where: { adminId, expiresAt: { lt: new Date(now) } },
    });
    await this.prisma.adminSession.create({
      data: {
        adminId,
        tokenHash: hashToken(token),
        expiresAt,
        userAgent: meta.userAgent?.slice(0, USER_AGENT_MAX_LENGTH),
        ip: meta.ip,
      },
    });
    return { token, expiresAt };
  }

  /** Looks up a session by its raw token; null when unknown or expired (an expired one is deleted). */
  async validate(token: string): Promise<ValidAdminSession | null> {
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { admin: { select: authAdminSelect } },
    });
    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.adminSession.deleteMany({ where: { id: session.id } });
      return null;
    }
    return { sessionId: session.id, admin: session.admin, expiresAt: session.expiresAt };
  }

  /** Deletes the session of this raw token, if it exists. */
  async revoke(token: string): Promise<void> {
    await this.prisma.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }

  /** Ends every other session of this admin (after a password change). */
  async revokeOthers(adminId: string, keepSessionId: string): Promise<void> {
    await this.prisma.adminSession.deleteMany({ where: { adminId, id: { not: keepSessionId } } });
  }
}

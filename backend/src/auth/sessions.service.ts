import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthClient } from './auth.types';
import { SESSION_TTL_MS } from './session-cookie';

/** The expiry is pushed back at most once a day, so an active client doesn't write on every request. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
const USER_AGENT_MAX_LENGTH = 512;

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface ValidSession {
  sessionId: string;
  client: AuthClient;
  /** True when the expiry was just pushed back: the cookie must be sent again. */
  refreshed: boolean;
}

/** Only the SHA-256 of a token is stored. Tokens are 256-bit random, so a fast hash is enough. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a session and returns the raw token for the cookie. The token is never stored. */
  async create(clientId: string, meta: SessionMeta): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    // Housekeeping: drop this client's expired sessions.
    await this.prisma.session.deleteMany({ where: { clientId, expiresAt: { lt: new Date(now) } } });
    await this.prisma.session.create({
      data: {
        clientId,
        tokenHash: hashToken(token),
        expiresAt: new Date(now + SESSION_TTL_MS),
        userAgent: meta.userAgent?.slice(0, USER_AGENT_MAX_LENGTH),
        ip: meta.ip,
      },
    });
    return token;
  }

  /** Looks up a session by its raw token; null when unknown or expired. Applies the sliding expiry. */
  async validate(token: string): Promise<ValidSession | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        client: { select: { id: true, name: true, email: true, createdAt: true, deletedAt: true } },
      },
    });
    if (!session) return null;

    const now = Date.now();
    // A deleted account's sessions are removed with it (step 22); this one slipped through.
    if (session.expiresAt.getTime() <= now || session.client.deletedAt) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }

    let refreshed = false;
    if (session.expiresAt.getTime() - now < SESSION_TTL_MS - REFRESH_AFTER_MS) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { expiresAt: new Date(now + SESSION_TTL_MS) },
      });
      refreshed = true;
    }
    const { deletedAt: _deleted, ...client } = session.client;
    return { sessionId: session.id, client, refreshed };
  }

  /** Deletes the session of this raw token, if it exists. */
  async revoke(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
}

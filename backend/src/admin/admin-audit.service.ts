import { Injectable } from '@nestjs/common';
import type { AdminActionKind } from '@siteforge/shared';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AdminLogEntry {
  adminId: string;
  action: AdminActionKind;
  clientId?: string | null;
  siteId?: string | null;
  /** Never a password, hash, token or cookie. */
  details?: Prisma.InputJsonObject;
  ip?: string;
}

/**
 * Writes the admin log (`admin_action`, T075). Every admin action and every client page opened
 * goes through here. A page that shows a client's data writes its entry **before** reading, so
 * nothing is shown unlogged; an action writes it once the action succeeded.
 */
@Injectable()
export class AdminAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AdminLogEntry): Promise<{ id: string; createdAt: Date }> {
    return this.prisma.adminAction.create({
      data: {
        adminId: entry.adminId,
        action: entry.action,
        clientId: entry.clientId ?? null,
        siteId: entry.siteId ?? null,
        details: entry.details,
        ip: entry.ip,
      },
      select: { id: true, createdAt: true },
    });
  }
}

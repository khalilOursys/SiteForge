import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ADMIN_MESSAGES } from '@siteforge/shared';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { authAdminSelect } from './admin-sessions.service';
import type { AuthAdmin } from './admin.types';

/** Argon2id, as for client passwords (decision `password-hash`). */
export function hashAdminPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

/** Admin login and password change. No method creates an admin: see `AdminBootstrapService`. */
@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);
  /** Verified against when the email is unknown, so both failures take the same time. */
  private readonly dummyHash = hashAdminPassword('siteforge-admin-timing-equalizer');

  constructor(private readonly prisma: PrismaService) {}

  /** The admin of these credentials, or 401 with one generic message. */
  async login(email: string, password: string): Promise<AuthAdmin> {
    const admin = await this.prisma.admin.findUnique({ where: { email } });
    const hash = admin?.passwordHash ?? (await this.dummyHash);
    const valid = await argon2.verify(hash, password).catch(() => false);
    if (!admin || !valid) {
      // The attempted email is not logged: it can be a client's address typed in the wrong place.
      this.logger.warn('Failed admin login');
      throw new UnauthorizedException(ADMIN_MESSAGES.invalidCredentials);
    }
    return this.prisma.admin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
      select: authAdminSelect,
    });
  }

  /**
   * « Changer mon mot de passe »: 403 when the current password is wrong, 400 when the new one is
   * the same. The caller ends the admin's other sessions.
   */
  async changePassword(
    adminId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthAdmin> {
    const admin = await this.prisma.admin.findUniqueOrThrow({ where: { id: adminId } });
    const valid = await argon2.verify(admin.passwordHash, currentPassword).catch(() => false);
    if (!valid) throw new ForbiddenException(ADMIN_MESSAGES.currentPasswordWrong);
    if (newPassword === currentPassword) {
      throw new BadRequestException([ADMIN_MESSAGES.newPasswordSame]);
    }
    const updated = await this.prisma.admin.update({
      where: { id: adminId },
      data: { passwordHash: await hashAdminPassword(newPassword), passwordChangedAt: new Date() },
      select: authAdminSelect,
    });
    this.logger.log(`Admin ${adminId} changed their password`);
    return updated;
  }
}

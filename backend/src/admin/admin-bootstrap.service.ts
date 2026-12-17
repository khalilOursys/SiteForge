import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH } from '@siteforge/shared';
import { isEmail } from 'class-validator';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hashAdminPassword } from './admin-auth.service';

export type FirstAdminOutcome = 'exists' | 'created' | 'missing' | 'invalid';

/**
 * The first admin (decision `admin-accounts`): at backend start, when the `admin` table is empty,
 * it is created from ADMIN_EMAIL and ADMIN_PASSWORD (Argon2id). Once an admin exists this does
 * nothing, whatever the variables say. No default values: missing variables, an invalid email or
 * a password under 12 characters only log a warning, and the backend still starts. Only the email
 * is ever logged.
 */
@Injectable()
export class AdminBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.ensureFirstAdmin();
    } catch (error) {
      // A database down at boot must not stop the API (PrismaService already logs it).
      this.logger.error(
        `Could not check for the first admin account (${(error as Error).constructor.name})`,
      );
    }
  }

  async ensureFirstAdmin(): Promise<FirstAdminOutcome> {
    if ((await this.prisma.admin.count()) > 0) return 'exists';

    const email = this.config.get<string>('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
    const password = this.config.get<string>('ADMIN_PASSWORD') ?? '';
    if (!email || !password) {
      // The exported Pack 2 shop (step 31, single-site mode) has no platform admin: no warning.
      if (this.config.get<string>('SINGLE_SITE_SUBDOMAIN')?.trim()) return 'missing';
      this.logger.warn(
        'No admin account yet: set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env, then restart the backend.',
      );
      return 'missing';
    }
    if (!isEmail(email)) {
      this.logger.warn('ADMIN_EMAIL is not a valid email address: no admin account created.');
      return 'invalid';
    }
    if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
      this.logger.warn(
        `ADMIN_PASSWORD has fewer than ${ADMIN_PASSWORD_MIN_LENGTH} characters: no admin account created.`,
      );
      return 'invalid';
    }
    if (password.length > ADMIN_PASSWORD_MAX_LENGTH) {
      this.logger.warn(
        `ADMIN_PASSWORD has more than ${ADMIN_PASSWORD_MAX_LENGTH} characters: no admin account created.`,
      );
      return 'invalid';
    }

    try {
      await this.prisma.admin.create({
        data: { email, passwordHash: await hashAdminPassword(password) },
      });
    } catch (error) {
      // Another instance created it at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'exists';
      }
      throw error;
    }
    this.logger.log(
      `First admin account created for ${email}. Remove ADMIN_PASSWORD from backend/.env and change the password in the admin panel.`,
    );
    return 'created';
  }
}

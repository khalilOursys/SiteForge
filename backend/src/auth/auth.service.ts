import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ACCOUNT_DELETED_CODE,
  DELETION_MESSAGES,
  isRestorable,
  purgeDateOf,
} from '@siteforge/shared';
import * as argon2 from 'argon2';
import { BillingDeletionService } from '../billing/billing-deletion.service';
import { Prisma, type Client } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OFFLINE } from '../sites/sites.service';
import type { AuthClient } from './auth.types';
import type { LoginDto, RegisterDto } from './dto';

export const DUPLICATE_EMAIL_MESSAGE = 'Un compte existe déjà avec cette adresse e-mail.';
/** Same message whether the email is unknown or the password wrong. */
export const INVALID_CREDENTIALS_MESSAGE = 'Adresse e-mail ou mot de passe incorrect.';

const clientSelect = { id: true, name: true, email: true, createdAt: true } as const;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Verified against when the email is unknown, so both failures take the same time. */
  private readonly dummyHash = argon2.hash('siteforge-timing-equalizer', { type: argon2.argon2id });

  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingDeletionService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthClient> {
    const existing = await this.prisma.client.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    try {
      return await this.prisma.client.create({
        data: {
          name: dto.name,
          email: dto.email,
          passwordHash,
          termsAcceptedAt: new Date(),
          termsVersion: dto.termsVersion,
        },
        select: clientSelect,
      });
    } catch (error) {
      // Two sign-ups with the same email at once: the unique index decides.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);
      }
      throw error;
    }
  }

  /**
   * 401 with one generic message for an unknown email, a wrong password or an account past its
   * recovery window. A deleted account within the window (step 22) gets 403 with
   * `code: 'account-deleted'` and `purgeAt`, only after the right password: the client can then
   * « Restaurer mon compte » (`restore()`).
   */
  async login(dto: LoginDto): Promise<AuthClient> {
    const client = await this.verifyCredentials(dto);
    if (client.deletedAt) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: DELETION_MESSAGES.accountDeleted,
        code: ACCOUNT_DELETED_CODE,
        purgeAt: purgeDateOf(client.deletedAt).toISOString(),
      });
    }
    return toAuthClient(client);
  }

  /**
   * « Restaurer mon compte » (step 22, decision `account-deletion-effect`): the same credentials as
   * a login bring a deleted account back within the recovery window, with its sites as drafts (they
   * were unpublished by the deletion). An account that isn't deleted is simply logged in.
   */
  async restore(dto: LoginDto): Promise<AuthClient> {
    const client = await this.verifyCredentials(dto);
    if (!client.deletedAt) return toAuthClient(client);
    const restored = await this.prisma.client.update({
      where: { id: client.id },
      data: { deletedAt: null },
    });
    await this.billing.onRestored({ clientId: client.id });
    this.logger.log(`Account ${client.id} restored`);
    return toAuthClient(restored);
  }

  /**
   * The admin panel's « Restaurer le compte » (step 40, T075): the same effect as « Restaurer mon
   * compte » without the client's password: `deleted_at` cleared, the sites stay drafts, no session
   * is opened. 404 `accountRestoreExpired` past the recovery window. An account that isn't deleted
   * is left as is (idempotent, like `SitesService.restore()`).
   */
  async restoreById(clientId: string): Promise<AuthClient> {
    const client = await this.prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    if (!client.deletedAt) return toAuthClient(client);
    if (!isRestorable(client.deletedAt)) {
      throw new NotFoundException(DELETION_MESSAGES.accountRestoreExpired);
    }
    const restored = await this.prisma.client.update({
      where: { id: client.id },
      data: { deletedAt: null },
    });
    await this.billing.onRestored({ clientId: client.id });
    this.logger.log(`Account ${client.id} restored from the admin panel`);
    return toAuthClient(restored);
  }

  /**
   * « Supprimer mon compte » (step 22): after the password check (403 « Mot de passe incorrect. »),
   * the account is marked deleted, every site goes offline (draft, no snapshot) and every session
   * ends. Its own deleted sites keep their own dates. The purge erases it `RECOVERY_DAYS` later.
   * Its subscriptions are cancelled at the end of their paid period (step 45); a restore takes that
   * back.
   */
  async deleteAccount(clientId: string, password: string): Promise<void> {
    const client = await this.prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    const valid = await argon2.verify(client.passwordHash, password).catch(() => false);
    if (!valid) throw new ForbiddenException(DELETION_MESSAGES.wrongPassword);
    await this.prisma.$transaction([
      this.prisma.client.update({ where: { id: clientId }, data: { deletedAt: new Date() } }),
      this.prisma.site.updateMany({ where: { clientId, deletedAt: null }, data: OFFLINE }),
      this.prisma.session.deleteMany({ where: { clientId } }),
    ]);
    await this.billing.onDeleted({ clientId });
    this.logger.log(`Account ${clientId} deleted (recovery window started)`);
  }

  /**
   * The client of these credentials, or 401 with the generic message (also past the recovery
   * window of a deleted account). An unknown email is checked against a dummy hash for timing.
   */
  private async verifyCredentials(dto: LoginDto): Promise<Client> {
    const client = await this.prisma.client.findUnique({ where: { email: dto.email } });
    const hash = client?.passwordHash ?? (await this.dummyHash);
    const valid = await argon2.verify(hash, dto.password).catch(() => false);
    if (!client || !valid) throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    if (client.deletedAt && !isRestorable(client.deletedAt)) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    return client;
  }
}

function toAuthClient(client: Client): AuthClient {
  return { id: client.id, name: client.name, email: client.email, createdAt: client.createdAt };
}

import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthClient } from './auth.types';
import type { LoginDto, RegisterDto } from './dto';

export const DUPLICATE_EMAIL_MESSAGE = 'Un compte existe déjà avec cette adresse e-mail.';
/** Same message whether the email is unknown or the password wrong. */
export const INVALID_CREDENTIALS_MESSAGE = 'Adresse e-mail ou mot de passe incorrect.';

const clientSelect = { id: true, name: true, email: true, createdAt: true } as const;

@Injectable()
export class AuthService {
  /** Verified against when the email is unknown, so both failures take the same time. */
  private readonly dummyHash = argon2.hash('siteforge-timing-equalizer', { type: argon2.argon2id });

  constructor(private readonly prisma: PrismaService) {}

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

  async login(dto: LoginDto): Promise<AuthClient> {
    const client = await this.prisma.client.findUnique({ where: { email: dto.email } });
    const hash = client?.passwordHash ?? (await this.dummyHash);
    const valid = await argon2.verify(hash, dto.password).catch(() => false);
    if (!client || !valid) throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    return { id: client.id, name: client.name, email: client.email, createdAt: client.createdAt };
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CUSTOMER_LIMITS,
  CUSTOMER_MESSAGES,
  customerAddressSchema,
  customerDeleteSchema,
  customerDetailsSchema,
  customerLoginSchema,
  customerPasswordSchema,
  customerResetRequestSchema,
  customerResetSchema,
  customerSignupSchema,
  RESET_FRAGMENT_KEY,
  type ShopCustomerAccount,
  type ShopOrder,
} from '@siteforge/shared';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { toShopOrder } from '../catalogue/catalogue.mappers';
import { UUID_PATTERN } from '../catalogue/catalogue.service';
import { ORDERS_LIST_LIMIT } from '../catalogue/orders.service';
import { parseBody } from '../catalogue/parse-body';
import { Prisma, type ShopCustomer } from '../generated/prisma/client';
import type { PublicShop } from '../catalogue/shop-payment-config';
import { SiteEmailsService } from '../email/site-emails.service';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';

/** No 0/O, 1/l/I: the owner reads it out or copies it to the customer. */
const TEMPORARY_PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A random temporary password (`CUSTOMER_LIMITS.temporaryPasswordLength` characters, ~70 bits). */
export function newTemporaryPassword(): string {
  let password = '';
  for (let i = 0; i < CUSTOMER_LIMITS.temporaryPasswordLength; i++) {
    password += TEMPORARY_PASSWORD_ALPHABET[randomInt(TEMPORARY_PASSWORD_ALPHABET.length)];
  }
  return password;
}

function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password).catch(() => false);
}

/** Hex SHA-256 of a reset token: only this is stored. */
function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isDuplicate(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Customer accounts of the Pack 2 shops (step 38, T080, decision `shop-customer-accounts`). Every
 * method takes the shop's id: an account belongs to one shop, and the same e-mail on another shop
 * is another account. The caller has already checked the shop (`CatalogueService.findShop()`) and,
 * for the account routes, the customer's session on that shop.
 */
@Injectable()
export class ShopCustomersService {
  private readonly logger = new Logger(ShopCustomersService.name);
  /** Verified against when the e-mail is unknown, so both failures take the same time. */
  private readonly dummyHash = hashPassword('siteforge-customer-timing-equalizer');

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: SiteEmailsService,
    private readonly urls: SitesUrlService,
  ) {}

  /** 201 account; 400 invalid form or consent; 409 e-mail already used on this shop. */
  async signup(siteId: string, body: unknown): Promise<ShopCustomer> {
    const input = parseBody(customerSignupSchema, body);
    const existing = await this.prisma.shopCustomer.findUnique({
      where: { siteId_email: { siteId, email: input.email } },
      select: { id: true },
    });
    if (existing) throw new ConflictException(CUSTOMER_MESSAGES.duplicateEmail);
    try {
      return await this.prisma.shopCustomer.create({
        data: {
          siteId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          passwordHash: await hashPassword(input.password),
          privacyAcceptedAt: new Date(),
          privacyVersion: input.privacyVersion,
        },
      });
    } catch (error) {
      // Two sign-ups with the same e-mail at once: the unique index decides.
      if (isDuplicate(error)) throw new ConflictException(CUSTOMER_MESSAGES.duplicateEmail);
      throw error;
    }
  }

  /** The customer of these credentials on this shop, or 401 with one generic message. */
  async login(siteId: string, body: unknown): Promise<ShopCustomer> {
    const input = parseBody(customerLoginSchema, body);
    const customer = await this.prisma.shopCustomer.findUnique({
      where: { siteId_email: { siteId, email: input.email } },
    });
    const valid = await verifyPassword(
      customer?.passwordHash ?? (await this.dummyHash),
      input.password,
    );
    if (!customer || !valid) throw new UnauthorizedException(CUSTOMER_MESSAGES.invalidCredentials);
    return customer;
  }

  async toAccount(customer: ShopCustomer): Promise<ShopCustomerAccount> {
    const orderCount = await this.prisma.order.count({
      where: { siteId: customer.siteId, customerId: customer.id },
    });
    const { address, postalCode, city } = customer;
    return {
      id: customer.id,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
      address:
        address !== null && postalCode !== null && city !== null
          ? { address, postalCode, city }
          : null,
      mustChangePassword: customer.mustChangePassword,
      orderCount,
      createdAt: customer.createdAt.toISOString(),
    };
  }

  /** The customer's own orders on this shop, newest first. */
  async orders(customer: ShopCustomer): Promise<ShopOrder[]> {
    const orders = await this.prisma.order.findMany({
      where: { siteId: customer.siteId, customerId: customer.id },
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: ORDERS_LIST_LIMIT,
    });
    return orders.map(toShopOrder);
  }

  /** One of the customer's own orders; 404 for anyone else's (guest orders included). */
  async order(customer: ShopCustomer, orderId: string): Promise<ShopOrder> {
    const order = UUID_PATTERN.test(orderId)
      ? await this.prisma.order.findFirst({
          where: { id: orderId, siteId: customer.siteId, customerId: customer.id },
          include: { items: true },
        })
      : null;
    if (!order) throw new NotFoundException(CUSTOMER_MESSAGES.orderNotFound);
    return toShopOrder(order);
  }

  /** « Adresses de livraison »: the saved address, replaced as a whole. */
  async updateAddress(customer: ShopCustomer, body: unknown): Promise<ShopCustomer> {
    const input = parseBody(customerAddressSchema, body);
    return this.prisma.shopCustomer.update({ where: { id: customer.id }, data: input });
  }

  /**
   * « Détails du compte »: names, e-mail and phone. A new e-mail needs the current password
   * (400 without it, 403 when wrong) and must be free on this shop (409).
   */
  async updateDetails(customer: ShopCustomer, body: unknown): Promise<ShopCustomer> {
    const { currentPassword, ...input } = parseBody(customerDetailsSchema, body);
    if (input.email !== customer.email) {
      if (!currentPassword) {
        throw new BadRequestException([CUSTOMER_MESSAGES.currentPasswordRequired]);
      }
      if (!(await verifyPassword(customer.passwordHash, currentPassword))) {
        throw new ForbiddenException(CUSTOMER_MESSAGES.wrongPassword);
      }
    }
    try {
      return await this.prisma.shopCustomer.update({ where: { id: customer.id }, data: input });
    } catch (error) {
      if (isDuplicate(error)) throw new ConflictException(CUSTOMER_MESSAGES.duplicateEmail);
      throw error;
    }
  }

  /**
   * Password change (also the forced one after a temporary password): 403 when the current one is
   * wrong. Clears `mustChangePassword`; the caller ends the customer's other sessions.
   */
  async changePassword(customer: ShopCustomer, body: unknown): Promise<ShopCustomer> {
    const input = parseBody(customerPasswordSchema, body);
    if (!(await verifyPassword(customer.passwordHash, input.currentPassword))) {
      throw new ForbiddenException(CUSTOMER_MESSAGES.wrongPassword);
    }
    return this.prisma.shopCustomer.update({
      where: { id: customer.id },
      data: {
        passwordHash: await hashPassword(input.newPassword),
        mustChangePassword: false,
        resetTokenHash: null,
        resetExpiresAt: null,
      },
    });
  }

  /**
   * « Mot de passe oublié ? » (step 28, decision `customer-password-reset`): when an account of
   * this shop uses the address, a new single-use token (32 random bytes; only its SHA-256 is
   * stored, replacing any earlier one) and the link `/connexion#reinitialiser=<token>` by e-mail.
   * The caller answers the same whatever happens here. A never-published draft has no address to
   * link to, so nothing is sent.
   */
  async requestPasswordReset(shop: PublicShop, body: unknown): Promise<void> {
    const { email } = parseBody(customerResetRequestSchema, body);
    const customer = await this.prisma.shopCustomer.findUnique({
      where: { siteId_email: { siteId: shop.id, email } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    const siteUrl = this.urls.publicUrl(shop.subdomain);
    if (!customer || !siteUrl) return;
    const token = randomBytes(32).toString('base64url');
    await this.prisma.shopCustomer.update({
      where: { id: customer.id },
      data: {
        resetTokenHash: hashResetToken(token),
        resetExpiresAt: new Date(Date.now() + CUSTOMER_LIMITS.resetLinkMinutes * 60_000),
      },
    });
    await this.emails.passwordReset({
      siteId: shop.id,
      shopName: shop.name,
      shopUrl: siteUrl,
      customer: {
        id: customer.id,
        email: customer.email,
        name: `${customer.firstName} ${customer.lastName}`,
      },
      resetUrl: `${siteUrl}/connexion#${RESET_FRAGMENT_KEY}=${token}`,
      validMinutes: CUSTOMER_LIMITS.resetLinkMinutes,
      requestId: randomUUID(),
    });
    this.logger.log(`Password reset link sent to shop customer ${customer.id} (site ${shop.id})`);
  }

  /**
   * The new password from the e-mailed link: 400 `resetInvalid` for an unknown, used, replaced or
   * expired token (or one of another shop). Used once: the token is cleared in the same update,
   * the temporary password lifted, and every session of the customer ends.
   */
  async resetPassword(siteId: string, body: unknown): Promise<void> {
    const input = parseBody(customerResetSchema, body);
    const tokenHash = hashResetToken(input.token);
    const passwordHash = await hashPassword(input.password);
    const customer = await this.prisma.$transaction(async (tx) => {
      const found = await tx.shopCustomer.findFirst({
        where: { siteId, resetTokenHash: tokenHash, resetExpiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!found) return null;
      // Filtered on the token again: two tabs can't both use it.
      const { count } = await tx.shopCustomer.updateMany({
        where: { id: found.id, resetTokenHash: tokenHash },
        data: {
          passwordHash,
          mustChangePassword: false,
          resetTokenHash: null,
          resetExpiresAt: null,
        },
      });
      if (count === 0) return null;
      await tx.shopCustomerSession.deleteMany({ where: { customerId: found.id } });
      return found;
    });
    if (!customer) throw new BadRequestException([CUSTOMER_MESSAGES.resetInvalid]);
    this.logger.log(`Password reset by link for shop customer ${customer.id} (site ${siteId})`);
  }

  /**
   * « Supprimer mon compte »: 403 when the password is wrong. The row goes at once with its
   * sessions (cascade); its orders stay for the shop, without a customer (`SetNull`).
   */
  async deleteAccount(customer: ShopCustomer, body: unknown): Promise<void> {
    const input = parseBody(customerDeleteSchema, body);
    if (!(await verifyPassword(customer.passwordHash, input.password))) {
      throw new ForbiddenException(CUSTOMER_MESSAGES.wrongPassword);
    }
    await this.prisma.shopCustomer.delete({ where: { id: customer.id } });
    this.logger.log(`Shop customer ${customer.id} deleted their account (site ${customer.siteId})`);
  }

  // -------------------------------------------------------------------------------------------
  // The shop owner (builder session; site ownership already checked)

  /**
   * « Mot de passe temporaire » (decision `customer-password-reset`): a new random password,
   * returned once and stored only as its hash; the customer must change it at the next login and
   * every session of theirs ends. 404 for a customer of another shop.
   */
  async setTemporaryPassword(siteId: string, customerId: string): Promise<string> {
    const customer = UUID_PATTERN.test(customerId)
      ? await this.prisma.shopCustomer.findFirst({
          where: { id: customerId, siteId },
          select: { id: true },
        })
      : null;
    if (!customer) throw new NotFoundException(CUSTOMER_MESSAGES.customerNotFound);
    const temporaryPassword = newTemporaryPassword();
    await this.prisma.$transaction([
      this.prisma.shopCustomer.update({
        where: { id: customer.id },
        data: {
          passwordHash: await hashPassword(temporaryPassword),
          mustChangePassword: true,
          resetTokenHash: null,
          resetExpiresAt: null,
        },
      }),
      this.prisma.shopCustomerSession.deleteMany({ where: { customerId: customer.id } }),
    ]);
    this.logger.log(`Temporary password set for shop customer ${customer.id} (site ${siteId})`);
    return temporaryPassword;
  }
}

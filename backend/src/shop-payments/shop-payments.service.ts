import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SHOP_PAYMENT_MESSAGES,
  SHOP_STRIPE_RETURN_PARAM as STRIPE_RETURN_PARAM,
  checkoutSettingsOf,
  shopPaymentSettingsSchema,
  stripeAccountStateOf,
  type ShopOnboardingLink,
  type ShopPaymentSettings,
} from '@siteforge/shared';
import { builderUrlOf, siteBillingUrl } from '../billing/builder-url';
import { parseBody } from '../catalogue/parse-body';
import { inPersonMeansOf, paymentConfigOf } from '../catalogue/shop-payment-config';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SitesService } from '../sites/sites.service';
import {
  ShopPaymentsGateway,
  ShopPaymentsNotConfiguredError,
  type ConnectedAccountState,
} from './shop-payments.gateway';

const SETTINGS_SELECT = {
  id: true,
  pack: true,
  vatStatus: true,
  paymentOnlineEnabled: true,
  paymentInPersonEnabled: true,
  paymentInPersonMeans: true,
  stripeAccountId: true,
  stripeChargesEnabled: true,
  stripePayoutsEnabled: true,
  stripeDetailsSubmitted: true,
} as const satisfies Prisma.SiteSelect;

type SettingsRow = Prisma.SiteGetPayload<{ select: typeof SETTINGS_SELECT }>;

/**
 * A shop's payment settings and its Stripe connected account (step 28, T057; decisions
 * `shop-payment-modes`, `shop-vat-display`, `in-person-methods`). Owner routes: the caller checked
 * the site with `SitesService.findOwned()`.
 */
@Injectable()
export class ShopPaymentsService {
  private readonly logger = new Logger(ShopPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: SitesService,
    private readonly gateway: ShopPaymentsGateway,
    private readonly config: ConfigService,
  ) {}

  /** `GET /api/sites/:id/payments` (`refresh`: read the account from Stripe first). */
  async get(clientId: string, siteId: string, refresh = false): Promise<ShopPaymentSettings> {
    let row = await this.shopRow(clientId, siteId);
    if (refresh && row.stripeAccountId && this.gateway.isConfigured()) {
      try {
        const state = await this.gateway.accountState(row.stripeAccountId);
        await this.applyAccountState(row.stripeAccountId, state);
        row = await this.shopRow(clientId, siteId);
      } catch (error) {
        // The stored state stays: the webhook `account.updated` brings it up to date later.
        this.logger.warn(`Stripe account of site ${siteId} not refreshed: ${String(error)}`);
      }
    }
    return this.toSettings(row);
  }

  /** `PATCH /api/sites/:id/payments`: partial; the merged settings keep a payment method on. */
  async update(clientId: string, siteId: string, body: unknown): Promise<ShopPaymentSettings> {
    const current = await this.shopRow(clientId, siteId);
    const input = parseBody(shopPaymentSettingsSchema, body);
    const online = input.onlineEnabled ?? current.paymentOnlineEnabled;
    const inPerson = input.inPersonEnabled ?? current.paymentInPersonEnabled;
    if (!online && !inPerson) throw new BadRequestException([SHOP_PAYMENT_MESSAGES.noMethod]);
    const row = await this.prisma.site.update({
      where: { id: current.id },
      data: {
        vatStatus: input.vatStatus,
        paymentOnlineEnabled: input.onlineEnabled,
        paymentInPersonEnabled: input.inPersonEnabled,
        paymentInPersonMeans: input.inPersonMeans,
      },
      select: SETTINGS_SELECT,
    });
    return this.toSettings(row);
  }

  /**
   * `POST /api/sites/:id/payments/onboarding`: creates the shop's connected account the first
   * time, then a single-use link to Stripe's hosted onboarding (also to finish or update it).
   * 503 when Stripe isn't set up or doesn't answer.
   */
  async onboarding(clientId: string, siteId: string): Promise<ShopOnboardingLink> {
    const row = await this.shopRow(clientId, siteId);
    if (!this.gateway.isConfigured()) {
      throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.notConfigured);
    }
    try {
      let accountId = row.stripeAccountId;
      if (!accountId) {
        const site = await this.prisma.site.findUniqueOrThrow({
          where: { id: row.id },
          select: { email: true, client: { select: { email: true } } },
        });
        accountId = await this.gateway.createAccount({
          siteId: row.id,
          email: site.email ?? site.client.email,
        });
        // The unique index keeps one account per site; the idempotency key gives the same one.
        await this.prisma.site.update({
          where: { id: row.id },
          data: { stripeAccountId: accountId },
        });
      }
      const builder = builderUrlOf(this.config);
      const url = await this.gateway.onboardingLink(
        accountId,
        siteBillingUrl(builder, row.id, { [STRIPE_RETURN_PARAM]: 'relancer' }),
        siteBillingUrl(builder, row.id, { [STRIPE_RETURN_PARAM]: 'retour' }),
      );
      return { url };
    } catch (error) {
      if (error instanceof ShopPaymentsNotConfiguredError) {
        throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.notConfigured);
      }
      this.logger.warn(`Stripe onboarding failed for site ${siteId}: ${String(error)}`);
      throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.stripeUnavailable);
    }
  }

  /**
   * `account.updated` (part B): the account is read again from Stripe, since events can come out of
   * order, and stored on its site. An account no site uses is ignored. Returns the sites updated.
   */
  async syncAccount(accountId: string): Promise<number> {
    const known = await this.prisma.site.count({ where: { stripeAccountId: accountId } });
    if (known === 0) return 0;
    return this.applyAccountState(accountId, await this.gateway.accountState(accountId));
  }

  /** Stores a connected account's state (on return from onboarding, `account.updated`). */
  async applyAccountState(accountId: string, state: ConnectedAccountState): Promise<number> {
    const { count } = await this.prisma.site.updateMany({
      where: { stripeAccountId: accountId },
      data: {
        stripeChargesEnabled: state.chargesEnabled,
        stripePayoutsEnabled: state.payoutsEnabled,
        stripeDetailsSubmitted: state.detailsSubmitted,
      },
    });
    return count;
  }

  private async shopRow(clientId: string, siteId: string): Promise<SettingsRow> {
    const row: SettingsRow = await this.sites.findOwned(clientId, siteId);
    if (row.pack !== 'ecommerce') throw new NotFoundException(SHOP_PAYMENT_MESSAGES.notShop);
    return row;
  }

  private toSettings(row: SettingsRow): ShopPaymentSettings {
    return {
      vatStatus: row.vatStatus,
      onlineEnabled: row.paymentOnlineEnabled,
      inPersonEnabled: row.paymentInPersonEnabled,
      inPersonMeans: inPersonMeansOf(row.paymentInPersonMeans),
      stripe: {
        state: stripeAccountStateOf({
          accountId: row.stripeAccountId,
          detailsSubmitted: row.stripeDetailsSubmitted,
          chargesEnabled: row.stripeChargesEnabled,
        }),
        chargesEnabled: row.stripeChargesEnabled,
        payoutsEnabled: row.stripePayoutsEnabled,
        detailsSubmitted: row.stripeDetailsSubmitted,
      },
      checkout: checkoutSettingsOf(paymentConfigOf(row)),
      providerConfigured: this.gateway.isConfigured(),
    };
  }
}

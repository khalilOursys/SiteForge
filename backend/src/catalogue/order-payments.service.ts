import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SHOP_PAYMENT_MESSAGES, type ShopOrder } from '@siteforge/shared';
import { SiteEmailsService } from '../email/site-emails.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ShopPaymentsGateway,
  type ShopCheckoutState,
} from '../shop-payments/shop-payments.gateway';
import { SitesUrlService } from '../sites/sites-url.service';
import { toShopOrder, type OrderWithItems } from './catalogue.mappers';
import { CatalogueService, UUID_PATTERN } from './catalogue.service';
import type { PublicShop } from './shop-payment-config';

/**
 * How long an online order holds its stock: Stripe's minimum `expires_at` is 30 minutes after the
 * session's creation (shared `CHECKOUT_EXPIRY_MINUTES`), plus one minute so clock drift never makes
 * Stripe refuse it.
 */
export const CHECKOUT_HOLD_MS = 31 * 60 * 1000;

/** The sweep leaves Stripe's own `checkout.session.expired` this long to arrive first. */
const SWEEP_GRACE_MS = 5 * 60 * 1000;
const SWEEP_BATCH = 100;

/** Where the customer comes back to on the published shop (paths of `shop-view.ts`). */
export function checkoutReturnUrls(siteUrl: string, orderId: string) {
  return {
    successUrl: `${siteUrl}/commande?paiement=ok&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${siteUrl}/panier?paiement=annule&commande=${orderId}`,
  };
}

/**
 * The online payment of shop orders (step 28, T057): a Checkout session as a direct charge on the
 * merchant's Stripe account, the stock held while it is open, then the order marked paid, or
 * cancelled with its stock put back when the session expires or the customer goes back to the
 * cart. The payment status (`payment_status`) is separate from the processing status, except that
 * a failed online payment also cancels the order. Every change filters on the current payment
 * status, so the success page, the webhooks (part B) and the sweep can all run for one order.
 */
@Injectable()
export class OrderPaymentsService {
  private readonly logger = new Logger(OrderPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ShopPaymentsGateway,
    private readonly urls: SitesUrlService,
    private readonly catalogue: CatalogueService,
    private readonly emails: SiteEmailsService,
  ) {}

  /** Online payment can be offered for this shop right now (Stripe set up, account, address). */
  canTakeOnline(shop: PublicShop): boolean {
    return (
      this.gateway.isConfigured() &&
      shop.stripeAccountId !== null &&
      shop.payment.chargesEnabled &&
      this.urls.publicUrl(shop.subdomain) !== null
    );
  }

  /**
   * Opens the Checkout session of a just-placed online order and answers its url. When Stripe
   * refuses or doesn't answer, the order is cancelled with its stock put back, and 503.
   */
  async startCheckout(shop: PublicShop, order: OrderWithItems): Promise<string> {
    const siteUrl = this.urls.publicUrl(shop.subdomain);
    try {
      if (!shop.stripeAccountId || !siteUrl || !order.paymentExpiresAt) {
        throw new Error('online payment not available');
      }
      const created = await this.gateway.createCheckout({
        accountId: shop.stripeAccountId,
        orderId: order.id,
        siteId: shop.id,
        reference: order.reference,
        customerEmail: order.customerEmail,
        lines: [...order.items]
          .sort((a, b) => a.position - b.position)
          .map((item) => ({
            name: item.productName,
            unitAmountCents: item.unitPriceCents,
            quantity: item.quantity,
          })),
        ...checkoutReturnUrls(siteUrl, order.id),
        expiresAt: order.paymentExpiresAt,
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: { stripeCheckoutSessionId: created.id, paymentExpiresAt: created.expiresAt },
      });
      return created.url;
    } catch (error) {
      this.logger.warn(`Checkout not opened for order ${order.id}: ${String(error)}`);
      await this.fail(order.id);
      throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.onlineUnavailable);
    }
  }

  /**
   * `GET /api/public/sites/:id/checkout/:sessionId` (the success page): the order of that session,
   * with its payment brought up to date from Stripe while it is still pending. 404 unknown.
   */
  async confirm(
    siteId: string,
    sessionId: string,
    viewerClientId: string | null,
  ): Promise<ShopOrder> {
    const shop = await this.catalogue.findShop(siteId, viewerClientId);
    const order = /^cs_[A-Za-z0-9_]{1,250}$/.test(sessionId)
      ? await this.prisma.order.findFirst({
          where: { siteId: shop.id, stripeCheckoutSessionId: sessionId },
          include: { items: true },
        })
      : null;
    if (!order) throw new NotFoundException(SHOP_PAYMENT_MESSAGES.checkoutNotFound);
    if (order.paymentStatus === 'pending' && shop.stripeAccountId) {
      try {
        await this.apply(
          order.id,
          await this.gateway.checkoutState(shop.stripeAccountId, sessionId),
        );
      } catch (error) {
        // Stripe didn't answer: the page shows « paiement en cours », the webhook settles it.
        this.logger.warn(`Checkout ${sessionId} not read: ${String(error)}`);
      }
    }
    return this.orderOf(order.id);
  }

  /**
   * `POST /api/public/sites/:id/orders/:orderId/cancel-payment` (back from Stripe to the cart):
   * expires the open session so it can't be paid any more, then cancels the order and puts its
   * stock back. A session paid meanwhile is marked paid instead. Answers the order; 404 unknown;
   * 409 not an online payment still pending.
   */
  async cancelCheckout(
    siteId: string,
    orderId: string,
    viewerClientId: string | null,
  ): Promise<ShopOrder> {
    const shop = await this.catalogue.findShop(siteId, viewerClientId);
    const order = UUID_PATTERN.test(orderId)
      ? await this.prisma.order.findFirst({ where: { id: orderId, siteId: shop.id } })
      : null;
    if (!order || order.paymentMethod !== 'online') {
      throw new NotFoundException(SHOP_PAYMENT_MESSAGES.checkoutNotFound);
    }
    if (order.paymentStatus === 'pending') {
      if (order.stripeCheckoutSessionId && shop.stripeAccountId) {
        let state: ShopCheckoutState;
        try {
          state = await this.gateway.expireCheckout(
            shop.stripeAccountId,
            order.stripeCheckoutSessionId,
          );
        } catch (error) {
          this.logger.warn(`Checkout of order ${order.id} not expired: ${String(error)}`);
          throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.stripeUnavailable);
        }
        await this.apply(order.id, state);
      } else {
        await this.fail(order.id);
      }
    } else if (order.paymentStatus !== 'failed') {
      throw new ConflictException([SHOP_PAYMENT_MESSAGES.checkoutNotFound]);
    }
    return this.orderOf(order.id);
  }

  /** A session's state onto its order: paid → `paid`; expired unpaid → cancelled and restocked. */
  async apply(orderId: string, state: ShopCheckoutState): Promise<void> {
    if (state.paid) await this.markPaid(orderId, state.paymentIntentId);
    else if (state.status === 'expired') await this.fail(orderId);
  }

  /**
   * A Connect `checkout.session.*` webhook (part B, T058). Only a session this platform stored on
   * an order **of the shop whose account sent the event** counts: a merchant has a full Stripe
   * Dashboard and could make a session with any metadata. Completed and paid (or an async payment
   * succeeded) → `paid`; an async payment failed or the session expired unpaid → the order is
   * failed, cancelled and restocked. A completed session still unpaid (a delayed method) waits for
   * its `async_payment_*` event. Returns whether an order matched.
   */
  async applyWebhook(
    accountId: string | null,
    type: string,
    session: ShopCheckoutState,
  ): Promise<boolean> {
    const order = await this.ownOrderOfSession(accountId, session.id);
    if (!order) return false;
    if (type === 'checkout.session.async_payment_failed') await this.fail(order.id);
    else await this.apply(order.id, session);
    return true;
  }

  /**
   * `charge.refunded` (decision `shop-refunds`: refunds are made in the merchant's Stripe
   * Dashboard): a fully refunded payment turns its paid order `refunded`; a partial refund changes
   * nothing. The processing status stays the owner's. Returns whether an order changed.
   */
  async markRefunded(accountId: string | null, paymentIntentId: string | null): Promise<boolean> {
    if (!accountId || !paymentIntentId) return false;
    const where = {
      stripePaymentIntentId: paymentIntentId,
      paymentMethod: 'online',
      paymentStatus: 'paid',
      site: { is: { stripeAccountId: accountId } },
    } as const;
    const orders = await this.prisma.order.findMany({ where, select: { id: true } });
    let refunded = 0;
    for (const order of orders) {
      // Filtered again on the status: a replay running alongside changes it once.
      const { count } = await this.prisma.order.updateMany({
        where: { ...where, id: order.id },
        data: { paymentStatus: 'refunded' },
      });
      if (count === 0) continue;
      refunded++;
      await this.emails.orderRefunded(order.id);
    }
    if (refunded > 0) this.logger.log(`Payment ${paymentIntentId} refunded`);
    return refunded > 0;
  }

  /**
   * The owner cancelled an online order still waiting for its payment in « Gérer » (the stock is
   * already back): its Checkout session is expired so it can't be paid any more, and the payment
   * becomes `failed`. A session paid in the meantime is marked paid instead (the merchant refunds
   * it in Stripe). Never throws: the sweep settles it later if Stripe doesn't answer.
   */
  async afterOwnerCancel(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        paymentMethod: true,
        paymentStatus: true,
        stripeCheckoutSessionId: true,
        site: { select: { stripeAccountId: true } },
      },
    });
    if (order?.paymentMethod !== 'online' || order.paymentStatus !== 'pending') return;
    try {
      if (!order.stripeCheckoutSessionId || !order.site.stripeAccountId) {
        await this.fail(orderId);
        return;
      }
      const state = await this.gateway.expireCheckout(
        order.site.stripeAccountId,
        order.stripeCheckoutSessionId,
      );
      await this.apply(orderId, state);
    } catch (error) {
      this.logger.warn(`Cancelled order ${orderId}: payment not settled: ${String(error)}`);
    }
  }

  private async ownOrderOfSession(
    accountId: string | null,
    sessionId: string,
  ): Promise<{ id: string } | null> {
    if (!accountId) return null;
    const order = await this.prisma.order.findUnique({
      where: { stripeCheckoutSessionId: sessionId },
      select: { id: true, site: { select: { stripeAccountId: true } } },
    });
    if (!order) return null;
    if (order.site.stripeAccountId !== accountId) {
      this.logger.warn(`Checkout ${sessionId}: event from another account, ignored`);
      return null;
    }
    return { id: order.id };
  }

  /** `pending` (or a failed one Stripe still charged) → `paid`. Replays change nothing. */
  async markPaid(orderId: string, paymentIntentId: string | null): Promise<boolean> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, paymentMethod: 'online', paymentStatus: { in: ['pending', 'failed'] } },
      data: { paymentStatus: 'paid', paidAt: new Date(), stripePaymentIntentId: paymentIntentId },
    });
    if (count > 0) {
      this.logger.log(`Order ${orderId} paid online`);
      // « Paiement reçu » and « Nouvelle commande payée », once (never throws).
      await this.emails.orderPaid(orderId);
    }
    return count > 0;
  }

  /**
   * `pending` → `failed`: the order is cancelled (unless the owner moved it on already) and its
   * stock put back, once, in one transaction.
   */
  async fail(orderId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!order || order.paymentStatus !== 'pending') return false;
      const { count } = await tx.order.updateMany({
        where: { id: order.id, paymentStatus: 'pending' },
        data: {
          paymentStatus: 'failed',
          ...(order.status === 'new' ? { status: 'cancelled' } : {}),
        },
      });
      if (count === 0) return false;
      if (order.status === 'new') {
        await tx.orderStatusChange.create({
          data: { orderId: order.id, fromStatus: 'new', toStatus: 'cancelled' },
        });
        await restockItems(tx, order.siteId, order.items);
      }
      this.logger.log(`Order ${order.id}: online payment not completed, cancelled`);
      return true;
    });
  }

  /**
   * Every 10 minutes: online orders still pending after their session's end (no webhook came, or
   * the session was never created) are read from Stripe and settled, so the stock never stays held.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async sweepExpired(now = new Date()): Promise<number> {
    const orders = await this.prisma.order.findMany({
      where: {
        paymentStatus: 'pending',
        paymentExpiresAt: { lt: new Date(now.getTime() - SWEEP_GRACE_MS) },
      },
      select: {
        id: true,
        stripeCheckoutSessionId: true,
        site: { select: { stripeAccountId: true } },
      },
      take: SWEEP_BATCH,
    });
    let settled = 0;
    for (const order of orders) {
      try {
        if (!order.stripeCheckoutSessionId || !order.site.stripeAccountId) {
          if (await this.fail(order.id)) settled++;
          continue;
        }
        const state = await this.gateway.expireCheckout(
          order.site.stripeAccountId,
          order.stripeCheckoutSessionId,
        );
        await this.apply(order.id, state);
        settled++;
      } catch (error) {
        this.logger.warn(`Pending order ${order.id} not settled: ${String(error)}`);
      }
    }
    if (settled) this.logger.log(`Pending online orders settled: ${settled}`);
    return settled;
  }

  private async orderOf(orderId: string): Promise<ShopOrder> {
    return toShopOrder(
      await this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true },
      }),
    );
  }
}

/** Decision `cancel-restock`: the ordered quantities go back on the products still in the shop. */
export async function restockItems(
  tx: Prisma.TransactionClient,
  siteId: string,
  items: { productId: string | null; quantity: number }[],
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue;
    await tx.product.updateMany({
      where: { id: item.productId, siteId },
      data: { stock: { increment: item.quantity } },
    });
  }
}

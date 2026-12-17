import { Injectable, Logger } from '@nestjs/common';
import { OrderPaymentsService } from '../catalogue/order-payments.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ShopPaymentEvent } from './shop-payments-webhook';
import { ShopPaymentsService } from './shop-payments.service';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * The shops' Connect webhooks (step 28, T058): each event handled once (`evenement_paiement`),
 * then mapped onto the site's account state or the order's payment status. Every update filters
 * on the current state, so the success page, the sweep and these events never apply twice.
 */
@Injectable()
export class ShopPaymentsWebhookService {
  private readonly logger = new Logger(ShopPaymentsWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: ShopPaymentsService,
    private readonly orders: OrderPaymentsService,
  ) {}

  /**
   * Returns false for a replayed event. When handling fails the event row is removed, so Stripe's
   * retry runs it again.
   */
  async handleEvent(event: ShopPaymentEvent): Promise<boolean> {
    try {
      await this.prisma.shopPaymentEvent.create({
        data: { id: event.id, type: event.type, accountId: event.accountId },
      });
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
    try {
      await this.dispatch(event);
      return true;
    } catch (error) {
      await this.prisma.shopPaymentEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      throw error;
    }
  }

  private async dispatch(event: ShopPaymentEvent): Promise<void> {
    switch (event.kind) {
      case 'account':
        if (event.accountId) await this.accounts.syncAccount(event.accountId);
        return;
      case 'checkout':
        if (!(await this.orders.applyWebhook(event.accountId, event.type, event.session))) {
          this.logger.log(`${event.type} ${event.session.id}: no order of this account`);
        }
        return;
      case 'refund':
        if (event.fullyRefunded) {
          await this.orders.markRefunded(event.accountId, event.paymentIntentId);
        }
        return;
      default:
        return;
    }
  }
}

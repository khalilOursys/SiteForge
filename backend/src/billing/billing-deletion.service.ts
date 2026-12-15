import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, Subscription } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ExtraDesignsService } from './extra-designs.service';
import { StripeGateway, type ProviderSubscription } from './stripe.gateway';

/** Stripe statuses where a subscription still runs (and charges at its next period). */
export const LIVE_STATUSES: string[] = ['active', 'trialing', 'past_due'];

/** What we store of a Stripe subscription. */
export function subscriptionColumns(remote: ProviderSubscription) {
  return {
    stripeSubscriptionId: remote.id,
    stripePriceId: remote.priceId,
    interval: remote.interval,
    status: remote.status,
    currentPeriodEnd: remote.currentPeriodEnd,
    cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
    // Taken back (in the portal, or by a restore): the deletion's cancellation is over.
    ...(remote.cancelAtPeriodEnd ? {} : { canceledByDeletion: false }),
  } satisfies Prisma.SubscriptionUpdateInput;
}

/**
 * What deleting, restoring and purging a site or an account (step 22) does to its subscription
 * (step 45, T093, spec § 4). Depends on nothing but the database and Stripe, so the sites, auth and
 * deletion modules can use it without a cycle.
 *
 * A Stripe outage never blocks a deletion or a restore: a missed cancellation is done by the daily
 * job (`cancelMissed()`), and a missed « take back » stays cancelled, which the client sees and can
 * undo in the portal (never a charge they didn't expect).
 */
@Injectable()
export class BillingDeletionService {
  private readonly logger = new Logger(BillingDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
    private readonly extra: ExtraDesignsService,
  ) {}

  /** A site, or every site of an account, was deleted: cancel at the end of the paid period. */
  async onDeleted(where: { siteId: string } | { clientId: string }): Promise<void> {
    await this.cancelAtPeriodEnd(where);
  }

  /**
   * The daily job's safety net: subscriptions still renewing although their site or account is
   * deleted (Stripe was down, or the client paid in a Checkout page left open). Returns how many.
   */
  async cancelMissed(): Promise<number> {
    return this.cancelAtPeriodEnd({
      OR: [{ site: { deletedAt: { not: null } } }, { client: { deletedAt: { not: null } } }],
    });
  }

  private async cancelAtPeriodEnd(where: Prisma.SubscriptionWhereInput): Promise<number> {
    const rows = await this.prisma.subscription.findMany({
      where: {
        AND: [
          where,
          {
            stripeSubscriptionId: { not: null },
            status: { in: LIVE_STATUSES },
            cancelAtPeriodEnd: false,
          },
        ],
      },
    });
    let done = 0;
    for (const row of rows) {
      const remote = await this.attempt('cancellation', row, (id) =>
        this.stripe.setCancelAtPeriodEnd(id, true),
      );
      if (!remote) continue;
      await this.prisma.subscription.update({
        where: { id: row.id },
        data: { ...subscriptionColumns(remote), canceledByDeletion: remote.cancelAtPeriodEnd },
      });
      done += 1;
    }
    return done;
  }

  /**
   * A site, or an account with its sites, was restored: the cancellation its deletion asked for is
   * taken back while the paid period runs. One asked in the portal stays. Never a new trial.
   */
  async onRestored(
    where: { siteId: string } | { clientId: string },
    now = new Date(),
  ): Promise<void> {
    const rows = await this.prisma.subscription.findMany({
      // A site the client had deleted on its own stays deleted when the account comes back.
      where: { ...where, canceledByDeletion: true, site: { deletedAt: null } },
    });
    for (const row of rows) {
      const running =
        !!row.status &&
        LIVE_STATUSES.includes(row.status) &&
        !!row.currentPeriodEnd &&
        row.currentPeriodEnd > now;
      const remote = running
        ? await this.attempt('take back', row, (id) => this.stripe.setCancelAtPeriodEnd(id, false))
        : null;
      await this.prisma.subscription.update({
        where: { id: row.id },
        data: { ...(remote ? subscriptionColumns(remote) : {}), canceledByDeletion: false },
      });
    }
  }

  /**
   * Before the purge erases a site or an account for good: ends at once what still runs at Stripe.
   * False when a subscription that would renew couldn't be cancelled, or an extra design's invoice
   * item couldn't be deleted: the purge then leaves this site or account for the next day, since
   * erasing it would lose the Stripe ids.
   */
  async beforePurge(where: { siteId: string } | { clientId: string }): Promise<boolean> {
    let safe = true;
    // Extra AI designs never invoiced: deleted at Stripe first, so the immediate cancellation
    // leaves nothing to bill later (step 47, spec § 7).
    const siteIds =
      'siteId' in where
        ? [where.siteId]
        : (
            await this.prisma.site.findMany({
              where: { clientId: where.clientId },
              select: { id: true },
            })
          ).map((site) => site.id);
    for (const siteId of siteIds) {
      if (!(await this.extra.beforePurge(siteId))) safe = false;
    }
    const rows = await this.prisma.subscription.findMany({
      where: { ...where, stripeSubscriptionId: { not: null }, status: { in: LIVE_STATUSES } },
    });
    for (const row of rows) {
      const remote = await this.attempt('end', row, (id) => this.stripe.cancelNow(id));
      if (remote) {
        await this.prisma.subscription.update({
          where: { id: row.id },
          data: subscriptionColumns(remote),
        });
      } else if (!row.cancelAtPeriodEnd) {
        safe = false;
      }
    }
    return safe;
  }

  /** One Stripe call about a row's subscription; null (logged) when it fails. */
  private async attempt(
    what: string,
    row: Subscription,
    call: (subscriptionId: string) => Promise<ProviderSubscription>,
  ): Promise<ProviderSubscription | null> {
    try {
      return await call(row.stripeSubscriptionId as string);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Subscription ${row.stripeSubscriptionId}: ${what} failed (${reason})`);
      return null;
    }
  }
}

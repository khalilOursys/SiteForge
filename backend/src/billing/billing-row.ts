import {
  isBillingInterval,
  isSiteBlocked,
  NO_EXTRA_DESIGNS,
  siteBillingState,
  type AdminSiteBilling,
  type BillingInterval,
  type ExtraDesignsSummary,
  type SiteBillingRow,
  type SiteBillingSummary,
} from '@siteforge/shared';
import type { Subscription } from '../generated/prisma/client';

/** The columns a site's billing state is computed from. */
export const billingStateSelect = {
  trialEndsAt: true,
  status: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
} as const;

/** The columns the admin panel shows. */
export const adminBillingSelect = {
  ...billingStateSelect,
  interval: true,
  stripeSubscriptionId: true,
} as const;

type StateColumns = Pick<Subscription, keyof typeof billingStateSelect>;

/** The row `siteBillingState()` reads. */
export function billingRowOf(sub: StateColumns | null): SiteBillingRow | null {
  if (!sub) return null;
  return {
    trialEndsAt: sub.trialEndsAt,
    providerStatus: sub.status,
    currentPeriodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
  };
}

/** Whether a published site is blocked for its unpaid subscription (T093). */
export function isBlocked(sub: StateColumns | null, now = new Date()): boolean {
  return isSiteBlocked(billingRowOf(sub), now);
}

/** The dashboard card's billing summary (T091), with the extra AI designs (step 47, T095). */
export function billingSummaryOf(
  sub: StateColumns | null,
  now = new Date(),
  extraDesigns: ExtraDesignsSummary = NO_EXTRA_DESIGNS,
): SiteBillingSummary {
  return {
    state: siteBillingState(billingRowOf(sub), now),
    trialEndsAt: sub?.trialEndsAt.toISOString() ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
    extraDesigns,
  };
}

export function intervalOf(value: string | null | undefined): BillingInterval | null {
  return isBillingInterval(value) ? value : null;
}

/** A site's billing on the admin panel: read-only, with Stripe's reference. */
export function adminBillingOf(
  sub: Pick<Subscription, keyof typeof adminBillingSelect> | null,
  now = new Date(),
  extraDesigns: ExtraDesignsSummary = NO_EXTRA_DESIGNS,
): AdminSiteBilling {
  return {
    ...billingSummaryOf(sub, now, extraDesigns),
    interval: intervalOf(sub?.interval),
    subscriptionReference: sub?.stripeSubscriptionId ?? null,
  };
}

import { Injectable, Logger } from '@nestjs/common';
import {
  extraDesignRefusalOf,
  NO_EXTRA_DESIGNS,
  siteBillingState,
  type BillingState,
  type ExtraDesignPrice,
  type ExtraDesignRefusal,
  type ExtraDesignsSummary,
} from '@siteforge/shared';
import type { DesignBilling } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { billingRowOf, billingStateSelect } from './billing-row';
import { BillingNotConfiguredError, StripeGateway } from './stripe.gateway';

/** The billing values of an extra (charged) design. */
const EXTRA: DesignBilling[] = ['pending', 'invoiced', 'paid'];

/** What `quote()` answers before an extra design: its price, or why it is refused. */
export interface ExtraDesignQuote {
  price: ExtraDesignPrice | null;
  refusal: ExtraDesignRefusal | null;
}

/**
 * The extra AI designs' billing (step 47, T095, spec docs/spec/abonnement.md § 7, decisions
 * `paid-design-*`): from a site's 4th successful design, each one costs the Stripe price
 * `STRIPE_PRICE_EXTRA_DESIGN` and goes on the site's subscription invoice, never as a separate
 * payment. A ready extra design is `pending`; with a running subscription it becomes a Stripe
 * invoice item (`invoiced`) for the next renewal; before the first payment, « Payer » takes the
 * pending ones into its Checkout session; both become `paid` with the signed webhooks.
 *
 * In the billing core module (Prisma and Stripe only), so the designs module uses it without a
 * cycle. Stripe failures never lose a design or charge twice: it stays `pending` and is retried
 * (next design, next `GET …/billing`, the daily 3 a.m. job).
 */
@Injectable()
export class ExtraDesignsService {
  private readonly logger = new Logger(ExtraDesignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeGateway,
  ) {}

  /** The site's billing state (spec § 3). */
  async stateOf(siteId: string, now = new Date()): Promise<BillingState> {
    const sub = await this.prisma.subscription.findUnique({
      where: { siteId },
      select: billingStateSelect,
    });
    return siteBillingState(billingRowOf(sub), now);
  }

  /** The extra design's price from Stripe; null (logged) when it isn't configured or Stripe fails. */
  async price(): Promise<ExtraDesignPrice | null> {
    if (!this.stripe.isConfigured()) return null;
    try {
      const { amountCents, currency } = await this.stripe.extraDesignPrice();
      return { amountCents, currency };
    } catch (error) {
      if (error instanceof BillingNotConfiguredError) {
        this.logger.warn(`Extra design price unavailable: ${error.message}`);
      } else {
        this.logger.error(`Extra design price unavailable: ${String(error)}`);
      }
      return null;
    }
  }

  /**
   * Before an extra design (decision `paid-design-states`): refused in `past_due`, `canceled` and
   * `blocked`, or when the price can't be read (`unavailable`: never a design without a known
   * price); otherwise its price.
   */
  async quote(siteId: string, now = new Date()): Promise<ExtraDesignQuote> {
    const refusal = extraDesignRefusalOf(await this.stateOf(siteId, now));
    if (refusal) return { price: null, refusal };
    const price = await this.price();
    return price ? { price, refusal: null } : { price: null, refusal: 'unavailable' };
  }

  /** Each site's extra designs (ready ones only: a failed design is never charged). */
  async summaries(siteIds: string[]): Promise<Map<string, ExtraDesignsSummary>> {
    const result = new Map<string, ExtraDesignsSummary>();
    if (!siteIds.length) return result;
    const rows = await this.prisma.siteDesign.findMany({
      where: { siteId: { in: siteIds }, status: 'ready', billing: { in: EXTRA } },
      select: { siteId: true, billing: true, priceCents: true, currency: true, readyAt: true },
      orderBy: { readyAt: 'asc' },
    });
    for (const row of rows) {
      const summary = { ...(result.get(row.siteId) ?? NO_EXTRA_DESIGNS) };
      if (row.billing === 'paid') summary.paid += 1;
      else {
        summary.toBill += 1;
        summary.toBillCents += row.priceCents ?? 0;
        if (row.billing === 'invoiced') summary.invoiced += 1;
      }
      // The latest one's price (rows in order).
      if (row.priceCents !== null) {
        summary.unitAmountCents = row.priceCents;
        summary.currency = row.currency;
      }
      result.set(row.siteId, summary);
    }
    return result;
  }

  async summaryOf(siteId: string): Promise<ExtraDesignsSummary> {
    return (await this.summaries([siteId])).get(siteId) ?? { ...NO_EXTRA_DESIGNS };
  }

  /**
   * With a running subscription (`active`), puts the site's `pending` designs on its next invoice
   * as Stripe invoice items (spec § 7). A design that an earlier Checkout page carries is left to
   * that page while it is open, marked paid if it was paid, and freed if it expired. Never throws:
   * a design Stripe didn't take stays `pending` for the next try.
   */
  async pushPending(siteId: string, now = new Date()): Promise<void> {
    const pending = await this.prisma.siteDesign.findMany({
      where: { siteId, status: 'ready', billing: 'pending' },
      orderBy: { readyAt: 'asc' },
    });
    if (!pending.length || !this.stripe.isConfigured()) return;
    const sub = await this.prisma.subscription.findUnique({
      where: { siteId },
      include: { client: { select: { stripeCustomerId: true } } },
    });
    const customerId = sub?.client.stripeCustomerId;
    if (!sub?.stripeSubscriptionId || !customerId) return;
    if (siteBillingState(billingRowOf(sub), now) !== 'active') return;
    const subscriptionId = sub.stripeSubscriptionId;

    try {
      const free = await this.settleCheckouts(pending.map((d) => d.stripeCheckoutSessionId));
      const ready = pending.filter(
        (d) => !d.stripeCheckoutSessionId || free.has(d.stripeCheckoutSessionId),
      );
      if (!ready.length) return;
      const { id: priceId } = await this.stripe.extraDesignPrice();
      // A retry after Stripe forgot the idempotency key (about 24 h) finds the item it made.
      const existing = await this.stripe.pendingDesignInvoiceItems(customerId);
      for (const design of ready) {
        const itemId =
          existing.get(design.id) ??
          (await this.stripe.createDesignInvoiceItem({
            customerId,
            subscriptionId,
            priceId,
            designId: design.id,
            siteId,
          }));
        await this.prisma.siteDesign.updateMany({
          where: { id: design.id, billing: 'pending' },
          data: { billing: 'invoiced', stripeInvoiceItemId: itemId, stripeCheckoutSessionId: null },
        });
        this.logger.log(
          `Site ${siteId}: design ${design.id} added to the next invoice (${itemId})`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Site ${siteId}: extra designs not sent to Stripe (${error instanceof Error ? error.message : String(error)}); retried later`,
      );
    }
  }

  /**
   * The Checkout sessions that earlier « Payer » pages opened with pending designs: a paid one
   * marks its designs paid (its webhook was missed), an open one keeps them, an expired one frees
   * them. Returns the freed session ids.
   */
  private async settleCheckouts(ids: (string | null)[]): Promise<Set<string>> {
    const free = new Set<string>();
    for (const id of new Set(ids.filter((x): x is string => !!x))) {
      const status = await this.stripe.checkoutStatus(id);
      if (status === 'complete') await this.onCheckoutCompleted(id);
      else if (status === 'expired') free.add(id);
    }
    return free;
  }

  /** The daily job (3 a.m.): every site with pending designs and a running subscription. */
  async pushAllPending(now = new Date()): Promise<void> {
    const sites = await this.prisma.siteDesign.findMany({
      where: { status: 'ready', billing: 'pending', site: { subscription: { isNot: null } } },
      distinct: ['siteId'],
      select: { siteId: true },
    });
    for (const { siteId } of sites) await this.pushPending(siteId, now);
  }

  /**
   * « Payer » (first payment, or again after the subscription ended): the site's designs to bill
   * that go into this Checkout session. Earlier sessions still open are expired (a design is never
   * on two payable pages), a paid one marks its designs paid. Lines left on an ended subscription
   * that Stripe never invoiced are deleted there and go into this page instead (spec § 7).
   */
  async forCheckout(siteId: string): Promise<{ designIds: string[]; priceId: string | null }> {
    const invoiced = await this.prisma.siteDesign.findMany({
      where: { siteId, status: 'ready', billing: 'invoiced', stripeInvoiceItemId: { not: null } },
    });
    for (const design of invoiced) {
      const state = await this.stripe.invoiceItemState(design.stripeInvoiceItemId as string);
      if (state.paid) {
        await this.markPaid({ id: design.id });
      } else if (state.deleted || !state.invoiceId) {
        if (!state.deleted)
          await this.stripe.deleteInvoiceItem(design.stripeInvoiceItemId as string);
        await this.prisma.siteDesign.update({
          where: { id: design.id },
          data: { billing: 'pending', stripeInvoiceItemId: null },
        });
      }
      // On an unpaid final invoice: owed there, Stripe still collects it; left as it is.
    }

    const pending = await this.prisma.siteDesign.findMany({
      where: { siteId, status: 'ready', billing: 'pending' },
      select: { id: true, stripeCheckoutSessionId: true },
    });
    for (const id of new Set(pending.map((d) => d.stripeCheckoutSessionId).filter(Boolean))) {
      const status = await this.stripe.checkoutStatus(id as string);
      if (status === 'complete') await this.onCheckoutCompleted(id as string);
      else if (status === 'open') await this.stripe.expireCheckout(id as string);
    }
    const left = await this.prisma.siteDesign.findMany({
      where: { siteId, status: 'ready', billing: 'pending' },
      select: { id: true },
    });
    if (!left.length) return { designIds: [], priceId: null };
    const { id: priceId } = await this.stripe.extraDesignPrice();
    return { designIds: left.map((d) => d.id), priceId };
  }

  /** The Checkout session now carries these designs (only those still pending). */
  async attachCheckout(designIds: string[], sessionId: string): Promise<void> {
    if (!designIds.length) return;
    await this.prisma.siteDesign.updateMany({
      where: { id: { in: designIds }, billing: 'pending' },
      data: { stripeCheckoutSessionId: sessionId },
    });
  }

  /**
   * `checkout.session.completed`: exactly the designs this session carried are paid; those made
   * after it opened stay pending, for the next invoice. A replay changes nothing.
   */
  async onCheckoutCompleted(sessionId: string): Promise<number> {
    const count = await this.markPaid({ stripeCheckoutSessionId: sessionId, billing: 'pending' });
    if (count) this.logger.log(`Checkout ${sessionId}: ${count} extra design(s) paid`);
    return count;
  }

  /**
   * `invoice.paid` for a site's subscription: its invoiced designs whose item is on a paid invoice
   * are paid (read from Stripe, so it doesn't matter which invoice the event is about).
   */
  async onInvoicePaid(siteId: string): Promise<void> {
    const invoiced = await this.prisma.siteDesign.findMany({
      where: { siteId, billing: 'invoiced', stripeInvoiceItemId: { not: null } },
      select: { id: true, stripeInvoiceItemId: true },
    });
    for (const design of invoiced) {
      const state = await this.stripe.invoiceItemState(design.stripeInvoiceItemId as string);
      if (state.paid) await this.markPaid({ id: design.id, billing: 'invoiced' });
    }
    // A subscription that just became active takes what waited (made after its Checkout opened).
    await this.pushPending(siteId);
  }

  /**
   * Before the purge (step 22): the site's lines that Stripe never invoiced are deleted there, so
   * the immediate cancellation leaves nothing to bill later (spec § 7). False when Stripe failed.
   */
  async beforePurge(siteId: string): Promise<boolean> {
    const invoiced = await this.prisma.siteDesign.findMany({
      where: { siteId, billing: 'invoiced', stripeInvoiceItemId: { not: null } },
      select: { id: true, stripeInvoiceItemId: true },
    });
    let safe = true;
    for (const design of invoiced) {
      try {
        const state = await this.stripe.invoiceItemState(design.stripeInvoiceItemId as string);
        if (!state.invoiceId && !state.deleted) {
          await this.stripe.deleteInvoiceItem(design.stripeInvoiceItemId as string);
        }
      } catch (error) {
        safe = false;
        this.logger.error(
          `Design ${design.id}: invoice item not deleted before the purge (${String(error)})`,
        );
      }
    }
    return safe;
  }

  private async markPaid(where: {
    id?: string;
    stripeCheckoutSessionId?: string;
    billing?: DesignBilling;
  }): Promise<number> {
    const { billing, ...rest } = where;
    const { count } = await this.prisma.siteDesign.updateMany({
      where: { ...rest, status: 'ready', billing: billing ?? { in: ['pending', 'invoiced'] } },
      data: { billing: 'paid', paidAt: new Date() },
    });
    return count;
  }
}

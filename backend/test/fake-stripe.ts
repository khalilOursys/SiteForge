import { randomUUID } from 'node:crypto';
import type { BillingInterval } from '@siteforge/shared';
import {
  BillingNotConfiguredError,
  StripeGateway,
  type CheckoutStatus,
  type InvoiceItemState,
  type ProviderSubscription,
  type ResolvedOneTimePrice,
  type ResolvedPrice,
} from '../src/billing/stripe.gateway';
import type { PackType } from '../src/generated/prisma/client';

/** One invoice item of the fake: an extra AI design on a subscription (step 47). */
export interface FakeInvoiceItem {
  id: string;
  customerId: string;
  subscriptionId: string;
  priceId: string;
  designId: string;
  siteId: string;
  /** The invoice it was put on (null: pending). */
  invoiceId: string | null;
  deleted: boolean;
}

/** One Checkout session of the fake, with what it would charge. */
export interface FakeCheckout {
  id: string;
  customerId: string;
  priceId: string;
  siteId: string;
  successUrl: string;
  cancelUrl: string;
  extraDesigns?: { priceId: string; quantity: number } | null;
  status: CheckoutStatus;
}

/**
 * Stripe without the network (steps 45 and 47): prices, customers, Checkout sessions,
 * subscriptions and invoice items in memory. The e2e tests put it in place of `StripeGateway`;
 * the webhook signatures stay real (the parent's `parseWebhook()`).
 */
export class FakeStripeGateway extends StripeGateway {
  readonly subscriptions = new Map<string, ProviderSubscription>();
  readonly checkouts: FakeCheckout[] = [];
  readonly invoiceItems = new Map<string, FakeInvoiceItem>();
  readonly paidInvoices = new Set<string>();
  customersCreated = 0;
  /** Calls that created an invoice item (an idempotent replay counts too). */
  invoiceItemCalls = 0;
  /** The extra AI design's price; null: `STRIPE_PRICE_EXTRA_DESIGN` not set. */
  extraPrice: ResolvedOneTimePrice | null = {
    id: 'price_extra_design',
    amountCents: 100,
    currency: 'eur',
  };
  /** Makes the next `retrieveSubscription()` throw (a Stripe outage while handling a webhook). */
  failNextRetrieve = false;
  /** Every change of a subscription fails (Stripe is down). */
  down = false;
  /** Invoice item calls fail (Stripe is down for them). */
  invoiceItemsDown = false;

  isConfigured(): boolean {
    return true;
  }

  async price(pack: PackType, interval: BillingInterval): Promise<ResolvedPrice> {
    const amountCents = (pack === 'ecommerce' ? 4000 : 2000) * (interval === 'year' ? 10 : 1);
    return { id: `price_${pack}_${interval}`, interval, amountCents, currency: 'eur' };
  }

  async extraDesignPrice(): Promise<ResolvedOneTimePrice> {
    if (!this.extraPrice)
      throw new BillingNotConfiguredError('STRIPE_PRICE_EXTRA_DESIGN is not set');
    return this.extraPrice;
  }

  async createCustomer(): Promise<string> {
    this.customersCreated += 1;
    return `cus_e2e_${randomUUID().slice(0, 8)}`;
  }

  async createCheckout(
    input: Omit<FakeCheckout, 'id' | 'status'> & { clientId: string },
  ): Promise<{ id: string; url: string }> {
    const id = `cs_test_${randomUUID().slice(0, 12)}`;
    this.checkouts.push({ ...input, id, status: 'open' });
    return { id, url: `https://checkout.stripe.test/c/pay/${id}` };
  }

  async checkoutStatus(id: string): Promise<CheckoutStatus> {
    return this.checkouts.find((c) => c.id === id)?.status ?? 'expired';
  }

  async expireCheckout(id: string): Promise<void> {
    const session = this.checkouts.find((c) => c.id === id);
    if (session?.status === 'open') session.status = 'expired';
  }

  async createPortal(customerId: string): Promise<string> {
    return `https://billing.stripe.test/p/session/${customerId}`;
  }

  async retrieveSubscription(id: string): Promise<ProviderSubscription> {
    if (this.failNextRetrieve) {
      this.failNextRetrieve = false;
      throw new Error('Stripe is down');
    }
    const sub = this.subscriptions.get(id);
    if (!sub) throw new Error(`No such subscription: ${id}`);
    return sub;
  }

  private change(id: string, patch: Partial<ProviderSubscription>): ProviderSubscription {
    if (this.down) throw new Error('Stripe is down');
    const sub = this.subscriptions.get(id);
    if (!sub) throw new Error(`No such subscription: ${id}`);
    const changed = { ...sub, ...patch };
    this.subscriptions.set(id, changed);
    return changed;
  }

  async setCancelAtPeriodEnd(id: string, cancel: boolean): Promise<ProviderSubscription> {
    return this.change(id, { cancelAtPeriodEnd: cancel });
  }

  async cancelNow(id: string): Promise<ProviderSubscription> {
    return this.change(id, { status: 'canceled', cancelAtPeriodEnd: false });
  }

  /** Like Stripe's idempotency key `extra-design-<id>`: the same design gives the same item. */
  async createDesignInvoiceItem(input: {
    customerId: string;
    subscriptionId: string;
    priceId: string;
    designId: string;
    siteId: string;
  }): Promise<string> {
    if (this.invoiceItemsDown) throw new Error('Stripe is down');
    this.invoiceItemCalls += 1;
    const same = [...this.invoiceItems.values()].find((i) => i.designId === input.designId);
    if (same) return same.id;
    const id = `ii_${randomUUID().slice(0, 12)}`;
    this.invoiceItems.set(id, { ...input, id, invoiceId: null, deleted: false });
    return id;
  }

  async pendingDesignInvoiceItems(customerId: string): Promise<Map<string, string>> {
    if (this.invoiceItemsDown) throw new Error('Stripe is down');
    return new Map(
      [...this.invoiceItems.values()]
        .filter((i) => i.customerId === customerId && !i.invoiceId && !i.deleted)
        .map((i) => [i.designId, i.id]),
    );
  }

  async invoiceItemState(id: string): Promise<InvoiceItemState> {
    if (this.invoiceItemsDown) throw new Error('Stripe is down');
    const item = this.invoiceItems.get(id);
    if (!item || item.deleted) return { invoiceId: null, paid: false, deleted: true };
    return {
      invoiceId: item.invoiceId,
      paid: !!item.invoiceId && this.paidInvoices.has(item.invoiceId),
      deleted: false,
    };
  }

  async deleteInvoiceItem(id: string): Promise<void> {
    if (this.invoiceItemsDown) throw new Error('Stripe is down');
    const item = this.invoiceItems.get(id);
    if (!item || item.invoiceId) throw new Error(`Invoice item ${id} can't be deleted`);
    item.deleted = true;
  }

  /** The subscription's renewal: its pending items go on a new invoice, paid or not. */
  renew(subscriptionId: string, paid = true): { invoiceId: string; items: FakeInvoiceItem[] } {
    const invoiceId = `in_${randomUUID().slice(0, 12)}`;
    const items = [...this.invoiceItems.values()].filter(
      (i) => i.subscriptionId === subscriptionId && !i.invoiceId && !i.deleted,
    );
    for (const item of items) item.invoiceId = invoiceId;
    if (paid) this.paidInvoices.add(invoiceId);
    return { invoiceId, items };
  }

  /** The pending (not invoiced, not deleted) items of a subscription. */
  pendingItemsOf(subscriptionId: string): FakeInvoiceItem[] {
    return [...this.invoiceItems.values()].filter(
      (i) => i.subscriptionId === subscriptionId && !i.invoiceId && !i.deleted,
    );
  }
}

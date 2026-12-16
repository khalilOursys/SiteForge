import { randomUUID } from 'node:crypto';
import type { BillingInterval } from '@siteforge/shared';
import {
  BillingNotConfiguredError,
  StripeGateway,
  type CheckoutInput,
  type CheckoutSessionState,
  type CheckoutStatus,
  type CreatedCheckout,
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
  ui: 'elements' | 'hosted';
  customerId: string;
  priceId: string;
  siteId: string;
  clientId: string;
  /** `elements` (step 50): where a bank's 3-D Secure page comes back to. */
  returnUrl?: string;
  /** `hosted`: Stripe's page's two return urls. */
  successUrl?: string;
  cancelUrl?: string;
  extraDesigns?: { priceId: string; quantity: number } | null;
  status: CheckoutStatus;
  /** The subscription its payment created (set by a test when it « pays » it). */
  subscriptionId?: string | null;
  clientSecret?: string;
  totalCents: number;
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

  /** The fake's amount of a price id (`price_<pack>_<interval>` or the extra design's). */
  private amountOf(priceId: string): number {
    if (this.extraPrice && priceId === this.extraPrice.id) return this.extraPrice.amountCents;
    const [, pack, interval] = priceId.split('_');
    return (pack === 'ecommerce' ? 4000 : 2000) * (interval === 'year' ? 10 : 1);
  }

  async createCheckout(input: CheckoutInput): Promise<CreatedCheckout> {
    const id = `cs_test_${randomUUID().slice(0, 12)}`;
    const lines = [
      {
        priceId: input.priceId,
        description: 'Abonnement',
        quantity: 1,
        amountCents: this.amountOf(input.priceId),
      },
    ];
    if (input.extraDesigns && input.extraDesigns.quantity > 0) {
      const { priceId, quantity } = input.extraDesigns;
      lines.push({
        priceId,
        description: 'Design IA supplémentaire',
        quantity,
        amountCents: this.amountOf(priceId) * quantity,
      });
    }
    const totalCents = lines.reduce((sum, l) => sum + l.amountCents, 0);
    const created = { id, lines, totalCents, currency: 'eur' };
    if (input.ui === 'elements') {
      const clientSecret = `${id}_secret_${randomUUID().slice(0, 8)}`;
      this.checkouts.push({ ...input, id, status: 'open', clientSecret, totalCents });
      return { ...created, ui: 'elements', clientSecret };
    }
    this.checkouts.push({ ...input, id, status: 'open', totalCents });
    return { ...created, ui: 'hosted', url: `https://checkout.stripe.test/c/pay/${id}` };
  }

  async checkoutStatus(id: string): Promise<CheckoutStatus> {
    return (await this.checkoutSession(id)).status;
  }

  async checkoutSession(id: string): Promise<CheckoutSessionState> {
    const session = this.checkouts.find((c) => c.id === id);
    return {
      status: session?.status ?? 'expired',
      subscriptionId: session?.status === 'complete' ? (session.subscriptionId ?? null) : null,
    };
  }

  /** The fake's publishable key (step 50): the real gateway's check would refuse a secret key. */
  publishableKey(): string {
    return 'pk_test_e2eFakePublishableKey';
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

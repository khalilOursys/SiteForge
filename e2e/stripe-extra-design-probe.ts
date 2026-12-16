// Step 47 part B (T095): what Stripe really does with an extra AI design's pending invoice item
// (docs/spec/abonnement.md § 7), checked in TEST mode with a test clock, so a month passes in seconds:
//   1. renewal: an active subscription + 1 pending invoice item → the renewal invoice holds both
//      lines in one total and is paid in one charge;
//   2. cancelled at the period's end (portal, site deletion): the pending item is billed on the
//      subscription's last invoice (the spec's open point).
// Needs STRIPE_SECRET_KEY (sk_test_… or rk_test_…), STRIPE_PRICE_SHOWCASE_MONTHLY and STRIPE_PRICE_EXTRA_DESIGN in
// backend/.env. Each case runs on its own test clock, deleted at the end with its customers.
//
//   npx tsx e2e/stripe-extra-design-probe.ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import Stripe from 'stripe';

const env = parse(readFileSync(path.join(import.meta.dirname, '..', 'backend', '.env')));
const key = env.STRIPE_SECRET_KEY ?? '';
if (!/^(sk|rk)_test_/.test(key)) throw new Error('A test-mode STRIPE_SECRET_KEY is required.');
const stripe = new Stripe(key);

/** A `price_…` id, or a `prod_…` id's default price, as the server resolves them. */
async function priceOf(value: string | undefined): Promise<Stripe.Price> {
  if (!value) throw new Error('Missing price in backend/.env');
  if (value.startsWith('price_')) return stripe.prices.retrieve(value);
  const product = await stripe.products.retrieve(value);
  const id =
    typeof product.default_price === 'string' ? product.default_price : product.default_price?.id;
  if (!id) throw new Error(`No default price on ${value}`);
  return stripe.prices.retrieve(id);
}

const DAY = 86_400;

async function advance(clockId: string, to: number): Promise<void> {
  await stripe.testHelpers.testClocks.advance(clockId, { frozen_time: to });
  for (let i = 0; i < 120; i++) {
    const clock = await stripe.testHelpers.testClocks.retrieve(clockId);
    if (clock.status === 'ready') return;
    if (clock.status === 'internal_failure') throw new Error('Test clock failed');
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error('Test clock still advancing after 4 minutes');
}

const euros = (cents: number | null | undefined) => `${((cents ?? 0) / 100).toFixed(2)} €`;

function describe(invoice: Stripe.Invoice): string {
  const lines = invoice.lines.data.map((line) => {
    const item = line.parent?.invoice_item_details?.invoice_item;
    return `    - ${line.description} × ${line.quantity ?? 1}: ${euros(line.amount)}${item ? ` (${item})` : ''}`;
  });
  return [
    `  ${invoice.id} ${invoice.billing_reason} status=${invoice.status} total=${euros(invoice.total)} paid=${euros(invoice.amount_paid)}`,
    ...lines,
  ].join('\n');
}

/** A customer on a new test clock, with the test card, subscribed to the monthly showcase price. */
async function subscribed(name: string, plan: Stripe.Price) {
  const now = Math.floor(Date.now() / 1000);
  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: now, name });
  const customer = await stripe.customers.create({
    test_clock: clock.id,
    email: `probe-${clock.id}@siteforge.test`,
    payment_method: 'pm_card_visa',
    invoice_settings: { default_payment_method: 'pm_card_visa' },
  });
  // `pm_card_visa` attached above becomes a real pm_… id: read it back for the default.
  const methods = await stripe.paymentMethods.list({ customer: customer.id, type: 'card' });
  await stripe.customers.update(customer.id, {
    invoice_settings: { default_payment_method: methods.data[0].id },
  });
  const subscription = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: plan.id }],
  });
  return { clock, customer, subscription, start: now };
}

async function invoicesOf(subscription: string): Promise<Stripe.Invoice[]> {
  const list = await stripe.invoices.list({ subscription, limit: 10 });
  return list.data.sort((a, b) => a.created - b.created);
}

async function main(): Promise<void> {
  const plan = await priceOf(env.STRIPE_PRICE_SHOWCASE_MONTHLY);
  const extra = await priceOf(env.STRIPE_PRICE_EXTRA_DESIGN);
  console.log(
    `Plan ${euros(plan.unit_amount)}/${plan.recurring?.interval}, extra design ${euros(extra.unit_amount)} (${extra.type}, ${extra.tax_behavior})`,
  );
  const failures: string[] = [];
  const clocks: string[] = [];
  try {
    // 1. Renewal of an active subscription with one pending extra design.
    const a = await subscribed('step47-renewal', plan);
    clocks.push(a.clock.id);
    const itemA = await stripe.invoiceItems.create(
      {
        customer: a.customer.id,
        subscription: a.subscription.id,
        pricing: { price: extra.id },
        metadata: { siteforge_design_id: 'probe-renewal' },
      },
      { idempotencyKey: `probe-${a.clock.id}` },
    );
    const preview = await stripe.invoices.createPreview({ subscription: a.subscription.id });
    console.log('1. Upcoming invoice (preview):');
    console.log(describe(preview as Stripe.Invoice));
    await advance(a.clock.id, a.start + 32 * DAY);
    const renewal = (await invoicesOf(a.subscription.id)).find(
      (inv) => inv.billing_reason === 'subscription_cycle',
    );
    if (!renewal) failures.push('1: no renewal invoice');
    else {
      console.log('1. Renewal invoice:');
      console.log(describe(renewal));
      const hasItem = renewal.lines.data.some(
        (line) => line.parent?.invoice_item_details?.invoice_item === itemA.id,
      );
      if (!hasItem) failures.push('1: the invoice item is not on the renewal invoice');
      if (renewal.status !== 'paid') failures.push(`1: renewal invoice ${renewal.status}`);
      if (renewal.total !== (plan.unit_amount ?? 0) + (extra.unit_amount ?? 0))
        failures.push(`1: renewal total ${euros(renewal.total)}`);
    }

    // 2. Cancelled at the period's end with one pending extra design.
    const b = await subscribed('step47-cancel-at-period-end', plan);
    clocks.push(b.clock.id);
    const itemB = await stripe.invoiceItems.create({
      customer: b.customer.id,
      subscription: b.subscription.id,
      pricing: { price: extra.id },
      metadata: { siteforge_design_id: 'probe-cancel' },
    });
    await stripe.subscriptions.update(b.subscription.id, { cancel_at_period_end: true });
    await advance(b.clock.id, b.start + 32 * DAY);
    const ended = await stripe.subscriptions.retrieve(b.subscription.id);
    const invoicesB = await invoicesOf(b.subscription.id);
    console.log(`2. Subscription after its period: ${ended.status}; invoices:`);
    for (const inv of invoicesB) console.log(describe(inv));
    const billed = invoicesB.find((inv) =>
      inv.lines.data.some((line) => line.parent?.invoice_item_details?.invoice_item === itemB.id),
    );
    const item = await stripe.invoiceItems.retrieve(itemB.id).catch(() => null);
    console.log(`2. Invoice item afterwards: invoice=${item?.invoice ?? 'none'}`);
    if (!billed) failures.push('2: the pending item was not billed on a final invoice');
    else if (billed.status !== 'paid') failures.push(`2: final invoice ${billed.status}`);
  } finally {
    for (const id of clocks) await stripe.testHelpers.testClocks.del(id).catch(() => undefined);
  }
  if (failures.length) {
    console.log(`\nNOT AS THE SPEC SAYS:\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
  } else console.log('\nBoth cases match docs/spec/abonnement.md § 7.');
}

await main();

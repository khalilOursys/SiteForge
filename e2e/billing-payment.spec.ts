import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  extraDesignsToBillLabel,
  PAYMENT_FORM_MESSAGES,
  type ExtraDesignPrice,
  type ExtraDesignsSummary,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import { parse } from 'dotenv';
import Stripe from 'stripe';
import { e2eDatabase } from './db';
import { auditScreen, buildSite, finishAndPublish, signUp } from './flows';
import { answer3ds, fillCard, modalShot, paymentDialog } from './pay-flows';

// Step 45 (T092): a real payment in Stripe's TEST mode, from « Payer » to the active subscription
// confirmed by the signed webhook, then Stripe's portal. Since step 50 (T100) the payment is made in
// SiteForge's own modal (Stripe's Payment Element), with 3-D Secure cards; never on
// checkout.stripe.com. Opt-in, because it needs the Stripe test keys of backend/.env and, in another
// terminal, `stripe listen --all-snapshot --forward-to localhost:3201/api/webhooks/billing`
// (its whsec_… as STRIPE_WEBHOOK_SECRET): STRIPE_PAYMENT=1 npx playwright test billing-payment
test.skip(!process.env.STRIPE_PAYMENT, 'Set STRIPE_PAYMENT=1 with `stripe listen` running.');
// Stripe's frames at 375 px: see pay-modal.spec.ts (Chromium's emulated pixel ratio 2 halves them).
test.use({ deviceScaleFactor: 1 });

/** Each test's own client address, so the sign-up rate limit doesn't stop the second one. */
async function ownAddress(page: Page, testInfo: TestInfo, network: number): Promise<void> {
  await page.route('**/api/**', (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        'x-forwarded-for': `10.${network}.${testInfo.project.name.length}.${Date.now() % 250}`,
      },
    }),
  );
}

/** Pays in the modal with a test card; the page never goes to Stripe's hosted page. */
async function payInModal(page: Page, number: string): Promise<void> {
  const dialog = paymentDialog(page);
  await fillCard(dialog, number);
  await dialog.getByRole('button', { name: /^Payer \d/ }).click();
  expect(page.url()).not.toMatch(/checkout\.stripe\.com/);
}

test('a test card payment makes the subscription active; the portal cancels and resumes it', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(8 * 60_000);
  await ownAddress(page, testInfo, 46);
  await signUp(page, testInfo, 'vitrine');
  await buildSite(page, testInfo, 'vitrine');
  await finishAndPublish(page, testInfo, 'vitrine');

  const panel = page.getByRole('region', { name: 'Abonnement' });
  await expect(panel.getByText(/Essai gratuit/)).toBeVisible();
  const siteId = ((await (await page.request.get('/api/sites')).json()) as { id: string }[])[0].id;
  await panel.getByRole('button', { name: 'Payer' }).click();
  const dialog = paymentDialog(page);
  await expect(dialog.getByRole('button', { name: /^Payer \d/ })).toBeEnabled({ timeout: 60_000 });

  // A 3-D Secure card whose check fails: the French message in the modal, nothing charged.
  await payInModal(page, '4000 0027 6000 3184');
  await answer3ds(page, false);
  // Stripe's own French message (no decline code for a failed check).
  await expect(dialog.getByRole('alert')).toHaveText(/authentifier votre moyen de paiement/, {
    timeout: 60_000,
  });
  await modalShot(page, testInfo, '50-pay-3ds-echec');
  // The same card, the check passed: paid without leaving the builder.
  await payInModal(page, '4000 0027 6000 3184');
  await answer3ds(page, true);
  await expect(dialog.getByText(PAYMENT_FORM_MESSAGES.success)).toBeVisible({ timeout: 60_000 });
  expect(page.url()).toMatch(/localhost:3200/);
  await auditScreen(page, testInfo, '50-pay-success');
  await modalShot(page, testInfo, '50-pay-success');
  await dialog.getByRole('button', { name: 'Terminé' }).click();
  await expect(dialog).toHaveCount(0);

  // Step 8 waits for the webhook, then shows the running subscription.
  await expect(panel.getByText('Abonnement actif')).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/prochain renouvellement le/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Gérer mon abonnement' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Payer' })).toHaveCount(0);
  await auditScreen(page, testInfo, 'b08-abonnement-actif');

  // « Gérer mon abonnement »: Stripe's portal (its settings saved once in the test dashboard).
  // Cancelled there, the site stays online until the end of the paid period; taken back, it renews.
  const toPortal = async () => {
    await panel.getByRole('button', { name: 'Gérer mon abonnement' }).click();
    await page.waitForURL(/billing\.stripe\.com/, { timeout: 60_000 });
    // The portal lists the customer's subscriptions first: open this site's one.
    await page.locator('main a[href*="/subscriptions/sub_"]').first().click();
  };
  const portalMain = page.locator('main');
  const backToStep8 = async (expected: RegExp) => {
    await page.getByTestId('return-url-link').filter({ visible: true }).first().click();
    await page.waitForURL(/localhost:3200/, { timeout: 60_000 });
    // The webhook may come a moment later: open Step 8 again (the app drops `?site=` once read).
    await expect(async () => {
      await page.goto(`/?site=${siteId}`);
      await expect(panel.getByText(expected)).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  };

  await toPortal();
  // Pausing is off in the portal settings (SiteForge has no paused state, spec § 6).
  await expect(portalMain.getByRole('link', { name: 'Résilier l’offre' })).toBeVisible();
  await expect(portalMain.getByText('Suspendre l’offre')).toHaveCount(0);
  await portalMain.getByRole('link', { name: 'Résilier l’offre' }).click();
  await portalMain.getByRole('button', { name: 'Résilier l’offre' }).click();
  await expect(portalMain.getByRole('heading', { name: 'Offre résiliée' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('stripe-portal-resiliee.png') });
  await backToStep8(/Abonnement résilié : votre site reste en ligne jusqu’au/);
  await expect(panel.getByRole('button', { name: 'Payer' })).toHaveCount(0);
  await auditScreen(page, testInfo, 'b08-abonnement-resilie');

  await toPortal();
  await portalMain.getByRole('link', { name: 'Réactiver l’offre' }).click();
  await portalMain.getByRole('button', { name: 'Réactiver l’offre' }).click();
  await expect(portalMain.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await backToStep8(/prochain renouvellement le/);
  await expect(panel.getByText('Abonnement actif')).toBeVisible();

  // The test subscription would renew in a month: the site's deletion cancels it (spec § 4).
  expect((await page.request.delete(`/api/sites/${siteId}`)).ok()).toBe(true);
  await expect(async () => {
    const res = await page.request.get('/api/dashboard');
    const body = (await res.json()) as { deletedSites: { id: string }[] };
    expect(body.deletedSites.map((s) => s.id)).toContain(siteId);
  }).toPass();
  await context.close();
});

// Step 47 (T095): the extra AI designs on the subscription's invoices, with real test-mode
// payments. During the trial, 2 extra designs go on the first Checkout with the subscription (one
// total, one charge); with the subscription active, the next one becomes a pending invoice item that
// Stripe adds to the renewal invoice. The 3 free designs are set in the database.
test('extra AI designs: in the first Checkout total, then on the renewal invoice (T095)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(10 * 60_000);
  const env = parse(readFileSync(path.join(import.meta.dirname, '..', 'backend', '.env')));
  test.skip(!env.STRIPE_PRICE_EXTRA_DESIGN, 'STRIPE_PRICE_EXTRA_DESIGN missing in backend/.env');
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const db = await e2eDatabase();
  test.skip(!db, 'No database URL for the e2e API');
  await ownAddress(page, testInfo, 47);
  await signUp(page, testInfo, 'vitrine');
  await buildSite(page, testInfo, 'vitrine');
  await finishAndPublish(page, testInfo, 'vitrine');
  const siteId = ((await (await page.request.get('/api/sites')).json()) as { id: string }[])[0].id;
  await db!.query('UPDATE site SET custom_design_count = 3 WHERE id = $1', [siteId]);

  const extraDesigns = async () =>
    (
      (await (await page.request.get(`/api/sites/${siteId}/billing`)).json()) as {
        extraDesigns: ExtraDesignsSummary;
      }
    ).extraDesigns;
  /** One extra design with the stub generator (its browser checks take 15 to 20 s). */
  const makeExtraDesign = async () => {
    const before = (await (
      await page.request.get(`/api/sites/${siteId}/designs`)
    ).json()) as SiteDesignsResponse;
    expect(before.needsConfirmation).toBe(true);
    expect(before.extraRefusal).toBeNull();
    expect(before.extraPrice).not.toBeNull();
    const res = await page.request.post(`/api/sites/${siteId}/designs`, {
      data: { confirm: true },
    });
    expect(res.status()).toBe(202);
    await expect
      .poll(
        async () => {
          const body = (await (
            await page.request.get(`/api/sites/${siteId}/designs`)
          ).json()) as SiteDesignsResponse;
          if (body.generating) return 'running';
          if (body.lastAttempt?.status !== 'failed') return body.lastAttempt?.status;
          // A failure stops the poll at once, with the server's reason.
          const { rows } = await db!.query<{ failure_reason: string | null }>(
            'SELECT failure_reason FROM site_design WHERE id = $1',
            [body.lastAttempt.id],
          );
          return `failed: ${rows[0]?.failure_reason}`;
        },
        { timeout: 150_000, intervals: [2_000] },
      )
      .toBe('ready');
    return before.extraPrice!;
  };

  // During the trial: 2 extra designs wait « à facturer ».
  const price = await makeExtraDesign();
  await makeExtraDesign();
  expect(await extraDesigns()).toMatchObject({ toBill: 2, invoiced: 0, paid: 0 });

  /** Step 8's « Designs IA à facturer : N × 1,00 € » (decision `paid-design-display`). */
  const toBillLabel = (count: number, unit: ExtraDesignPrice) =>
    extraDesignsToBillLabel({
      toBill: count,
      toBillCents: count * unit.amountCents,
      invoiced: 0,
      paid: 0,
      unitAmountCents: unit.amountCents,
      currency: unit.currency,
    })!;

  // « Payer »: the modal shows the subscription and the 2 designs in one total, as Stripe's invoice.
  const panel = page.getByRole('region', { name: 'Abonnement' });
  await page.goto(`/?site=${siteId}`);
  await expect(panel.getByText(toBillLabel(2, price))).toBeVisible();
  await expect(panel.getByText('Ajoutés à votre premier paiement de l’abonnement.')).toBeVisible();
  await panel.getByRole('button', { name: 'Payer' }).click();
  const dialog = paymentDialog(page);
  const formatEur = (cents: number) =>
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
  const designLine = dialog.getByText('Design IA supplémentaire × 2').locator('..');
  await expect(designLine).toContainText(formatEur(2 * price.amountCents), { timeout: 60_000 });
  const modalTotal = await dialog
    .getByText('Total TTC à payer aujourd’hui')
    .locator('..')
    .locator('dd')
    .innerText();
  await expect(dialog.getByRole('button', { name: /^Payer \d/ })).toBeEnabled({ timeout: 60_000 });
  await modalShot(page, testInfo, '50-pay-designs');
  await payInModal(page, '4242 4242 4242 4242');
  await expect(dialog.getByText(PAYMENT_FORM_MESSAGES.success)).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Terminé' }).click();
  await expect(panel.getByText('Abonnement actif')).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(extraDesigns, { timeout: 60_000 })
    .toMatchObject({ toBill: 0, invoiced: 0, paid: 2 });

  // The first invoice: the subscription and the designs, one total, paid once.
  const { rows } = await db!.query<{ stripe_subscription_id: string }>(
    'SELECT stripe_subscription_id FROM abonnement WHERE site_id = $1',
    [siteId],
  );
  const subscription = rows[0].stripe_subscription_id;
  const [first] = (await stripe.invoices.list({ subscription, limit: 1 })).data;
  const invoiceDesigns = first.lines.data.find((line) => line.description?.includes('Design IA'));
  expect(invoiceDesigns?.quantity).toBe(2);
  expect(invoiceDesigns?.amount).toBe(2 * price.amountCents);
  // The modal's total is the invoice's (Stripe's amounts, never a constant of the code).
  expect(modalTotal.replace(/\s/g, ' ')).toBe(formatEur(first.total).replace(/\s/g, ' '));
  expect(first.lines.data).toHaveLength(2);
  expect(first.status).toBe('paid');
  expect(first.amount_paid).toBe(first.total);

  // Subscription active: the next design becomes an invoice item on the upcoming invoice.
  await makeExtraDesign();
  await expect
    .poll(extraDesigns, { timeout: 30_000 })
    .toMatchObject({ toBill: 1, invoiced: 1, paid: 2 });
  const { rows: items } = await db!.query<{ stripe_invoice_item_id: string }>(
    "SELECT stripe_invoice_item_id FROM site_design WHERE site_id = $1 AND billing = 'invoiced'",
    [siteId],
  );
  expect(items).toHaveLength(1);
  const upcoming = await stripe.invoices.createPreview({ subscription });
  const lines = upcoming.lines.data;
  expect(
    lines.some(
      (line) => line.parent?.invoice_item_details?.invoice_item === items[0].stripe_invoice_item_id,
    ),
  ).toBe(true);
  expect(lines).toHaveLength(2);
  expect(upcoming.total).toBe(first.total - 2 * price.amountCents + price.amountCents);
  await page.goto(`/?site=${siteId}`);
  await expect(panel.getByText(toBillLabel(1, price))).toBeVisible();
  await expect(panel.getByText('Ajoutés à votre prochaine facture d’abonnement.')).toBeVisible();
  await auditScreen(page, testInfo, 'b08-designs-a-facturer');

  // Cleanup: the deletion cancels the subscription at the period's end; Stripe bills the pending
  // design on its last invoice (checked with a test clock by e2e/stripe-extra-design-probe.ts).
  expect((await page.request.delete(`/api/sites/${siteId}`)).ok()).toBe(true);
  await db!.end();
  await context.close();
});

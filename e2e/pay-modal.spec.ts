import { expect, test } from '@playwright/test';
import { PAYMENT_FORM_MESSAGES, type SiteBillingResponse } from '@siteforge/shared';
import { auditScreen, buildSite, finishAndPublish, signUp } from './flows';
import { cardFields, fillCard, modalShot, ownApiAddress } from './pay-flows';

// Step 50 (T100), at 375 and 1280 px: « Payer » opens SiteForge's own payment modal with Stripe's
// Payment Element (a real Checkout session in Stripe's TEST mode, so it needs the Stripe keys of
// backend/.env, STRIPE_PUBLISHABLE_KEY included; skipped otherwise). Checked here: the summary and
// total, the period switch, the keyboard (focus in, Tab trapped, Escape, focus back), a declined
// card's French message without leaving the builder, the fallback when Stripe.js can't load, and
// the dashboard's « Payer ». Successful payments (4242…, 3-D Secure) are in billing-payment.spec.ts,
// which needs `stripe listen` for the webhook.

// Chromium's emulated pixel ratio 2 gives the frames Stripe adds after the page loaded half their
// width inside (171 px in a 341 px iframe, step 50): the fields would be drawn for a 171 px screen.
// A plain cross-origin iframe isn't affected, and with a ratio of 1 Stripe's frame gets its 341 px.
// The width stays 375 px and `isMobile` stays on.
test.use({ deviceScaleFactor: 1 });

test('« Payer » : la fenêtre de paiement SiteForge, carte refusée, clavier, repli (T100)', async ({
  page,
}, testInfo) => {
  // 2.5 min alone; up to 8 min when the run shares the machine with the other specs.
  test.setTimeout(12 * 60_000);
  await ownApiAddress(page, 50, testInfo.project.name);
  await signUp(page, testInfo, 'vitrine');
  await buildSite(page, testInfo, 'vitrine');
  await finishAndPublish(page, testInfo, 'vitrine');
  const siteId = ((await (await page.request.get('/api/sites')).json()) as { id: string }[])[0].id;
  const billing = (await (
    await page.request.get(`/api/sites/${siteId}/billing`)
  ).json()) as SiteBillingResponse;
  test.skip(!billing.configured || billing.prices.length < 2, 'Stripe keys missing');
  const formFor = await page.request.post(`/api/sites/${siteId}/billing/checkout`, {
    data: { interval: 'month' },
  });
  test.skip(formFor.status() === 503, 'STRIPE_PUBLISHABLE_KEY missing in backend/.env');
  const price = (interval: 'month' | 'year') =>
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(
      billing.prices.find((p) => p.interval === interval)!.amountCents / 100,
    );

  // --- Step 8: « Payer » opens the modal, the focus moves into it.
  const panel = page.getByRole('region', { name: 'Abonnement' });
  const payButton = panel.getByRole('button', { name: 'Payer' });
  await payButton.click();
  const dialog = page.getByRole('dialog', { name: PAYMENT_FORM_MESSAGES.title });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: PAYMENT_FORM_MESSAGES.title })).toBeFocused();
  await expect(dialog.getByText('Abonnement Pack 1 : Site vitrine · mensuel')).toBeVisible();
  const total = dialog.getByText('Total TTC à payer aujourd’hui').locator('..');
  await expect(total).toContainText(price('month'));
  const submit = dialog.getByRole('button', { name: /^Payer \d/ });
  await expect(submit).toBeEnabled({ timeout: 60_000 });
  await expect(submit).toContainText(price('month'));
  await expect(cardFields(dialog).getByRole('textbox', { name: /Numéro de carte/ })).toBeVisible();
  // Never Stripe's hosted page.
  expect(page.url()).not.toMatch(/stripe\.com/);
  await auditScreen(page, testInfo, '50-pay-modal');
  await modalShot(page, testInfo, '50-pay-modal');

  // --- Escape closes it and gives the focus back to « Payer ».
  await dialog.getByRole('heading', { name: PAYMENT_FORM_MESSAGES.title }).focus();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(payButton).toBeFocused();

  // --- Reopened: the yearly period recreates the session with Stripe's yearly total.
  await payButton.click();
  await expect(submit).toBeEnabled({ timeout: 60_000 });
  await dialog.getByRole('radio', { name: /Annuel/ }).check();
  await expect(dialog.getByText('Abonnement Pack 1 : Site vitrine · annuel')).toBeVisible();
  await expect(submit).toBeEnabled({ timeout: 60_000 });
  await expect(submit).toContainText(price('year'));
  await expect(total).toContainText(price('year'));

  // --- Tab stays inside: from « Fermer » backwards to « Payer … », and forwards back to « Fermer ».
  const closeButton = dialog.getByRole('button', { name: 'Fermer' });
  await closeButton.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(submit).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeButton).toBeFocused();

  // --- A declined card: the French message in the modal, nothing leaves the builder, the period
  // stays, and the client can try again.
  await fillCard(dialog, '4000 0000 0000 0002');
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText(PAYMENT_FORM_MESSAGES.declined, {
    timeout: 60_000,
  });
  expect(page.url()).not.toMatch(/stripe\.com/);
  await expect(dialog.getByRole('radio', { name: /Annuel/ })).toBeChecked();
  await expect(submit).toBeEnabled();
  await auditScreen(page, testInfo, '50-pay-error');
  await modalShot(page, testInfo, '50-pay-error');
  await closeButton.click();
  await expect(dialog).toHaveCount(0);
  const after = (await (
    await page.request.get(`/api/sites/${siteId}/billing`)
  ).json()) as SiteBillingResponse;
  expect(after.state).toBe('trial');

  // --- Stripe.js blocked (an extension, offline): the French message and Stripe's hosted page.
  await page.route('https://js.stripe.com/**', (route) => route.abort());
  await page.goto(`/?site=${siteId}`);
  await panel.getByRole('button', { name: 'Payer' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(PAYMENT_FORM_MESSAGES.stripeUnavailable, {
    timeout: 60_000,
  });
  await auditScreen(page, testInfo, '50-pay-fallback');
  await modalShot(page, testInfo, '50-pay-fallback');
  await dialog.getByRole('button', { name: PAYMENT_FORM_MESSAGES.hostedFallback }).click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  await page.unroute('https://js.stripe.com/**');

  // --- The dashboard card's « Payer » opens the same modal.
  await page.goto('/');
  await page
    .getByRole('button', { name: /^Mes sites/ })
    .filter({ visible: true })
    .first()
    .click();
  const cardPay = page.getByRole('button', { name: 'Payer', exact: true }).first();
  await cardPay.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Payer \d/ })).toBeEnabled({ timeout: 60_000 });
  await auditScreen(page, testInfo, '50-pay-modal-dashboard');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(cardPay).toBeFocused();
});

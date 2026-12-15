import { expect, test } from '@playwright/test';
import type { SiteBillingResponse } from '@siteforge/shared';
import { auditScreen, buildSite, finishAndPublish, openDashboard, signUp } from './flows';

// Step 45 (T091), at 375 and 1280 px: the first publication of a site starts its free trial, whose
// end is shown in Step 8 and on the dashboard, and publishing again never restarts it. The end of
// the trial is in billing-block.spec.ts, the payment itself in billing-payment.spec.ts.
test('essai gratuit : date de fin à l’étape 8 et au tableau de bord, jamais relancé', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(6 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.45.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  await signUp(page, testInfo, 'ecommerce');
  await buildSite(page, testInfo, 'ecommerce');
  await finishAndPublish(page, testInfo, 'ecommerce');

  const sites = (await (await page.request.get('/api/sites')).json()) as { id: string }[];
  expect(sites).toHaveLength(1);
  const siteId = sites[0].id;
  const billing = async () =>
    (await (await page.request.get(`/api/sites/${siteId}/billing`)).json()) as SiteBillingResponse;
  const started = await billing();
  expect(started.state).toBe('trial');

  // --- Step 8: the trial's end, and « Payer » with the two Stripe prices (or, on a machine
  // without Stripe keys, the « not available yet » message and a disabled button).
  const panel = page.getByRole('region', { name: 'Abonnement' });
  await expect(panel.getByText(/Essai gratuit/)).toBeVisible();
  const trialEnd = (await panel.locator('.tabular-nums').first().innerText()).trim();
  expect(trialEnd).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  const pay = panel.getByRole('button', { name: 'Payer' });
  if (started.configured) {
    await expect(panel.getByText(/€ TTC \/ mois/)).toBeVisible();
    await expect(panel.getByText(/€ TTC \/ an/)).toBeVisible();
    await expect(pay).toBeEnabled();
  } else {
    await expect(panel.getByText(/pas encore disponible/)).toBeVisible();
    await expect(pay).toBeDisabled();
  }
  await auditScreen(page, testInfo, 'b08-abonnement');

  // --- The dashboard card shows the same date.
  await openDashboard(page, testInfo, 'b09-tableau-de-bord');
  await expect(page.getByText(/Essai gratuit jusqu’au/).first()).toContainText(trialEnd);

  // --- Unpublishing and publishing again never restarts the trial.
  expect((await page.request.post(`/api/sites/${siteId}/unpublish`)).ok()).toBe(true);
  expect((await page.request.post(`/api/sites/${siteId}/publish`)).ok()).toBe(true);
  expect((await billing()).trialEndsAt).toBe(started.trialEndsAt);
});

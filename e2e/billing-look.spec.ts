import { expect, test } from '@playwright/test';
import { auditScreen, buildSite, finishAndPublish, openDashboard, signUp } from './flows';

// Step 45 part B: a first look at the billing panel (Step 8) and the dashboard card line, at
// 375 and 1280 px, with the Stripe test prices (temporary; Part D turns it into a real check). The payment itself: billing-payment.spec.ts.
test('billing panel and dashboard line after a first publication', async ({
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

  const panel = page.getByRole('region', { name: 'Abonnement' });
  await expect(panel.getByText(/Essai gratuit/)).toBeVisible();
  await expect(panel.getByText(/€/).first()).toBeVisible({ timeout: 15_000 });
  await panel.scrollIntoViewIfNeeded();
  await auditScreen(page, testInfo, 'b08-abonnement');
  await page.screenshot({ path: testInfo.outputPath('step8-full.png'), fullPage: true });

  await openDashboard(page, testInfo, 'b09-tableau-de-bord');
  await expect(page.getByText(/Essai gratuit/).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dashboard-full.png'), fullPage: true });
});

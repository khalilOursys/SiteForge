import { expect, test } from '@playwright/test';
import { auditScreen, buildSite, finishAndPublish, signUp } from './flows';

// Step 45 (T092): a real payment in Stripe's TEST mode, from « Payer » to the active subscription
// confirmed by the signed webhook, then Stripe's portal. Opt-in, because it needs the Stripe test keys of backend/.env
// and, in another terminal, `stripe listen --all-snapshot --forward-to localhost:3201/api/webhooks/billing`
// (its whsec_… as STRIPE_WEBHOOK_SECRET): STRIPE_PAYMENT=1 npx playwright test billing-payment
test.skip(!process.env.STRIPE_PAYMENT, 'Set STRIPE_PAYMENT=1 with `stripe listen` running.');

test('a test card payment makes the subscription active; the portal cancels and resumes it', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(8 * 60_000);
  await page.route('**/api/**', (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        'x-forwarded-for': `10.46.${testInfo.project.name.length}.${Date.now() % 250}`,
      },
    }),
  );
  await signUp(page, testInfo, 'vitrine');
  await buildSite(page, testInfo, 'vitrine');
  await finishAndPublish(page, testInfo, 'vitrine');

  const panel = page.getByRole('region', { name: 'Abonnement' });
  await expect(panel.getByText(/Essai gratuit/)).toBeVisible();
  const siteId = ((await (await page.request.get('/api/sites')).json()) as { id: string }[])[0].id;
  await panel.getByRole('button', { name: 'Payer' }).click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });

  // Stripe's hosted page, with its documented test card. The whole form is in a Stripe iframe.
  const form = page.frameLocator('iframe[src*="elements-inner-habanero"]');
  const cardNumber = form.getByRole('textbox', { name: 'Numéro de carte' });
  await expect(cardNumber).toBeVisible({ timeout: 60_000 });
  await cardNumber.fill('4242 4242 4242 4242');
  await form.getByRole('textbox', { name: /Date d.expiration/ }).fill('12 / 34');
  await form.getByRole('textbox', { name: 'Code de sécurité' }).fill('123');
  await form.getByRole('textbox', { name: 'Nom du titulaire de la carte' }).fill('Client de test');
  await form.getByRole('combobox', { name: 'Pays' }).selectOption({ label: 'France' });
  // « Enregistrer mes informations » (Link) would ask for a phone number.
  const saveInfo = form.getByRole('checkbox', { name: /Enregistrer/ });
  if ((await saveInfo.count()) && (await saveInfo.isChecked())) await saveInfo.uncheck();
  await page.screenshot({ path: testInfo.outputPath('stripe-checkout.png') });
  // At 375 px Playwright finds the button « outside of the viewport » of Stripe's nested frames.
  await form.getByRole('button', { name: /^S.abonner|^Payer et s.abonner/ }).dispatchEvent('click');

  // Back on Step 8: the panel waits for the webhook, then shows the running subscription.
  await page.waitForURL(/localhost:3200/, { timeout: 90_000 });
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

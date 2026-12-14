import { expect, test } from '@playwright/test';
import { auditScreen, buildSite, finishAndPublish, signUp } from './flows';

// Step 45 (T092): a real payment in Stripe's TEST mode, from « Payer » to the active subscription
// confirmed by the signed webhook. Opt-in, because it needs the Stripe test keys of backend/.env
// and, in another terminal, `stripe listen --all-snapshot --forward-to localhost:3201/api/webhooks/billing`
// (its whsec_… as STRIPE_WEBHOOK_SECRET): STRIPE_PAYMENT=1 npx playwright test billing-payment
test.skip(!process.env.STRIPE_PAYMENT, 'Set STRIPE_PAYMENT=1 with `stripe listen` running.');

test('a test card payment makes the subscription active', async ({ page, context }, testInfo) => {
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
  await form.getByRole('button', { name: /^S.abonner|^Payer et s.abonner/ }).click();

  // Back on Step 8: the panel waits for the webhook, then shows the running subscription.
  await page.waitForURL(/localhost:3200/, { timeout: 90_000 });
  await expect(panel.getByText('Abonnement actif')).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/prochain renouvellement le/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Gérer mon abonnement' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Payer' })).toHaveCount(0);
  await auditScreen(page, testInfo, 'b08-abonnement-actif');
  await context.close();
});

import { expect, test, type APIResponse } from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import { e2eDatabase } from './db';
import { auditScreen, E2E_EMAIL_DOMAIN, E2E_PASSWORD, SAMPLES } from './flows';

// Step 45 part C (T093), at 375 and 1280 px: the banner in the trial's last day, the page visitors
// get once the trial ended unpaid, the owner's way back (« Réactiver le site », login, Step 8), and
// the site back at once when the subscription is paid. No Stripe here: the trial's end and the paid
// status are written to the database (the real payment is in billing-payment.spec.ts).

async function ok(response: Promise<APIResponse>, status = 200) {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return res.json().catch(() => null);
}

test('fin de l’essai : bandeau, page de blocage, retour du propriétaire, déblocage', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(6 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.47.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const db = await e2eDatabase();
  test.skip(!db, 'DATABASE_URL introuvable');
  const sample = SAMPLES.ecommerce;
  const email = `e2e-blocage-${testInfo.project.name}-${Date.now().toString(36)}@${E2E_EMAIL_DOMAIN}`;

  try {
    // --- A published shop, through the API (the page shares the session cookie).
    const api = page.request;
    await ok(
      api.post('/api/auth/register', {
        data: {
          name: sample.owner,
          email,
          password: E2E_PASSWORD,
          acceptTerms: true,
          termsVersion: TERMS_VERSION,
        },
      }),
      201,
    );
    const site = await ok(api.post('/api/sites', { data: { pack: 'ecommerce' } }), 201);
    await ok(
      api.patch(`/api/sites/${site.id}`, {
        data: {
          name: sample.name,
          activity: sample.activity,
          description: sample.description,
          email: sample.email,
          phone: sample.phone,
          city: sample.city,
        },
      }),
    );
    await ok(api.post('/api/generate-site', { data: { siteId: site.id } }));
    const { publicUrl } = await ok(api.post(`/api/sites/${site.id}/publish`));
    const setTrialEnd = (hours: number) =>
      db!.query(
        `UPDATE abonnement SET trial_ends_at = now() + $2 * interval '1 hour' WHERE site_id = $1`,
        [site.id, hours],
      );
    const banner = page.getByText(/Votre essai gratuit se termine le/);
    const suspended = page.getByRole('alert').filter({ hasText: 'Votre site est suspendu' });

    // --- Two days left: no banner. Under a day: the banner, on the dashboard and in Step 6.
    const openSites = async () => {
      await page.goto('/');
      await page
        .getByRole('button', { name: /Mes sites/ })
        .filter({ visible: true })
        .first()
        .click();
      await expect(page.getByRole('heading', { level: 1, name: /^Mes sites/ })).toBeVisible();
      await expect(
        page.getByText(/Essai gratuit jusqu’au|suspendu|Abonnement actif/).first(),
      ).toBeVisible();
    };
    await openSites();
    await expect(banner).toHaveCount(0);
    await setTrialEnd(12);
    await openSites();
    await expect(banner).toBeVisible();
    await auditScreen(page, testInfo, 'b20-tableau-essai-bientot-fini');
    // Step 50: the banner's « Payer » opens the payment modal over the dashboard; then Step 8.
    const bannerPay = page.getByRole('button', { name: /^Payer l’abonnement de/ });
    await bannerPay.click();
    const modal = page.getByRole('dialog', { name: 'Payer l’abonnement' });
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Fermer' }).click();
    await expect(modal).toHaveCount(0);
    await expect(bannerPay).toBeFocused();
    await page.goto(`/?site=${site.id}`);
    await expect(page.getByRole('region', { name: 'Abonnement' })).toBeVisible();
    await expect(banner).toBeVisible();

    // --- The trial ended: every page of the site is the neutral 503 page.
    await setTrialEnd(-1);
    const answer = await page.goto(publicUrl);
    expect(answer?.status()).toBe(503);
    expect(answer?.headers()['retry-after']).toBe('86400');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Ce site est momentanément indisponible' }),
    ).toBeVisible();
    await expect(page.getByText(/abonnement|impayé/i)).toHaveCount(0);
    await auditScreen(page, testInfo, 'b21-site-bloque');
    expect((await page.goto(`${publicUrl}/boutique`))?.status()).toBe(503);

    // --- The owner, logged out, follows the link: login, then Step 8 of that site.
    await context.clearCookies();
    await page.getByRole('link', { name: 'Réactiver le site' }).click();
    await expect(page).toHaveURL(/localhost:3200\/$/);
    await expect(page.getByLabel('Nom complet')).toHaveCount(0);
    await page.getByLabel(/E-mail|Adresse e-mail/i).fill(email);
    await page
      .getByLabel(/Mot de passe/i)
      .first()
      .fill(E2E_PASSWORD);
    await page
      .getByRole('button', { name: /Se connecter|Connexion/ })
      .last()
      .click();
    const panel = page.getByRole('region', { name: 'Abonnement' });
    await expect(panel).toBeVisible({ timeout: 30_000 });
    // Step 50: the link (`?paiement=payer`) opens the payment modal at once when Stripe is set up.
    const billingNow = (await (await page.request.get(`/api/sites/${site.id}/billing`)).json()) as {
      configured: boolean;
      prices: unknown[];
    };
    if (billingNow.configured && billingNow.prices.length > 0) {
      const payDialog = page.getByRole('dialog', { name: 'Payer l’abonnement' });
      await expect(payDialog).toBeVisible({ timeout: 30_000 });
      await payDialog.getByRole('button', { name: 'Fermer' }).click();
      await expect(payDialog).toHaveCount(0);
    }
    await expect(suspended).toBeVisible();
    await expect(page.getByText('Votre site est en ligne')).toHaveCount(0);
    await page.waitForTimeout(500);
    await auditScreen(page, testInfo, 'b22-etape8-suspendu');
    await suspended.getByRole('button', { name: 'Payer' }).click();
    await expect(panel).toBeFocused();
    await openSites();
    await expect(suspended).toBeVisible();
    await auditScreen(page, testInfo, 'b23-tableau-suspendu');

    // --- Paid (what the webhook writes): the site is back at once, the banner is gone.
    await db!.query(
      `UPDATE abonnement SET status = 'active', current_period_end = now() + interval '30 days' WHERE site_id = $1`,
      [site.id],
    );
    expect((await page.goto(publicUrl))?.status()).toBe(200);
    await openSites();
    await expect(suspended).toHaveCount(0);
  } finally {
    await db!.end();
  }
});

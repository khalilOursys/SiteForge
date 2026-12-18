import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import { e2eDatabase } from './db';
import { auditScreen, E2E_EMAIL_DOMAIN, E2E_PASSWORD, SAMPLES, type ScreenAudit } from './flows';

// Step 28, part A (T057): the shop's « Paiement et TVA » tab in Step 7 (opened by the return link
// of Stripe's onboarding), then on the published shop the VAT on the cart, the checkout's payment
// choice and the confirmation, the online option once the Stripe account takes charges, and the
// « Gérer » order page. Stripe itself is never reached here (the real test payment is part B's).
// Every screen is audited (`28-…`) at 375 and 1280 px and must have no serious or critical axe
// violation.

test.describe.configure({ mode: 'serial' });

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function ok(response: Promise<APIResponse>, status = 200) {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return res.json().catch(() => null);
}

function expectNoSeriousAxe(testInfo: TestInfo, screen: string): void {
  const file = path.join(
    import.meta.dirname,
    '.output',
    'screens',
    testInfo.project.name,
    `${screen}.json`,
  );
  const audit = JSON.parse(readFileSync(file, 'utf8')) as ScreenAudit;
  const serious = audit.axe.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect.soft(serious, `${screen}: ${JSON.stringify(serious, null, 1)}`).toEqual([]);
}

async function audit(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await auditScreen(page, testInfo, screen);
  expectNoSeriousAxe(testInfo, screen);
}

/** A published Pack 2 shop with one product at 5,5 % VAT (24,50 € TTC, stock 20). */
async function seedShop(api: APIRequestContext) {
  const sample = SAMPLES.ecommerce;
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
  const category = await ok(
    api.post(`/api/sites/${site.id}/categories`, { data: { name: 'Épicerie' } }),
    201,
  );
  const product = await ok(
    api.post(`/api/sites/${site.id}/products`, {
      data: {
        name: 'Confiture de fraises',
        categoryId: category.id,
        price: 24.5,
        stock: 20,
        vatRateBp: 550,
      },
    }),
    201,
  );
  const published = await ok(api.post(`/api/sites/${site.id}/publish`));
  return {
    siteId: site.id as string,
    productId: product.id as string,
    publicUrl: published.publicUrl as string,
  };
}

test('paiement et TVA : réglages, panier, commande, confirmation, « Gérer »', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(240_000);
  const api = page.request;
  await ok(
    api.post('/api/auth/register', {
      data: {
        name: SAMPLES.ecommerce.owner,
        email: `e2e-pay28-${testInfo.project.name}-${unique()}@${E2E_EMAIL_DOMAIN}`,
        password: E2E_PASSWORD,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      },
    }),
    201,
  );
  const { siteId, productId, publicUrl } = await seedShop(api);

  // --- Step 7 « Paiement et TVA », as Stripe's onboarding sends the merchant back.
  await page.goto(`/?site=${siteId}&stripe=retour`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Paiement en ligne avec Stripe' }),
  ).toBeVisible();
  await expect(page.getByText('Aucun compte Stripe')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Paiement et TVA' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // The return link is read once, then removed from the address.
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('radio', { name: /Assujetti à la TVA/ }).check();
  await expect(page.getByText('Réglages de paiement enregistrés.').first()).toBeVisible();
  await page.getByRole('checkbox', { name: 'Espèces' }).check();
  await expect(page.getByRole('checkbox', { name: 'Espèces' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Carte bancaire' }).check();
  await expect(page.getByRole('checkbox', { name: 'Carte bancaire' })).toBeChecked();
  // At least one method stays on. A click, not uncheck(): the box shows the click at once and the
  // server's refusal puts it back, sometimes before uncheck() reads it (a race seen in step 51).
  await page.getByRole('checkbox', { name: /Paiement à la livraison ou au retrait/ }).click();
  await expect(page.getByRole('alert')).toContainText('Activez au moins un mode de paiement.');
  await expect(
    page.getByRole('checkbox', { name: /Paiement à la livraison ou au retrait/ }),
  ).toBeChecked();
  await audit(page, testInfo, '28-paiement-tva');

  // --- The published shop: cart with the VAT per rate.
  const shopper = await browser.newContext({
    baseURL: publicUrl,
    viewport: page.viewportSize() ?? undefined,
  });
  const shop = await shopper.newPage();
  const addToCart = async () => {
    await shop.goto(`/produit/${productId}`);
    await shop.getByRole('button', { name: 'Ajouter au panier' }).first().click();
    await expect(shop.locator('#sf-minicart')).toBeVisible();
    await shop.keyboard.press('Escape');
  };
  await addToCart();
  await shop.goto('/panier');
  const summary = shop.locator('[data-sf-cart-summary]');
  await expect(summary.locator('[data-sf-vat]')).toContainText('dont TVA 5,5 %');
  // 24,50 € TTC at 5,5 %: round(2450 × 550 / 10550) = 128 cents.
  await expect(summary.locator('[data-sf-vat]')).toContainText('1,28');
  await audit(shop, testInfo, '28-boutique-panier-tva');

  // --- Checkout: payment in person only (no Stripe account), with the means ticked.
  await shop.goto('/commande');
  const options = shop.getByRole('list', { name: 'Règlement' });
  await expect(options.getByRole('radio')).toHaveCount(1);
  await expect(
    options.getByRole('radio', { name: 'Paiement à la livraison ou au retrait' }),
  ).toBeChecked();
  await expect(options).toContainText('Moyens acceptés : Espèces, Carte bancaire.');
  await expect(shop.getByRole('button', { name: 'Valider la commande' })).toBeVisible();
  await audit(shop, testInfo, '28-boutique-commande');
  await shop.locator('#sf-order-name').fill('Camille Durand');
  await shop.locator('#sf-order-phone').fill('06 12 34 56 78');
  await shop.locator('#sf-order-email').fill('camille@example.fr');
  await shop.locator('#sf-order-address').fill('12 rue des Lilas');
  await shop.locator('#sf-order-postalCode').fill('44000');
  await shop.locator('#sf-order-city').fill('Nantes');
  await shop.getByRole('button', { name: 'Valider la commande' }).click();
  const confirmation = shop.locator('[data-sf-confirmation]');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText('dont TVA 5,5 %');
  await expect(confirmation).toContainText('Paiement à la livraison ou au retrait');
  await audit(shop, testInfo, '28-boutique-confirmation');

  // --- Once Stripe allows charges: the online option comes first (nothing is sent to Stripe).
  const db = await e2eDatabase();
  test.skip(!db, 'No DATABASE_URL for the e2e run');
  await db!.query(
    `UPDATE site SET stripe_account_id = $2, stripe_charges_enabled = true,
       payment_online_enabled = true WHERE id = $1`,
    [siteId, `acct_e2e_${unique()}`],
  );
  try {
    await addToCart();
    await shop.goto('/commande');
    await expect(options.getByRole('radio')).toHaveCount(2);
    await expect(options.getByRole('radio', { name: 'Paiement en ligne par carte' })).toBeChecked();
    await expect(shop.getByRole('button', { name: 'Valider et payer' })).toBeVisible();
    await expect(shop.locator('[data-sf-paynote]')).toContainText('Stripe');
    await audit(shop, testInfo, '28-boutique-commande-en-ligne');
    // The keyboard moves between the options; the button follows.
    await options.getByRole('radio', { name: 'Paiement en ligne par carte' }).focus();
    await shop.keyboard.press('ArrowDown');
    await expect(
      options.getByRole('radio', { name: 'Paiement à la livraison ou au retrait' }),
    ).toBeChecked();
    await expect(shop.getByRole('button', { name: 'Valider la commande' })).toBeVisible();
  } finally {
    await db!.query(
      `UPDATE site SET stripe_account_id = NULL, stripe_charges_enabled = false,
         payment_online_enabled = false WHERE id = $1`,
      [siteId],
    );
    await db!.end();
    await shopper.close();
  }

  // --- « Gérer »: the order's payment and VAT.
  const list = await ok(api.get(`/api/sites/${siteId}/orders`));
  await page.goto(`/sites/${siteId}/gerer/commandes/${list.items[0].id as string}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('À régler');
  await expect(page.getByText('dont TVA 5,5 %')).toBeVisible();
  await audit(page, testInfo, '28-gerer-commande');
});

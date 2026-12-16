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
import { auditScreen, E2E_EMAIL_DOMAIN, E2E_PASSWORD, SAMPLES, type ScreenAudit } from './flows';

// Step 49 (T054, T098): a shop's « Gérer » space at /sites/<id>/gerer, at 375 px and 1280 px, on
// the builder's own login. Data is set up through the API with the browser's own session (a
// published shop with one product and two orders). Every screen is audited like the admin panel's
// (`49-manage-…`: screenshot, overflow, tap targets, axe) and must have no serious or critical axe
// violation.

test.describe.configure({ mode: 'serial' });

function uniqueId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function ok(response: Promise<APIResponse>, status = 200) {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return res.json().catch(() => null);
}

/** A published Pack 2 shop with one product (stock 20) and two orders. */
async function seedShop(api: APIRequestContext): Promise<{ siteId: string; productId: string }> {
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
    api.post(`/api/sites/${site.id}/categories`, { data: { name: 'Vêtements' } }),
    201,
  );
  const product = await ok(
    api.post(`/api/sites/${site.id}/products`, {
      data: { name: 'Tee-shirt lin', categoryId: category.id, price: 24.5, stock: 20 },
    }),
    201,
  );
  await ok(api.post(`/api/sites/${site.id}/publish`));
  for (const [buyer, email, quantity] of [
    ['Camille Durand', 'camille@example.fr', 2],
    ['Lucas Bernard', 'lucas@example.fr', 1],
  ] as const) {
    await ok(
      api.post(`/api/public/sites/${site.id}/orders`, {
        data: {
          customer: {
            name: buyer,
            email,
            phone: '06 12 34 56 78',
            address: '12 rue des Lilas',
            postalCode: '44000',
            city: 'Nantes',
          },
          items: [{ productId: product.id, quantity }],
        },
      }),
      201,
    );
  }
  return { siteId: site.id as string, productId: product.id as string };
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

async function stockOf(api: APIRequestContext, siteId: string, productId: string) {
  const catalogue = await ok(api.get(`/api/sites/${siteId}/catalogue`));
  return (catalogue.products as { id: string; stock: number }[]).find((p) => p.id === productId)!
    .stock;
}

test('espace « Gérer » : accès, vue d’ensemble, commandes, statut et annulation', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const api = page.request;
  const email = `e2e-manage-${testInfo.project.name}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`;
  await ok(
    api.post('/api/auth/register', {
      data: {
        name: SAMPLES.ecommerce.owner,
        email,
        password: E2E_PASSWORD,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      },
    }),
    201,
  );
  const { siteId, productId } = await seedShop(api);

  // --- Entry from « Mes sites »: the shop card's « Gérer » link.
  await page.goto('/#mes-sites');
  const manage = page.getByRole('link', { name: `Gérer la boutique ${SAMPLES.ecommerce.name}` });
  await expect(manage).toBeVisible();
  await manage.click();
  await expect(page).toHaveURL(new RegExp(`/sites/${siteId}/gerer$`));

  // --- Overview.
  await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
  const toHandle = page.getByRole('listitem').filter({ hasText: 'Commandes à traiter' });
  await expect(toHandle).toContainText('2');
  await expect(
    page.getByRole('region', { name: 'Dernières commandes', exact: true }),
  ).toContainText('Camille Durand');
  await audit(page, testInfo, '49-manage-overview');

  // --- Orders: search in the URL, kept after a reload.
  await page
    .getByRole('navigation', { name: 'Gestion de la boutique' })
    .getByRole('link', { name: 'Commandes' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Commandes' })).toBeVisible();
  const table = page.getByRole('region', { name: 'Commandes de la boutique' });
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await audit(page, testInfo, '49-manage-orders');
  await page.locator('#order-search').fill('lucas@');
  await page.locator('#order-search').press('Enter');
  await expect(page).toHaveURL(/[?&]q=lucas%40/);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#order-search')).toHaveValue('lucas@');
  await expect(
    page.getByRole('region', { name: 'Commandes de la boutique' }).locator('tbody tr'),
  ).toHaveCount(1);
  await page.goto(`/sites/${siteId}/gerer/commandes`);

  // --- An order: confirm, then cancel (the stock comes back).
  await page.getByRole('row').filter({ hasText: 'Camille Durand' }).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Changer le statut' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmer', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Statut changé' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Confirmée');
  await expect(page.getByRole('region', { name: 'Historique', exact: true })).toContainText(
    'Nouvelle → Confirmée',
  );
  await audit(page, testInfo, '49-manage-order');

  expect(await stockOf(api, siteId, productId)).toBe(17);
  await page.getByRole('button', { name: 'Annuler la commande' }).click();
  await expect(page.getByRole('button', { name: 'Oui, annuler la commande' })).toBeFocused();
  await page.getByRole('button', { name: 'Non, la garder' }).click();
  await expect(page.getByRole('button', { name: 'Annuler la commande' })).toBeFocused();
  await page.getByRole('button', { name: 'Annuler la commande' }).click();
  await page.getByRole('button', { name: 'Oui, annuler la commande' }).click();
  await expect(page.getByText('Le stock des produits a été remis à jour.')).toBeVisible();
  await expect(
    page.getByText('Cette commande est annulée : son statut ne change plus.'),
  ).toBeVisible();
  expect(await stockOf(api, siteId, productId)).toBe(19);

  // --- Back to the list: the « Annulée » chip.
  await page.getByRole('link', { name: 'Commandes', exact: true }).first().click();
  await page.getByRole('button', { name: /^Annulée/ }).click();
  await expect(page).toHaveURL(/[?&]status=cancelled/);
  await expect(
    page.getByRole('region', { name: 'Commandes de la boutique' }).locator('tbody tr'),
  ).toHaveCount(1);
});

test('espace « Gérer » : réservé au propriétaire du site', async ({ page }, testInfo) => {
  const owner = await page
    .context()
    .browser()!
    .newContext({ baseURL: testInfo.project.use.baseURL });
  const ownerApi = owner.request;
  await ok(
    ownerApi.post('/api/auth/register', {
      data: {
        name: 'Propriétaire',
        email: `e2e-manage-owner-${testInfo.project.name}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`,
        password: E2E_PASSWORD,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      },
    }),
    201,
  );
  const site = await ok(ownerApi.post('/api/sites', { data: { pack: 'ecommerce' } }), 201);
  await owner.close();

  // Logged out: asked to log in.
  await page.goto(`/sites/${site.id}/gerer`);
  await expect(page.getByText('Connectez-vous avec le compte qui a créé ce site')).toBeVisible();

  // Another client: « Site introuvable ».
  await ok(
    page.request.post('/api/auth/register', {
      data: {
        name: 'Intrus',
        email: `e2e-manage-intrus-${testInfo.project.name}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`,
        password: E2E_PASSWORD,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      },
    }),
    201,
  );
  await page.goto(`/sites/${site.id}/gerer/commandes`);
  await expect(page.getByText(/^Site introuvable\./)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Gestion de la boutique' })).toHaveCount(0);
});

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
import { SHOP_PRIVACY_VERSION, TERMS_VERSION } from '@siteforge/shared';
import {
  auditScreen,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  SAMPLES,
  visible,
  type ScreenAudit,
} from './flows';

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
async function seedShop(
  api: APIRequestContext,
): Promise<{ siteId: string; productId: string; publicUrl: string }> {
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
  const published = await ok(api.post(`/api/sites/${site.id}/publish`));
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
  return {
    siteId: site.id as string,
    productId: product.id as string,
    publicUrl: published.publicUrl as string,
  };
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

/** Signs a new builder client up with the browser's own session (cookie on the builder's host). */
async function registerOwner(api: APIRequestContext, email: string): Promise<void> {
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
  await registerOwner(api, `e2e-manage-${testInfo.project.name}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`);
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

test('espace « Gérer » : clients, fiche client, mot de passe temporaire, catalogue', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const api = page.request;
  await registerOwner(
    api,
    `e2e-manage-clients-${testInfo.project.name}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`,
  );
  const { siteId, productId, publicUrl } = await seedShop(api);

  // --- A shop customer with an account orders on the published shop (its own browser context).
  const shopper = await browser.newContext({ baseURL: publicUrl });
  const shop = await shopper.newPage();
  const customer = {
    firstName: 'Inès',
    lastName: 'Moreau',
    email: `ines.moreau.${uniqueId()}@exemple.fr`,
    phone: '07 11 22 33 44',
  };
  const fullName = `${customer.firstName} ${customer.lastName}`;
  // Node can't resolve `<sub>.localhost`, Chromium can: the shopper's calls go through the page.
  await shop.goto('/');
  const shopPost = (pathname: string, data: unknown) =>
    shop.evaluate(
      async ([url, body]) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { status: res.status, body: (await res.json().catch(() => null)) as unknown };
      },
      [`/api/public/sites/${siteId}${pathname}`, data] as const,
    );
  const signup = await shopPost('/account/signup', {
    ...customer,
    password: 'Ines-Boutique-2026',
    acceptPrivacy: true,
    privacyVersion: SHOP_PRIVACY_VERSION,
  });
  expect(signup.status, JSON.stringify(signup.body)).toBe(201);
  const placed = await shopPost('/orders', {
    customer: {
      name: fullName,
      email: customer.email,
      phone: customer.phone,
      address: '3 quai de la Fosse',
      postalCode: '44000',
      city: 'Nantes',
    },
    items: [{ productId, quantity: 1 }],
  });
  expect(placed.status, JSON.stringify(placed.body)).toBe(201);
  const order = placed.body as { id: string; reference: string };
  const reference = String(order.reference);
  const myOrder = () => shop.locator('[data-sf-orders-rows] tr').filter({ hasText: reference });
  await shop.goto('/compte#commandes');
  await expect(myOrder()).toContainText('Reçue');

  // --- « Clients »: three people (one account, two guests), the search, filter and sort in the URL.
  await page.goto(`/sites/${siteId}/gerer`);
  await page
    .getByRole('navigation', { name: 'Gestion de la boutique' })
    .getByRole('link', { name: 'Clients' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
  const table = page.getByRole('region', { name: 'Clients de la boutique' });
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await audit(page, testInfo, '49-manage-customers');
  await page.getByRole('button', { name: /^Sans compte/ }).click();
  await expect(page).toHaveURL(/[?&]type=guest/);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await page.locator('#customer-sort').selectOption('spent');
  await expect(page).toHaveURL(/[?&]sort=spent/);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  // Camille ordered 2 × 24,50 €, Lucas 1: Camille first.
  await expect(table.locator('tbody tr').first()).toContainText('Camille Durand');
  await page.reload();
  await expect(page.locator('#customer-sort')).toHaveValue('spent');
  await expect(
    page.getByRole('region', { name: 'Clients de la boutique' }).locator('tbody tr').first(),
  ).toContainText('Camille Durand');
  await page.getByRole('button', { name: /^Tous/ }).click();
  await page.locator('#customer-search').fill('07 11 22');
  await page.locator('#customer-search').press('Enter');
  await expect(page).toHaveURL(/[?&]q=07/);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Compte client');

  // --- The customer's page: details, totals, the order, then the temporary password.
  await table.getByRole('link', { name: fullName }).click();
  await expect(page.getByRole('heading', { level: 1, name: fullName })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coordonnées' })).toContainText(customer.email);
  await expect(page.getByRole('region', { name: 'Commandes', exact: true })).toContainText(
    reference,
  );
  await audit(page, testInfo, '49-manage-customer');

  // --- Its order, opened from the customer's page: shipped, seen in the customer's « Mes commandes ».
  await page
    .getByRole('region', { name: 'Commandes', exact: true })
    .getByRole('link', { name: new RegExp(reference) })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'Changer le statut' })).toBeVisible();
  await page.getByRole('button', { name: 'Marquer expédiée' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Statut changé' })).toBeVisible();
  await shop.reload();
  await expect(myOrder()).toContainText('Expédiée');

  // --- Back on the customer's page: the temporary password (step 38) ends the customer's session.
  await page.getByRole('link', { name: 'Voir la fiche client' }).click();
  await expect(page.getByRole('heading', { level: 1, name: fullName })).toBeVisible();
  await page.getByRole('button', { name: 'Mot de passe temporaire', exact: true }).click();
  await page.getByRole('button', { name: 'Créer le mot de passe' }).click();
  const code = page.getByLabel('Mot de passe temporaire', { exact: true });
  await expect(code).toBeVisible();
  expect((await code.innerText()).trim()).toHaveLength(12);
  await expect(page.getByText('Mot de passe temporaire à changer')).toBeVisible();
  await shop.goto('/compte');
  await expect(shop).toHaveURL(/\/connexion\?retour=%2Fcompte$/);
  await shopper.close();

  // --- « Produits » and « Catégories » in the space.
  const nav = page.getByRole('navigation', { name: 'Gestion de la boutique' });
  await nav.getByRole('link', { name: 'Produits' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Produits' })).toBeVisible();
  await expect(visible(page.getByText('Tee-shirt lin', { exact: true }))).toBeVisible();
  await audit(page, testInfo, '49-manage-products');
  await nav.getByRole('link', { name: 'Catégories' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Catégories' })).toBeVisible();
  await expect(visible(page.getByText('Vêtements', { exact: true }))).toBeVisible();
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

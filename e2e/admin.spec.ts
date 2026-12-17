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
import argon2 from 'argon2';
import { e2eDatabase } from './db';
import {
  auditScreen,
  checkFocusVisible,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  SAMPLES,
  type ScreenAudit,
} from './flows';

// Step 40 (T075): the platform admin panel at /admin, at 375 px and 1280 px. Data is set up
// through the API (a shop with two orders and a deleted second site, and a deleted account); the
// admin is written straight to the database, since no route creates one. Every screen is
// audited like the builder's (`a…` screens: screenshot, overflow, tap targets, axe) and must have
// no serious or critical axe violation; keyboard focus is checked on the overview. The admin login
// is strict (5 per 15 minutes per IP and email), so each project logs in once with its own IP.

const ADMIN_PASSWORD = 'motdepasse-admin-e2e';

test.describe.configure({ mode: 'serial' });

function uniqueId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** A client account with its own API session (cookie jar), not the browser's. */
async function newClient(
  api: APIRequestContext,
  testInfo: TestInfo,
  label: string,
  name: string,
): Promise<string> {
  const email = `e2e-admin-${testInfo.project.name}-${label}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`;
  const res = await api.post('/api/auth/register', {
    data: { name, email, password: E2E_PASSWORD, acceptTerms: true, termsVersion: TERMS_VERSION },
  });
  expect(res.status(), await res.text()).toBe(201);
  return email;
}

async function ok(response: Promise<APIResponse>, status = 200) {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return res.json().catch(() => null);
}

/** A published Pack 2 shop with one product and two orders, and a second site, deleted. */
async function seedShop(
  api: APIRequestContext,
): Promise<{ subdomain: string; deletedName: string }> {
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
  for (const [buyer, quantity] of [
    ['Camille Durand', 2],
    ['Lucas Bernard', 1],
  ] as const) {
    await ok(
      api.post(`/api/public/sites/${site.id}/orders`, {
        data: {
          customer: {
            name: buyer,
            email: 'acheteur@example.fr',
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
  const deletedName = 'Atelier Couture';
  const second = await ok(
    api.post('/api/sites', { data: { pack: 'showcase', name: deletedName } }),
    201,
  );
  await ok(api.delete(`/api/sites/${second.id}`), 204);
  return { subdomain: published.subdomain as string, deletedName };
}

/** No serious or critical axe violation on an admin screen (read from `auditScreen`'s JSON). */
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

/**
 * Waits until a list shows the answer to its current search: while a new search loads, the panel
 * keeps the previous rows on screen (`aria-busy="true"` on the table's region).
 */
async function settled(page: Page, region: string): Promise<void> {
  await expect(page.getByRole('region', { name: region })).toHaveAttribute('aria-busy', 'false');
}

async function audit(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await auditScreen(page, testInfo, screen);
  expectNoSeriousAxe(testInfo, screen);
}

test('panneau d’administration : connexion, vue d’ensemble, clients, fiche, actions, sites, journal', async ({
  page,
  context,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(8 * 60_000);
  const project = testInfo.project.name;
  const ip = `10.40.${project.length}.${Date.now() % 250}`;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });

  // --- Data, through the API, as two clients.
  const shopApi = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'X-Forwarded-For': `10.41.${project.length}.${Date.now() % 250}` },
  });
  const shopEmail = await newClient(shopApi, testInfo, 'boutique', SAMPLES.ecommerce.owner);
  const { subdomain, deletedName } = await seedShop(shopApi);
  const goneApi = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'X-Forwarded-For': `10.42.${project.length}.${Date.now() % 250}` },
  });
  const goneEmail = await newClient(goneApi, testInfo, 'supprime', 'Paul Renard');
  await ok(goneApi.delete('/api/auth/account', { data: { password: E2E_PASSWORD } }), 204);
  await shopApi.dispose();
  await goneApi.dispose();

  // --- The admin: no route creates one (decision `admin-accounts`).
  const adminEmail = `e2e-admin-${project}-${uniqueId()}@${E2E_EMAIL_DOMAIN}`;
  const db = await e2eDatabase();
  test.skip(!db, 'DATABASE_URL introuvable');
  try {
    await db!.query(
      'INSERT INTO admin (id, email, password_hash, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, now(), now())',
      [adminEmail, await argon2.hash(ADMIN_PASSWORD, { type: argon2.argon2id })],
    );
    // Extra AI designs of the published shop (step 47, T095): 2 to bill, 1 paid, at 1,00 €. Rows
    // only (no files, no Stripe; the site in its trial never pushes them): the admin card reads
    // their billing (decision `paid-design-admin`).
    await db!.query(
      `INSERT INTO site_design (id, site_id, status, number, source, model, billing, price_cents, currency, paid_at, ready_at)
       SELECT gen_random_uuid(), site.id, 'ready', b.number, 'stub', 'stub', b.billing::design_billing, 100, 'eur',
              CASE WHEN b.billing = 'paid' THEN now() END, now()
       FROM site, (VALUES (4, 'paid'), (5, 'pending'), (6, 'pending')) AS b(number, billing)
       WHERE site.subdomain = $1`,
      [subdomain],
    );
    // Step 28: the shop's Stripe account is active and its newest order (Lucas) was paid online.
    // Rows only, no Stripe: the admin page shows them read-only.
    await db!.query(
      `UPDATE site SET stripe_account_id = 'acct_e2e' || substr(md5(id::text), 1, 12),
              stripe_charges_enabled = true, stripe_payouts_enabled = true,
              stripe_details_submitted = true, payment_online_enabled = true
       WHERE subdomain = $1`,
      [subdomain],
    );
    await db!.query(
      `UPDATE commande SET payment_method = 'online', payment_status = 'paid', paid_at = now(),
              stripe_payment_intent_id = 'pi_e2e_admin_paid'
       WHERE customer_name = 'Lucas Bernard'
         AND site_id = (SELECT id FROM site WHERE subdomain = $1)`,
      [subdomain],
    );
  } finally {
    await db!.end();
  }

  // --- Login: a wrong password, then the right one.
  await page.goto('/admin');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Espace administrateur' }),
  ).toBeVisible();
  await page.locator('#admin-email').fill(adminEmail);
  await page.locator('#admin-password').fill('pas-le-bon-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toContainText('Adresse e-mail ou mot de passe incorrect.');
  await audit(page, testInfo, 'a01-connexion');
  await page.locator('#admin-password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // --- Overview, the landing page.
  await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Suppressions en cours' })).toBeVisible();
  await expect(page.getByText('Chaque fiche client ouverte et chaque action')).toBeVisible();
  await audit(page, testInfo, 'a02-vue-ensemble');
  const reached = await checkFocusVisible(page, 'a02-vue-ensemble', 8);
  expect(reached[0]).toContain('Aller au contenu');

  // --- Clients: search, then open the shop owner's page.
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Clients' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
  await page.locator('#client-search').fill(shopEmail);
  await page.locator('#client-search').press('Enter');
  await expect(page).toHaveURL(/[?&]q=/);
  await settled(page, 'Liste des clients');
  await expect(page.getByRole('cell', { name: new RegExp(shopEmail) })).toBeVisible();
  await expect(page.getByRole('table')).not.toContainText('argon2');
  await audit(page, testInfo, 'a03-clients');
  await page.getByRole('link', { name: new RegExp(`^${SAMPLES.ecommerce.owner}`) }).click();

  // --- Client page: logged visit, sites, orders.
  await expect(
    page.getByRole('heading', { level: 1, name: SAMPLES.ecommerce.owner }),
  ).toBeVisible();
  await expect(page.getByText(/Ouverture de cette fiche inscrite dans le journal/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Commandes/ })).toContainText('2');
  await expect(page.getByRole('cell', { name: 'Camille Durand' })).toBeVisible();
  // Step 28: the shop's payments and each order's payment status, read-only.
  await expect(
    page.getByRole('definition').filter({ hasText: 'Paiements en ligne actifs' }),
  ).toContainText(/acct_e2e/);
  await expect(page.getByText('Payée (en ligne)', { exact: true })).toBeVisible();
  await expect(page.getByText('À régler (en personne)', { exact: true })).toBeVisible();
  const paidDesigns = page.getByRole('term').filter({ hasText: 'Designs IA payants' });
  await expect(paidDesigns).toHaveCount(1);
  await expect(page.getByRole('definition').filter({ hasText: '2 à facturer' })).toContainText(
    /2 à facturer \(2,00\s€\)\s*1 payé/,
  );
  await audit(page, testInfo, 'a04-fiche-client');

  // An order's detail, read-only (step 49): buyer, lines and status history; the status filter.
  const firstOrder = page
    .getByRole('region', { name: 'Commandes du client' })
    .getByRole('button', { name: /le détail$/ })
    .first();
  await firstOrder.click();
  await expect(firstOrder).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'Historique du statut' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Paiement' })).toBeVisible();
  await expect(page.getByText('pi_e2e_admin_paid')).toBeVisible();
  await audit(page, testInfo, 'a04b-fiche-client-commande');
  await page.locator('#admin-order-status').selectOption('cancelled');
  await expect(page.getByText('Aucune commande avec ce statut.')).toBeVisible();
  await page.locator('#admin-order-status').selectOption('all');
  await expect(page.getByRole('cell', { name: 'Camille Durand' })).toBeVisible();

  // Escape closes a dialog and gives the focus back to the button that opened it.
  const exportButton = page.getByRole('button', { name: 'Export RGPD' });
  await exportButton.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(exportButton).toBeFocused();

  // « Prolonger l'essai » (step 45): days and a required reason; the site's card follows.
  const extendButton = page.getByRole('button', { name: /^Prolonger l’essai/ });
  await extendButton.click();
  const extendDialog = page.getByRole('dialog');
  await expect(extendDialog.getByLabel('Nombre de jours (1 à 30)')).toBeFocused();
  await extendDialog.getByLabel('Nombre de jours (1 à 30)').fill('5');
  await extendDialog.getByLabel('Motif, inscrit dans le journal').fill('Cliente de la bêta (test)');
  await audit(page, testInfo, 'a10-dialogue-prolonger-essai');
  await extendDialog.getByRole('button', { name: 'Prolonger l’essai' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'prolongé' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Journal de ce client' })).toContainText(
    '5 jours de plus',
  );

  // « Exporter la boutique » (step 31): the whole shop as a zip download, logged.
  await page.getByRole('button', { name: /^Exporter la boutique/ }).click();
  const exportDialog = page.getByRole('dialog');
  await expect(
    exportDialog.getByRole('heading', { name: `Exporter la boutique ${subdomain} ?` }),
  ).toBeVisible();
  // A shop is always exported from its published version: no choice to make.
  await expect(exportDialog.getByRole('radio')).toHaveCount(0);
  await exportDialog
    .getByLabel('Motif, inscrit dans le journal (facultatif)')
    .fill('Le client héberge sa boutique (test)');
  await audit(page, testInfo, 'a11-dialogue-exporter-boutique');
  const zipping = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Télécharger l’export' }).click();
  expect((await zipping).suggestedFilename()).toBe(`${subdomain}-boutique.zip`);
  await expect(page.getByRole('status').filter({ hasText: 'Export de' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Journal de ce client' })).toContainText(
    'Boutique complète',
  );

  // Unpublish, with a reason.
  await page.getByRole('button', { name: /^Dépublier/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Dépublier ${subdomain} ?` })).toBeVisible();
  await expect(dialog.getByLabel('Motif, inscrit dans le journal (facultatif)')).toBeFocused();
  await dialog
    .getByLabel('Motif, inscrit dans le journal (facultatif)')
    .fill('Contenu signalé (test)');
  await audit(page, testInfo, 'a05-dialogue-depublier');
  await dialog.getByRole('button', { name: 'Dépublier le site' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'dépublié' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dépublier/ })).toHaveCount(0);

  // Restore the deleted site.
  await page.getByRole('button', { name: new RegExp(`^Restaurer le site ${deletedName}`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurer le site' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'restauré' })).toBeVisible();

  // That showcase site was never generated: its export says why it can't be made.
  await page
    .getByRole('button', { name: new RegExp(`^Exporter en projet React ${deletedName}`) })
    .click();
  const draftDialog = page.getByRole('dialog');
  await draftDialog.getByRole('button', { name: 'Télécharger l’export' }).click();
  await expect(draftDialog.getByRole('alert')).toHaveText(
    'Ce site n’a pas encore de contenu à exporter.',
  );
  await page.keyboard.press('Escape');
  await expect(draftDialog).toBeHidden();

  // GDPR export: a JSON download.
  await exportButton.click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button', { name: 'Télécharger l’export' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^siteforge-export-[0-9a-f]{8}-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const exported = JSON.parse(readFileSync(await download.path(), 'utf8')) as {
    account: { email: string };
  };
  expect(exported.account.email).toBe(shopEmail);
  expect(JSON.stringify(exported)).not.toMatch(/argon2|passwordHash/);
  const clientLog = page.getByRole('region', { name: 'Journal de ce client' });
  await expect(clientLog).toContainText('Export RGPD');
  await expect(clientLog).toContainText('Site dépublié');

  // --- A deleted account: its banner, then « Restaurer le compte ».
  await page.goto(`/admin/clients?state=deleted&q=${encodeURIComponent(goneEmail)}`);
  await settled(page, 'Liste des clients');
  await page.getByRole('link', { name: /^Paul Renard/ }).click();
  await expect(page.getByRole('region', { name: 'Compte supprimé' })).toBeVisible();
  await audit(page, testInfo, 'a06-fiche-compte-supprime');
  await page.getByRole('button', { name: 'Restaurer le compte' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurer le compte' }).click();
  await expect(page.getByRole('region', { name: 'Compte supprimé' })).toBeHidden();

  // --- Sites.
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Sites' })
    .click();
  await page.locator('#site-search').fill(subdomain);
  await page.locator('#site-search').press('Enter');
  await expect(page).toHaveURL(/[?&]q=/);
  await settled(page, 'Liste des sites');
  await expect(page.getByRole('cell', { name: /Dépublié aujourd’hui/ }).first()).toBeVisible();
  await audit(page, testInfo, 'a07-sites');

  // --- Journal, filtered on the shop owner.
  await page
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Journal' })
    .click();
  await page.locator('#target-filter').fill(shopEmail);
  await page.locator('#target-filter').press('Enter');
  await expect(page).toHaveURL(/[?&]target=/);
  await settled(page, 'Entrées du journal');
  const table = page.getByRole('table');
  for (const label of [
    'Fiche consultée',
    'Essai prolongé',
    'Site dépublié',
    'Restauration du site',
    'Export RGPD',
    'Export du site',
  ]) {
    await expect(table.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(table).toContainText('Motif : Contenu signalé (test)');
  await audit(page, testInfo, 'a08-journal');

  // --- Password page.
  await page.getByRole('link', { name: 'Mot de passe' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Changer mon mot de passe' }),
  ).toBeVisible();
  await audit(page, testInfo, 'a09-mot-de-passe');
  await page.locator('#admin-current-password').fill(ADMIN_PASSWORD);
  await page.locator('#admin-new-password').fill(`${ADMIN_PASSWORD}-2`);
  await page.locator('#admin-confirm-password').fill(`${ADMIN_PASSWORD}-2`);
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Mot de passe changé' })).toBeVisible();

  // --- Logout: back to the login screen, and the API refuses the old session.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Espace administrateur' }),
  ).toBeVisible();
  const after = await page.request.get('/api/admin/overview');
  expect(after.status()).toBe(401);
});

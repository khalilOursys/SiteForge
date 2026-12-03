import { expect, test } from '@playwright/test';
import {
  auditScreen,
  buildSite,
  checkFocusVisible,
  finishAndPublish,
  openDashboard,
  signUp,
  visible,
} from './flows';

// Step 18, T024 and T025: the builder (steps 1–8, « Mes sites », legal pages) and two sample generated
// sites (vitrine, and e-commerce with shop, product, cart and checkout), at 375 px and 1280 px.
// Each screen is screenshotted, measured and scanned with axe by `auditScreen`
// (e2e/.output/screens/<project>/); keyboard focus is checked on the dashboard and a public site.

test('vitrine : créateur complet, tableau de bord et site publié', async ({ page }, testInfo) => {
  await signUp(page, testInfo, 'vitrine');
  await buildSite(page, testInfo, 'vitrine');
  const publicUrl = await finishAndPublish(page, testInfo, 'vitrine');
  await openDashboard(page, testInfo, 'v09-mes-sites');
  await checkFocusVisible(page, 'v09-mes-sites');

  // Legal pages, from the footer.
  for (const [name, screen] of [
    ['Mentions légales', 'l-mentions'],
    ['Conditions d’utilisation', 'l-cgu'],
    ['Politique de confidentialité', 'l-confidentialite'],
  ] as const) {
    await page.getByRole('button', { name, exact: true }).last().click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await auditScreen(page, testInfo, screen);
  }

  // The published site, as a visitor.
  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await auditScreen(page, testInfo, 'v10-site-public');

  // T025: keyboard focus is visible, and the first Tab reaches the skip link.
  const reached = await checkFocusVisible(page, 'v10-site-public');
  expect(reached[0]).toContain('Aller au contenu');
});

test('e-commerce : créateur, catalogue, boutique, produit, panier et commande', async ({
  page,
}, testInfo) => {
  await signUp(page, testInfo, 'ecommerce');
  await buildSite(page, testInfo, 'ecommerce');
  const publicUrl = await finishAndPublish(page, testInfo, 'ecommerce');
  await openDashboard(page, testInfo, 'e09-mes-sites');

  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await auditScreen(page, testInfo, 'e10-site-public');

  const siteNav = page.getByRole('navigation', { name: 'Navigation du site généré' });
  await siteNav.getByRole('button', { name: 'Boutique', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Ouvrir la catégorie/ }).first()).toBeVisible();
  await auditScreen(page, testInfo, 'e11-boutique');

  await page.getByRole('button', { name: 'Ouvrir la catégorie Vêtements' }).click();
  await expect(page.getByRole('button', { name: /^Voir le produit/ }).first()).toBeVisible();
  await auditScreen(page, testInfo, 'e11-categorie');

  await page
    .getByRole('button', { name: /^Voir le produit/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Ajouter au panier' })).toBeVisible();
  await auditScreen(page, testInfo, 'e12-produit');

  await page.getByRole('button', { name: 'Ajouter au panier' }).click();
  await visible(page.getByRole('button', { name: /^Panier \(1\)/ })).click();
  await expect(page.locator('#ord-name')).toBeVisible();
  await auditScreen(page, testInfo, 'e13-panier');

  await page.locator('#ord-name').fill('Camille Durand');
  await page.locator('#ord-email').fill('camille@example.fr');
  await page.locator('#ord-phone').fill('06 12 34 56 78');
  await page.locator('#ord-address').fill('12 rue des Lilas');
  await page.locator('#ord-postal').fill('44000');
  await page.locator('#ord-city').fill('Nantes');
  await page.getByRole('button', { name: /Valider la commande/ }).click();
  await expect(page.getByText(/votre commande a bien été/)).toBeVisible();
  await auditScreen(page, testInfo, 'e14-commande-confirmee');
});

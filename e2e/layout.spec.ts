import { expect, test } from '@playwright/test';
import {
  auditScreen,
  buildSite,
  checkFocusVisible,
  finishAndPublish,
  openDashboard,
  signUp,
  openShopCategory,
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

  // Its other pages (step 38, T082), from the menu: the contact page has the form.
  for (const [link, title, screen] of [
    ['À propos', 'Notre histoire', 'v11-a-propos'],
    ['Services', 'Nos prestations', 'v11-services'],
    ['Contact', 'Contactez-nous', 'v11-contact'],
  ] as const) {
    await page.goto(publicUrl);
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    const inNav = nav.getByRole('link', { name: link, exact: true }).filter({ visible: true });
    if (await inNav.count()) {
      await inNav.first().click();
    } else {
      // At 375 px the links are in the menu panel.
      await visible(page.getByRole('button', { name: 'Ouvrir le menu' })).click();
      await page
        .getByRole('dialog', { name: 'Menu' })
        .getByRole('link', { name: link, exact: true })
        .click();
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await auditScreen(page, testInfo, screen);
  }
  await expect(page.getByRole('button', { name: 'Envoyer le message' })).toBeVisible();
  // The Step 4 social links: footer buttons, and the WhatsApp card on the contact page.
  const socials = page.locator('.sf-footer a.sf-social');
  await expect(socials).toHaveCount(3);
  await expect(socials.nth(0)).toHaveAttribute('href', 'https://www.facebook.com/lesblesdor');
  await expect(socials.nth(1)).toHaveAttribute('href', 'https://instagram.com/lesblesdor');
  await expect(socials.nth(2)).toHaveAttribute('href', 'https://wa.me/33612345678');
  await expect(page.locator('.sf-detail--whatsapp a')).toHaveAttribute(
    'href',
    'https://wa.me/33612345678',
  );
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

  // Part N (decision `lina-home-blocks`): « Nouveautés par rayon » on the second tab, and the
  // partner brands carousel (set through the API, then republished) in place of the band.
  const sites = (await (await page.request.get('/api/sites')).json()) as { id: string }[];
  const siteId = sites[0].id;
  const brands = await page.request.patch(`/api/sites/${siteId}/brands`, {
    data: {
      brands: [
        { name: 'Atelier du Lin', text: 'Lin lavé tissé en France', place: 'Roubaix' },
        { name: 'Maison Carthage', text: 'Maroquinerie en cuir pleine fleur', place: 'Lyon' },
        { name: 'Tissages de la Loire', text: 'Laines et cotons', place: 'Nantes' },
        { name: 'Sahel', text: '', place: '' },
        { name: 'Les Ateliers Réunis', text: 'Chaussures cousues main', place: 'Romans' },
      ].map((brand) => ({ image: '', imageAlt: '', ...brand })),
    },
  });
  expect(brands.status(), await brands.text()).toBe(200);
  const republish = await page.request.post(`/api/sites/${siteId}/publish`);
  expect(republish.status(), await republish.text()).toBeLessThan(300);
  await page.goto(publicUrl);
  await expect(page.locator('html.sf-js')).toBeAttached();
  const arrivalTabs = page.locator('#s-arrivals').getByRole('tab');
  if ((await arrivalTabs.count()) > 1) {
    await arrivalTabs.nth(1).click();
    await expect(arrivalTabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  }
  await expect(
    page.getByRole('heading', { level: 3, name: 'Maison Carthage', exact: true }),
  ).toBeVisible();
  await expect(page.locator('#s-cta')).toHaveCount(0);
  await auditScreen(page, testInfo, 'e10c-accueil-nouveautes-marques');

  // T081: the header's search window (focus in the field, Escape closes it and gives the focus
  // back), then a search on /boutique?q=.
  const productName = (await page.locator('.sf-product__name a').first().innerText()).trim();
  const searchButton = visible(page.getByRole('link', { name: 'Rechercher un article' }));
  await searchButton.click();
  const searchDialog = page.getByRole('dialog', { name: 'Recherche' });
  await expect(searchDialog).toBeVisible();
  await expect(searchDialog.getByRole('searchbox')).toBeFocused();
  await auditScreen(page, testInfo, 'e10b-recherche');
  await page.keyboard.press('Escape');
  await expect(searchDialog).toBeHidden();
  await expect(searchButton).toBeFocused();
  await searchButton.click();
  await searchDialog.getByRole('searchbox').fill(productName.split(' ')[0]);
  await searchDialog.getByRole('button', { name: 'Chercher' }).click();
  await expect(page).toHaveURL(/\/boutique\?q=/);
  await expect(page.locator('.sf-product__name a', { hasText: productName })).toBeVisible();
  await page.goto(publicUrl);

  // Step 38 (decision `shop-rendering`): the shop's pages are server HTML with real URLs.
  await expect(page.getByRole('heading', { name: 'Explorez par catégorie' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nos essentiels' })).toBeVisible();
  await visible(page.getByRole('link', { name: 'Boutique', exact: true })).click();
  await expect(page).toHaveURL(/\/boutique$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Boutique' })).toBeVisible();
  await auditScreen(page, testInfo, 'e11-boutique');
  // Part M (decision `lina-quick-view`): a card's « Aperçu » opens the quick view dialog.
  const quickView = visible(page.getByRole('button', { name: /^Aperçu de / }));
  await quickView.click();
  const quickDialog = page.locator('#sf-quickview [role="dialog"]');
  await expect(quickDialog.getByRole('button', { name: 'Fermer l’aperçu' })).toBeFocused();
  await auditScreen(page, testInfo, 'e11b-apercu');
  await page.keyboard.press('Escape');
  await expect(quickDialog).toBeHidden();
  await expect(quickView).toBeFocused();
  // Part P (decision `lina-quick-add`): a card's « + Ajouter » opens « Choix des options ».
  const firstCard = page.locator('ul.sf-products > li.sf-product').first();
  await firstCard.hover();
  const quickAdd = firstCard.getByRole('button', { name: /^Ajouter « / });
  await quickAdd.click();
  const chooser = page.getByRole('dialog', { name: 'Choix des options' });
  await expect(chooser.getByRole('button', { name: 'Ajouter au panier' })).toBeVisible();
  await auditScreen(page, testInfo, 'e11c-ajout-rapide');
  await page.keyboard.press('Escape');
  await expect(chooser).toBeHidden();
  await expect(quickAdd).toBeFocused();

  await openShopCategory(page, 'Vêtements');
  await expect(page).toHaveURL(/\/categorie\/vetements$/);
  await expect(page.locator('.sf-product__name a').first()).toBeVisible();
  await auditScreen(page, testInfo, 'e11-categorie');

  await page.locator('.sf-product__name a').first().click();
  await expect(page).toHaveURL(/\/produit\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('button', { name: 'Ajouter au panier' })).toBeVisible();
  await auditScreen(page, testInfo, 'e12-produit');

  const addButton = page.getByRole('button', { name: 'Ajouter au panier' });
  await addButton.click();
  // Decision `lina-quick-add`: the add opens the slide-out mini-cart, as Lina's.
  const miniCart = page.getByRole('dialog', { name: 'Mon panier' });
  await expect(miniCart.getByRole('link', { name: 'Voir le panier' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(miniCart).toBeHidden();
  await expect(addButton).toBeFocused();
  // T081: the cart icon opens it too (− / + change the quantity there).
  const cartButton = visible(page.getByRole('link', { name: /^Panier \(1\)/ }));
  await cartButton.click();
  await expect(miniCart.getByRole('link', { name: 'Voir le panier' })).toBeVisible();
  await expect(miniCart.getByText(/Sous-total/)).toBeVisible();
  await auditScreen(page, testInfo, 'e12b-mini-panier');
  await page.keyboard.press('Escape');
  await expect(miniCart).toBeHidden();
  await expect(cartButton).toBeFocused();
  await cartButton.click();
  await miniCart.getByRole('link', { name: 'Voir le panier' }).click();
  await expect(page).toHaveURL(/\/panier$/);
  await expect(page.getByRole('heading', { name: 'Résumé de la commande' })).toBeVisible();
  await auditScreen(page, testInfo, 'e13-panier');

  await page.getByRole('link', { name: 'Passer la commande' }).click();
  await expect(page).toHaveURL(/\/commande$/);
  await expect(page.locator('#sf-order-name')).toBeVisible();
  await auditScreen(page, testInfo, 'e13b-commande');

  await page.locator('#sf-order-name').fill('Camille Durand');
  await page.locator('#sf-order-email').fill('camille@example.fr');
  await page.locator('#sf-order-phone').fill('06 12 34 56 78');
  await page.locator('#sf-order-address').fill('12 rue des Lilas');
  await page.locator('#sf-order-postalCode').fill('44000');
  await page.locator('#sf-order-city').fill('Nantes');
  await page.getByRole('button', { name: 'Valider la commande' }).click();
  await expect(
    page.getByRole('heading', { name: 'Merci, votre commande est enregistrée' }),
  ).toBeVisible();
  await expect(visible(page.getByRole('link', { name: 'Panier', exact: true }))).toBeVisible();
  await auditScreen(page, testInfo, 'e14-commande-confirmee');
});

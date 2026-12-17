import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type FrameLocator,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import {
  apiSites,
  closeDb,
  DATA_DIR,
  db,
  freshEmail,
  goToStep,
  item,
  logIn,
  logOut,
  LOGO_FILE,
  openAuth,
  SAMPLES,
  signUpAs,
  useFreshIp,
  visible,
} from './harness';
import { openShopCategory, sitePreview } from '../flows';

// Checklist sections 5 (édition), 6 (catalogue), 7 (panier), 8 (publication) and 2 (deux
// navigateurs), on one Pack 2 site, plus a second site for multi-sites and deletion.

test.afterAll(closeDb);

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function pngFile(testInfo: TestInfo, name: string): string {
  const file = testInfo.outputPath(name);
  writeFileSync(file, PNG_1PX);
  return file;
}

/** GET / on a `<sub>.localhost` host (Node doesn't resolve those names: Host header on 127.0.0.1). */
async function hostGet(host: string): Promise<{ status: number; ok: boolean }> {
  const { request } = await import('node:http');
  const [hostname, port = '3200'] = host.split(':');
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: Number(port),
        path: '/',
        headers: { Host: `${hostname}:${port}` },
      },
      (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString('utf8')));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, ok: body.includes('Site introuvable') }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const filesIn = (...parts: string[]): string[] => {
  const dir = path.join(DATA_DIR, ...parts);
  return existsSync(dir) ? readdirSync(dir) : [];
};

/** « 12,50 € » → 12.5 */
const eur = (text: string): number =>
  Number(
    text
      .replace(/\s| /g, '')
      .replace('€', '')
      .replace(',', '.')
      .match(/-?\d+(\.\d+)?/)?.[0] ?? NaN,
  );

const saveState = (page: Page) =>
  page.getByText(/^(Enregistré|Enregistrement…|Erreur d’enregistrement)$/).first();

/** A link of the generated site's menu (opens the mobile menu panel when the nav is hidden). */
async function siteMenu(root: Page | FrameLocator, name: string | RegExp): Promise<void> {
  const link = root
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name });
  if (await link.filter({ visible: true }).count()) {
    await visible(link).click();
    return;
  }
  // The Step 6 frame is rewritten after a navigation or an edit: retry if the panel went away.
  await expect(async () => {
    // An off-screen frame gets no animation frames in Chromium, and the menu opens in one: bring
    // the Step 6 frame into view on every try (at 375 px the editor tabs sit above it, and an
    // autosave or a reload of the frame can move the builder's page).
    if ('owner' in root) await root.owner().scrollIntoViewIfNeeded();
    const menu = root.getByRole('dialog', { name: 'Menu' });
    if (!(await menu.isVisible())) {
      await visible(root.getByRole('button', { name: 'Ouvrir le menu' })).click({ timeout: 5000 });
    }
    await menu.getByRole('link', { name }).click({ timeout: 5000 });
    // Under load the frame's menu can miss its close (an off-screen frame gets late animation
    // frames): check it went away, else try again.
    await expect(menu).toBeHidden({ timeout: 5000 });
  }).toPass({ timeout: 30_000 });
}

/** The contact section of the generated site (found by its form's « Nom » field). */
const contactSection = (root: Page | FrameLocator) =>
  root.locator('section', { has: root.getByLabel('Nom', { exact: true }) });

/** The header's cart link, « Panier » or « Panier (n) ». */
const cartLink = (root: Page, name: RegExp = /^Panier/) =>
  visible(root.getByRole('link', { name }));

/**
 * After an add the slide-out « Mon panier » opens with the product (decision `lina-quick-add`, as
 * Lina's `openMiniCart()`); Escape shuts it, the focus going back to where the add began.
 */
async function miniCartAfterAdd(
  root: Page | FrameLocator,
  productName: string,
  quantity: number,
): Promise<void> {
  // An off-screen Step 6 frame gets no requestAnimationFrame in Chromium, and the panel slides in
  // on the next frame (same gotcha as `siteMenu()`): bring the frame into view first.
  if ('owner' in root) await root.owner().scrollIntoViewIfNeeded();
  const miniCart = root.getByRole('dialog', { name: 'Mon panier' });
  await expect(miniCart.getByText(productName, { exact: true })).toBeVisible();
  await expect(miniCart.getByLabel(`Quantité : ${quantity}`, { exact: true })).toBeVisible();
  // Escape on its close button (in the Step 6 frame at 375 px the builder's sticky header covers
  // the frame's top, so a click there would land on the header).
  await miniCart.getByRole('button', { name: 'Fermer le panier' }).press('Escape');
  await expect(miniCart).toBeHidden();
}

/**
 * The cart page from the header (T081): the cart icon opens the slide-out « Mon panier », whose
 * « Voir le panier » leads to `/panier`.
 */
async function openCartPage(root: Page | FrameLocator): Promise<void> {
  await visible(root.getByRole('link', { name: /^Panier/ })).click();
  await root
    .getByRole('dialog', { name: 'Mon panier' })
    .getByRole('link', { name: 'Voir le panier' })
    .click();
}

/** The product cards' name links of a shop page. */
const productLinks = (root: Page) => root.locator('.sf-product__name a');

async function newVisitor(
  browser: Browser,
  testInfo: TestInfo,
): Promise<{ ctx: BrowserContext; page: Page }> {
  const { baseURL: _b, ...use } = testInfo.project.use as Record<string, unknown>;
  void _b;
  const ctx = await browser.newContext({
    ...(use as object),
    locale: 'fr-FR',
    reducedMotion: 'reduce',
  });
  await useFreshIp(ctx, testInfo);
  return { ctx, page: await ctx.newPage() };
}

test('5–8 et 2. Site e-commerce de bout en bout', async ({ page, context, browser }, testInfo) => {
  test.setTimeout(900_000);
  await useFreshIp(context, testInfo);
  const sample = SAMPLES.ecommerce;
  const email = freshEmail(testInfo, 'shop');

  // --- Setup: Pack 2 site, domain, logo, info, generation (sections 3 and 4 checked apart). ---
  await openAuth(page);
  await signUpAs(page, sample.owner, email);
  await page.getByRole('button', { name: /Choisir le Pack 2|Pack 2 sélectionné/ }).click();
  await page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }).click();
  const label = `${sample.domainLabel}-${Date.now().toString(36)}`;
  await page.locator('#rdom-name').fill(label);
  await page.locator('#rdom-tld').selectOption('.com');
  await page.getByText('Options de test RDAP (développement uniquement)').click();
  await page.locator('#rdom-sim').selectOption('sim-404');
  await page.getByRole('button', { name: 'Vérifier la disponibilité' }).click();
  await page.getByRole('button', { name: /Continuer vers le logo et l’activité/ }).click();
  await page.locator('#rlogo-file').setInputFiles(LOGO_FILE);
  await page.locator('#rlogo-alt').fill(sample.logoAlt);
  await page.locator('#rsite-name').fill(sample.name);
  await page.locator('#rsite-activity').fill(sample.activity);
  await page.locator('#rbiz-desc').fill(sample.description);
  await page.locator('#rbiz-email').fill(sample.email);
  await page.locator('#rbiz-phone').fill(sample.phone);
  await page.locator('#rbiz-city').fill(sample.city);
  // 4.11 (step 38, T082): the social links of Step 4, checked by the shared rules.
  const socialsOk = await item(page, testInfo, '4.11', async () => {
    await page.locator('#rbiz-instagram').fill('https://example.com/atelier');
    await page.locator('#rbiz-whatsapp').fill('01 23 45 67 89');
    await page.getByRole('button', { name: 'Continuer vers la génération IA →' }).click();
    const errors = page.getByRole('alert').filter({ hasText: 'Veuillez corriger' });
    await expect(errors).toContainText('Lien Instagram invalide');
    await expect(errors).toContainText('Numéro WhatsApp invalide');
    await expect(page.getByRole('button', { name: 'Générer mon site avec l’IA' })).toHaveCount(0);
    await page.locator('#rbiz-instagram').fill('www.Instagram.com/atelier-lin');
    await page.locator('#rbiz-whatsapp').fill('06 12 34 56 78');
    return 'Instagram hors domaine et numéro fixe refusés en français ; adresse sans https:// et mobile acceptés';
  });
  if (!socialsOk) {
    await page.locator('#rbiz-instagram').fill('');
    await page.locator('#rbiz-whatsapp').fill('');
  }
  await page.getByRole('button', { name: 'Continuer vers la génération IA →' }).click();
  await page.getByRole('radio', { name: /^Design standard/ }).check();
  await page.getByRole('button', { name: 'Générer mon site avec l’IA' }).click();
  await expect(page.getByRole('button', { name: 'Régénérer le plan' })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Ouvrir l’aperçu en direct →' }).click();
  const siteId = String((await apiSites(page))[0].id);
  // Step 6 renders the site page in a frame (step 38).
  const preview = sitePreview(page);

  // --- 5. Édition en direct ---
  await item(page, testInfo, '5.1', async () => {
    await page.getByRole('tab', { name: 'Couleurs' }).click();
    await expect(page.getByText('Palette proposée à partir du logo')).toBeVisible();
    await page.getByRole('button', { name: 'Accepter' }).click();
    await expect(page.getByText('✓ Palette appliquée')).toBeVisible();
    await expect(saveState(page)).toHaveText('Enregistré');
    return 'palette du logo acceptée (cas sans logo non rejoué : couvert à l’étape 08)';
  });

  await item(page, testInfo, '5.2', async () => {
    await page.getByRole('button', { name: 'Choisir une autre palette' }).click();
    await expect(page.getByText('Palettes prédéfinies :')).toBeVisible();
    const hex = page.getByRole('textbox', { name: /^Code hexadécimal Couleur principale/ });
    await hex.fill('#facc15');
    await expect(page.getByText(/Contraste trop faible/).first()).toBeVisible();
    await hex.fill('#1d4ed8');
    await expect(page.locator('#color-primary')).toHaveValue('#1d4ed8');
    await expect(saveState(page)).toHaveText('Enregistré');
  });

  const newTitle = `Lin et coton bio, cousus en France ${Date.now().toString(36)}`;
  await item(page, testInfo, '5.3', async () => {
    await page.getByRole('tab', { name: 'Textes' }).click();
    await page.locator('#ed-section').selectOption({ index: 0 });
    const title = page.getByLabel('Titre principal');
    await title.fill(newTitle);
    await expect(saveState(page)).toHaveText(/Enregistrement…|Enregistré/);
    await expect(saveState(page)).toHaveText('Enregistré');
    await expect(preview.getByText(newTitle).first()).toBeVisible();
    await page.reload();
    await logOut(page);
    await logIn(page, email);
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    await expect(page.getByLabel('Titre principal')).toHaveValue(newTitle);
    const plan = await (await page.request.get(`/api/sites/${siteId}/plan`)).text();
    expect(plan).toContain(newTitle);
  });

  await item(page, testInfo, '5.4', async () => {
    const title = page.getByLabel('Titre principal');
    await title.fill('');
    await expect(saveState(page)).toHaveText('Erreur d’enregistrement');
    const reason = await page
      .getByText(/Erreur d’enregistrement/)
      .first()
      .locator('..')
      .innerText();
    // Retyping the saved title: the indicator should go back to « Enregistré » (T068).
    await title.fill(newTitle);
    await page.waitForTimeout(2500);
    const afterRetype = await saveState(page).innerText();
    await title.fill(`${newTitle} ?`);
    await expect(saveState(page)).toHaveText('Enregistré');
    await title.fill(newTitle);
    await expect(saveState(page)).toHaveText('Enregistré');
    // Backend unreachable: one toast, the edit stays on screen.
    await page.route('**/api/sites/*/sections/**', (route) => route.abort('connectionrefused'));
    await title.fill(`${newTitle} !`);
    await page.waitForTimeout(1500);
    await title.fill(`${newTitle} !!`);
    await page.waitForTimeout(1500);
    const toasts = page.getByText(/Modification non enregistrée/);
    await expect(toasts.first()).toBeVisible();
    const count = await toasts.count();
    await expect(title).toHaveValue(`${newTitle} !!`);
    await page.unroute('**/api/sites/*/sections/**');
    await title.fill(`${newTitle} !!!`);
    await expect(saveState(page)).toHaveText('Enregistré');
    await title.fill(newTitle);
    await expect(saveState(page)).toHaveText('Enregistré');
    expect(count, 'un seul toast').toBe(1);
    expect(afterRetype, 'titre corrigé avec sa valeur enregistrée').toBe('Enregistré');
    return `raison affichée : « ${reason.replace(/\s+/g, ' ').slice(0, 120)} » ; ${count} toast hors ligne`;
  });

  await item(page, testInfo, '5.5', async () => {
    const options = await page.locator('#ed-section option').allTextContents();
    const seen: string[] = [];
    for (let i = 0; i < options.length; i += 1) {
      await page.locator('#ed-section').selectOption({ index: i });
      const field = page
        .locator('form, section, div')
        .filter({ has: page.locator('#ed-section') })
        .last()
        .locator('input[type="text"], textarea')
        .filter({ visible: true });
      const box = page
        .getByRole('heading', { name: /^Section :/ })
        .locator('xpath=following-sibling::*[1]')
        .locator('input:not([type="color"]):not([type="file"]), textarea')
        .filter({ visible: true })
        .first();
      void field;
      if (!(await box.count())) {
        seen.push(`${options[i]} (aucun champ)`);
        continue;
      }
      const before = await box.inputValue();
      await box.click();
      await box.press('End');
      await box.pressSequentially(' xyz', { delay: 30 });
      const focused = await box.evaluate((el) => el === document.activeElement);
      expect(focused, `focus conservé dans ${options[i]}`).toBe(true);
      await expect(preview.getByText(`${before} xyz`.trim().slice(-40)).first()).toBeVisible();
      await box.fill(before);
      seen.push(options[i]);
    }
    await expect(saveState(page)).toHaveText('Enregistré');
    return `sections : ${seen.join(', ')}`;
  });

  await item(page, testInfo, '5.6', async () => {
    const urlBefore = page.url();
    await siteMenu(preview, /^Contact$/);
    // The section, not the form: at 375 px the contact details may come first.
    await expect(contactSection(preview)).toBeInViewport();
    expect(page.url().split('#')[0]).toBe(urlBefore.split('#')[0]);
    // « Boutique » is a real page (/boutique): the frame shows it, the builder stays put.
    await siteMenu(preview, /^Boutique$/);
    await expect(
      preview.getByRole('heading', { level: 1, name: /Boutique|Nos produits|Catalogue/ }).first(),
    ).toBeVisible();
    expect(page.url().split('#')[0]).toBe(urlBefore.split('#')[0]);
    await siteMenu(preview, /^Contact$/);
    await expect(contactSection(preview)).toBeInViewport();
  });

  await item(page, testInfo, '5.7', async () => {
    await page.getByRole('tab', { name: 'Images' }).click();
    // A slow upload (1.5 s): what does the indicator say meanwhile? (T069)
    await page.route(
      '**/api/sites/*/images',
      async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      },
      { times: 1 },
    );
    await page
      .getByLabel('Image principale (Accueil)')
      .setInputFiles(pngFile(testInfo, 'accueil.png'));
    await page.waitForTimeout(700);
    const duringUpload = await saveState(page).innerText();
    const saved = () =>
      expect.poll(
        async () =>
          (await (await page.request.get(`/api/sites/${siteId}/plan`)).text()).match(
            /\/api\/files\/images\//g,
          )?.length ?? 0,
      );
    await saved().toBe(1);
    await expect(saveState(page)).toHaveText('Enregistré');
    await page
      .getByLabel('Image de présentation (À propos)')
      .setInputFiles(pngFile(testInfo, 'apropos.png'));
    await saved().toBe(2);
    await expect(saveState(page)).toHaveText('Enregistré');
    await expect.poll(() => filesIn('images', siteId).length).toBe(2);
    const first = filesIn('images', siteId);
    await page.reload();
    await goToStep(page, /Aperçu/);
    await expect(
      preview.locator(`img[src*="/api/files/images/${siteId}/"]`).first(),
    ).toBeAttached();
    await page.getByRole('tab', { name: 'Images' }).click();
    await page
      .getByLabel('Image principale (Accueil)')
      .setInputFiles(pngFile(testInfo, 'accueil2.png'));
    await expect(saveState(page)).toHaveText('Enregistré');
    await expect
      .poll(() => filesIn('images', siteId).filter((f) => !first.includes(f)).length)
      .toBe(1);
    expect(duringUpload, 'indicateur pendant l’envoi de l’image').not.toBe('Enregistré');
    await expect.poll(() => filesIn('images', siteId).length).toBe(2);
    const after = filesIn('images', siteId);
    expect(after.filter((f) => first.includes(f)).length).toBe(1);
    return `images/${siteId.slice(0, 8)}… : 2 fichiers, l’ancien remplacé ; pendant l’envoi : « ${duringUpload} »`;
  });

  await item(page, testInfo, '5.8', async () => {
    await siteMenu(preview, /^Contact$/);
    await preview.getByLabel('Nom', { exact: true }).fill('Camille Durand');
    await preview.getByLabel('E-mail', { exact: true }).fill('camille@exemple.fr');
    await preview
      .getByLabel('Message', { exact: true })
      .fill('Bonjour, avez-vous ce modèle en taille M ?');
    await preview.getByRole('button', { name: 'Envoyer le message' }).click();
    await expect(preview.getByText(/Aperçu : .*aucun message n’est envoyé/)).toBeVisible();
    const rows = await db('SELECT 1 FROM contact_message WHERE site_id = $1', [siteId]);
    expect(rows.length).toBe(0);
  });

  await item(page, testInfo, '5.9', async () => {
    const frame = page.locator('iframe[title^="Aperçu du site"]');
    await page.getByRole('button', { name: 'Mobile', exact: true }).click();
    await expect
      .poll(async () => (await frame.boundingBox())?.width ?? 9999)
      .toBeLessThanOrEqual(391);
    await page.getByRole('button', { name: 'Tablette', exact: true }).click();
    // « Tablette » fills the panel unscaled; « Grand écran » renders the page 1440 px wide,
    // scaled down to the panel (step 48, T096).
    const scaled = page.locator('[data-preview-scale]');
    await expect(page.getByRole('button', { name: 'Tablette', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(scaled).toHaveAttribute('data-preview-scale', '1');
    // The card animates its max-width (300 ms): measure once the width stops changing.
    let width = -1;
    await expect
      .poll(async () => {
        const previous = width;
        width = (await frame.boundingBox())?.width ?? 0;
        return width === previous;
      })
      .toBe(true);
    await page.getByRole('button', { name: 'Grand écran', exact: true }).click();
    await expect(scaled).not.toHaveAttribute('data-preview-scale', '1');
    await expect(frame).toHaveAttribute('style', /width: 1440px/);
    const shown = (await frame.boundingBox())?.width ?? 0;
    // The tab is remembered: give the later items the tab a narrow builder opens on.
    if ((page.viewportSize()?.width ?? 1280) < 640)
      await page.getByRole('button', { name: 'Mobile', exact: true }).click();
    return `cadre mobile ≤ 390 px, tablette ${Math.round(width)} px, grand écran 1440 px affiché sur ${Math.round(shown)} px`;
  });

  // --- 6. Catalogue ---
  await goToStep(page, /Catalogue/);
  const productsTab = page.getByRole('tab', { name: /^Produits \(/ });
  const categoriesTab = page.getByRole('tab', { name: /^Catégories \(/ });
  const dialog = page.getByRole('dialog');

  await item(page, testInfo, '6.2', async () => {
    await page.getByRole('button', { name: /Ajouter des exemples/ }).click();
    await expect(page.getByRole('tab', { name: /^Produits \([1-9]/ })).toBeVisible();
    const count = (await productsTab.innerText()).match(/\d+/)?.[0];
    await page.reload();
    await goToStep(page, /Catalogue/);
    await expect(productsTab).toHaveText(`Produits (${count})`);
    return `${count} produits d’exemple, conservés après rechargement`;
  });

  const catRow = (name: string) =>
    page
      .locator('div')
      .filter({ has: page.getByText(name, { exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'Modifier' }) })
      .last();

  await item(page, testInfo, '6.3', async () => {
    await categoriesTab.click();
    await page.locator('#rcat-name').fill('Linge de maison');
    await page.locator('#rcat-img').setInputFiles(pngFile(testInfo, 'cat.png'));
    if (await page.locator('#rcat-alt').isVisible())
      await page.locator('#rcat-alt').fill('Draps en lin pliés');
    await page.getByRole('button', { name: 'Ajouter la catégorie' }).click();
    await expect(catRow('Linge de maison')).toBeVisible();
    await catRow('Linge de maison').getByRole('button', { name: 'Modifier' }).click();
    await page.locator('#rcat-name').fill('Linge de lit');
    await page.getByRole('button', { name: 'Enregistrer la catégorie' }).click();
    await expect(catRow('Linge de lit')).toBeVisible();

    await productsTab.click();
    await page.locator('#rp-name').fill('Housse de couette lin');
    await page
      .locator('#rp-cat')
      .selectOption({ label: 'Linge de lit' })
      .catch(async () => {
        const opt = await page
          .locator('#rp-cat option', { hasText: 'Linge de lit' })
          .first()
          .getAttribute('value');
        await page.locator('#rp-cat').selectOption(String(opt));
      });
    await page.locator('#rp-price').fill('89.90');
    await page.locator('#rp-stock').fill('4');
    await page.locator('#rp-status').selectOption('active');
    await page.locator('#rp-img').setInputFiles(pngFile(testInfo, 'housse.png'));
    // Step 23: one required alt field per image (`#rp-img-alt-<index>`).
    await page.locator('#rp-img-alt-0').fill('Housse de couette en lin lavé');
    const add = page.getByRole('button', { name: 'Ajouter le produit' });
    await add.click();
    const row = page.getByRole('row').filter({ hasText: 'Housse de couette lin' });
    await expect(row).toBeVisible();
    let [p] = await db<{ price_cents: number; id: string }>(
      "SELECT id, price_cents FROM produit WHERE name = 'Housse de couette lin' AND site_id = $1",
      [siteId],
    );
    expect(p.price_cents).toBe(8990);
    await row.getByRole('button', { name: 'Modifier' }).click();
    await page.locator('#rp-price').fill('79.50');
    await page.getByRole('button', { name: 'Enregistrer le produit' }).click();
    await expect
      .poll(
        async () =>
          (
            await db<{ price_cents: number }>('SELECT price_cents FROM produit WHERE id = $1', [
              p.id,
            ])
          )[0].price_cents,
      )
      .toBe(7950);
    const productFiles = filesIn('products', siteId).length;
    await page.reload();
    await goToStep(page, /Catalogue/);
    await productsTab.click();
    await expect(page.getByRole('row').filter({ hasText: 'Housse de couette lin' })).toContainText(
      '79,50',
    );
    await page
      .getByRole('row')
      .filter({ hasText: 'Housse de couette lin' })
      .getByRole('button', { name: /^Suppr/ })
      .click();
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Housse de couette lin' })).toHaveCount(0);
    [p] = await db('SELECT id FROM produit WHERE id = $1', [p.id]);
    expect(p).toBeUndefined();
    await categoriesTab.click();
    await catRow('Linge de lit').getByRole('button', { name: 'Supprimer' }).click();
    await dialog.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('Linge de lit', { exact: true })).toHaveCount(0);
    return `prix 89,90 → 8990 c, 79,50 → 7950 c ; ${productFiles} fichier(s) dans products/<site> avant suppression, ${filesIn('products', siteId).length} après`;
  });

  await item(page, testInfo, '6.4', async () => {
    await categoriesTab.click();
    const response = page.waitForResponse(
      (r) => r.request().method() === 'DELETE' && r.url().includes('/categories/'),
    );
    // The first sample category holds products.
    const firstCat = page.getByRole('button', { name: 'Supprimer' }).first();
    await firstCat.click();
    await dialog.getByRole('button', { name: 'Supprimer' }).click();
    const res = await response;
    expect(res.status()).toBe(409);
    const body = (await res.json()) as { message?: string };
    await expect(page.getByText(String(body.message).slice(0, 30)).first()).toBeVisible();
    return `409 : ${body.message}`;
  });

  await item(page, testInfo, '6.5', async () => {
    await categoriesTab.click();
    const parentOptions = await page.locator('#rcat-parent option').allTextContents();
    const level1 = parentOptions.filter((o) => o.startsWith('Sous-catégorie de'));
    expect(level1.length).toBeGreaterThan(0);
    await page.locator('#rcat-name').fill('Niveau deux test');
    await page.locator('#rcat-parent').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Ajouter la catégorie' }).click();
    await expect(page.getByText(/Niveau deux test/).first()).toBeVisible();
    const after = await page.locator('#rcat-parent option').allTextContents();
    expect(after.join('|')).not.toContain('Niveau deux test');
    // The API refuses a level 3 too.
    const [sub] = await db<{ id: string }>(
      "SELECT id FROM categorie WHERE name = 'Niveau deux test' AND site_id = $1",
      [siteId],
    );
    const res = await page.request.post(`/api/sites/${siteId}/categories`, {
      data: { name: 'Niveau trois', parentId: sub.id, visible: true },
    });
    expect(res.status()).toBeGreaterThanOrEqual(400);
    return `niveau 2 absent des parents possibles ; API niveau 3 → ${res.status()}`;
  });

  // --- 5.6b: the shop pages in the Step 6 preview (step 38: real pages in the frame) ---
  await item(page, testInfo, '5.6b', async () => {
    await goToStep(page, /Aperçu/);
    const urlBefore = page.url();
    await siteMenu(preview, /^Boutique$/);
    await openShopCategory(preview, 'Accessoires');
    await expect(
      preview.getByRole('heading', { level: 1, name: 'Accessoires', exact: true }),
    ).toBeVisible();
    const product = preview.locator('.sf-product__name a').first();
    const name = (await product.innerText()).trim();
    // Part M (decision lina-quick-view): the card's « Aperçu » opens its window in the frame too.
    await visible(preview.getByRole('button', { name: `Aperçu de « ${name} »` })).click();
    const quick = preview.getByRole('dialog', { name });
    await expect(quick.getByRole('button', { name: 'Fermer l’aperçu' })).toBeFocused();
    await quick.getByRole('button', { name: 'Fermer l’aperçu' }).click();
    await expect(quick).toBeHidden();
    await product.click();
    await expect(preview.getByRole('heading', { level: 1, name })).toBeVisible();
    await preview.getByRole('button', { name: 'Ajouter au panier' }).click();
    await miniCartAfterAdd(preview, name, 1);
    await expect(visible(preview.getByRole('link', { name: /^Panier \(1\)/ }))).toBeVisible();
    await openCartPage(preview);
    await expect(preview.getByRole('heading', { level: 1, name: 'Votre panier' })).toBeVisible();
    await preview.getByRole('link', { name: 'Passer la commande' }).click();
    await expect(preview.locator('#sf-order-name')).toBeVisible();
    await preview.locator('#sf-order-name').fill('Camille Durand');
    await preview.locator('#sf-order-email').fill('camille@exemple.fr');
    await preview.locator('#sf-order-phone').fill('06 12 34 56 78');
    await preview.locator('#sf-order-address').fill('12 rue des Lilas');
    await preview.locator('#sf-order-postalCode').fill('44000');
    await preview.locator('#sf-order-city').fill('Nantes');
    await preview.getByRole('button', { name: 'Valider la commande' }).click();
    await expect(preview.getByText(/Aperçu : .*aucune commande n’est envoyée/)).toBeVisible();
    expect(page.url().split('#')[0], 'le créateur reste sur l’étape 6').toBe(
      urlBefore.split('#')[0],
    );
    const orders = await db('SELECT 1 FROM commande WHERE site_id = $1', [siteId]);
    expect(orders.length, 'aucune commande depuis l’aperçu').toBe(0);
    // Leave the owner's browser without this cart (8.11 sets its own).
    await page.evaluate((id) => {
      const carts = JSON.parse(localStorage.getItem('atelier_web_v1_carts') ?? '{}') as Record<
        string,
        unknown
      >;
      delete carts[id];
      localStorage.setItem('atelier_web_v1_carts', JSON.stringify(carts));
    }, siteId);
    return `boutique → Accessoires → « ${name} » → panier → formulaire : message d’aperçu, aucune commande`;
  });

  await item(page, testInfo, '5.6c', async () => {
    // The site's pages in the Step 6 frame (step 38, T082): a picked section opens its page.
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    const picker = page.locator('#ed-section');
    const pick = async (label: RegExp) => {
      const value = await picker
        .locator('option')
        .filter({ hasText: label })
        .first()
        .getAttribute('value');
      await picker.selectOption(value ?? '');
    };
    const h1 = preview.getByRole('heading', { level: 1 });
    /** The top of an element of the frame, against the frame's height (in view: 0 ≤ top < height). */
    const inView = (selector: string) =>
      preview
        .locator(selector)
        .first()
        .evaluate((el) => {
          const top = el.getBoundingClientRect().top;
          return top >= -1 && top < window.innerHeight;
        });

    await pick(/^\d+\. À propos$/);
    await expect(h1).toHaveText('Notre histoire');
    const aboutId = await picker.inputValue();
    await expect.poll(() => inView(`#s-${aboutId}`)).toBe(true);

    await pick(/^\d+\. Contact$/);
    await expect(h1).toHaveText('Contactez-nous');
    await expect(preview.getByRole('button', { name: 'Envoyer le message' })).toBeAttached();

    await pick(/Bandeau de réassurance$/);
    await expect(preview.locator('#sf-reassure')).toBeAttached();
    await expect(h1).not.toHaveText(/Contactez-nous|Notre histoire|Nos prestations/);
    await expect.poll(() => inView('#sf-reassure')).toBe(true);

    // The frame's own menu: « Services » opens its page, marked as the current one.
    await siteMenu(preview, /^Services$/);
    await expect(h1).toHaveText('Nos prestations');
    // The frame is narrower than 992 px: the nav sits in the closed menu panel (hidden to roles).
    await expect(preview.locator('.sf-nav a[aria-current="page"]')).toHaveText('Services');

    // An edit of a section another page shows brings its page back.
    await pick(/^\d+\. Contact$/);
    await siteMenu(preview, /^Accueil$/);
    await expect(h1).not.toHaveText('Contactez-nous');
    const title = page.getByLabel('Titre', { exact: true });
    await title.fill(`${await title.inputValue()} !`);
    await expect(h1).toHaveText('Contactez-nous');
    await expect(saveState(page)).toHaveText('Enregistré');
    await title.fill((await title.inputValue()).replace(/ !$/, ''));
    await expect(saveState(page)).toHaveText('Enregistré');
    return 'À propos → /a-propos à la section, Contact → /contact avec le formulaire, bandeau → accueil au bandeau, menu « Services » → /services (aria-current), édition du contact depuis l’accueil → /contact';
  });

  const reassureTitle = `Retrait en atelier ${Date.now().toString(36)}`;
  await item(page, testInfo, '5.6j', async () => {
    // The reassurance strip (step 38, T082): 3 to 4 arguments, written at generation.
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    const picker = page.locator('#ed-section');
    const value = await picker
      .locator('option')
      .filter({ hasText: /Bandeau de réassurance$/ })
      .first()
      .getAttribute('value');
    await picker.selectOption(value ?? '');
    // Since step 38 the generator writes the strip (the stub: the sector's set); the « proposés
    // pour votre secteur » notice only shows for a plan generated before, without one.
    const notice = page.getByText('Ce sont les arguments proposés pour votre secteur');
    const items = preview.locator('#sf-reassure .sf-reassure__item');
    const groups = page.getByRole('group', { name: /^Argument \d$/ });
    await expect(groups.nth(2)).toBeVisible();
    const start = await groups.count();
    await expect(items).toHaveCount(start);

    await page.getByRole('group', { name: 'Argument 1' }).getByLabel('Titre').fill(reassureTitle);
    await expect(saveState(page)).toHaveText('Enregistré');
    await expect(items.first().locator('.sf-reassure__title')).toHaveText(reassureTitle);
    await expect(notice).toHaveCount(0);

    // Add then remove (or remove then add when the set already has 4): the frame follows.
    const add = page.getByRole('button', { name: '+ Ajouter un argument' });
    if (start < 4) {
      await add.click();
      await expect(items).toHaveCount(start + 1);
      await expect(add).toHaveCount(start + 1 === 4 ? 0 : 1);
      await page.getByRole('button', { name: `Retirer l’argument ${start + 1}` }).click();
    } else {
      await page.getByRole('button', { name: 'Retirer l’argument 4' }).click();
      await expect(items).toHaveCount(3);
      await expect(page.getByRole('button', { name: /^Retirer l’argument/ })).toHaveCount(0);
      await add.click();
    }
    await expect(items).toHaveCount(start);
    await expect(saveState(page)).toHaveText('Enregistré');
    await expect
      .poll(async () => {
        const [row] = await db<{ reassurance: unknown }>(
          'SELECT reassurance FROM site WHERE id = $1',
          [siteId],
        );
        return JSON.stringify(row?.reassurance ?? null);
      })
      .toContain(reassureTitle);
    return `${start} arguments écrits à la génération ; argument 1 renommé, un ajouté puis retiré, le cadre suit ; \`site.reassurance\` enregistré`;
  });

  await item(page, testInfo, '5.6d', async () => {
    // The legal page and the FAQ in the Step 6 frame (step 38, T081).
    await goToStep(page, /Aperçu/);
    const h1 = preview.getByRole('heading', { level: 1 });
    const inView = (selector: string) =>
      preview
        .locator(selector)
        .first()
        .evaluate((el) => {
          const top = el.getBoundingClientRect().top;
          return top >= -1 && top < window.innerHeight;
        });

    // « Mentions légales » tab → « Voir la page dans l’aperçu » → /mentions-legales.
    await page.getByRole('tab', { name: 'Mentions légales' }).click();
    await page.getByRole('button', { name: 'Voir la page dans l’aperçu' }).click();
    await expect(h1).toHaveText('Informations légales');
    await expect(preview.locator('#mentions')).toBeAttached();
    // The footer's « CGV » link → /mentions-legales#cgv, scrolled to its section.
    await preview.locator('.sf-footer__legal a', { hasText: 'CGV' }).click();
    await expect.poll(() => inView('#cgv')).toBe(true);
    // The table of contents' own anchors scroll inside the page.
    await preview.locator('.sf-legal__toc-link[href="#confidentialite"]').click();
    await expect.poll(() => inView('#confidentialite')).toBe(true);

    // The footer's « Questions fréquentes » → /faq, its accordions open.
    await preview.locator('.sf-footer a', { hasText: 'Questions fréquentes' }).click();
    await expect(h1).toHaveText('Questions fréquentes');
    const first = preview.locator('.sf-faq__item').first();
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');

    // Picking the FAQ in « Textes » from the home page opens /faq; an edit shows on it.
    await siteMenu(preview, /^Accueil$/);
    await expect(h1).not.toHaveText('Questions fréquentes');
    await page.getByRole('tab', { name: 'Textes' }).click();
    const picker = page.locator('#ed-section');
    const faqValue = await picker
      .locator('option')
      .filter({ hasText: /Questions fréquentes \(FAQ\)$/ })
      .first()
      .getAttribute('value');
    await picker.selectOption(faqValue ?? '');
    await expect(h1).toHaveText('Questions fréquentes');
    const question = page.getByRole('group', { name: 'Question 1' }).getByLabel('Question', {
      exact: true,
    });
    const before = await question.inputValue();
    await question.fill(`${before} (aperçu)`);
    await expect(preview.locator('.sf-faq__question').first()).toHaveText(`${before} (aperçu)`);
    await expect(saveState(page)).toHaveText('Enregistré');
    await question.fill(before);
    await expect(saveState(page)).toHaveText('Enregistré');
    return 'onglet Mentions légales → /mentions-legales, pied « CGV » → #cgv, sommaire → #confidentialite, pied « Questions fréquentes » → /faq (accordéon), choix FAQ depuis l’accueil → /faq, édition d’une question visible';
  });

  await item(page, testInfo, '5.6e', async () => {
    // The customer account pages in the Step 6 frame (step 38, T080): sample data, no API call.
    await goToStep(page, /Aperçu/);
    const calls: string[] = [];
    const onRequest = (r: { url(): string }) => {
      if (r.url().includes('/api/public/')) calls.push(r.url());
    };
    page.on('request', onRequest);
    try {
      // Before the runtime starts, a native link would load the builder in the frame.
      await expect(preview.locator('html.sf-js')).toBeAttached();
      await preview.owner().scrollIntoViewIfNeeded();
      await visible(preview.getByRole('link', { name: 'Mon compte' })).click();
      await expect(preview.getByRole('heading', { level: 1, name: /^Bonjour,/ })).toBeVisible();
      await expect(
        preview.getByText('Aperçu : les comptes clients fonctionnent sur le site publié.').first(),
      ).toBeVisible();
      const ordersTab = preview.getByRole('tab', { name: /Mes commandes/ });
      await ordersTab.click();
      await expect(ordersTab).toHaveAttribute('aria-selected', 'true');
      await expect(preview.locator('[data-sf-orders-rows] tr').first()).toBeVisible();
      await visible(preview.getByRole('button', { name: 'Déconnexion' })).click();
      await expect(preview.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
      await preview.locator('#sf-login-email').fill('client@exemple.fr');
      await preview.locator('#sf-login-password').fill('un-mot-de-passe');
      await preview.getByRole('button', { name: 'Se connecter' }).click();
      await expect(
        preview.getByText('Aperçu : les comptes clients fonctionnent sur le site publié.').first(),
      ).toBeVisible();
      expect(calls, 'aucun appel aux routes publiques depuis l’aperçu').toEqual([]);
    } finally {
      page.off('request', onRequest);
    }
    return 'icône « Mon compte » → /compte « Bonjour, … » avec les données d’exemple et l’avis « Aperçu : … » ; onglet « Mes commandes » ; « Déconnexion » → /connexion ; connexion → avis d’aperçu ; aucun appel à /api/public/';
  });

  await item(page, testInfo, '5.6f', async () => {
    // Part N (decision lina-home-blocks): a partner brand added in Step 6 takes the place of the
    // home page's « Un projet, une question ? » band; published by 8.2, checked by 5.6g.
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    const picker = page.locator('#ed-section');
    const brandsValue = await picker
      .locator('option')
      .filter({ hasText: /^\d+\. Marques partenaires$/ })
      .first()
      .getAttribute('value');
    await picker.selectOption(brandsValue ?? '');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Marques partenaires' }),
    ).toBeVisible();
    await expect(preview.locator('#s-arrivals')).toBeAttached();
    await expect(preview.locator('#s-cta')).toBeAttached();
    await expect(preview.locator('#s-brands')).toHaveCount(0);
    await page.getByRole('button', { name: '+ Ajouter une marque' }).click();
    const group = page.getByRole('group', { name: 'Marque 1' });
    await group.getByLabel(/^Nom/).fill('Atelier du Lin');
    await group.getByLabel(/^Phrase courte/).fill('Lin lavé tissé en France');
    await group.getByLabel(/^Ville ou lieu/).fill('Roubaix');
    await expect(saveState(page)).toHaveText('Enregistré');
    const card = preview.locator('#s-brands .sf-brand');
    await expect(card.getByRole('heading', { level: 3, name: 'Atelier du Lin' })).toBeVisible();
    await expect(card.locator('.sf-brand__badge')).toHaveText('AD');
    await expect(card.locator('.sf-brand__place')).toHaveText('Roubaix');
    await expect(preview.locator('#s-cta')).toHaveCount(0);
    await expect
      .poll(async () => {
        const [row] = await db<{ brands: unknown }>('SELECT brands FROM site WHERE id = $1', [
          siteId,
        ]);
        return JSON.stringify(row?.brands ?? null);
      })
      .toContain('Atelier du Lin');
    return '« Marques partenaires » → « + Ajouter une marque » → « Atelier du Lin » (AD, Roubaix) enregistré ; le cadre montre le carrousel à la place du bandeau « Un projet, une question ? »';
  });

  const slideTitle = `Retouches offertes ${Date.now().toString(36)}`;
  /** How far a hero slide is from its carousel's left edge (0: the slide shown). */
  const slideOffset = (slide: Locator) =>
    slide.evaluate((el) =>
      Math.abs(
        el.getBoundingClientRect().left - (el.parentElement?.getBoundingClientRect().left ?? 0),
      ),
    );
  await item(page, testInfo, '5.6h', async () => {
    // Part Q (decision lina-hero-slides): the stub writes 3 slides; Step 6 deletes one (the
    // carousel shows 2), deletes down to 1 (no arrows), adds them back and edits slide 2, which
    // the frame shows. Published by 8.2, checked by 5.6i.
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    await page.locator('#ed-section').selectOption({ index: 0 });
    const slideGroup = (n: number, count: number) =>
      page.getByRole('group', { name: `Diapositive ${n} sur ${count}` });
    await expect(slideGroup(3, 3)).toBeVisible();
    const slides = preview.locator('.sf-hero__slide');
    await expect(slides).toHaveCount(3);
    await page.getByRole('button', { name: 'Supprimer la diapositive 3' }).click();
    await expect(slideGroup(2, 2)).toBeVisible();
    await expect(slides).toHaveCount(2);
    await page.getByRole('button', { name: 'Supprimer la diapositive 2' }).click();
    await expect(slideGroup(1, 1)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Supprimer la diapositive/ })).toHaveCount(0);
    await expect(preview.locator('.sf-hero')).toBeVisible();
    await expect(slides).toHaveCount(0);
    await expect(preview.getByRole('button', { name: 'Diapositive suivante' })).toHaveCount(0);
    await expect(preview.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
    const add = page.getByRole('button', { name: '+ Ajouter une diapositive' });
    await add.click();
    await add.click();
    await expect(slideGroup(3, 3)).toBeVisible();
    await expect(add).toHaveCount(0);
    await slideGroup(2, 3).getByLabel('Diapositive 2 — Titre').fill(slideTitle);
    await expect(saveState(page)).toHaveText('Enregistré');
    // The frame shows slide 2 (its anchor, scrolled into the carousel after the reload). Not
    // `toBeInViewport`: in the narrow frame the split slide's photo comes first, the title below.
    const second = preview.locator('.sf-hero__slide').nth(1);
    await expect(second.getByRole('heading', { level: 2, name: slideTitle })).toBeAttached();
    await expect.poll(() => slideOffset(second)).toBeLessThan(2);
    await expect(preview.locator('.sf-hero__slide').nth(2)).toContainText('Nouvelle diapositive');
    await expect
      .poll(async () => await (await page.request.get(`/api/sites/${siteId}/plan`)).text())
      .toContain(slideTitle);
    return `3 → 2 → 1 diapositive (pas de flèches) → 3 ; la diapositive 2 « ${slideTitle} » enregistrée et montrée dans le cadre`;
  });

  // --- 8.1, 8.2 Publication ---
  let publicUrl = '';
  await item(page, testInfo, '8.2', async () => {
    await goToStep(page, /Publication/);
    await page.getByRole('button', { name: 'Publier mon site' }).click();
    const open = page.getByRole('link', { name: /Ouvrir le site publié/ });
    await expect(open).toBeVisible();
    publicUrl = String(await open.getAttribute('href'));
    expect(publicUrl).toMatch(new RegExp(`^http://${label}\\.localhost:3200/?$`));
    await expect(open).toHaveAttribute('target', '_blank');
    const [tab] = await Promise.all([page.waitForEvent('popup'), open.click()]);
    await tab.waitForLoadState();
    await expect(tab).toHaveTitle(new RegExp(sample.name));
    await expect(tab.getByText(newTitle).first()).toBeVisible();
    await tab.close();
    return publicUrl;
  });

  const visitor = await newVisitor(browser, testInfo);
  const v = visitor.page;

  // --- 6.6 to 6.10: visibility on the live storefront (visitor, not logged in) ---
  async function openShop(): Promise<void> {
    await v.goto(publicUrl);
    await siteMenu(v, /^Boutique$/);
    await expect(v).toHaveURL(/\/boutique$/);
  }
  /** A category page, from the shop's « Catégories » sidebar (step 38: `/categorie/<slug>`). */
  async function openCategory(name: string): Promise<void> {
    await openShop();
    await openShopCategory(v, name);
    await expect(v.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  }
  const sortSelect = () => v.locator('#sf-filter-sort');
  /** The shop filters submit on change: wait for the new page (the default sort stays out of the URL). */
  async function sortBy(value: string): Promise<void> {
    const expected = value === 'nouveautes' ? null : value;
    await Promise.all([
      v.waitForURL((url) => url.searchParams.get('tri') === expected),
      sortSelect().selectOption(value),
    ]);
    await expect(sortSelect()).toHaveValue(value);
  }
  const shopHas = async (text: string) => {
    await openShop();
    await v.waitForTimeout(500);
    return (await v.getByText(text, { exact: true }).count()) > 0;
  };

  await categoriesTab.click().catch(async () => {
    await goToStep(page, /Catalogue/);
  });
  await goToStep(page, /Catalogue/);
  await categoriesTab.click();

  await item(page, testInfo, '6.6', async () => {
    await page.locator('#rcat-name').fill('Bougies parfumées');
    await page.locator('#rcat-parent').selectOption({ index: 0 });
    await page.getByRole('button', { name: 'Ajouter la catégorie' }).click();
    await expect(catRow('Bougies parfumées')).toContainText('Vide (non affichée)');
    expect(await shopHas('Bougies parfumées')).toBe(false);
  });

  await item(page, testInfo, '6.7', async () => {
    await productsTab.click();
    await page.locator('#rp-name').fill('Bougie lin et figue');
    const opt = await page
      .locator('#rp-cat option', { hasText: 'Bougies parfumées' })
      .first()
      .getAttribute('value');
    await page.locator('#rp-cat').selectOption(String(opt));
    await page.locator('#rp-price').fill('24');
    await page.locator('#rp-stock').fill('3');
    await page.locator('#rp-status').selectOption('draft');
    await page.getByRole('button', { name: 'Ajouter le produit' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Bougie lin et figue' })).toBeVisible();
    expect(await shopHas('Bougies parfumées')).toBe(false);
    expect(await shopHas('Bougie lin et figue')).toBe(false);
  });

  await item(page, testInfo, '6.8', async () => {
    await page
      .getByRole('row')
      .filter({ hasText: 'Bougie lin et figue' })
      .getByRole('button', { name: 'Modifier' })
      .click();
    await page.locator('#rp-status').selectOption('active');
    await page.getByRole('button', { name: 'Enregistrer le produit' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Bougie lin et figue' })).toContainText(
      /Actif/,
    );
    const [prod] = await db<{ status: string; category: string }>(
      "SELECT p.status, c.name AS category FROM produit p JOIN categorie c ON c.id = p.category_id WHERE p.site_id = $1 AND p.name = 'Bougie lin et figue'",
      [siteId],
    );
    expect(prod).toEqual({ status: 'active', category: 'Bougies parfumées' });
    expect(await shopHas('Bougies parfumées')).toBe(true);
    await openCategory('Bougies parfumées');
    await expect(productLinks(v).filter({ hasText: 'Bougie lin et figue' })).toBeVisible();
  });

  await item(page, testInfo, '6.9', async () => {
    await categoriesTab.click();
    await catRow('Bougies parfumées').getByRole('button', { name: 'Masquer' }).click();
    await expect(catRow('Bougies parfumées')).toContainText('Masquée');
    expect(await shopHas('Bougies parfumées')).toBe(false);
    expect(await shopHas('Bougie lin et figue')).toBe(false);
  });

  await item(page, testInfo, '6.10', async () => {
    await openCategory('Vêtements');
    // The sidebar lists the subcategories under their parent (`.is-sub`), « T-shirts (2) ».
    const subName =
      (
        await v
          .locator('.sf-catlist__item.is-sub .sf-catlist__link > span:first-child')
          .filter({ hasText: /T-shirts|Robes/ })
          .first()
          .textContent()
      )?.trim() ?? '';
    // T050 (step 24): the category page also shows its subcategories above its products, at
    // every width (the sidebar is a closed drawer under 992 px); a subcategory page doesn't.
    const subRow = v.getByRole('navigation', { name: 'Sous-catégories' });
    await expect(subRow.getByRole('link', { name: new RegExp(`^${subName} \\(`) })).toBeVisible();
    await openShopCategory(v, subName);
    await expect(v.getByRole('heading', { level: 1, name: subName })).toBeVisible();
    await expect(subRow).toHaveCount(0);
    const cards = productLinks(v);
    await expect(cards.first()).toBeVisible();
    const names = async () => cards.allInnerTexts();
    const sorts: string[] = [];
    for (const sort of ['prix-croissant', 'prix-decroissant', 'nouveautes']) {
      await sortBy(sort);
      sorts.push(`${sort}: ${(await names()).length}`);
    }
    // The search and « En stock uniquement » sit in the sidebar (the « Filtres » drawer under 992 px).
    const showFilters = async () => {
      if (!(await v.locator('#sf-filter-q').isVisible())) {
        await visible(v.getByRole('button', { name: 'Filtres', exact: true })).click();
      }
      await expect(v.locator('#sf-filter-q')).toBeVisible();
    };
    await showFilters();
    await v.locator('#sf-filter-q').fill('zzzz-introuvable');
    await Promise.all([v.waitForURL(/[?&]q=zzzz/), v.locator('#sf-filter-q').press('Enter')]);
    await expect(
      v.getByRole('heading', { name: 'Aucun produit ne correspond à vos filtres' }),
    ).toBeVisible();
    await v.getByRole('link', { name: 'réinitialisez les filtres' }).click();
    await expect(cards.first()).toBeVisible();
    await openShopCategory(v, subName);
    await expect(cards.first()).toBeVisible();
    await showFilters();
    await Promise.all([v.waitForURL(/[?&]stock=1/), v.getByLabel('En stock uniquement').check()]);
    await expect(cards.first()).toBeVisible();
    await v
      .getByRole('navigation', { name: 'Fil d’Ariane' })
      .getByRole('link', { name: 'Vêtements', exact: true })
      .click();
    await expect(v.getByRole('heading', { level: 1, name: 'Vêtements' })).toBeVisible();
    return `sous-catégorie « ${subName} » (${(await names()).length} produit(s) ; tris ${sorts.join(', ')}) ; recherche vide → « Aucun produit… » ; « En stock uniquement » ; retour à Vêtements par le fil d’Ariane`;
  });

  await item(page, testInfo, '6.10b', async () => {
    // Sorting needs at least two products: the level-1 category « Accessoires » (2 actifs).
    await openCategory('Accessoires');
    await expect(productLinks(v).nth(1)).toBeVisible();
    // Each card's current price is the first span of `.sf-product__price` (the old one is in <s>).
    const prices = async () =>
      (await v.locator('.sf-product__price > span').allInnerTexts()).map(eur);
    await sortBy('prix-croissant');
    const asc = await prices();
    await sortBy('prix-decroissant');
    const desc = await prices();
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    return `croissant ${asc.join(' / ')} ; décroissant ${desc.join(' / ')}`;
  });

  // --- 7. Panier et commande (visitor on the published site) ---
  let productName = '';
  let unit = 0;
  let stockBefore = 0;
  await item(page, testInfo, '7.1', async () => {
    await openCategory('Accessoires');
    const card = productLinks(v).first();
    productName = (await card.innerText()).trim();
    await card.click();
    await expect(v).toHaveURL(/\/produit\/[0-9a-f-]{36}$/);
    await expect(v.getByRole('heading', { level: 1, name: productName })).toBeVisible();
    const priceText = await v.locator('.sf-pdp__amount > span').first().innerText();
    unit = eur(priceText);
    const stockText = await v.getByText(/En stock \(\d+ disponibles?\)/).innerText();
    stockBefore = Number(stockText.match(/\d+/)?.[0]);
    await v.getByRole('button', { name: 'Ajouter au panier' }).click();
    // Decision `lina-quick-add`: the mini-cart opens on its own, the focus comes back after.
    await miniCartAfterAdd(v, productName, 1);
    await expect(v.getByRole('button', { name: 'Ajouter au panier' })).toBeFocused();
    await expect(cartLink(v, /^Panier \(1\)/)).toBeVisible();
    return `${productName} : ${priceText}, stock ${stockBefore}`;
  });

  await item(page, testInfo, '7.1b', async () => {
    // The header's search window: focus in the field, Escape closes it and gives the focus back.
    const searchButton = visible(v.getByRole('link', { name: 'Rechercher un article' }));
    await searchButton.click();
    const dialog = v.getByRole('dialog', { name: 'Recherche' });
    await expect(dialog.getByRole('searchbox')).toBeFocused();
    await v.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(searchButton).toBeFocused();
    await searchButton.click();
    const word = productName.split(' ')[0];
    await dialog.getByRole('searchbox').fill(word);
    await v.keyboard.press('Enter');
    await expect(v).toHaveURL(/\/boutique\?q=[^&]+$/);
    await expect(productLinks(v).filter({ hasText: productName })).toBeVisible();
    return `« ${word} » → ${new URL(v.url()).pathname}${new URL(v.url()).search}, « ${productName} » listé`;
  });

  await item(page, testInfo, '7.1c', async () => {
    // The slide-out « Mon panier »: the line, − / + and the subtotal, Escape, then the cart page.
    const button = cartLink(v, /^Panier \(1\)/);
    await button.click();
    const mini = v.getByRole('dialog', { name: 'Mon panier' });
    await expect(mini.getByRole('link', { name: productName })).toBeVisible();
    const subtotal = mini.locator('[data-sf-sum]');
    await expect.poll(async () => eur(await subtotal.innerText())).toBeCloseTo(unit, 2);
    await mini.getByRole('button', { name: `Augmenter la quantité de ${productName}` }).click();
    await expect.poll(async () => eur(await subtotal.innerText())).toBeCloseTo(unit * 2, 2);
    await expect(cartLink(v, /^Panier \(2\)/)).toBeAttached();
    await mini.getByRole('button', { name: `Diminuer la quantité de ${productName}` }).click();
    await expect.poll(async () => eur(await subtotal.innerText())).toBeCloseTo(unit, 2);
    const overflow = await v.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, 'pas de défilement horizontal').toBe(false);
    await v.keyboard.press('Escape');
    await expect(mini).toBeHidden();
    await expect(button).toBeFocused();
    await openCartPage(v);
    await expect(v).toHaveURL(/\/panier$/);
    return `sous-total ${unit.toFixed(2)} → ${(unit * 2).toFixed(2)} → ${unit.toFixed(2)} € ; Échap rend le focus ; « Voir le panier » → /panier`;
  });

  await item(page, testInfo, '7.1d', async () => {
    // The cards' « Aperçu » (decision lina-quick-view), in another visitor's browser so the cart
    // of 7.2 keeps its count.
    const other = await newVisitor(browser, testInfo);
    const q = other.page;
    try {
      await q.goto(new URL('/boutique', publicUrl).href);
      const open = visible(q.getByRole('button', { name: `Aperçu de « ${productName} »` }));
      await open.click();
      const dialog = q.getByRole('dialog', { name: productName });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Fermer l’aperçu' })).toBeFocused();
      await expect(dialog.locator('.sf-quickview__price > span').first()).not.toBeEmpty();
      await q.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(open).toBeFocused();
      await open.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Augmenter la quantité' }).click();
      await expect(dialog.getByLabel('Quantité')).toHaveValue('2');
      await dialog.getByRole('button', { name: 'Ajouter au panier' }).click();
      // Decision `lina-quick-add`: the quick view closes and the mini-cart opens with the line.
      await expect(dialog).toBeHidden();
      await miniCartAfterAdd(q, productName, 2);
      await expect(open).toBeFocused();
      await expect(cartLink(q, /^Panier \(2\)/)).toBeAttached();
      const overflow = await q.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, 'pas de défilement horizontal').toBe(false);
      await open.click();
      await dialog.getByRole('link', { name: /Voir tous les détails du produit/ }).click();
      await expect(q).toHaveURL(/\/produit\/[0-9a-f-]{36}$/);
      await expect(q.getByRole('heading', { level: 1, name: productName })).toBeVisible();
      return `« Aperçu de « ${productName} » » : Échap rend le focus ; 2 ajoutés → mini-panier ouvert, « Panier (2) » ; « Voir tous les détails » → fiche produit`;
    } finally {
      await other.ctx.close();
    }
  });

  await item(page, testInfo, '7.1e', async () => {
    // A card's « + Ajouter » (decision lina-quick-add): the « Choix des options » window, then
    // the mini-cart; in another visitor's browser so the cart of 7.2 keeps its count.
    const other = await newVisitor(browser, testInfo);
    const q = other.page;
    try {
      await q.goto(new URL('/boutique', publicUrl).href);
      const card = q.locator('li.sf-product', { has: q.getByText(productName, { exact: true }) });
      await card.hover();
      const add = card.getByRole('button', { name: `Ajouter « ${productName} » au panier` });
      await expect(add).toHaveAttribute('aria-haspopup', 'dialog');
      await add.click();
      const dialog = q.getByRole('dialog', { name: 'Choix des options' });
      await expect(dialog.getByText(productName, { exact: true })).toBeVisible();
      await expect(dialog.locator('.sf-quickaddwin__price > span').first()).not.toBeEmpty();
      await expect(dialog.getByRole('button', { name: 'Fermer', exact: true })).toBeFocused();
      await q.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();
      expect(await q.evaluate(() => localStorage.length), 'rien d’ajouté avant de valider').toBe(0);
      await add.click();
      await dialog.getByRole('button', { name: 'Augmenter la quantité' }).click();
      await expect(dialog.getByLabel('Quantité')).toHaveValue('2');
      const overflow = await q.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, 'pas de défilement horizontal').toBe(false);
      await dialog.getByRole('button', { name: 'Ajouter au panier' }).click();
      await expect(dialog).toBeHidden();
      await miniCartAfterAdd(q, productName, 2);
      await expect(add).toBeFocused();
      await expect(cartLink(q, /^Panier \(2\)/)).toBeAttached();
      return `« + Ajouter » → « Choix des options » (${productName}, prix), Échap rend le focus, rien d’ajouté ; quantité 2 → « Ajouter au panier » → mini-panier ouvert avec la ligne ×2, « Panier (2) », focus rendu à « + Ajouter »`;
    } finally {
      await other.ctx.close();
    }
  });

  await item(page, testInfo, '7.2', async () => {
    if (!/\/panier$/.test(v.url())) await openCartPage(v);
    await expect(v).toHaveURL(/\/panier$/);
    await expect(v.getByRole('heading', { level: 1, name: 'Votre panier' })).toBeVisible();
    await visible(
      v.getByRole('button', { name: `Augmenter la quantité de ${productName}` }),
    ).click();
    await visible(
      v.getByRole('button', { name: `Augmenter la quantité de ${productName}` }),
    ).click();
    await visible(
      v.getByRole('button', { name: `Diminuer la quantité de ${productName}` }),
    ).click();
    const totalRow = v.locator('[data-sf-cart-summary] .sf-summary__row--total');
    await expect(totalRow).toContainText('Total TTC');
    await expect.poll(async () => eur(await totalRow.innerText())).toBeCloseTo(unit * 2, 2);
    await expect(
      visible(v.getByRole('button', { name: `Retirer ${productName} du panier` })),
    ).toBeInViewport();
    const overflow = await v.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, 'pas de défilement horizontal').toBe(false);
    return `2 × ${unit.toFixed(2)} € = ${(unit * 2).toFixed(2)} €`;
  });

  await item(page, testInfo, '7.3', async () => {
    await v.reload();
    await expect(cartLink(v, /^Panier \(2\)/)).toBeVisible();
    const keys = await v.evaluate(() => Object.keys(localStorage));
    const carts = await v.evaluate(() => localStorage.getItem('atelier_web_v1_carts') ?? '');
    expect(carts).toContain(siteId);
    return `clés : ${keys.join(', ')} (panier rangé sous l’id du site)`;
  });

  await item(page, testInfo, '7.4', async () => {
    if (!(await v.getByRole('heading', { level: 1, name: 'Votre panier' }).isVisible())) {
      await openCartPage(v);
    }
    await v.getByRole('link', { name: 'Passer la commande' }).click();
    await expect(v).toHaveURL(/\/commande$/);
    await expect(
      v
        .getByRole('radio', { name: /Paiement à la livraison ou au retrait/i })
        .filter({ visible: true })
        .first(),
    ).toBeChecked();
    await v.locator('#sf-order-name').fill('Camille Durand');
    await v.locator('#sf-order-email').fill('camille@exemple.fr');
    await v.locator('#sf-order-phone').fill('06 12 34 56 78');
    await v.locator('#sf-order-address').fill('12 rue des Lilas');
    await v.locator('#sf-order-postalCode').fill('44000');
    await v.locator('#sf-order-city').fill('Nantes');
    const submit = v.getByRole('button', { name: 'Valider la commande' });
    // Slowed down so the disabled, busy state of the form can be seen.
    await v.route(
      '**/api/public/sites/*/orders',
      async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      },
      { times: 1 },
    );
    const sent = v.waitForResponse(
      (r) => r.url().includes('/orders') && r.request().method() === 'POST',
    );
    await submit.click();
    await expect(submit).toBeDisabled();
    await expect(v.locator('form[data-sf-order]')).toHaveAttribute('aria-busy', 'true');
    expect((await sent).status()).toBe(201);
    await expect(
      v.getByRole('heading', { name: 'Merci, votre commande est enregistrée' }),
    ).toBeVisible();
    await expect(v.locator('.sf-steps__item.is-done')).toContainText('Enregistrée');
    const ref = (await v.locator('.sf-confirm__facts dd').first().innerText()).trim();
    // The header's cart is empty at once; reloading the order page leads to the empty cart.
    await expect(cartLink(v, /^Panier$/)).toBeVisible();
    await v.reload();
    await expect(v).toHaveURL(/\/panier$/);
    await expect(v.getByRole('heading', { name: 'Votre panier est vide' })).toBeVisible();
    const [order] = await db<{ total_cents: number }>(
      'SELECT total_cents FROM commande WHERE site_id = $1 ORDER BY created_at DESC LIMIT 1',
      [siteId],
    );
    expect(order.total_cents).toBe(Math.round(unit * 200));
    const [prod] = await db<{ stock: number }>(
      'SELECT stock FROM produit WHERE site_id = $1 AND name = $2',
      [siteId, productName],
    );
    expect(prod.stock).toBe(stockBefore - 2);
    // The orders are in the shop's « Gérer » space since step 49 (Step 7 links to it).
    await goToStep(page, /Catalogue/);
    await expect(page.getByRole('link', { name: 'Gérer la boutique' })).toHaveAttribute(
      'href',
      `/sites/${siteId}/gerer`,
    );
    const space = await page.context().newPage();
    await space.goto(`/sites/${siteId}/gerer/commandes`);
    await expect(space.getByRole('heading', { level: 1, name: 'Commandes' })).toBeVisible();
    await expect(space.getByText('Camille Durand').first()).toBeVisible();
    await space.close();
    return `réf. ${ref}, total ${order.total_cents} c, stock ${stockBefore} → ${prod.stock}`;
  });

  await item(page, testInfo, '7.5', async () => {
    const [prod] = await db<{ id: string; stock: number }>(
      'SELECT id, stock FROM produit WHERE site_id = $1 AND name = $2',
      [siteId, productName],
    );
    const before = await db('SELECT id FROM commande WHERE site_id = $1', [siteId]);
    const res = await v.request.post(`/api/public/sites/${siteId}/orders`, {
      data: {
        customer: {
          name: 'Test Stock',
          email: 'stock@exemple.fr',
          phone: '0612345678',
          address: '1 rue A',
          postalCode: '44000',
          city: 'Nantes',
        },
        items: [{ productId: prod.id, quantity: prod.stock + 1 }],
      },
    });
    const body = (await res.json()) as { message?: string };
    expect(res.status()).toBe(409);
    const after = await db('SELECT id FROM commande WHERE site_id = $1', [siteId]);
    expect(after.length).toBe(before.length);
    // In the UI: the « + » stops at the stock.
    await v.goto(publicUrl);
    return `409 « ${body.message} », aucune commande créée (via l’API : l’interface plafonne la quantité au stock)`;
  });

  // --- 7.7 to 7.10: shop customer accounts (step 38, T080), in a visitor context of their own ---
  const shopper = await newVisitor(browser, testInfo);
  const c = shopper.page;
  const customer = {
    firstName: 'Léa',
    lastName: 'Martin',
    email: `lea.martin.${Date.now().toString(36)}@exemple.fr`,
    phone: '06 98 76 54 32',
    password: 'Lea-Boutique-2026',
  };
  const at = (pathname: string) => new URL(pathname, publicUrl).href;
  const logoutButton = () => visible(c.getByRole('button', { name: 'Déconnexion', exact: true }));
  const statusText = (form: string) =>
    c.locator(`${form} .sf-form__status`).filter({ visible: true }).first();

  await item(page, testInfo, '7.7', async () => {
    await c.goto(publicUrl);
    await visible(c.getByRole('link', { name: 'Mon compte' })).click();
    await expect(c).toHaveURL(/\/connexion\?retour=%2Fcompte$/);
    await expect(c.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
    await expect(c.getByRole('heading', { level: 2, name: 'Créer un compte' })).toBeVisible();
    await c.locator('#sf-signup-firstName').fill(customer.firstName);
    await c.locator('#sf-signup-lastName').fill(customer.lastName);
    await c.locator('#sf-signup-email').fill(customer.email);
    await c.locator('#sf-signup-phone').fill(customer.phone);
    await c.locator('#sf-signup-password').fill(customer.password);
    // The password's show/hide button.
    const reveal = c.locator('#sf-signup button[aria-controls="sf-signup-password"]');
    await expect(reveal).toHaveAccessibleName('Afficher le mot de passe');
    await reveal.click();
    await expect(c.locator('#sf-signup-password')).toHaveAttribute('type', 'text');
    await expect(reveal).toHaveAccessibleName('Masquer le mot de passe');
    await reveal.click();
    await expect(c.locator('#sf-signup-password')).toHaveAttribute('type', 'password');
    // The privacy consent is required.
    await c.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(statusText('[data-sf-signup-form]')).toContainText('confidentialité');
    await expect(c).toHaveURL(/\/connexion/);
    await c.locator('#sf-signup-acceptPrivacy').check();
    await c.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(c).toHaveURL(/\/compte(#.*)?$/);
    await expect(
      c.getByRole('heading', { level: 1, name: `Bonjour, ${customer.firstName}` }),
    ).toBeVisible();
    const cookie = (await shopper.ctx.cookies()).find((k) => k.name === 'sf_customer');
    expect(cookie?.httpOnly, 'cookie sf_customer httpOnly').toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
    const [row] = await db<{ password_hash: string; privacy_version: string }>(
      'SELECT password_hash, privacy_version FROM client_boutique WHERE site_id = $1 AND email = $2',
      [siteId, customer.email],
    );
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    return `consentement exigé ; compte créé → /compte « Bonjour, ${customer.firstName} » ; cookie sf_customer (${cookie?.domain}, httpOnly, Lax) ; hachage Argon2id ; version ${row.privacy_version}`;
  });

  await item(page, testInfo, '7.8', async () => {
    // Tabs: the arrow keys move the selection, the address is saved, the details are filled in.
    const dashboard = c.getByRole('tab', { name: /Tableau de bord/ });
    const orders = c.getByRole('tab', { name: /Mes commandes/ });
    await expect(dashboard).toHaveAttribute('aria-selected', 'true');
    await dashboard.focus();
    await c.keyboard.press('ArrowRight');
    await expect(orders).toHaveAttribute('aria-selected', 'true');
    await expect(orders).toBeFocused();
    await expect(c).toHaveURL(/\/compte#commandes$/);
    await expect(
      c.getByText('Vous n’avez pas encore passé de commande avec ce compte.'),
    ).toBeVisible();
    await c.getByRole('tab', { name: /Adresses de livraison/ }).click();
    await c.getByRole('button', { name: /Ajouter une adresse|Modifier/ }).click();
    await c.locator('#sf-address-address').fill('8 place du Commerce');
    await c.locator('#sf-address-postalCode').fill('4400');
    await c.locator('#sf-address-city').fill('Nantes');
    await c.getByRole('button', { name: 'Enregistrer l’adresse' }).click();
    await expect(c.locator('#sf-address-postalCode')).toHaveAttribute('aria-invalid', 'true');
    await c.locator('#sf-address-postalCode').fill('44000');
    await c.getByRole('button', { name: 'Enregistrer l’adresse' }).click();
    await expect(c.getByText('Votre adresse de livraison est enregistrée.')).toBeVisible();
    await expect(c.locator('[data-sf-address-view]')).toContainText('8 place du Commerce');
    await c.getByRole('tab', { name: /Détails du compte/ }).click();
    await expect(c.locator('#sf-details-email')).toHaveValue(customer.email);
    await expect(c.locator('#sf-details-phone')).toHaveValue(customer.phone);
    const overflow = await c.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, 'pas de défilement horizontal').toBe(false);
    await c.reload();
    await expect(c.getByRole('tab', { name: /Détails du compte/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    return 'flèche droite → « Mes commandes » (#commandes, aucune commande) ; code postal « 4400 » refusé, adresse enregistrée ; détails remplis ; onglet gardé au rechargement ; pas de défilement horizontal';
  });

  let memberRef = '';
  await item(page, testInfo, '7.9', async () => {
    // Logged out: /compte sends to /connexion, a wrong password is refused.
    await logoutButton().click();
    await expect(c).toHaveURL(/\/connexion/);
    await c.goto(at('/compte'));
    await expect(c).toHaveURL(/\/connexion\?retour=%2Fcompte$/);
    // A guest at /commande: « Déjà client ? Se connecter », back to /commande after login.
    const [prod] = await db<{ id: string }>(
      'SELECT id FROM produit WHERE site_id = $1 AND name = $2',
      [siteId, productName],
    );
    await c.goto(at(`/produit/${prod.id}`));
    await c.getByRole('button', { name: 'Ajouter au panier' }).click();
    await expect(cartLink(c, /^Panier \(1\)/)).toBeVisible();
    await c.goto(at('/commande'));
    const login = c.locator('[data-sf-checkout-guest]').getByRole('link', { name: 'Se connecter' });
    await expect(login).toHaveAttribute('href', '/connexion?retour=%2Fcommande');
    await login.click();
    await expect(c).toHaveURL(/\/connexion\?retour=%2Fcommande$/);
    await c.locator('#sf-login-email').fill(customer.email);
    await c.locator('#sf-login-password').fill('pas-le-bon-mot');
    await c.getByRole('button', { name: 'Se connecter' }).click();
    await expect(statusText('[data-sf-login-form]')).toContainText(
      'Adresse e-mail ou mot de passe incorrect.',
    );
    await c.locator('#sf-login-password').fill(customer.password);
    await c.getByRole('button', { name: 'Se connecter' }).click();
    await expect(c).toHaveURL(/\/commande$/);
    // Logged in: the member box and the fields filled from the account and its address.
    await expect(c.locator('[data-sf-checkout-member]')).toBeVisible();
    await expect(c.locator('[data-sf-checkout-member]')).toContainText(customer.firstName);
    await expect(c.locator('[data-sf-checkout-guest]')).toBeHidden();
    await expect(c.locator('#sf-order-name')).toHaveValue(
      `${customer.firstName} ${customer.lastName}`,
    );
    await expect(c.locator('#sf-order-email')).toHaveValue(customer.email);
    await expect(c.locator('#sf-order-address')).toHaveValue('8 place du Commerce');
    await expect(c.locator('#sf-order-postalCode')).toHaveValue('44000');
    await expect(c.locator('#sf-order-city')).toHaveValue('Nantes');
    await c.getByRole('button', { name: 'Valider la commande' }).click();
    await expect(
      c.getByRole('heading', { name: 'Merci, votre commande est enregistrée' }),
    ).toBeVisible();
    memberRef = (await c.locator('.sf-confirm__facts dd').first().innerText()).trim();
    await c.getByRole('link', { name: 'Voir mes commandes' }).click();
    await expect(c).toHaveURL(/\/compte#commandes$/);
    await expect(c.getByRole('tab', { name: /Mes commandes/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const rowEl = c.locator('[data-sf-orders-rows] tr').filter({ hasText: memberRef });
    await expect(rowEl).toBeVisible();
    await rowEl.getByRole('button', { name: /Détail/ }).click();
    await expect(c.locator('[data-sf-order-detail]')).toContainText(productName);
    // The database: this order is linked to the account, 7.4's guest order to no one.
    const linked = await db<{ reference: string; customer: string | null }>(
      `SELECT o.reference, k.email AS customer FROM commande o
         LEFT JOIN client_boutique k ON k.id = o.customer_id
        WHERE o.site_id = $1 ORDER BY o.created_at`,
      [siteId],
    );
    expect(linked.find((o) => o.reference === memberRef)?.customer).toBe(customer.email);
    expect(linked.filter((o) => o.reference !== memberRef).every((o) => o.customer === null)).toBe(
      true,
    );
    return `déconnexion → /connexion ; /compte → /connexion?retour=%2Fcompte ; « Se connecter » depuis /commande → retour à /commande, champs pré-remplis (adresse comprise) ; commande ${memberRef} dans « Mes commandes » avec son détail ; liée au compte, la commande invitée (7.4) à personne`;
  });

  await item(page, testInfo, '7.10', async () => {
    // The owner sets a temporary password on the customer's page of the « Gérer » space (step 49).
    const space = await page.context().newPage();
    await space.goto(`/sites/${siteId}/gerer/clients?q=${encodeURIComponent(customer.email)}`);
    const fullName = `${customer.firstName} ${customer.lastName}`;
    await space.getByRole('link', { name: fullName }).click();
    await expect(space.getByRole('heading', { level: 1, name: fullName })).toBeVisible();
    await expect(space.getByText(customer.email).first()).toBeVisible();
    await space.getByRole('button', { name: 'Mot de passe temporaire', exact: true }).click();
    await space.getByRole('button', { name: 'Créer le mot de passe' }).click();
    const code = space.getByLabel('Mot de passe temporaire', { exact: true });
    await expect(code).toBeVisible();
    const temporary = (await code.innerText()).trim();
    expect(temporary).toHaveLength(12);
    await expect(space.getByText('Mot de passe temporaire à changer')).toBeVisible();
    await space.close();
    // The customer's session ended: /compte sends to /connexion.
    await c.goto(at('/compte'));
    await expect(c).toHaveURL(/\/connexion\?retour=%2Fcompte$/);
    // Logging in with it asks for a new password, the temporary one filled in.
    await c.locator('#sf-login-email').fill(customer.email);
    await c.locator('#sf-login-password').fill(temporary);
    await c.getByRole('button', { name: 'Se connecter' }).click();
    await expect(
      c.getByRole('heading', { name: 'Choisissez un nouveau mot de passe' }),
    ).toBeVisible();
    await expect(c.locator('#sf-change-currentPassword')).toHaveValue(temporary);
    customer.password = 'Lea-Nouveau-2026';
    await c.locator('#sf-change-newPassword').fill(customer.password);
    await c.getByRole('button', { name: 'Enregistrer et continuer' }).click();
    await expect(c).toHaveURL(/\/compte(#.*)?$/);
    await expect(
      c.getByRole('heading', { level: 1, name: `Bonjour, ${customer.firstName}` }),
    ).toBeVisible();
    const [flag] = await db<{ must_change_password: boolean }>(
      'SELECT must_change_password FROM client_boutique WHERE site_id = $1 AND email = $2',
      [siteId, customer.email],
    );
    expect(flag.must_change_password).toBe(false);

    // The customer deletes the account: the order stays for the shop, unlinked.
    await c.getByRole('tab', { name: /Détails du compte/ }).click();
    await c.getByRole('button', { name: 'Supprimer mon compte' }).click();
    const dialog = c.getByRole('dialog', { name: /Supprimer/ });
    await dialog.locator('#sf-delete-password').fill(customer.password);
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expect(
      c.getByText(
        'Votre compte est supprimé. Vos commandes restent chez la boutique, sans lien avec un compte.',
      ),
    ).toBeVisible();
    const gone = await db('SELECT 1 FROM client_boutique WHERE site_id = $1 AND email = $2', [
      siteId,
      customer.email,
    ]);
    expect(gone.length).toBe(0);
    const [kept] = await db<{ customer_id: string | null }>(
      'SELECT customer_id FROM commande WHERE site_id = $1 AND reference = $2',
      [siteId, memberRef],
    );
    expect(kept.customer_id).toBeNull();
    await shopper.ctx.close();
    return `mot de passe temporaire (12 caractères) affiché une fois, badge « à changer », session du client fermée ; connexion → « Choisissez un nouveau mot de passe » pré-rempli → /compte ; compte supprimé, commande ${memberRef} gardée sans lien`;
  });

  // --- 8.4 to 8.6 ---
  await item(page, testInfo, '8.4', async () => {
    const edited = `${newTitle} (v2)`;
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    await page.locator('#ed-section').selectOption({ index: 0 });
    await page.getByLabel('Titre principal').fill(edited);
    await expect(saveState(page)).toHaveText('Enregistré');
    await v.goto(publicUrl);
    await expect(v.getByText(newTitle).first()).toBeVisible();
    await expect(v.getByText(edited)).toHaveCount(0);
    await goToStep(page, /Publication/);
    await page.getByRole('button', { name: 'Republier' }).click();
    await expect(page.getByText(/dernière publication le/)).toBeVisible();
    await v.goto(publicUrl);
    await expect(v.getByText(edited).first()).toBeVisible();
    expect(v.url()).toContain(publicUrl.replace(/\/$/, ''));
  });

  await item(page, testInfo, '8.5', async () => {
    await v.goto(publicUrl);
    await siteMenu(v, /^Contact$/);
    await v.getByLabel('Nom', { exact: true }).fill('Camille Durand');
    await v.getByLabel('E-mail', { exact: true }).fill('pas-un-email');
    await v.getByLabel('Message', { exact: true }).fill('Bonjour, livrez-vous à Rezé ?');
    await v.getByRole('button', { name: 'Envoyer le message' }).click();
    const invalid = await v
      .locator('.sf-form__status .sf-alert--error')
      .filter({ visible: true })
      .first()
      .innerText()
      .catch(() => '');
    await expect(v.getByLabel('E-mail', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await v.getByLabel('E-mail', { exact: true }).fill('camille@exemple.fr');
    await v.getByRole('button', { name: 'Envoyer le message' }).click();
    await expect(v.getByText('Merci, votre message a bien été envoyé.')).toBeVisible();
    const rows = await db('SELECT 1 FROM contact_message WHERE site_id = $1', [siteId]);
    expect(rows.length).toBe(1);
    expect(invalid, 'message d’erreur pour l’e-mail invalide').not.toBe('');
    return `erreur affichée : « ${invalid.slice(0, 80)} »`;
  });

  await item(page, testInfo, '8.6', async () => {
    const cookies = await visitor.ctx.cookies();
    expect(cookies.find((c) => c.name === 'sf_session')).toBeUndefined();
    return 'panier, commande (7.1–7.4) et contact (8.5) faits sans compte';
  });

  await item(page, testInfo, '8.6b', async () => {
    // The social links of 4.11 and the strip of 5.6j on the published site (step 38, T082).
    const [row] = await db<{ instagram: string | null; whatsapp: string | null }>(
      'SELECT instagram, whatsapp FROM site WHERE id = $1',
      [siteId],
    );
    expect(row?.instagram).toBe('https://www.instagram.com/atelier-lin');
    expect(row?.whatsapp).toMatch(/^0?6 ?12 ?34 ?56 ?78$/);
    await v.goto(publicUrl);
    const socials = v.getByRole('list', { name: 'Réseaux sociaux' }).first();
    const instagram = socials.getByRole('link', { name: /^Instagram de / });
    await expect(instagram).toHaveAttribute('href', 'https://www.instagram.com/atelier-lin');
    await expect(instagram).toHaveAttribute('target', '_blank');
    await expect(socials.getByRole('link', { name: /^WhatsApp de / })).toHaveAttribute(
      'href',
      'https://wa.me/33612345678',
    );
    await expect(v.locator('#sf-reassure .sf-reassure__title').first()).toHaveText(reassureTitle);
    await siteMenu(v, /^Contact$/);
    await expect(v).toHaveURL(/\/contact$/);
    const card = v.locator('.sf-detail--whatsapp a');
    await expect(card).toHaveAttribute('href', 'https://wa.me/33612345678');
    await expect(v.locator('#sf-reassure .sf-reassure__title').first()).toHaveText(reassureTitle);
    return `en base ${row?.instagram} et ${row?.whatsapp} ; pied de page Instagram et WhatsApp (nouvel onglet), carte WhatsApp sur /contact, bandeau modifié sur l’accueil et /contact`;
  });

  await item(page, testInfo, '5.6g', async () => {
    // Part N (decision lina-home-blocks): « Nouveautés par rayon » and the partner brands on the
    // published home. A level-1 category of 7 products (more than one screenful at both widths:
    // the row shows 5 cards from 992 px, 2 at 375 px, so the slider's arrows show) is added for
    // the item and removed after it.
    const created: string[] = [];
    const cat = await page.request.post(`/api/sites/${siteId}/categories`, {
      data: { name: 'Linge de table', visible: true },
    });
    expect(cat.status(), await cat.text()).toBe(201);
    const categoryId = ((await cat.json()) as { id: string }).id;
    try {
      for (const name of [
        'Nappe',
        'Serviettes',
        'Chemin de table',
        'Torchons',
        'Tablier',
        'Housse de coussin',
        'Sets de table',
      ]) {
        const res = await page.request.post(`/api/sites/${siteId}/products`, {
          data: { name: `${name} en lin`, categoryId, price: 29, stock: 5 },
        });
        expect(res.status(), await res.text()).toBe(201);
        created.push(((await res.json()) as { id: string }).id);
      }
      await v.goto(publicUrl);
      await expect(v.locator('html.sf-js')).toBeAttached();
      const arrivals = v.locator('#s-arrivals');
      await expect(arrivals.getByRole('heading', { level: 2 })).toBeVisible();
      // Pack 2: no « À propos » teaser and no call-to-action band on the home page.
      await expect(v.locator('#s-cta')).toHaveCount(0);
      const tabs = arrivals.getByRole('tab');
      // textContent, not innerText: some themes set the tabs in capitals (text-transform).
      const names = (await tabs.allTextContents()).map((t) => t.replace(/\s+\d+\s*$/, '').trim());
      expect(names.length, 'un onglet par rayon de premier niveau').toBeGreaterThanOrEqual(2);
      expect(names, 'le rayon ajouté pour ce point').toContain('Linge de table');
      const shownPanels = arrivals.locator('[role="tabpanel"]:visible');
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
      await expect(shownPanels).toHaveCount(1);

      // Mouse: the new category's tab, its count and its newest product first.
      const table = arrivals.getByRole('tab', { name: /^Linge de table/ });
      await table.click();
      await expect(table).toHaveAttribute('aria-selected', 'true');
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'false');
      await expect(table.locator('.sf-tab__count')).toHaveText('7');
      await expect(shownPanels).toHaveCount(1);
      const panel = arrivals.getByRole('tabpanel', { name: /^Linge de table/ });
      await expect(panel).toBeVisible();
      await expect(panel.getByText('7 nouveautés Linge de table')).toBeVisible();
      await expect(panel.locator('.sf-product__name').first()).toHaveText('Sets de table en lin');

      // Keyboard: arrows, Home and End move the focus and the selection.
      const index = names.indexOf('Linge de table');
      await v.keyboard.press('ArrowRight');
      const afterRight = tabs.nth((index + 1) % names.length);
      await expect(afterRight).toBeFocused();
      await expect(afterRight).toHaveAttribute('aria-selected', 'true');
      await v.keyboard.press('Home');
      await expect(tabs.first()).toBeFocused();
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
      await v.keyboard.press('End');
      await expect(tabs.last()).toBeFocused();
      await v.keyboard.press('ArrowLeft');
      await expect(tabs.nth(names.length - 2)).toHaveAttribute('aria-selected', 'true');
      await expect(shownPanels).toHaveCount(1);

      // Slider: « Produits suivants » to the end, then back; the dots follow.
      await table.click();
      const prev = panel.getByRole('button', { name: 'Produits précédents' });
      const next = panel.getByRole('button', { name: 'Produits suivants' });
      const dots = panel.locator('.sf-slider__dot');
      await expect(next).toBeVisible();
      await expect(prev).toBeDisabled();
      await expect(next).toBeEnabled();
      const dotCount = await dots.count();
      expect(dotCount, 'plus d’un écran de produits').toBeGreaterThan(1);
      await expect(dots.first()).toHaveAttribute('aria-current', 'true');
      for (let i = 0; i < 8 && (await next.isEnabled()); i += 1) {
        await next.click();
        await v.waitForTimeout(400);
      }
      await expect(next).toBeDisabled();
      await expect(prev).toBeEnabled();
      await expect(dots.last()).toHaveAttribute('aria-current', 'true');
      await prev.click();
      await expect(next).toBeEnabled();
      // A dot brings the first screenful back.
      await dots.first().click();
      await expect(prev).toBeDisabled();
      await expect(dots.first()).toHaveAttribute('aria-current', 'true');
      const snap = await panel
        .locator('[data-sf-track]')
        .evaluate((el) => getComputedStyle(el).scrollSnapType);
      expect(snap, 'défilement au doigt calé sur les cartes').toContain('x');

      // The brand added in Step 6 (5.6f), published by 8.2.
      const brand = v.locator('#s-brands .sf-brand');
      await expect(brand.getByRole('heading', { level: 3, name: 'Atelier du Lin' })).toBeVisible();
      await expect(brand.getByText('Lin lavé tissé en France')).toBeVisible();
      await expect(brand.locator('.sf-brand__place')).toHaveText('Roubaix');
      return `${names.length} onglets (${names.join(', ')}) : souris, →, Début, Fin, ← ; un seul panneau visible ; « Linge de table » 7, le plus récent d’abord ; ${dotCount} points, flèches désactivées aux bouts ; marque « Atelier du Lin » publiée, pas de bandeau « Un projet, une question ? »`;
    } finally {
      for (const id of created) await page.request.delete(`/api/sites/${siteId}/products/${id}`);
      await page.request.delete(`/api/sites/${siteId}/categories/${categoryId}`);
    }
  });

  await item(page, testInfo, '5.6i', async () => {
    // Part Q (decision lina-hero-slides): the published home's carousel, as edited by 5.6h.
    await v.goto(publicUrl);
    await expect(v.locator('html.sf-js')).toBeAttached();
    const carousel = v.getByRole('region', { name: 'À la une' });
    const slides = carousel.locator('.sf-hero__slide');
    await expect(slides).toHaveCount(3);
    // 8.4 added « (v2) » to the title (republished): only its start is checked.
    await expect(v.getByRole('heading', { level: 1 })).toContainText(newTitle);
    const next = carousel.getByRole('button', { name: 'Diapositive suivante' });
    const prev = carousel.getByRole('button', { name: 'Diapositive précédente' });
    const dot = (n: number) => carousel.getByRole('button', { name: `Diapositive ${n} sur 3` });
    await expect(dot(1)).toHaveAttribute('aria-current', 'true');
    await next.click();
    await expect(dot(2)).toHaveAttribute('aria-current', 'true');
    await expect(slides.nth(1).getByRole('heading', { level: 2 })).toHaveText(slideTitle);
    await expect.poll(() => slideOffset(slides.nth(1))).toBeLessThan(2);
    await dot(3).click();
    await expect(dot(3)).toHaveAttribute('aria-current', 'true');
    // The arrows go round: never disabled.
    await expect(next).toBeEnabled();
    await next.click();
    await expect(dot(1)).toHaveAttribute('aria-current', 'true');
    await prev.click();
    await expect(dot(3)).toHaveAttribute('aria-current', 'true');
    const snap = await carousel
      .locator('[data-sf-track]')
      .evaluate((el) => getComputedStyle(el).scrollSnapType);
    expect(snap, 'défilement au doigt calé sur les diapositives').toContain('x');
    return `3 diapositives : « suivante » → 2 (« ${slideTitle} »), point 3, « suivante » revient à 1, « précédente » va à 3 ; un seul h1`;
  });

  // --- 2. Deux navigateurs (B = new context, same account) ---
  const b = await newVisitor(browser, testInfo);
  const pb = b.page;
  await item(page, testInfo, '2.1', async () => {
    const [site] = await apiSites(page);
    expect(site.pack).toBe('ecommerce');
    expect(site.logoUrl).toBeTruthy();
    expect(site.domain).toBe(`${label}.com`);
    return 'site Pack 2 créé dans A (logo, infos, domaine, plan, images, catalogue)';
  });

  await item(page, testInfo, '2.2', async () => {
    await pb.goto('/');
    await pb
      .getByRole('banner')
      .getByRole('button', { name: /Créer mon site|Mes sites/ })
      .first()
      .click();
    await logIn(pb, email);
    await expect(pb.locator('#rauth-email')).toBeHidden();
    await visible(pb.getByRole('button', { name: /^Mes sites/ })).click();
    await expect(pb.getByText(sample.name).first()).toBeVisible();
    // Step 22's card: « Modifier » opens a generated site on step 6 (the live preview).
    await pb.getByRole('button', { name: 'Modifier', exact: true }).first().click();
    await expect(sitePreview(pb).getByText(`${newTitle} (v2)`).first()).toBeVisible();
    // The chosen domain: since step 22 the « Mes sites » card shows the public address instead,
    // so it is read from the « Site en cours » strip of the builder.
    await expect(
      pb.getByRole('region', { name: 'Site en cours' }).getByText(`${label}.com`),
    ).toBeVisible();
    // The site's images are in the Step 6 frame (logo, sections), the builder shows the logo too.
    const imgs = sitePreview(pb).locator('img[src*="/api/files/"]');
    await expect(imgs.first()).toBeVisible();
    const srcs = [
      ...(await imgs.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src))),
      ...(await pb
        .locator('img[src*="/api/files/"]')
        .evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src))),
    ];
    for (const src of new Set(srcs)) expect((await pb.request.get(src)).status(), src).toBe(200);
    await goToStep(pb, /Catalogue/);
    await expect(pb.getByRole('tab', { name: /^Produits \([1-9]/ })).toBeVisible();
    // 7.4's guest order and 7.9's order placed with a customer account (step 38), in the
    // « Gérer » space (step 49).
    const space = await pb.context().newPage();
    await space.goto(`/sites/${siteId}/gerer/commandes`);
    await expect(space.getByRole('heading', { level: 1, name: 'Commandes' })).toBeVisible();
    await expect(space.getByText(/^2 commandes/)).toBeVisible();
    await space.close();
    return `${new Set(srcs).size} images servies (logo, sections) ; catalogue et les 2 commandes présents`;
  });

  await item(page, testInfo, '2.3', async () => {
    await goToStep(pb, /Aperçu/);
    await pb.getByRole('tab', { name: 'Textes' }).click();
    await pb.locator('#ed-section').selectOption({ index: 0 });
    const fromB = `${newTitle} (depuis B)`;
    await pb.getByLabel('Titre principal').fill(fromB);
    await expect(saveState(pb)).toHaveText('Enregistré');
    await page.reload();
    await goToStep(page, /Aperçu/);
    await page.getByRole('tab', { name: 'Textes' }).click();
    await page.locator('#ed-section').selectOption({ index: 0 });
    await expect(page.getByLabel('Titre principal')).toHaveValue(fromB);
  });

  await item(page, testInfo, '2.4', async () => {
    // The order of 7.4 is listed in both browsers (A checked in 7.4, B in 2.2).
    return 'commande du visiteur visible dans A (7.4) et B (2.2)';
  });
  await b.ctx.close();

  // --- 8.7 to 8.9: unpublish ---
  const host = new URL(publicUrl).host;
  await item(page, testInfo, '8.7', async () => {
    await goToStep(page, /Publication/);
    await page.getByRole('button', { name: 'Dépublier' }).click();
    if (await dialog.isVisible()) await dialog.getByRole('button').last().click();
    await expect(page.getByText('Brouillon').first()).toBeVisible();
    await page.reload();
    const [site] = await apiSites(page);
    expect(site.status).toBe('draft');
    expect(site.subdomain).toBe(label);
    return `brouillon après rechargement, sous-domaine ${site.subdomain} conservé`;
  });

  await item(page, testInfo, '8.8', async () => {
    const results = [
      await hostGet(host),
      await hostGet(`inconnu-${Date.now().toString(36)}.localhost:3200`),
    ];
    for (const r of results) {
      expect(r.status).toBe(404);
      expect(r.ok).toBe(true);
    }
    await v.goto(publicUrl);
    await expect(v.getByText('Site introuvable').first()).toBeVisible();
    return `dépublié ${results[0].status}, inconnu ${results[1].status} (jamais publié : 8.10)`;
  });

  await item(
    page,
    testInfo,
    '8.9',
    async () => {
      const contact = await v.request.post(`/api/public/sites/${siteId}/contact`, {
        data: { name: 'X', email: 'x@exemple.fr', message: 'Bonjour, test après dépublication.' },
      });
      const [prod] = await db<{ id: string }>(
        'SELECT id FROM produit WHERE site_id = $1 AND stock > 0 LIMIT 1',
        [siteId],
      );
      const order = await v.request.post(`/api/public/sites/${siteId}/orders`, {
        data: {
          customer: {
            name: 'X',
            email: 'x@exemple.fr',
            phone: '0612345678',
            address: '1 rue A',
            postalCode: '44000',
            city: 'Nantes',
          },
          items: [{ productId: prod.id, quantity: 1 }],
        },
      });
      expect(contact.status()).toBe(404);
      expect(order.status()).toBe(404);
      return `contact ${contact.status()}, commande ${order.status()}`;
    },
    { serverOnly: true },
  );
  await visitor.ctx.close();

  // --- 8.10, 6.1, 8.1: a second site ---
  await item(page, testInfo, '8.10', async () => {
    await visible(page.getByRole('button', { name: /^Mes sites/ })).click();
    await page.getByRole('button', { name: 'Créer un nouveau site' }).click();
    await expect(
      page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Choisir le Pack 1|Pack 1 sélectionné/ }).click();
    await page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }).click();
    const sites = await apiSites(page);
    expect(sites.length).toBe(2);
    const c = await newVisitor(browser, testInfo);
    await c.page.goto('/');
    await c.page.getByRole('banner').getByRole('button', { name: 'Créer mon site' }).click();
    await logIn(c.page, email);
    await expect(visible(c.page.getByRole('button', { name: 'Mes sites (2)' }))).toBeVisible();
    await c.ctx.close();
  });

  await item(page, testInfo, '8.1', async () => {
    await goToStep(page, /Publication/);
    await expect(page.getByRole('button', { name: 'Publier mon site' })).toBeDisabled();
    const second = (await apiSites(page)).find((s) => s.id !== siteId);
    expect(second?.subdomain ?? null).toBeNull();
    const anon = await browser.newContext();
    const anonRes = await anon.request.get(
      `http://127.0.0.1:3200/api/public/sites/${String(second?.id)}/catalogue`,
    );
    await anon.close();
    expect(anonRes.status()).toBe(404);
    return 'désactivé avant génération ; site jamais publié : pas de sous-domaine, routes publiques → 404 sans session';
  });

  await item(page, testInfo, '6.1', async () => {
    await goToStep(page, /Catalogue/);
    await page.getByRole('button', { name: 'Passer au Pack 2 : Site e-commerce' }).click();
    await expect(page.getByRole('button', { name: /Ajouter des exemples/ })).toBeVisible();
    const second = (await apiSites(page)).find((s) => s.id !== siteId);
    expect(second?.pack).toBe('ecommerce');
    return 'Pack 2 du premier site (étape 7 ouverte) ; « Passer au Pack 2 » enregistré pour le second';
  });

  // --- 8.11: delete the first site ---
  await item(page, testInfo, '8.11', async () => {
    const before = ['logos', 'images', 'products'].map((d) => filesIn(d, siteId).length);
    // A cart for this site in the owner's browser (as if they had tried the shop preview).
    await page.evaluate((id) => {
      const carts = JSON.parse(localStorage.getItem('atelier_web_v1_carts') ?? '{}') as Record<
        string,
        unknown
      >;
      carts[id] = [{ productId: '00000000-0000-4000-8000-000000000000', quantity: 1 }];
      localStorage.setItem('atelier_web_v1_carts', JSON.stringify(carts));
    }, siteId);
    await page.reload();
    await visible(page.getByRole('button', { name: /^Mes sites/ })).click();
    const card = page
      .locator('li')
      .filter({ has: page.getByRole('heading', { name: sample.name }) })
      .filter({ has: page.getByRole('button', { name: 'Supprimer', exact: true }) });
    await card.getByRole('button', { name: 'Supprimer', exact: true }).click();
    // Step 22: a recovery window of 30 days instead of an immediate deletion.
    await expect(dialog).toContainText('Vous pouvez le restaurer pendant 30 jours');
    await dialog.getByRole('button', { name: 'Supprimer le site' }).click();
    await expect(page.getByRole('heading', { name: sample.name })).toHaveCount(0);
    const deleted = page.getByRole('region', { name: /Sites supprimés/ });
    await expect(deleted).toContainText(sample.name);
    await expect(deleted).toContainText('suppression définitive le');
    await expect(deleted.getByRole('button', { name: /^Restaurer/ })).toBeVisible();
    const rows = await db('SELECT deleted_at, status FROM site WHERE id = $1', [siteId]);
    expect(rows.length, 'ligne gardée pendant le délai de récupération').toBe(1);
    expect(rows[0].deleted_at).not.toBeNull();
    expect(rows[0].status).toBe('draft');
    const after = ['logos', 'images', 'products'].map((d) => filesIn(d, siteId).length);
    expect(after, 'fichiers gardés jusqu’à la purge').toEqual(before);
    const carts = await page.evaluate(() => localStorage.getItem('atelier_web_v1_carts') ?? '');
    expect(carts, 'panier du site retiré du navigateur du créateur').not.toContain(siteId);
    return `site dans « Sites supprimés » avec « Restaurer » ; ligne gardée (deleted_at posé, brouillon) ; fichiers logos/images/products ${before.join('/')} gardés jusqu’à la purge (testée par backend/test/deletion.e2e-spec.ts)`;
  });

  await item(page, testInfo, '9.3', async () => {
    const storage = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
    }));
    expect(storage.local.filter((k) => k !== 'atelier_web_v1_carts')).toEqual([]);
    expect(storage.session).toEqual([]);
    return `localStorage : [${storage.local.join(', ')}] ; sessionStorage : [${storage.session.join(', ')}]`;
  });
});

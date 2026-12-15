import { expect, test, type Page } from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import {
  auditScreen,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  SAMPLES,
  sitePreview,
  visible,
} from './flows';

// Step 48 (T096): Step 6's preview tabs « Grand écran » (the page at 1440 px, scaled down to the
// panel; decision `preview-pc-width`), « Tablette » (the panel's width) and « Mobile » (390 px).
// « Grand écran » shows the template's desktop header (full menu, no menu icon); the frame keeps
// working under the scale (anchors, an edit's reload at the same scroll, forms, the shop's pages
// and cart); the scale follows a resize; the chosen tab is kept across a reload (decision
// `preview-device-memory`); the builder never overflows.

const LARGE_WIDTH = 1440;

const tabs = (page: Page) => page.getByRole('group', { name: "Format d'aperçu" });
const tab = (page: Page, name: string) => tabs(page).getByRole('button', { name, exact: true });
const frameBox = (page: Page) => page.locator('[data-preview-scale]');

/** The frame's own viewport width and scroll, read inside it. */
const frameView = (page: Page) =>
  sitePreview(page)
    .locator('html')
    .evaluate(() => ({ width: window.innerWidth, scrollY: Math.round(window.scrollY) }))
    .catch(() => null);

/** The site's header in the frame: the full menu shown, the menu icon hidden (or the opposite). */
const headerState = (page: Page) =>
  sitePreview(page)
    .locator('html')
    .evaluate(() => {
      const shown = (el: Element | null) =>
        Boolean(
          el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none',
        );
      return {
        nav: shown(document.querySelector('.sf-header .sf-nav')),
        toggle: shown(document.querySelector('.sf-header__toggle')),
      };
    })
    .catch(() => null);

/**
 * Waits for the frame's document to have run its scripts: the runtime cancels the site's links in
 * preview mode, so a click before it runs would load the builder's own page in the frame.
 */
async function frameReady(page: Page): Promise<void> {
  await expect
    .poll(() =>
      sitePreview(page)
        .locator('html')
        .evaluate(
          () =>
            document.readyState === 'complete' &&
            document.querySelector('meta[name="sf-mode"]') !== null,
        )
        .catch(() => false),
    )
    .toBe(true);
}

/** The builder's page never scrolls sideways. */
const builderOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function createSite(page: Page, pack: 'showcase' | 'ecommerce', tag: string) {
  const api = page.request;
  const sample = pack === 'showcase' ? SAMPLES.vitrine : SAMPLES.ecommerce;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: `e2e-preview-${tag}-${id}@${E2E_EMAIL_DOMAIN}`,
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (await api.post('/api/sites', { data: { pack } })).json()) as { id: string };
  const info = await api.patch(`/api/sites/${site.id}`, {
    data: {
      name: sample.name,
      activity: sample.activity,
      description: sample.description,
      email: sample.email,
      phone: sample.phone,
      city: sample.city,
    },
  });
  expect(info.status(), await info.text()).toBe(200);
  const gen = await api.post('/api/generate-site', { data: { siteId: site.id } });
  expect(gen.status(), await gen.text()).toBe(200);
  return site.id;
}

async function openStep6(page: Page, reload = false) {
  if (reload) await page.reload();
  else await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Étapes de création du site' });
  if (!(await steps.isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
  await steps.getByRole('button', { name: /Aperçu direct/ }).click();
  await expect(sitePreview(page).locator('h1').first()).toBeVisible();
}

test('Step 6 « Grand écran », « Tablette » and « Mobile » on a showcase site (T096)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(4 * 60_000);
  const desktop = testInfo.project.name === 'desktop-1280';
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.48.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  await createSite(page, 'showcase', testInfo.project.name);
  await openStep6(page);

  // The three tabs, each 44 px high; « Grand écran » first by default on a PC, « Mobile » at
  // 375 px (a 1440 px page would show at about a quarter of its size there).
  // At 375 px the preview sits under the editor: its block scales in once scrolled into view.
  await tabs(page).scrollIntoViewIfNeeded();
  for (const name of ['Grand écran', 'Tablette', 'Mobile']) {
    const button = tab(page, name);
    await expect(button).toBeVisible();
    // Polled: Step 6's block scales in on arrival.
    await expect
      .poll(async () => (await button.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);
  }
  await expect(tab(page, desktop ? 'Grand écran' : 'Mobile')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await builderOverflow(page)).toBeLessThanOrEqual(0);

  // « Grand écran »: a 1440 px viewport, the desktop header, scaled to the panel.
  await tab(page, 'Grand écran').click();
  await expect(tab(page, 'Grand écran')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await frameView(page))?.width).toBe(LARGE_WIDTH);
  await expect.poll(() => headerState(page)).toEqual({ nav: true, toggle: false });
  const preview = sitePreview(page);
  await expect
    .poll(async () => {
      const box = await frameBox(page).boundingBox();
      return box ? Math.round(box.width) : 0;
    })
    .toBe(await frameBox(page).evaluate((el) => (el as HTMLElement).clientWidth));
  const panel = await frameBox(page).boundingBox();
  const frame = await page.locator('iframe[title^="Aperçu du site"]').boundingBox();
  expect(panel && frame).toBeTruthy();
  // The frame's drawn box is the panel's (to the pixel), not 1440 px wide.
  expect(Math.abs((frame?.width ?? 0) - (panel?.width ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((frame?.height ?? 0) - (panel?.height ?? 0))).toBeLessThanOrEqual(1);
  expect(Number(await frameBox(page).getAttribute('data-preview-scale'))).toBeCloseTo(
    (panel?.width ?? 0) / LARGE_WIDTH,
    2,
  );
  expect(await builderOverflow(page)).toBeLessThanOrEqual(0);
  await auditScreen(page, testInfo, '48-preview-large');

  // « Contact » in the desktop menu opens its page in the frame, without scrolling the builder.
  await frameReady(page);
  const contactLink = preview.locator('.sf-header .sf-nav').getByRole('link', { name: 'Contact' });
  // Playwright scrolls the link into view to click it: the builder's scroll is read after that.
  await contactLink.scrollIntoViewIfNeeded();
  const builderScroll = await page.evaluate(() => window.scrollY);
  await contactLink.click();
  await expect(preview.getByRole('button', { name: 'Envoyer le message' })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(builderScroll);
  expect(await builderOverflow(page)).toBeLessThanOrEqual(0);

  // The contact form works in the frame (preview mode: nothing is sent, and it says so).
  await frameReady(page);
  await preview.getByLabel('Nom', { exact: true }).fill('Camille Martin');
  await preview.getByLabel('E-mail', { exact: true }).fill('camille@example.fr');
  await preview.getByLabel('Message', { exact: true }).fill('Bonjour, êtes-vous ouverts samedi ?');
  await preview.getByRole('button', { name: 'Envoyer le message' }).click();
  await expect(preview.getByText(/Aperçu : .*aucun message n’est envoyé/)).toBeVisible();

  // An anchor under the scale: picking the footer in « Textes » shows `/#s-<footer>`, scrolled to
  // it (at the page's end), and the builder's page doesn't move.
  await page.getByRole('tab', { name: 'Textes' }).click();
  const sectionPicker = page.locator('#ed-section');
  const footerValue = await sectionPicker
    .locator('option', { hasText: 'Pied de page' })
    .evaluate((o) => (o as HTMLOptionElement).value);
  await sectionPicker.scrollIntoViewIfNeeded();
  const pickerScroll = await page.evaluate(() => window.scrollY);
  await sectionPicker.selectOption(footerValue);
  await expect
    .poll(() =>
      preview
        .locator('html')
        .evaluate(() => {
          const footer = document.querySelector('footer');
          const end = document.documentElement.scrollHeight - window.innerHeight;
          const ok = Boolean(
            footer &&
            window.scrollY >= Math.min(end, 200) - 1 &&
            footer.getBoundingClientRect().top < window.innerHeight,
          );
          return JSON.stringify({
            ok,
            y: Math.round(window.scrollY),
            end,
            h: window.innerHeight,
            footerTop: footer ? Math.round(footer.getBoundingClientRect().top) : null,
            footerId: footer?.closest('[id]')?.id ?? footer?.id,
            h1: document.querySelector('h1')?.textContent?.trim(),
          });
        })
        .catch((e: Error) => e.message),
    )
    .toContain('"ok":true');
  expect(await page.evaluate(() => window.scrollY)).toBe(pickerScroll);

  // An edit reloads the frame where the visitor was (a mark set in the old document tells the
  // reload apart). The footer is on the page shown, so its edit doesn't move the preview (an edit
  // of a section on another page, or of the hero, shows that section on purpose).
  await expect
    .poll(() =>
      preview
        .locator('html')
        .evaluate(async () => {
          if (document.readyState !== 'complete') return false;
          window.scrollTo({ top: 300, behavior: 'instant' });
          await new Promise((resolve) => setTimeout(resolve, 250));
          return Math.round(window.scrollY) === 300;
        })
        .catch(() => false),
    )
    .toBe(true);
  await preview.locator('html').evaluate(() => {
    (window as unknown as { sfMark?: boolean }).sfMark = true;
  });
  const scrolled = 300;
  await page
    .getByLabel('Texte du pied de page')
    .fill(`Les Blés d’Or, boulangerie à Lyon ${Date.now().toString(36)}`);
  await expect
    .poll(() =>
      preview
        .locator('html')
        .evaluate(() => (window as unknown as { sfMark?: boolean }).sfMark ?? false)
        .catch(() => true),
    )
    .toBe(false);
  await expect.poll(async () => (await frameView(page))?.scrollY ?? 0).toBe(scrolled);
  await expect.poll(async () => (await frameView(page))?.width).toBe(LARGE_WIDTH);

  // The scale follows the window.
  if (desktop) {
    const before = Number(await frameBox(page).getAttribute('data-preview-scale'));
    // Under 1280 px (Tailwind's `xl`) the preview panel takes the whole width, under the editor.
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect
      .poll(async () => Number(await frameBox(page).getAttribute('data-preview-scale')))
      .not.toBeCloseTo(before, 3);
    await expect.poll(async () => (await frameView(page))?.width).toBe(LARGE_WIDTH);
    expect(await builderOverflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect
      .poll(async () => Number(await frameBox(page).getAttribute('data-preview-scale')))
      .toBeCloseTo(before, 3);
  }

  // « Tablette »: the panel's width, below the 992 px desktop breakpoint (the menu icon shows).
  await tab(page, 'Tablette').click();
  await expect(tab(page, 'Tablette')).toHaveAttribute('aria-pressed', 'true');
  await expect(tab(page, 'Grand écran')).toHaveAttribute('aria-pressed', 'false');
  await expect(frameBox(page)).toHaveAttribute('data-preview-scale', '1');
  await expect.poll(async () => (await frameView(page))?.width ?? 9999).toBeLessThan(992);
  await expect.poll(() => headerState(page)).toEqual({ nav: false, toggle: true });
  await auditScreen(page, testInfo, '48-preview-tablet');

  // « Mobile »: 390 px at most; kept across a reload of the builder.
  await tab(page, 'Mobile').click();
  await expect.poll(async () => (await frameView(page))?.width ?? 9999).toBeLessThanOrEqual(390);
  await auditScreen(page, testInfo, '48-preview-mobile');
  await openStep6(page, true);
  await expect(tab(page, 'Mobile')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'Grand écran').click();
  await openStep6(page, true);
  await expect(tab(page, 'Grand écran')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await frameView(page))?.width).toBe(LARGE_WIDTH);
});

test('Step 6 « Grand écran » on a Pack 2 shop: pages and cart (T096)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(4 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.49.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const siteId = await createSite(page, 'ecommerce', `shop-${testInfo.project.name}`);
  const api = page.request;
  const category = await api.post(`/api/sites/${siteId}/categories`, {
    data: { name: 'Vêtements' },
  });
  expect(category.status(), await category.text()).toBe(201);
  const categoryId = ((await category.json()) as { id: string }).id;
  for (const name of ['Chemise en lin naturel', 'Pull en laine mérinos']) {
    const res = await api.post(`/api/sites/${siteId}/products`, {
      data: { name, categoryId, price: 59, stock: 5 },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
  await openStep6(page);
  await tab(page, 'Grand écran').click();
  await expect.poll(async () => (await frameView(page))?.width).toBe(LARGE_WIDTH);

  // « Boutique » from the desktop menu, then a product, then « Ajouter au panier ».
  const preview = sitePreview(page);
  await frameReady(page);
  await preview.locator('.sf-header .sf-nav').getByRole('link', { name: 'Boutique' }).click();
  await expect(preview.locator('h1')).toHaveText(/Boutique/);
  await expect.poll(() => headerState(page)).toEqual({ nav: true, toggle: false });
  await auditScreen(page, testInfo, '48-preview-large-shop');
  await frameReady(page);
  await preview.locator('a[href^="/produit/"]').first().click();
  await expect(preview.locator('h1')).toHaveText(/Chemise|Pull/);
  await frameReady(page);
  await preview
    .getByRole('button', { name: /Ajouter au panier/ })
    .first()
    .click();
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('atelier_web_v1_carts') ?? ''))
    .toContain('"quantity":1');
  expect(await builderOverflow(page)).toBeLessThanOrEqual(0);
});

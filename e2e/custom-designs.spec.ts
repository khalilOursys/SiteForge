import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { e2eDatabase } from './db';
import {
  ACCOUNT_PATHS,
  CART_PATH,
  CHECKOUT_PATH,
  INFO_PATHS,
  SHOP_PATH,
  SHOP_PRIVACY_VERSION,
  SHOWCASE_PATHS,
  TERMS_VERSION,
  productPath,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import {
  E2E_PASSWORD,
  PALE_PRIMARY,
  SAMPLES,
  auditScreen,
  e2eEmail,
  type SamplePack,
} from './flows';

// Step 37 (T071, decisions `design-full`, `design-checks`): the stub's 3 custom designs
// (« kiosque », « nuit », « bloc », `backend/src/designs/stub/`) on every page a visitor can reach,
// published and audited like the sample sites (`t-dz-<design>-<page>` screens: overflow, tap
// targets, and no serious or critical axe violation). One site per pack, its 3 free designs
// requested through the API one after the other (each new one is used at once, and the stub gives
// another one each time); the site is republished with each. A pale primary colour checks the
// contrast rule on each design's surfaces. The Design tab's own flow is `design-tab.spec.ts`.

test.describe.configure({ mode: 'serial' });
// The tests are long (3 designs each): a blocked click fails in 30 s, not at the test's timeout.
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });

/** Requests one design and waits for it: the API answers 202, then writes and checks it. */
async function newDesign(api: APIRequestContext, siteId: string): Promise<SiteDesignsResponse> {
  const req = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
  expect(req.status(), await req.text()).toBe(202);
  let state: SiteDesignsResponse | null = null;
  await expect
    .poll(
      async () => {
        state = (await (
          await api.get(`/api/sites/${siteId}/designs`)
        ).json()) as SiteDesignsResponse;
        return state.generating;
      },
      // The browser checks take 15 to 20 s for a showcase site, more for a shop.
      { timeout: 180_000, intervals: [2_000] },
    )
    .toBe(false);
  const done = state as unknown as SiteDesignsResponse;
  if (done.lastAttempt?.status !== 'ready') {
    // The API keeps the reason for the admin only: read it, so the failure says what went wrong.
    const db = await e2eDatabase();
    const row = await db
      ?.query('SELECT attempts, failure_reason FROM site_design WHERE id = $1', [
        done.lastAttempt?.id,
      ])
      .finally(() => db.end());
    throw new Error(
      `design n° ${done.designs.length + 1} refusé : ${JSON.stringify(row?.rows[0] ?? done.lastAttempt)}`,
    );
  }
  return done;
}

/** The stub design the page uses: `dz--<id>` on its `<body>`. */
const designOf = (page: Page) =>
  page
    .locator('body')
    .evaluate((body) => [...body.classList].find((c) => c.startsWith('dz--'))?.slice(4) ?? null);

async function setUpSite(
  api: APIRequestContext,
  testInfo: Parameters<typeof e2eEmail>[0],
  pack: SamplePack,
): Promise<string> {
  const sample = SAMPLES[pack];
  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: e2eEmail(testInfo, pack).replace('@', '-designs@'),
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (
    await api.post('/api/sites', { data: { pack: pack === 'vitrine' ? 'showcase' : 'ecommerce' } })
  ).json()) as { id: string };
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
  const plan = (await gen.json()).plan as { palette: Record<string, string> };
  const palette = await api.patch(`/api/sites/${site.id}/palette`, {
    data: { ...plan.palette, primary: PALE_PRIMARY },
  });
  expect(palette.status(), await palette.text()).toBe(200);
  return site.id;
}

/** Publishes the site with its design in use; its public address. */
async function publish(api: APIRequestContext, siteId: string): Promise<string> {
  const pub = await api.post(`/api/sites/${siteId}/publish`);
  expect(pub.status(), await pub.text()).toBeLessThan(300);
  const designs = (await (
    await api.get(`/api/sites/${siteId}/designs`)
  ).json()) as SiteDesignsResponse;
  expect(designs.publishedDesignId).toBe(designs.activeDesignId);
  return ((await (await api.get(`/api/sites/${siteId}`)).json()) as { publicUrl: string })
    .publicUrl;
}

/** Visits a page of the published site, checks its status and design, and audits it. */
async function visit(
  page: Page,
  testInfo: Parameters<typeof auditScreen>[1],
  url: string,
  screen: string,
  status = 200,
): Promise<string | null> {
  const res = await page.goto(url);
  expect(res?.status(), `${screen}: ${url}`).toBe(status);
  const design = await designOf(page);
  expect(design, `${screen}: pas de design IA sur ${url}`).not.toBeNull();
  await auditScreen(page, testInfo, `t-dz-${design}-${screen}`);
  return design;
}

/**
 * Step 43 part B: the entrance effects (`data-sf="reveal"` + `data-sf-anim`). Below the first
 * screen a stagger list is hidden until it scrolls in, its children numbered in `--sf-i`; above it,
 * or under reduced motion (the config's default for every other check), nothing is ever hidden.
 */
async function checkEntrances(page: Page, url: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url);
  const list = page.locator('[data-sf="reveal"][data-sf-anim="stagger"]').first();
  await expect(list).toHaveCount(1);
  const below = await list.evaluate((el) => el.getBoundingClientRect().top >= window.innerHeight);
  if (below) {
    await expect(list).toHaveClass(/\bsf-reveal\b/);
    expect(
      await list.evaluate((el) =>
        Array.from(el.children).map((child) =>
          (child as HTMLElement).style.getPropertyValue('--sf-i'),
        ),
      ),
    ).toEqual(await list.evaluate((el) => Array.from(el.children, (_, i) => String(i))));
    await list.scrollIntoViewIfNeeded();
    await expect(list).toHaveClass(/\bis-visible\b/);
    await expect
      .poll(() => list.evaluate((el) => getComputedStyle(el.lastElementChild!).opacity))
      .toBe('1');
  } else {
    await expect(list).not.toHaveClass(/\bsf-reveal\b/);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  expect(await page.locator('.sf-reveal').count()).toBe(0);
}

/** Opens a platform window by its first visible opener, audits it, and closes it with Escape. */
async function openWindow(
  page: Page,
  testInfo: Parameters<typeof auditScreen>[1],
  opener: string,
  id: string,
  screen: string,
): Promise<void> {
  await page.locator(`${opener} >> visible=true`).first().click();
  const win = page.locator(`#${id}`);
  await expect(win).toBeVisible();
  await auditScreen(page, testInfo, `t-dz-${screen}`);
  await page.keyboard.press('Escape');
  await expect(win).toBeHidden();
}

test('the stub’s 3 custom designs on every showcase page (T071)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(15 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.137.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const siteId = await setUpSite(api, testInfo, 'vitrine');

  const seen = new Set<string>();
  for (let n = 1; n <= 3; n++) {
    const state = await newDesign(api, siteId);
    expect(state.designs).toHaveLength(n);
    expect(state.activeDesignId).toBe(state.designs[n - 1].id);
    const publicUrl = await publish(api, siteId);
    const at = (pathname: string) => new URL(pathname, publicUrl).href;

    const design = await visit(page, testInfo, publicUrl, 'accueil');
    expect(seen.has(design!), `le design « ${design} » est déjà venu`).toBe(false);
    seen.add(design!);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await checkEntrances(page, publicUrl);
    for (const [name, pathname] of [
      ['a-propos', SHOWCASE_PATHS.about],
      ['services', SHOWCASE_PATHS.services],
      ['contact', SHOWCASE_PATHS.contact],
      ['mentions', INFO_PATHS.legal],
      ['faq', INFO_PATHS.faq],
    ] as const) {
      expect(await visit(page, testInfo, at(pathname), name)).toBe(design);
    }
    // A showcase site has no shop: the platform's « Site introuvable » page (`public-site-pages.ts`),
    // not the design. The design's own « Page introuvable » is checked on the shop's missing product.
    const missing = await page.goto(at(SHOP_PATH));
    expect(missing?.status()).toBe(404);
    expect(await designOf(page)).toBeNull();
    await expect(page.getByRole('heading', { name: 'Site introuvable' })).toBeVisible();
  }
  expect(seen.size).toBe(3);
});

test('the stub’s 3 custom designs on every shop page (T071)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(25 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.138.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const siteId = await setUpSite(api, testInfo, 'ecommerce');
  const category = await api.post(`/api/sites/${siteId}/categories`, {
    data: { name: 'Vêtements' },
  });
  expect(category.status(), await category.text()).toBe(201);
  const categoryId = ((await category.json()) as { id: string }).id;
  let productId = '';
  for (const [name, price, compareAtPrice, stock] of [
    ['Chemise en lin naturel', 59, 75, 6],
    ['Pull en laine mérinos', 89, null, 3],
    ['Écharpe à motifs tissés à la main, édition limitée', 35, null, 0],
  ] as const) {
    const res = await api.post(`/api/sites/${siteId}/products`, {
      data: { name, categoryId, price, stock, ...(compareAtPrice ? { compareAtPrice } : {}) },
    });
    expect(res.status(), await res.text()).toBe(201);
    productId ||= ((await res.json()) as { id: string }).id;
  }

  const customer = {
    firstName: 'Léa',
    lastName: 'Martin',
    email: `lea.${Date.now().toString(36)}@exemple.fr`,
    phone: '06 98 76 54 32',
    password: 'Lea-Boutique-2026',
  };
  /** A customer account route, called from the site's page (its host-only cookie). */
  const account = (route: string, data?: object) =>
    page.evaluate(
      async ([url, body]) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: res.status, text: await res.text() };
      },
      [`/api/public/sites/${siteId}/account/${route}`, data ?? null] as const,
    );

  const seen = new Set<string>();
  for (let n = 1; n <= 3; n++) {
    const state = await newDesign(api, siteId);
    expect(state.designs).toHaveLength(n);
    const publicUrl = await publish(api, siteId);
    const at = (pathname: string) => new URL(pathname, publicUrl).href;

    const design = await visit(page, testInfo, publicUrl, 'shop-accueil');
    expect(seen.has(design!), `le design « ${design} » est déjà venu`).toBe(false);
    seen.add(design!);
    for (const [name, pathname] of [
      ['shop-a-propos', SHOWCASE_PATHS.about],
      ['shop-contact', SHOWCASE_PATHS.contact],
      ['shop-faq', INFO_PATHS.faq],
      ['boutique', SHOP_PATH],
    ] as const) {
      expect(await visit(page, testInfo, at(pathname), name)).toBe(design);
    }
    // Step 43 part B: the example sheet's windows, open (centred or a bottom sheet, a drawer).
    await openWindow(
      page,
      testInfo,
      '.sf-quickadd__btn',
      'sf-quickadd',
      `${design}-fenetre-ajout-rapide`,
    );
    await openWindow(
      page,
      testInfo,
      '[data-sf-quick-view]',
      'sf-quickview',
      `${design}-fenetre-apercu`,
    );
    // The category's address from the shop's links (the first may sit in the header's closed
    // « Boutique » dropdown, hidden: read it rather than click it).
    const categoryHref = await page.locator('a[href^="/categorie/"]').first().getAttribute('href');
    expect(categoryHref).toBeTruthy();
    expect(await visit(page, testInfo, at(categoryHref!), 'categorie')).toBe(design);
    expect(await visit(page, testInfo, at(productPath(productId)), 'produit')).toBe(design);
    await page.getByRole('button', { name: 'Ajouter au panier' }).first().click();
    await expect(page.locator('#sf-minicart')).toBeVisible();
    await auditScreen(page, testInfo, `t-dz-${design}-fenetre-mini-panier`);
    await page.keyboard.press('Escape');
    expect(await visit(page, testInfo, at(CART_PATH), 'panier')).toBe(design);
    await expect(page.getByText('Chemise en lin naturel').first()).toBeVisible();

    // Logged out: the login page. Then logged in: the order form and the account page.
    expect((await account('logout')).status).toBe(204);
    expect(await visit(page, testInfo, at(ACCOUNT_PATHS.login), 'connexion')).toBe(design);
    const login =
      n === 1
        ? await account('signup', {
            ...customer,
            acceptPrivacy: true,
            privacyVersion: SHOP_PRIVACY_VERSION,
          })
        : await account('login', { email: customer.email, password: customer.password });
    expect(login.status, login.text).toBeLessThan(300);
    expect(await visit(page, testInfo, at(CHECKOUT_PATH), 'commande')).toBe(design);
    await expect(page.locator('[data-sf-checkout-member]')).toBeVisible();
    expect(await visit(page, testInfo, at(ACCOUNT_PATHS.account), 'compte')).toBe(design);
    await expect(page.getByRole('heading', { level: 1, name: /^Bonjour/ })).toBeVisible();
    expect(
      await visit(
        page,
        testInfo,
        at(productPath('00000000-0000-4000-8000-000000000000')),
        'shop-introuvable',
        404,
      ),
    ).toBe(design);
  }
  await account('logout');
  expect(seen.size).toBe(3);
});

import { expect, test } from '@playwright/test';
import {
  SECTION_VARIANTS,
  SHOP_PRIVACY_VERSION,
  SITE_THEMES,
  TERMS_VERSION,
  type SectionType,
} from '@siteforge/shared';
import { E2E_PASSWORD, PALE_PRIMARY, SAMPLES, auditScreen, e2eEmail, visible } from './flows';

// Step 35 (T070), step 38 (T072): the sample vitrine site in each of the 10 themes of the template
// « classic » (the server-rendered page), with both layouts of every section (first variants, then
// second variants), published and audited like the sample sites, with the theme's own fonts loaded:
// screenshot, overflow, tap targets, and no serious or critical axe violation (`t-…` screens).
// Set up through the API (one generation, the stub), then the theme and variants change and the
// site is republished for each render. A pale primary color checks the contrast rule (T025) on
// every theme's surfaces. Screens: e2e/.output/screens/<project>/t-<theme>-<1|2>.png.

test.describe.configure({ mode: 'serial' });

test('every site theme, both layouts', async ({ page, context }, testInfo) => {
  test.setTimeout(15 * 60_000);
  // Own IP per project, so the sign-up limit isn't shared with the other tests.
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.35.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.vitrine;

  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: e2eEmail(testInfo, 'vitrine').replace('@', '-themes@'),
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (await api.post('/api/sites', { data: { pack: 'showcase' } })).json()) as {
    id: string;
  };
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
  const plan = (await gen.json()).plan as {
    palette: Record<string, string>;
    pages: { sections: { id: string; type: SectionType; content: unknown }[] }[];
  };
  const palette = await api.patch(`/api/sites/${site.id}/palette`, {
    data: { ...plan.palette, primary: PALE_PRIMARY },
  });
  expect(palette.status(), await palette.text()).toBe(200);
  const sections = plan.pages.flatMap((p) => p.sections);

  for (const theme of SITE_THEMES) {
    for (const set of [0, 1] as const) {
      const themeRes = await api.patch(`/api/sites/${site.id}/theme`, { data: { theme } });
      expect(themeRes.status(), await themeRes.text()).toBe(200);
      for (const section of sections) {
        const variants: readonly string[] = SECTION_VARIANTS[section.type];
        const res = await api.patch(`/api/sites/${site.id}/sections/${section.id}`, {
          data: { variant: variants[set] ?? variants[0] },
        });
        expect(res.status(), await res.text()).toBe(200);
      }
      const pub = await api.post(`/api/sites/${site.id}/publish`);
      expect(pub.status(), await pub.text()).toBeLessThan(300);
      const { publicUrl } = (await (await api.get(`/api/sites/${site.id}`)).json()) as {
        publicUrl: string;
      };

      await page.goto(publicUrl);
      await expect(page.locator(`body[data-theme="${theme}"]`)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // The heading and body fonts are the theme's self-hosted ones, and they loaded.
      const fonts = await page.evaluate(async () => {
        await document.fonts.ready;
        const first = (el: Element | null) =>
          el ? getComputedStyle(el).fontFamily.split(',')[0].trim() : '';
        const heading = first(document.querySelector('h1'));
        const body = first(document.body);
        const loaded = (family: string) =>
          [...document.fonts].some(
            (f) =>
              f.family.replace(/["']/g, '') === family.replace(/["']/g, '') &&
              f.status === 'loaded',
          );
        return { heading, body, ok: loaded(heading) && loaded(body) };
      });
      expect(fonts.ok, `${theme}: ${JSON.stringify(fonts)}`).toBe(true);
      await auditScreen(page, testInfo, `t-${theme}-${set + 1}`);
    }
  }
});

// Step 38 (T072, T080): a Pack 2 shop's pages in each of the 10 themes: home, listing, product,
// cart, order form, `/connexion` (logged out) and `/compte` (logged in, its orders tab), audited
// like the sample sites (`t-shop-<theme>-<page>`: overflow, targets, no serious or critical axe).
test('every shop page in the 10 themes', async ({ page, context }, testInfo) => {
  test.setTimeout(20 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.38.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.ecommerce;
  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: e2eEmail(testInfo, 'ecommerce').replace('@', '-shop-themes@'),
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (await api.post('/api/sites', { data: { pack: 'ecommerce' } })).json()) as {
    id: string;
  };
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
  const category = await api.post(`/api/sites/${site.id}/categories`, {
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
    const res = await api.post(`/api/sites/${site.id}/products`, {
      data: { name, categoryId, price, stock, ...(compareAtPrice ? { compareAtPrice } : {}) },
    });
    expect(res.status(), await res.text()).toBe(201);
    productId ||= ((await res.json()) as { id: string }).id;
  }
  // Part N (decision `lina-home-blocks`): « Nouveautés par rayon » with two tabs and a first
  // panel wider than the page (arrows and dots), and the partner brands carousel.
  const accessories = await api.post(`/api/sites/${site.id}/categories`, {
    data: { name: 'Accessoires' },
  });
  expect(accessories.status(), await accessories.text()).toBe(201);
  const accessoriesId = ((await accessories.json()) as { id: string }).id;
  for (const [name, inCategory] of [
    ['Veste en coton biologique', categoryId],
    ['Pantalon large en lin', categoryId],
    ['Chemise rayée à col officier', categoryId],
    ['Sac cabas en toile', accessoriesId],
  ] as const) {
    const res = await api.post(`/api/sites/${site.id}/products`, {
      data: { name, categoryId: inCategory, price: 49, stock: 4 },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
  const brands = await api.patch(`/api/sites/${site.id}/brands`, {
    data: {
      brands: [
        { name: 'Maison Carthage', text: 'Maroquinerie en cuir pleine fleur', place: 'Lyon' },
        { name: 'Atelier du Lin', text: 'Lin lavé tissé en France', place: 'Roubaix' },
        { name: 'Sahel', text: '', place: '' },
        { name: 'Tissages de la Loire', text: 'Laines et cotons', place: 'Nantes' },
        {
          name: 'Les Ateliers Réunis du Grand Ouest',
          text: 'Chaussures cousues main',
          place: 'Saint-Germain-en-Laye',
        },
      ].map((brand) => ({ image: '', imageAlt: '', ...brand })),
    },
  });
  expect(brands.status(), await brands.text()).toBe(200);

  const customer = {
    firstName: 'Léa',
    lastName: 'Martin',
    email: `lea.${Date.now().toString(36)}@exemple.fr`,
    phone: '06 98 76 54 32',
    password: 'Lea-Boutique-2026',
  };
  /**
   * A customer account route, called with `fetch` from the site's page (same origin, so the
   * host-only `sf_customer` cookie lands on the site's host; Node can't resolve `*.localhost`).
   */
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
      [`/api/public/sites/${site.id}/account/${route}`, data ?? null] as const,
    );
  for (const theme of SITE_THEMES) {
    const themeRes = await api.patch(`/api/sites/${site.id}/theme`, { data: { theme } });
    expect(themeRes.status(), await themeRes.text()).toBe(200);
    const pub = await api.post(`/api/sites/${site.id}/publish`);
    expect(pub.status(), await pub.text()).toBeLessThan(300);
    const { publicUrl } = (await (await api.get(`/api/sites/${site.id}`)).json()) as {
      publicUrl: string;
    };
    const at = (pathname: string) => new URL(pathname, publicUrl).href;
    const screen = (name: string) => `t-shop-${theme}-${name}`;

    await page.goto(publicUrl);
    await expect(page.locator(`body[data-theme="${theme}"]`)).toBeVisible();
    await expect(page.getByRole('tab', { name: /Accessoires/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Maison Carthage' })).toBeVisible();
    await auditScreen(page, testInfo, screen('accueil'));
    if (theme === SITE_THEMES[0]) {
      await page.getByRole('tab', { name: /Accessoires/ }).click();
      await expect(page.getByText('1 nouveauté Accessoires')).toBeVisible();
      await auditScreen(page, testInfo, screen('accueil-onglet'));
    }
    await page.goto(at('/boutique'));
    await expect(page.locator('.sf-product__name a').first()).toBeVisible();
    await auditScreen(page, testInfo, screen('boutique'));
    await visible(
      page.getByRole('button', { name: 'Aperçu de « Chemise en lin naturel »' }),
    ).click();
    const quickView = page.getByRole('dialog', { name: 'Chemise en lin naturel' });
    await expect(quickView.getByRole('button', { name: 'Fermer l’aperçu' })).toBeFocused();
    await auditScreen(page, testInfo, screen('apercu'));
    await page.keyboard.press('Escape');
    await expect(quickView).toBeHidden();
    // Decision `lina-quick-add`: the cards' « + Ajouter » window in every theme.
    const card = page.locator('li.sf-product', {
      has: page.getByText('Chemise en lin naturel', { exact: true }),
    });
    await card.hover();
    await card
      .getByRole('button', { name: 'Ajouter « Chemise en lin naturel » au panier' })
      .click();
    const chooser = page.getByRole('dialog', { name: 'Choix des options' });
    await expect(chooser.getByRole('button', { name: 'Fermer', exact: true })).toBeFocused();
    await auditScreen(page, testInfo, screen('ajout-rapide'));
    await page.keyboard.press('Escape');
    await expect(chooser).toBeHidden();
    await page.goto(at(`/produit/${productId}`));
    if (theme === SITE_THEMES[0]) {
      await page.getByRole('button', { name: 'Ajouter au panier' }).click();
      // The add opens the mini-cart (decision `lina-quick-add`).
      const miniCart = page.getByRole('dialog', { name: 'Mon panier' });
      await expect(miniCart.getByRole('link', { name: 'Voir le panier' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(miniCart).toBeHidden();
    }
    await auditScreen(page, testInfo, screen('produit'));
    await page.goto(at('/panier'));
    await expect(page.getByRole('heading', { name: 'Résumé de la commande' })).toBeVisible();
    await auditScreen(page, testInfo, screen('panier'));

    // Logged out: /connexion. Then logged in: /commande pre-filled, /compte and its orders.
    expect((await account('logout')).status).toBe(204);
    await page.goto(at('/connexion'));
    await expect(page.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
    await auditScreen(page, testInfo, screen('connexion'));
    const login =
      theme === SITE_THEMES[0]
        ? await account('signup', {
            ...customer,
            acceptPrivacy: true,
            privacyVersion: SHOP_PRIVACY_VERSION,
          })
        : await account('login', { email: customer.email, password: customer.password });
    expect(login.status, login.text).toBeLessThan(300);
    await page.goto(at('/commande'));
    await expect(page.locator('[data-sf-checkout-member]')).toBeVisible();
    await auditScreen(page, testInfo, screen('commande'));
    await page.goto(at('/compte'));
    await expect(page.getByRole('heading', { level: 1, name: /^Bonjour/ })).toBeVisible();
    await auditScreen(page, testInfo, screen('compte'));
    await page.getByRole('tab', { name: /Détails du compte/ }).click();
    await expect(page.locator('#sf-details-email')).toHaveValue(customer.email);
    await auditScreen(page, testInfo, screen('compte-details'));
  }
  await account('logout');
});

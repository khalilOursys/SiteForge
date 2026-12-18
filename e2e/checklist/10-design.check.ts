import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type FrameLocator,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import {
  SECTION_VARIANTS,
  SECTOR_LABELS,
  SITE_THEMES,
  TERMS_VERSION,
  type SectionType,
  type Sector,
} from '@siteforge/shared';
import { openShopCategory, PALE_PRIMARY, sitePreview } from '../flows';
import {
  closeDb,
  db,
  E2E_PASSWORD,
  freshEmail,
  goToStep,
  item,
  SAMPLES,
  useFreshIp,
  visible,
} from './harness';

// Step 36: the checklist items of the new site design (step 35, T070): the Step 6 « Design »
// tab (5.10, 5.11), the shop pages in the theme look (7.6), the design and the publish snapshot
// (8.4b), and section 10 (sectors, the 10 themes, each layout on the published site). Sites are
// set up through the API (stub generator); the browser checks the builder and the public sites.
// 10.4 (Gemini) needs the real generator: it is checked apart (see the checklist's note).
// Step 38: a showcase site is the template « classic » (server-rendered page, Step 6 preview in a
// frame): theme on `body[data-theme]`, sections `s-<id>`, placeholders `svg.sf-ph`. The Pack 2 shop
// (7.6) is server-rendered from the same template (`/boutique`, `/categorie/…`, `/produit/…`, `/panier`).

test.afterAll(closeDb);

interface PlanSectionLite {
  id: string;
  type: SectionType;
  content: Record<string, unknown>;
}
interface PlanLite {
  businessName: string;
  palette: Record<string, string>;
  pages: { sections: PlanSectionLite[] }[];
}

/** Signs up a new account through the API, with its own client IP. */
async function apiSignUp(
  page: Page,
  context: BrowserContext,
  testInfo: TestInfo,
  tag: string,
): Promise<APIRequestContext> {
  await useFreshIp(context, testInfo);
  const reg = await page.request.post('/api/auth/register', {
    data: {
      name: 'Test Design',
      email: freshEmail(testInfo, tag),
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  return page.request;
}

/** Creates a site with its business info and generates its plan (stub). */
async function apiSite(
  api: APIRequestContext,
  pack: 'showcase' | 'ecommerce',
  info: { name: string; activity: string; description: string; email: string; phone?: string },
): Promise<{ id: string; plan: PlanLite }> {
  const site = (await (await api.post('/api/sites', { data: { pack } })).json()) as { id: string };
  const patch = await api.patch(`/api/sites/${site.id}`, { data: info });
  expect(patch.status(), await patch.text()).toBe(200);
  const gen = await api.post('/api/generate-site', { data: { siteId: site.id } });
  expect(gen.status(), await gen.text()).toBe(200);
  return { id: site.id, plan: (await gen.json()).plan as PlanLite };
}

/** Publishes (or republishes) the site; returns its public URL. */
async function publish(api: APIRequestContext, siteId: string): Promise<string> {
  const pub = await api.post(`/api/sites/${siteId}/publish`);
  expect(pub.status(), await pub.text()).toBeLessThan(300);
  const { publicUrl } = (await (await api.get(`/api/sites/${siteId}`)).json()) as {
    publicUrl: string;
  };
  return publicUrl;
}

async function setVariants(
  api: APIRequestContext,
  siteId: string,
  sections: PlanSectionLite[],
  set: 0 | 1,
): Promise<void> {
  for (const section of sections) {
    const variants: readonly string[] = SECTION_VARIANTS[section.type];
    const res = await api.patch(`/api/sites/${siteId}/sections/${section.id}`, {
      data: { variant: variants[set] ?? variants[0] },
    });
    expect(res.status(), await res.text()).toBe(200);
  }
}

const sectionEl = (page: Page | FrameLocator, id: string): Locator =>
  page.locator(`[id$="-${id}"]`).first();

/** The theme of a showcase site's page (template « classic »). */
const themedBody = (page: Page | FrameLocator, theme: string): Locator =>
  page.locator(`body[data-theme="${theme}"]`);

/** A section's text; the hero's highlights strip follows it (`.sf-features`). */
const sectionText = async (loc: Locator): Promise<string> =>
  (
    await loc.evaluate((el) => {
      const next = el.nextElementSibling;
      const extra = next?.classList.contains('sf-features') ? (next.textContent ?? '') : '';
      return `${el.textContent ?? ''} ${extra}`;
    })
  ).replace(/\s+/g, ' ');

/**
 * The element tree of a section, itself included (tags and classes, no text): differs between two
 * layouts. Contact's two layouts share their markup and differ by the section's class only.
 */
const structure = async (loc: Locator): Promise<string> => {
  // The Step 6 frame is rewritten 150 ms after an edit: an evaluate caught by that rewrite
  // (« Execution context was destroyed », 5.11 at 375 px on 2026-12-09) is tried again.
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await loc.evaluate((el) =>
        [el, ...Array.from(el.querySelectorAll('*'))]
          .map((n) => `${n.tagName}.${n.getAttribute('class') ?? ''}`)
          .join('|'),
      );
    } catch (error) {
      if (attempt >= 4 || !/context was destroyed/i.test(String(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
};

/** Text content with collapsed spaces (not innerText: some themes uppercase their headings). */
const textOf = async (loc: Locator): Promise<string> =>
  ((await loc.textContent()) ?? '').replace(/\s+/g, ' ');

/** The page that shows a section whole (decision `showcase-pages`); the others are on the home page. */
const SECTION_PAGES: Partial<Record<string, string>> = {
  about: '/a-propos',
  services: '/services',
  contact: '/contact',
};

/** The texts each section must show, whatever its layout. */
function expectedTexts(section: PlanSectionLite, plan: PlanLite): string[] {
  const c = section.content;
  const titles = (list: unknown): string[] =>
    Array.isArray(list) ? list.map((x) => String((x as { title: string }).title)) : [];
  switch (section.type) {
    case 'hero':
      return [String(c.title), ...titles(c.highlights)];
    case 'about':
      return [String(c.title), ...titles(c.values)];
    case 'services':
      return [String(c.title), ...titles(c.items)];
    case 'contact':
      return [String(c.title), String(c.phone ?? ''), String(c.email ?? '')].filter(Boolean);
    case 'footer':
      return [plan.businessName];
  }
}

/** Scrolls the page once (the « whileInView » animations), back to the top. */
async function scrollThrough(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(window.innerHeight * 0.6));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(400);
}

async function expectNoOverflow(page: Page, where: string): Promise<void> {
  const { scroll, client, wide } = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    // The innermost elements past the right edge, to name the culprit in the failure.
    const past = [...document.querySelectorAll<HTMLElement>('body *')].filter(
      (el) => el.getBoundingClientRect().right > width + 1,
    );
    return {
      scroll: document.documentElement.scrollWidth,
      client: width,
      wide: past
        .filter((el) => !past.some((other) => other !== el && el.contains(other)))
        .slice(0, 4)
        .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`),
    };
  });
  expect(
    scroll,
    `${where} : défilement horizontal (${scroll} > ${client} px ; ${wide.join(', ')})`,
  ).toBeLessThanOrEqual(client);
}

/** Visible buttons and links of the generated site under 44 × 44 px. */
const smallTargets = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('body.sf button, body.sf a[href]'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        // 1 × 1: visually hidden until focused (the « Aller au contenu » skip link).
        // Exempt, as in `auditScreen` (flows.ts): a link inside a sentence (WCAG 2.5.8 « inline »),
        // and a stretched link whose `::after` covers its whole card (the card is the target).
        const inline = el.tagName === 'A' && s.display === 'inline';
        const after = getComputedStyle(el, '::after');
        const stretched =
          el.tagName === 'A' && after.position === 'absolute' && after.content !== 'none';
        return (
          r.width > 1 &&
          r.height > 1 &&
          s.visibility !== 'hidden' &&
          !inline &&
          !stretched &&
          !el.closest('[aria-hidden="true"]')
        );
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        const name = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
        return { name, w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((t) => t.w < 44 || t.h < 44)
      .map((t) => `« ${t.name} » ${t.w}×${t.h}`),
  );

/** The CSS family names of the site's heading and body fonts, and whether each is loaded. */
const siteFonts = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const first = (family: string) =>
      family
        .split(',')[0]
        .trim()
        .replace(/^["']|["']$/g, '');
    const root = document.body;
    const h1 = root.querySelector('h1');
    const families = {
      heading: first(getComputedStyle(h1 ?? root).fontFamily),
      body: first(getComputedStyle(root).fontFamily),
    };
    const loaded = (family: string) =>
      Array.from(document.fonts).some(
        (f) => f.family.replace(/^["']|["']$/g, '') === family && f.status === 'loaded',
      );
    return {
      ...families,
      headingLoaded: loaded(families.heading),
      bodyLoaded: loaded(families.body),
    };
  });

// --- 10.1 -----------------------------------------------------------------------------------

const SECTOR_EXAMPLES: [string, Sector][] = [
  ['Boulangerie-pâtisserie', 'food'],
  ['Boutique de vêtements', 'fashion'],
  ['Plombier chauffagiste', 'craft'],
  ['Salon de coiffure', 'beauty'],
  ['Cabinet d’expertise comptable', 'advisory'],
  ['Cabinet de kinésithérapie', 'health'],
  ['Studio de yoga', 'sport'],
  ['Gîte rural', 'tourism'],
  ['Garage automobile', 'auto'],
  ['Mercerie de quartier', 'general'],
];

test('10.1. Secteur tiré de l’activité', async ({ page, context }, testInfo) => {
  test.setTimeout(300_000);
  await item(
    page,
    testInfo,
    '10.1',
    async () => {
      const found: string[] = [];
      // 10 generations per hour per client: two accounts of five sites.
      for (const half of [SECTOR_EXAMPLES.slice(0, 5), SECTOR_EXAMPLES.slice(5)]) {
        const api = await apiSignUp(page, context, testInfo, 'sector');
        for (const [activity, sector] of half) {
          const site = await apiSite(api, 'showcase', {
            name: `${activity} Test`,
            activity,
            description: 'Entreprise de test ouverte du lundi au samedi, accueil sur rendez-vous.',
            email: 'test@exemple.fr',
          });
          const [row] = await db<{ sector: string | null; theme: string | null }>(
            'SELECT sector, theme FROM site WHERE id = $1',
            [site.id],
          );
          expect(row.sector, `« ${activity} »`).toBe(sector);
          expect(row.theme, `« ${activity} » : site.theme`).toBeNull();
          found.push(`${activity} → ${sector}`);
        }
      }
      return `site.sector en base, site.theme null : ${found.join(', ')}`;
    },
    { serverOnly: true },
  );
});

// --- 5.10, 5.11, 10.3, 8.4b ------------------------------------------------------------------

test('5.10, 5.11, 10.3, 8.4b. Onglet Design, mises en page publiées, instantané', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(600_000);
  const sample = SAMPLES.vitrine;
  const api = await apiSignUp(page, context, testInfo, 'design');
  const { id: siteId, plan } = await apiSite(api, 'showcase', {
    name: sample.name,
    activity: sample.activity,
    description: sample.description,
    email: sample.email,
    phone: sample.phone,
  });
  const sections = plan.pages.flatMap((p) => p.sections);
  const hero = sections.find((s) => s.type === 'hero')!;
  const footer = sections.find((s) => s.type === 'footer')!;
  const siteRow = async () =>
    (await db<{ theme: string | null }>('SELECT theme FROM site WHERE id = $1', [siteId]))[0];
  const variantOf = async (type: SectionType) =>
    (
      await db<{ variant: string | null }>(
        'SELECT s.variant FROM section s JOIN page p ON p.id = s.page_id WHERE p.site_id = $1 AND s.type = $2',
        [siteId, type],
      )
    )[0]?.variant;

  // T073 (fixed): the wizard once kept showing Step 2 while the strip said Step 6. Step 6 must now
  // show every time; `e2e/wizard-steps.spec.ts` checks fast step changes and reloads.
  const openDesignTab = async () => {
    await page.goto('/');
    await goToStep(page, /Aperçu direct/);
    await expect(page.getByText(/^Étape 6 sur 8/).first()).toBeVisible({ timeout: 8_000 });
    await page.getByRole('tab', { name: 'Design' }).click();
  };
  // Step 38: a showcase site's preview is the published page in a frame (`body[data-theme]`).
  const preview = (theme: string) => themedBody(sitePreview(page), theme);
  const saved = () =>
    expect(page.getByText('Enregistré', { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  await item(page, testInfo, '5.10', async () => {
    await openDesignTab();
    const recommended = page.locator('label', { hasText: 'Recommandé' });
    await expect(recommended).toHaveCount(1);
    await expect(recommended).toContainText(SECTOR_LABELS.food);
    await expect(preview('food')).toBeVisible();
    const h1 = sitePreview(page).locator('h1').first();
    const foodFont = await h1.evaluate((el) => getComputedStyle(el).fontFamily);

    await page.locator('label', { hasText: SECTOR_LABELS.fashion }).click();
    await expect(preview('fashion')).toBeVisible();
    await expect
      .poll(() => h1.evaluate((el) => getComputedStyle(el).fontFamily))
      .not.toBe(foodFont);
    await saved();
    await expect.poll(async () => (await siteRow()).theme).toBe('fashion');

    await page.reload();
    await openDesignTab();
    await expect(page.locator('input[name="site-theme"][value="fashion"]')).toBeChecked();
    await expect(preview('fashion')).toBeVisible();

    await page.locator('label', { hasText: 'Recommandé' }).click();
    await expect(preview('food')).toBeVisible();
    await saved();
    await expect.poll(async () => (await siteRow()).theme).toBeNull();
    return `« Recommandé » sur ${SECTOR_LABELS.food} ; mode → police du titre changée, site.theme = fashion, gardé après rechargement ; retour à « Recommandé » → site.theme null`;
  });

  await item(page, testInfo, '5.11', async () => {
    await openDesignTab();
    // The hero has one layout, Lina's banner (decision `lina-hero-banner`): no choice for it.
    await expect(page.getByRole('group', { name: 'Accueil', exact: true })).toHaveCount(0);
    const heroEl = sectionEl(sitePreview(page), hero.id);
    await expect(heroEl.locator('.sf-hero__banner').first()).toBeVisible();
    // The footer is on every page, so the frame shows its change at once.
    const footerEl = sectionEl(sitePreview(page), footer.id);
    const nameBefore = await textOf(footerEl.locator('.sf-footer__name').first());
    const before = await structure(footerEl);
    const group = page.getByRole('group', { name: 'Pied de page', exact: true });
    const from = (await variantOf('footer')) ?? 'simple';
    const to = from === 'simple' ? 'columns' : 'simple';
    const labels: Record<string, string> = { simple: 'Simple', columns: 'Colonnes' };
    await expect(group.locator(`input[value="${from}"]`)).toBeChecked();
    await group.locator('label', { hasText: labels[to] }).click();
    await expect.poll(() => structure(footerEl)).not.toBe(before);
    expect(await textOf(footerEl.locator('.sf-footer__name').first())).toBe(nameBefore);
    await saved();
    await expect.poll(() => variantOf('footer')).toBe(to);

    await page.reload();
    await openDesignTab();
    await expect(
      page
        .getByRole('group', { name: 'Pied de page', exact: true })
        .locator(`input[value="${to}"]`),
    ).toBeChecked();
    await expect(preview('food')).toBeVisible();
    const illustrations = await sitePreview(page).locator('svg.sf-ph').count();
    expect(illustrations, 'illustrations des sections sans image').toBeGreaterThan(0);
    // Back to the first layout, for 10.3.
    await page
      .getByRole('group', { name: 'Pied de page', exact: true })
      .locator('label', { hasText: labels[from] })
      .click();
    await saved();
    await expect.poll(() => variantOf('footer')).toBe(from);
    return `accueil : bandeau seul, sans choix ; pied de page « ${labels[from]} » → « ${labels[to]} » : mise en page changée, nom identique, section.variant = ${to} après rechargement ; ${illustrations} illustration(s) sans image`;
  });

  await item(page, testInfo, '10.3', async () => {
    const renders: Record<string, { structure: string; text: string }>[] = [];
    for (const set of [0, 1] as const) {
      await setVariants(api, siteId, sections, set);
      const url = await publish(api, siteId);
      const render: Record<string, { structure: string; text: string }> = {};
      // About, services and contact are read whole on their own pages (step 38, T082).
      let shown = '';
      for (const section of sections) {
        const path = SECTION_PAGES[section.type] ?? '/';
        if (path !== shown) {
          shown = path;
          await page.goto(new URL(path, url).href);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await scrollThrough(page);
          await expectNoOverflow(page, `mises en page ${set + 1} ${path}`);
        }
        const el = sectionEl(page, section.id);
        await expect(el, `section ${section.type}`).toBeAttached();
        const text = await sectionText(el);
        for (const expected of expectedTexts(section, plan)) {
          expect(text, `${section.type} (${set + 1}) : « ${expected} »`).toContain(expected);
        }
        render[section.type] = { structure: await structure(el), text };
      }
      renders.push(render);
    }
    // A type with one layout (the hero, decision `lina-hero-banner`) renders the same in both.
    for (const section of sections.filter((s) => SECTION_VARIANTS[s.type].length > 1)) {
      expect(
        renders[1][section.type].structure,
        `${section.type} : les deux mises en page sont identiques`,
      ).not.toBe(renders[0][section.type].structure);
    }
    // The columns footer repeats the navigation.
    for (const link of ['À propos', 'Services', 'Contact']) {
      expect(renders[1].footer.text, `pied de page « columns » : ${link}`).toContain(link);
    }
    return sections
      .map((s) => `${s.type} ${SECTION_VARIANTS[s.type].join(' / ')}`)
      .join(', ')
      .concat(' : structure différente, textes présents dans les deux');
  });

  await item(page, testInfo, '8.4b', async () => {
    // Published in the sector's theme (food); a theme change stays in draft until « Republier ».
    const url = await publish(api, siteId);
    const theme = await api.patch(`/api/sites/${siteId}/theme`, { data: { theme: 'sport' } });
    expect(theme.status(), await theme.text()).toBe(200);
    await page.goto(url);
    await expect(themedBody(page, 'food')).toBeVisible();
    await publish(api, siteId);
    await page.goto(url);
    await expect(themedBody(page, 'sport')).toBeVisible();

    // A snapshot taken before step 35: no sector, theme nor variant.
    const [row] = await db<{ published_snapshot: { plan: Record<string, unknown> } }>(
      'SELECT published_snapshot FROM site WHERE id = $1',
      [siteId],
    );
    const snapshot = row.published_snapshot;
    delete snapshot.plan.sector;
    delete snapshot.plan.theme;
    for (const p of snapshot.plan.pages as { sections: Record<string, unknown>[] }[]) {
      for (const s of p.sections) delete s.variant;
    }
    await db(
      'UPDATE site SET published_snapshot = $2::jsonb, sector = NULL, theme = NULL WHERE id = $1',
      [siteId, JSON.stringify(snapshot)],
    );
    await page.goto(url);
    await expect(themedBody(page, 'food')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoOverflow(page, 'ancien instantané');
    return 'thème « sport » invisible avant « Republier », en ligne après ; ancien instantané (sans secteur, thème ni mise en page) → thème « food » tiré de l’activité, titre affiché';
  });
});

// --- 10.2 ------------------------------------------------------------------------------------

test('10.2. Les 10 thèmes sur le site publié', async ({ page, context }, testInfo) => {
  test.setTimeout(600_000);
  const sample = SAMPLES.vitrine;
  await item(page, testInfo, '10.2', async () => {
    const api = await apiSignUp(page, context, testInfo, 'themes');
    const { id: siteId, plan } = await apiSite(api, 'showcase', {
      name: sample.name,
      activity: sample.activity,
      description: sample.description,
      email: sample.email,
      phone: sample.phone,
    });
    const palette = await api.patch(`/api/sites/${siteId}/palette`, {
      data: { ...plan.palette, primary: PALE_PRIMARY },
    });
    expect(palette.status(), await palette.text()).toBe(200);

    const thirdParty: string[] = [];
    page.on('request', (req) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(req.url())) thirdParty.push(req.url());
    });
    const results: string[] = [];
    for (const theme of SITE_THEMES) {
      const res = await api.patch(`/api/sites/${siteId}/theme`, { data: { theme } });
      expect(res.status(), await res.text()).toBe(200);
      const url = await publish(api, siteId);
      await page.goto(url);
      await expect(themedBody(page, theme)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // The theme's fonts are imported on demand: `document.fonts.ready` can resolve first.
      await expect
        .poll(
          async () => {
            const f = await siteFonts(page);
            return f.headingLoaded && f.bodyLoaded;
          },
          { message: `${theme} : polices du thème chargées`, timeout: 10_000 },
        )
        .toBe(true);
      const fonts = await siteFonts(page);
      await scrollThrough(page);
      await expectNoOverflow(page, theme);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      const blocking = axe.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        blocking.map((v) => `${v.id} (${v.impact}) : ${v.nodes.map((n) => n.target).join(', ')}`),
        `${theme} : violations axe graves ou critiques`,
      ).toEqual([]);
      results.push(`${theme} (${fonts.heading} / ${fonts.body})`);
    }
    expect(thirdParty, 'requêtes vers Google Fonts').toEqual([]);
    return `couleur principale pâle ${PALE_PRIMARY} ; polices chargées, aucune requête Google Fonts, pas de débordement, 0 violation axe grave ou critique : ${results.join(', ')}`;
  });
});

// --- 7.6 -------------------------------------------------------------------------------------

test('7.6. Boutique au thème du site', async ({ page, context }, testInfo) => {
  test.setTimeout(600_000);
  const mobile = testInfo.project.name.startsWith('mobile');
  await item(page, testInfo, '7.6', async () => {
    const sample = SAMPLES.ecommerce;
    const api = await apiSignUp(page, context, testInfo, 'shoplook');
    const { id: siteId } = await apiSite(api, 'ecommerce', {
      name: sample.name,
      activity: sample.activity,
      description: sample.description,
      email: sample.email,
      phone: sample.phone,
    });
    const cat = await api.post(`/api/sites/${siteId}/categories`, { data: { name: 'Vêtements' } });
    expect(cat.status(), await cat.text()).toBe(201);
    const categoryId = ((await cat.json()) as { id: string }).id;
    for (const [i, name] of [
      'Chemise en lin',
      'Robe d’été',
      'Pantalon large',
      'Gilet',
      'Écharpe',
    ].entries()) {
      const res = await api.post(`/api/sites/${siteId}/products`, {
        data: {
          name,
          categoryId,
          description: 'Lin et coton biologiques, fabriqué en France.',
          price: 40 + i * 10,
          compareAtPrice: i === 0 ? 60 : null,
          stock: 5,
        },
      });
      expect(res.status(), await res.text()).toBe(201);
    }
    const url = await publish(api, siteId);
    const theme = 'fashion';
    const problems: string[] = [];
    let headingFont = '';

    const checkPage = async (name: string, rows?: Locator) => {
      await scrollThrough(page);
      await expect(page.locator(`body.sf[data-theme="${theme}"]`), name).toBeVisible();
      // The first heading on screen (the order page's h1 is for screen readers only, as Lina's).
      const font = await page
        .locator('body.sf :is(h1, h2):not(.sf-visually-hidden)')
        .first()
        .evaluate((el) => getComputedStyle(el).fontFamily);
      if (!headingFont) headingFont = font;
      expect(font, `${name} : police des titres`).toBe(headingFont);
      await expectNoOverflow(page, name);
      if (mobile) {
        const small = await smallTargets(page);
        if (small.length) problems.push(`${name} : ${small.join(', ')}`);
        if (rows) {
          const tops = await rows.evaluateAll((els) =>
            els.slice(0, 3).map((el) => Math.round(el.getBoundingClientRect().top)),
          );
          expect(tops.length, `${name} : produits`).toBeGreaterThanOrEqual(3);
          expect(Math.abs(tops[0] - tops[1]), `${name} : 2 produits sur la 1re ligne`).toBeLessThan(
            4,
          );
          expect(tops[2], `${name} : 3e produit sur la 2e ligne`).toBeGreaterThan(tops[0] + 20);
        }
      }
    };
    // Step 38: server-rendered shop pages; the product grid is `ul.sf-products` (the home's
    // « Nos essentiels » grid too: 2 per row on a phone, 4 on a desktop).
    const productCards = page.locator('ul.sf-products > li.sf-product');
    const productLinks = page.locator('.sf-product__name a');

    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Nos essentiels' })).toBeVisible();
    await expect(productLinks.first()).toBeVisible();
    await checkPage('accueil', productCards);

    if (await visible(page.getByRole('button', { name: 'Ouvrir le menu' })).isVisible()) {
      await visible(page.getByRole('button', { name: 'Ouvrir le menu' })).click();
      await page
        .getByRole('dialog', { name: 'Menu' })
        .getByRole('link', { name: 'Boutique' })
        .click();
    } else {
      await page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Boutique', exact: true })
        .click();
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Boutique' })).toBeVisible();
    await checkPage('boutique');

    await openShopCategory(page, 'Vêtements');
    await expect(productCards.first()).toBeVisible();
    await checkPage('catégorie', productCards);

    await productLinks.first().click();
    await expect(page.getByRole('button', { name: 'Ajouter au panier' })).toBeVisible();
    await checkPage('produit');

    await page.getByRole('button', { name: 'Ajouter au panier' }).click();
    // The add opens the slide-out « Mon panier » (decision `lina-quick-add`; the cart icon too,
    // T081); its first link is the cart page.
    await expect(
      page
        .getByRole('dialog', { name: 'Mon panier' })
        .getByRole('link', { name: 'Voir le panier' }),
    ).toBeVisible();
    await checkPage('mini-panier');
    await page
      .getByRole('dialog', { name: 'Mon panier' })
      .getByRole('link', { name: 'Voir le panier' })
      .click();
    await expect(page.getByRole('heading', { name: 'Résumé de la commande' })).toBeVisible();
    await checkPage('panier');

    await page.getByRole('link', { name: 'Passer la commande' }).click();
    await expect(page.locator('#sf-order-name')).toBeVisible();
    await checkPage('commande');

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
    await checkPage('confirmation');

    expect(problems.join(' ; '), 'boutons de moins de 44 px').toBe('');
    return mobile
      ? 'thème « fashion » et police des titres identiques sur accueil, boutique, catégorie, produit, panier/commande, confirmation ; 2 produits par ligne ; pas de défilement horizontal ; boutons ≥ 44 px'
      : 'thème « fashion » et police des titres identiques sur accueil, boutique, catégorie, produit, panier/commande, confirmation ; pas de défilement horizontal';
  });
});

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
  type Request,
  type TestInfo,
} from '@playwright/test';

/** Every account of a run ends with this domain; the global teardown deletes them. */
export const E2E_EMAIL_DOMAIN = 'siteforge.test';
export const E2E_PASSWORD = 'motdepasse-e2e-solide';

export type SamplePack = 'vitrine' | 'ecommerce';

/** Two fictional sample businesses (French, as the product), one per pack. */
export const SAMPLES: Record<
  SamplePack,
  {
    owner: string;
    name: string;
    activity: string;
    description: string;
    email: string;
    phone: string;
    city: string;
    domainLabel: string;
    tld: string;
    logoAlt: string;
  }
> = {
  vitrine: {
    owner: 'Claire Martin',
    name: 'Boulangerie Les Blés d’Or',
    activity: 'Boulangerie-pâtisserie artisanale',
    description:
      'Boulangerie de quartier à Lyon : pains au levain cuits sur place chaque matin, viennoiseries pur beurre et gâteaux de fête sur commande.',
    email: 'contact@lesblesdor.example',
    phone: '04 78 12 34 56',
    city: 'Lyon',
    domainLabel: 'les-bles-dor',
    tld: '.fr',
    logoAlt: 'Logo de la Boulangerie Les Blés d’Or : un épi de blé doré',
  },
  ecommerce: {
    owner: 'Julien Morel',
    name: 'Atelier Maille et Lin',
    activity: 'Boutique de vêtements en lin et coton biologique',
    description:
      'Petite boutique nantaise qui vend des vêtements et accessoires en lin et coton biologique, fabriqués en France en petites séries.',
    email: 'bonjour@maille-et-lin.example',
    phone: '02 40 11 22 33',
    city: 'Nantes',
    domainLabel: 'maille-et-lin',
    tld: '.shop',
    logoAlt: 'Logo de l’Atelier Maille et Lin : une pelote de laine bleue',
  },
};

export const LOGO_FILE = path.join(import.meta.dirname, 'fixtures', 'logo.svg');

/** A 1×1 PNG for the product image manager (product images can't be SVG, step 23). */
const PRODUCT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** A unique e-mail for this test (the teardown deletes `e2e-…@siteforge.test`). */
export function e2eEmail(testInfo: TestInfo, pack: SamplePack): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `e2e-${testInfo.project.name}-${pack}-${id}@${E2E_EMAIL_DOMAIN}`;
}

/** The first visible element of a locator (the header has a desktop and a mobile nav). */
export const visible = (locator: Locator): Locator => locator.filter({ visible: true }).first();

/**
 * Step 38 (decision `lina-layout-match`): opens a category from a shop listing's « Catégories »
 * sidebar, a drawer opened by « Filtres » under 992 px. The link reads « Vêtements (6) ».
 */
export async function openShopCategory(root: Page | FrameLocator, name: string): Promise<void> {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = root
    .getByRole('navigation', { name: 'Catégories', exact: true })
    .getByRole('link', { name: new RegExp(`^${escaped} \\(\\d+\\)$`) });
  // An off-screen frame gets no animation frames in Chromium, and the drawer opens in one.
  if ('owner' in root) await root.owner().scrollIntoViewIfNeeded();
  // The Step 6 frame is rewritten after a navigation or an edit: retry if the drawer went away.
  await expect(async () => {
    if (!(await link.isVisible())) {
      await visible(root.getByRole('button', { name: 'Filtres', exact: true })).click({
        timeout: 5000,
      });
    }
    await link.click({ timeout: 5000 });
  }).toPass({ timeout: 30_000 });
}

/** What `auditScreen` measures on one screen. */
export interface ScreenAudit {
  project: string;
  screen: string;
  viewportWidth: number;
  scrollWidth: number;
  /** Elements sticking out of the viewport and not inside a scrolling or clipping box. */
  overflowing: { selector: string; left: number; right: number }[];
  /** Visible controls smaller than 44 × 44 px (`small`) and than 24 × 24 px (`tiny`, WCAG 2.5.8). */
  smallTargets: { selector: string; text: string; width: number; height: number; tiny: boolean }[];
  /** Visible text under 12 px. */
  tinyText: { selector: string; text: string; fontSize: number }[];
  /** axe-core violations (WCAG 2.0/2.1 A and AA, and best practices), one entry per rule. */
  axe: AxeViolation[];
}

export interface AxeViolation {
  id: string;
  impact: string;
  help: string;
  nodes: { target: string; summary: string }[];
}

/** Screens of the sample generated sites (and the step 35 theme renders, `t-…`), where T025 requires zero serious or critical violations. */
export const isSampleSiteScreen = (screen: string): boolean => /^([ve]1\d|t)-/.test(screen);

/** Screens of the subscription (step 45, `b..-…`): the same rule as the sample sites. */
// `b..-` the subscription screens (step 45), `50-pay-` the payment modal (step 50).
const isBillingScreen = (screen: string): boolean => /^(b\d\d|50-pay)-/.test(screen);

/**
 * Runs axe on the current page: WCAG 2.0/2.1 A and AA, plus axe's best practices (heading order,
 * landmarks, which WCAG tags leave out).
 */
export async function runAxe(page: Page): Promise<AxeViolation[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    // Stripe's card fields (step 50's payment modal) are Stripe's markup, not ours.
    .exclude('iframe[name^="__privateStripeFrame"]')
    .analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? 'unknown',
    help: v.help,
    nodes: v.nodes.map((n) => ({
      target: n.target.map(String).join(' '),
      summary: (n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 300),
    })),
  }));
}

const pendingRequests = new WeakMap<Page, Set<Request>>();

/** The page's requests still in flight, tracked from the first call on that page. */
function trackRequests(page: Page): Set<Request> {
  let pending = pendingRequests.get(page);
  if (!pending) {
    const set = new Set<Request>();
    page.on('request', (request) => set.add(request));
    page.on('requestfinished', (request) => set.delete(request));
    page.on('requestfailed', (request) => set.delete(request));
    pendingRequests.set(page, set);
    pending = set;
  }
  return pending;
}

/**
 * Waits for the network to be idle: Playwright's `networkidle`, or 500 ms without a request in
 * flight, whichever comes first (at most 15 s). Since step 38 the Step 6 preview is an
 * `<iframe srcdoc>` rewritten on each edit; once that frame is gone (the next wizard step),
 * Playwright's `networkidle` can stay unresolved with no request at all until the next navigation.
 */
export async function networkSettled(page: Page): Promise<void> {
  const pending = trackRequests(page);
  let done = false;
  const quiet = (async () => {
    const start = Date.now();
    let quietSince = Date.now();
    while (!done && Date.now() - start < 15_000) {
      if (pending.size > 0) quietSince = Date.now();
      else if (Date.now() - quietSince >= 500) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  })();
  await Promise.race([page.waitForLoadState('networkidle').catch(() => undefined), quiet]);
  done = true;
}

/**
 * Screenshots the full page into e2e/.output/screens/<project>/<screen>.png and records the
 * mobile layout checks (overflow, tap targets, tiny text) in <screen>.json next to it. A page wider
 * than the viewport fails the test (soft, so every screen of the flow is still captured).
 */
export async function auditScreen(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await networkSettled(page);
  // Scroll the whole page once so the « whileInView » animations run, then settle at the top.
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(window.innerHeight * 0.6));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(800);
  const dir = path.join(import.meta.dirname, '.output', 'screens', testInfo.project.name);
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${screen}.png`), fullPage: true });

  const measured = await page.evaluate(() => {
    const vw = window.innerWidth;
    const describe = (el: Element): string => {
      const id = el.id ? `#${el.id}` : '';
      const label = el.getAttribute('aria-label');
      const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 3) : [];
      return `${el.tagName.toLowerCase()}${id}${label ? `[aria-label="${label}"]` : ''}${
        cls.length && cls[0] ? `.${cls.join('.')}` : ''
      }`;
    };
    const isShown = (el: Element): boolean => {
      if (el.closest('[aria-hidden="true"]')) return false; // honeypot, decorative
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0)
        return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    /** Inside a box that scrolls or clips horizontally (a scrolling table, the step strip…). */
    const isContained = (el: Element): boolean => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') {
          const r = p.getBoundingClientRect();
          if (r.right <= vw + 1 && r.left >= -1) return true;
        }
      }
      return false;
    };
    const srOnly = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width <= 1 && r.height <= 1;
    };

    const overflowing: { selector: string; left: number; right: number }[] = [];
    const flagged = new Set<Element>();
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!isShown(el) || srOnly(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right <= vw + 1 && r.left >= -1) continue;
      if (r.right <= 0) continue; // parked off-screen on the left (honeypot): no scrolling
      if (getComputedStyle(el).position === 'fixed' && r.left >= vw) continue; // off-canvas panel
      if (isContained(el)) continue;
      if (el.parentElement && flagged.has(el.parentElement)) {
        flagged.add(el);
        continue;
      }
      flagged.add(el);
      overflowing.push({
        selector: describe(el),
        left: Math.round(r.left),
        right: Math.round(r.right),
      });
    }

    const controls = document.body.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="link"]',
    );
    const smallTargets: {
      selector: string;
      text: string;
      width: number;
      height: number;
      tiny: boolean;
    }[] = [];
    for (const el of Array.from(controls)) {
      if (!isShown(el) || srOnly(el)) continue;
      // A checkbox or radio inside its label: the label is the target.
      const target =
        el instanceof HTMLInputElement &&
        (el.type === 'checkbox' || el.type === 'radio') &&
        el.closest('label')
          ? (el.closest('label') as Element)
          : el;
      const r = target.getBoundingClientRect();
      // Links inside a sentence are exempt (WCAG 2.5.8 « inline »).
      const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      if (inline) continue;
      if (r.width >= 44 && r.height >= 44) continue;
      smallTargets.push({
        selector: describe(el),
        text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 50),
        width: Math.round(r.width),
        height: Math.round(r.height),
        tiny: r.width < 24 || r.height < 24,
      });
    }

    const tinyText: { selector: string; text: string; fontSize: number }[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent?.trim() ?? '')
        .join(' ')
        .trim();
      if (!own || !isShown(el) || srOnly(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12)
        tinyText.push({ selector: describe(el), text: own.slice(0, 50), fontSize: size });
    }

    return {
      viewportWidth: vw,
      scrollWidth: document.documentElement.scrollWidth,
      overflowing,
      smallTargets,
      tinyText,
    };
  });

  const axe = await runAxe(page);
  const audit: ScreenAudit = { project: testInfo.project.name, screen, ...measured, axe };
  writeFileSync(path.join(dir, `${screen}.json`), JSON.stringify(audit, null, 2));
  expect
    .soft(audit.scrollWidth, `${screen}: la page dépasse la largeur de l’écran`)
    .toBeLessThanOrEqual(audit.viewportWidth);
  expect.soft(audit.overflowing, `${screen}: éléments hors de l’écran`).toEqual([]);
  // T025: zero serious or critical axe violations on the sample sites and the subscription screens
  // (the rest of the builder is reported).
  if (isSampleSiteScreen(screen) || isBillingScreen(screen)) {
    const blocking = axe.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect
      .soft(
        blocking.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(', ')}`),
        `${screen}: violations axe graves ou critiques`,
      )
      .toEqual([]);
  }
}

/** Home page and Step 1 while logged out, then sign-up: lands on Step 2. */
export async function signUp(page: Page, testInfo: TestInfo, pack: SamplePack): Promise<void> {
  const sample = SAMPLES[pack];
  await page.goto('/');
  const start = page.getByRole('banner').getByRole('button', { name: 'Créer mon site' });
  await expect(start).toBeVisible();
  if (pack === 'vitrine') await auditScreen(page, testInfo, '00-accueil');
  await start.click();
  await page.locator('#rauth-name').fill(sample.owner);
  await page.locator('#rauth-email').fill(e2eEmail(testInfo, pack));
  await page.locator('#rauth-pw').fill(E2E_PASSWORD);
  if (pack === 'vitrine') await auditScreen(page, testInfo, '01-compte');
  const submit = page.getByRole('button', { name: 'Créer mon compte et continuer' });
  if (pack === 'vitrine') {
    // Step 18 (T026): no account without the CGU box; its links open the texts in a new tab.
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('Vous devez accepter les CGU');
    const [cgu] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: 'Conditions générales d’utilisation' }).click(),
    ]);
    await expect(
      cgu.getByRole('heading', { level: 1, name: 'Conditions générales d’utilisation' }),
    ).toBeVisible();
    await auditScreen(cgu, testInfo, '01b-cgu');
    await cgu.close();
    await expect(page.locator('#rauth-name')).toHaveValue(sample.owner);
  }
  await page.getByLabel('J’accepte les CGU et la Politique de confidentialité').check();
  await submit.click();
  await expect(
    page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }),
  ).toBeVisible();
}

/** Steps 2 to 5: pack, domain (simulated « libre »), business info with a logo, generation. */
export async function buildSite(page: Page, testInfo: TestInfo, pack: SamplePack): Promise<void> {
  const sample = SAMPLES[pack];
  const prefix = pack === 'vitrine' ? 'v' : 'e';

  // Step 2: pack.
  await page
    .getByRole('button', {
      name:
        pack === 'vitrine'
          ? /Choisir le Pack 1|Pack 1 sélectionné/
          : /Choisir le Pack 2|Pack 2 sélectionné/,
    })
    .click();
  await auditScreen(page, testInfo, `${prefix}02-pack`);
  await page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }).click();

  // Step 3: domain, with the dev simulation « libre » (no RDAP call).
  const label = `${sample.domainLabel}-${Date.now().toString(36)}`;
  await page.locator('#rdom-name').fill(label);
  await page.locator('#rdom-tld').selectOption(sample.tld);
  await page.getByText('Options de test RDAP (développement uniquement)').click();
  await page.locator('#rdom-sim').selectOption('sim-404');
  await page.getByRole('button', { name: 'Vérifier la disponibilité' }).click();
  // The status line, not any « libre »: the AFNIC rules shown for .fr contain the word too, and
  // ticking their box before the check returns would be undone by the result.
  await expect(page.getByText(/Statut : Libre/)).toBeVisible();
  if (sample.tld === '.fr') await page.getByLabel(/J’ai lu ces règles/).check();
  await auditScreen(page, testInfo, `${prefix}03-domaine`);
  await page.getByRole('button', { name: 'Continuer vers le logo et l’activité →' }).click();

  // Step 4: logo and business info.
  await page.locator('#rlogo-file').setInputFiles(LOGO_FILE);
  await expect(page.locator('#rlogo-alt')).toBeVisible();
  await page.locator('#rlogo-alt').fill(sample.logoAlt);
  await page.locator('#rsite-name').fill(sample.name);
  await page.locator('#rsite-activity').fill(sample.activity);
  await page.locator('#rbiz-desc').fill(sample.description);
  await page.locator('#rbiz-email').fill(sample.email);
  await page.locator('#rbiz-phone').fill(sample.phone);
  await page.locator('#rbiz-city').fill(sample.city);
  if (pack === 'vitrine') {
    // Social links (step 38, T082): a bare address gets its https://, a 06 number its wa.me link.
    await page.locator('#rbiz-instagram').fill('instagram.com/lesblesdor');
    await page.locator('#rbiz-facebook').fill('https://www.facebook.com/lesblesdor');
    await page.locator('#rbiz-whatsapp').fill('06 12 34 56 78');
  }
  await auditScreen(page, testInfo, `${prefix}04-activite`);
  await page.getByRole('button', { name: 'Continuer vers la génération IA →' }).click();

  // Step 5: generation (the stub generator, SITE_GENERATOR=stub). The AI design is pre-selected
  // since step 44: these flows keep the standard design (`e2e/design-at-creation.spec.ts`).
  await page.getByRole('radio', { name: /^Design standard/ }).check();
  await page.getByRole('button', { name: 'Générer mon site avec l’IA' }).click();
  await expect(page.getByRole('button', { name: 'Régénérer le plan' })).toBeVisible({
    timeout: 60_000,
  });
  await auditScreen(page, testInfo, `${prefix}05-generation`);
  await page.getByRole('button', { name: 'Ouvrir l’aperçu en direct →' }).click();
}

/**
 * The Step 6 preview (step 38): the published page's HTML in an `<iframe srcdoc>`, for both packs
 * (a Pack 2 shop's pages too: its links ask the builder to show them in the frame).
 */
export const sitePreview = (page: Page): FrameLocator =>
  page.frameLocator('iframe[title^="Aperçu du site"]');

/** A primary color too pale for white text (1.5:1), typed in the vitrine's Step 6. */
export const PALE_PRIMARY = '#facc15';

/** Steps 6 to 8: preview editor, catalogue (Pack 2), publication. Returns the public URL. */
export async function finishAndPublish(
  page: Page,
  testInfo: TestInfo,
  pack: SamplePack,
): Promise<string> {
  const prefix = pack === 'vitrine' ? 'v' : 'e';

  // Step 6: live preview editor.
  const next =
    pack === 'ecommerce' ? 'Gérer le catalogue (Étape 7) →' : 'Publier le site (Étape 8) →';
  await expect(page.getByRole('button', { name: next })).toBeVisible();
  if (pack === 'vitrine') {
    // T025: a pale primary color gets a warning, and the site draws it darker (axe checks the
    // published site with it).
    await page.getByRole('button', { name: 'Choisir une autre palette' }).click();
    await page
      .getByRole('textbox', { name: /^Code hexadécimal Couleur principale/ })
      .fill(PALE_PRIMARY);
    await expect(page.getByText(/Contraste trop faible sur fond clair/)).toBeVisible();
    await expect(page.getByText('Enregistré', { exact: true })).toBeVisible();
    // Step 35: the Design tab saves another theme, then back to the sector's own (the sample
    // site keeps its look, for the before/after comparison of step 36).
    await page.getByRole('tab', { name: 'Design' }).click();
    await page.locator('label', { hasText: 'Beauté et bien-être' }).click();
    await expect(sitePreview(page).locator('body[data-theme="beauty"]')).toBeVisible();
    await expect(page.getByText('Enregistré', { exact: true })).toBeVisible();
    await auditScreen(page, testInfo, `${prefix}06-design`);
    await page.locator('label', { hasText: 'Recommandé' }).click();
    await expect(sitePreview(page).locator('body[data-theme="food"]')).toBeVisible();
    await expect(page.getByText('Enregistré', { exact: true })).toBeVisible();
  }
  await auditScreen(page, testInfo, `${prefix}06-apercu`);
  await page.getByRole('button', { name: next }).click();

  // Step 7: catalogue with the sample products.
  if (pack === 'ecommerce') {
    await page.getByRole('button', { name: /Ajouter des exemples/ }).click();
    const productsTab = page.getByRole('tab', { name: /^Produits \([1-9]/ });
    await expect(productsTab).toBeVisible();
    await productsTab.click();
    await expect(page.getByText('T-shirt coton lourd Écru').first()).toBeVisible();
    // Step 23: the image manager, with one picked image (never saved), is audited too.
    await page
      .locator('#rp-img')
      .setInputFiles({ name: 'produit.png', mimeType: 'image/png', buffer: PRODUCT_PNG });
    await page.locator('#rp-img-alt-0').fill('T-shirt écru plié sur une table');
    await auditScreen(page, testInfo, `${prefix}07-catalogue`);
    await visible(
      page.getByRole('button', { name: /Continuer vers la publication|Passer à la publication/ }),
    ).click();
  }

  // Step 8: publish.
  await expect(page.getByRole('button', { name: 'Publier mon site' })).toBeVisible();
  await auditScreen(page, testInfo, `${prefix}08-publication`);
  await page.getByRole('button', { name: 'Publier mon site' }).click();
  const open = page.getByRole('link', { name: /Ouvrir le site publié/ });
  await expect(open).toBeVisible();
  await auditScreen(page, testInfo, `${prefix}08-publie`);
  const href = await open.getAttribute('href');
  expect(href).toBeTruthy();
  return href as string;
}

/** The « Mes sites » dashboard, from the header (mobile strip or desktop nav). */
export async function openDashboard(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await visible(page.getByRole('button', { name: /^Mes sites/ })).click();
  await expect(page.getByRole('link', { name: /^Voir le site/ }).first()).toBeVisible();
  await auditScreen(page, testInfo, screen);
}

/**
 * Presses Tab `count` times from the top of the page and checks that every focused control shows a
 * visible focus indicator (an outline or a box-shadow ring), WCAG 2.4.7. Returns the controls
 * reached, in order; right after a page load, the first one is the skip link.
 */
export async function checkFocusVisible(page: Page, screen: string, count = 12): Promise<string[]> {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  // No click (it would move the Tab starting point): only drop the current focus.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const reached: string[] = [];
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== 'none';
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40);
      return { name: `${el.tagName.toLowerCase()} « ${name} »`, visible: outline || ring };
    });
    if (!focus) continue;
    reached.push(focus.name);
    expect.soft(focus.visible, `${screen}: focus invisible sur ${focus.name}`).toBe(true);
  }
  return reached;
}

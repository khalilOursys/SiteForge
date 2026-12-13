import { stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CART_STORAGE_KEY,
  categorySlugs,
  DEFAULT_TEMPLATE,
  designFontThemes,
  LEGAL_PAGE_PATH,
  readSocials,
  renderSitePage,
  resolvePlanDesign,
  sitePath,
  visibleCatalogue,
  type ShopCatalogue,
  type SiteDesignFiles,
  type SitePlanV2,
  type SiteRoute,
  type SiteTheme,
} from '@siteforge/shared';
import { chromium, type Browser, type BrowserContext, type Route } from 'playwright';
import { CatalogueService } from '../../catalogue/catalogue.service';
import type { Site } from '../../generated/prisma/client';
import { FILES_URL_PREFIX, FilesService } from '../../files/files.service';
import { PlanService } from '../../plans/plan.service';
import {
  DEFAULT_PUBLIC_SITE_DIR,
  readSitePageBuild,
  sitePageCspFor,
} from '../../publishing/site-page-assets';
import { measurePage, type PageMeasure, type PlatformPart } from './measure-page';
import { SAMPLE_CATALOGUE } from './sample-catalogue';

/** `DESIGN_CHECKS`: `browser` (the default) or `off` (the default under Jest, `NODE_ENV=test`). */
export type DesignChecksMode = 'browser' | 'off';

/** The widths every design is checked at (decision `design-checks`). */
export const DESIGN_CHECK_WIDTHS = [375, 1280] as const;
const VIEWPORT_HEIGHT: Record<(typeof DESIGN_CHECK_WIDTHS)[number], number> = {
  375: 812,
  1280: 800,
};

/** The pages are served from this made-up origin, every request answered by `page.route()`. */
const CHECK_ORIGIN = 'https://design-check.invalid';
/** At most this many details per kind of problem, and problems in all (they go to the retry). */
const DETAILS_MAX = 5;
const PROBLEMS_MAX = 24;
const NAVIGATION_TIMEOUT_MS = 30_000;
/** Pages measured at the same time in one browser context. */
const PAGES_AT_ONCE = 3;
const SETTLE_MS = 300;

/** One page at one width in the report (`site_design.checks`). */
export interface DesignCheckPage {
  page: string;
  path: string;
  width: number;
  scrollWidth: number;
  overflowing: number;
  smallTargets: number;
  tinyText: number;
  /** The serious and critical axe rules broken. */
  axe: string[];
  hiddenParts: string[];
}

/** What `site_design.checks` holds (step 37, decision `design-checks`). */
export interface DesignCheckReport {
  mode: DesignChecksMode;
  passed: boolean;
  /** Whether the platform runtime ran (it needs the frontend build). */
  runtime: boolean;
  checkedAt: string;
  durationMs: number;
  pages: DesignCheckPage[];
  /** English, for the generator's retry and the logs. */
  problems: string[];
}

/** The browser couldn't run (Chromium missing, a crash): not the design's fault, no retry. */
export class DesignCheckUnavailableError extends Error {
  constructor(cause: string) {
    super(`Quality checks unavailable: ${cause}`);
    this.name = 'DesignCheckUnavailableError';
  }
}

interface CheckedPage {
  name: string;
  route: SiteRoute;
  parts: PlatformPart[];
  /** The page's HTTP status: 200, or 404 for « Page introuvable ». */
  status: 200 | 404;
}

const LEGAL_LINKS: PlatformPart = {
  name: 'legal links in the footer',
  selector: `a[href^="${LEGAL_PAGE_PATH}"]`,
};
const CONTACT_FORM: PlatformPart = {
  name: 'contact form',
  selector: 'form[data-sf="contact-form"]',
};
const CART: PlatformPart = { name: 'cart button in the header', selector: '[data-sf="cart"]' };
/** Under 992 px the filters fold into a drawer: then their « Filtres » button must show. */
const FILTERS: PlatformPart = {
  name: 'product filters (or their « Filtres » button)',
  selector: '[data-sf="shop-filters"], button[data-sf-open="sf-filterpanel"]',
};
const BUY: PlatformPart = {
  name: 'purchase form',
  selector: 'main form[data-sf="add-to-cart"]:not([data-quick])',
};
const CART_PAGE: PlatformPart = { name: 'cart', selector: '[data-sf="cart-page"]' };
const CHECKOUT: PlatformPart = { name: 'order form', selector: '[data-sf="checkout-page"]' };
const LOGIN: PlatformPart = { name: 'login forms', selector: '[data-sf="login-page"]' };
const ACCOUNT: PlatformPart = { name: 'customer account', selector: '[data-sf="account-page"]' };

/** A product id no catalogue has: the shop's « Page introuvable ». */
const MISSING_PRODUCT = '00000000-0000-4000-8000-000000000000';

/**
 * Every page a visitor can reach (decision `design-full`): home, about, services, contact, legal,
 * FAQ and « Page introuvable »; for Pack 2 also the shop, a category, a product, the cart, the
 * order, login and account pages. A showcase page or the FAQ the plan doesn't have is skipped
 * (its status isn't the one expected).
 */
export function pagesToCheck(hasShop: boolean, catalogue: ShopCatalogue | null): CheckedPage[] {
  const common = hasShop ? [LEGAL_LINKS, CART] : [LEGAL_LINKS];
  const page = (name: string, route: SiteRoute, parts: PlatformPart[] = []): CheckedPage => ({
    name,
    route,
    parts: [...common, ...parts],
    status: 200,
  });
  const pages = [
    page('the home page', { page: 'home' }),
    page('the about page', { page: 'about' }),
    page('the services page', { page: 'services' }),
    page('the contact page', { page: 'contact' }, [CONTACT_FORM]),
    page('the legal page', { page: 'legal' }),
    page('the FAQ page', { page: 'faq' }),
  ];
  if (!hasShop) {
    // A showcase site has no shop: its shop path is « Page introuvable ».
    return [...pages, { ...page('the not-found page', { page: 'catalogue' }), status: 404 }];
  }
  const slug = catalogue ? [...categorySlugs(catalogue.categories).values()][0] : undefined;
  const product = catalogue?.products[0];
  return [
    ...pages,
    page('the shop page', { page: 'catalogue' }, [FILTERS]),
    ...(slug ? [page('a category page', { page: 'category', slug }, [FILTERS])] : []),
    ...(product ? [page('a product page', { page: 'product', id: product.id }, [BUY])] : []),
    page('the cart page', { page: 'cart' }, [CART_PAGE]),
    page('the order page', { page: 'checkout' }, [CHECKOUT]),
    page('the login page', { page: 'login' }, [LOGIN]),
    page('the account page', { page: 'account' }, [ACCOUNT]),
    { ...page('the not-found page', { page: 'product', id: MISSING_PRODUCT }), status: 404 },
  ];
}

const list = (items: string[]) =>
  items.slice(0, DETAILS_MAX).join(', ') + (items.length > DETAILS_MAX ? ', …' : '');

/** The problems of one measured page, in English, for the generator's retry. */
export function measureProblems(
  measure: PageMeasure,
  axe: { id: string; impact: string; help: string; targets: string[] }[],
): string[] {
  const problems: string[] = [];
  if (measure.scrollWidth > measure.viewportWidth) {
    problems.push(
      `the page is ${measure.scrollWidth} px wide on a ${measure.viewportWidth} px screen (horizontal scrolling)`,
    );
  }
  if (measure.overflowing.length) {
    problems.push(
      `${measure.overflowing.length} element(s) stick out of the screen: ${list(
        measure.overflowing.map((o) => `${o.selector} (${o.left} to ${o.right} px)`),
      )}`,
    );
  }
  if (measure.smallTargets.length) {
    problems.push(
      `${measure.smallTargets.length} link(s) or button(s) smaller than 44 × 44 px: ${list(
        measure.smallTargets.map(
          (t) => `${t.selector}${t.text ? ` "${t.text}"` : ''} (${t.width} × ${t.height} px)`,
        ),
      )}`,
    );
  }
  if (measure.tinyText.length) {
    problems.push(
      `text smaller than 12 px: ${list(
        measure.tinyText.map((t) => `${t.selector} (${t.fontSize} px)`),
      )}`,
    );
  }
  for (const part of measure.hiddenParts) {
    problems.push(`the platform's ${part} is missing or hidden by the CSS`);
  }
  for (const v of axe) {
    problems.push(`accessibility rule ${v.id} (${v.impact}): ${v.help}: ${list(v.targets)}`);
  }
  return problems;
}

/** One problem found at one width on one page. */
export interface FoundProblem {
  width: number;
  path: string;
  text: string;
}

/**
 * The same problem found on several pages or widths becomes one line, the places first: « At 375
 * px on / and /contact, at 1280 px on /: … », so the retry gets each problem once.
 */
export function groupProblems(found: FoundProblem[]): string[] {
  const byText = new Map<string, FoundProblem[]>();
  for (const item of found) byText.set(item.text, [...(byText.get(item.text) ?? []), item]);
  return [...byText].map(([text, places]) => {
    const widths = new Map<number, string[]>();
    for (const { width, path } of places) widths.set(width, [...(widths.get(width) ?? []), path]);
    const where = [...widths]
      .map(([width, paths]) => `at ${width} px on ${paths.join(' and ')}`)
      .join(', ');
    return `${where.charAt(0).toUpperCase()}${where.slice(1)}: ${text}`;
  });
}

/**
 * The browser checks of a custom design (step 37, T071, decision `design-checks`): the draft's
 * pages rendered with the design by `renderSitePage()` (every page: `pagesToCheck()`; a shop with
 * nothing on sale yet gets `SAMPLE_CATALOGUE`, and one product is put in the visitor's cart), in
 * preview mode, opened in headless Chromium at 375 and 1280 px, measured like the e2e checks (no
 * horizontal overflow, tap targets ≥ 44 px, text ≥ 12 px, the platform's parts visible) and run
 * through axe (WCAG 2.0/2.1 A and AA and best practices; serious or critical violations fail).
 * Every request of the page is answered here (`page.route()`): the page, the frontend build's
 * runtime and fonts when there is a build, the site's stored images; nothing else leaves.
 * One check at a time per process; Chromium is started for each check and closed after it.
 */
@Injectable()
export class DesignQualityService {
  private readonly logger = new Logger(DesignQualityService.name);
  readonly mode: DesignChecksMode;
  private readonly bundleDir: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    config: ConfigService,
    private readonly plans: PlanService,
    private readonly catalogue: CatalogueService,
    private readonly files: FilesService,
  ) {
    const raw = config.get<string>('DESIGN_CHECKS')?.trim();
    if (raw && raw !== 'browser' && raw !== 'off') {
      this.logger.warn(`DESIGN_CHECKS=${raw} is not browser or off: using browser`);
    }
    this.mode =
      raw === 'off' || raw === 'browser'
        ? raw
        : process.env.NODE_ENV === 'test' && !raw
          ? 'off'
          : 'browser';
    this.bundleDir = resolve(
      config.get<string>('PUBLIC_SITE_DIR')?.trim() || DEFAULT_PUBLIC_SITE_DIR,
    );
  }

  /**
   * Checks a cleaned design (it passed `checkDesignTemplate()`) on the site's draft. Throws
   * `DesignCheckUnavailableError` when the browser can't run.
   */
  async check(site: Site, design: SiteDesignFiles): Promise<DesignCheckReport> {
    const started = Date.now();
    if (this.mode === 'off') {
      return {
        mode: 'off',
        passed: true,
        runtime: false,
        checkedAt: new Date().toISOString(),
        durationMs: 0,
        pages: [],
        problems: [],
      };
    }
    const stored = await this.plans.loadPlan(site.id);
    if (!stored) throw new DesignCheckUnavailableError('the site has no plan');
    const plan = resolvePlanDesign(stored, {
      activity: site.activity,
      description: site.description,
    });
    const hasShop = site.pack === 'ecommerce';
    let catalogue = hasShop ? visibleCatalogue(await this.catalogue.getCatalogue(site.id)) : null;
    // Nothing on sale yet: the shop's pages are checked with a sample catalogue.
    if (catalogue && !catalogue.products.length) catalogue = visibleCatalogue(SAMPLE_CATALOGUE);

    const run = this.queue.then(() => this.inBrowser(site, plan, hasShop, catalogue, design));
    this.queue = run.catch(() => undefined);
    const { pages, problems, runtime } = await run;
    return {
      mode: 'browser',
      passed: problems.length === 0,
      runtime,
      checkedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      pages,
      problems: problems.slice(0, PROBLEMS_MAX),
    };
  }

  private async inBrowser(
    site: Site,
    plan: SitePlanV2,
    hasShop: boolean,
    catalogue: ShopCatalogue | null,
    design: SiteDesignFiles,
  ): Promise<{ pages: DesignCheckPage[]; problems: string[]; runtime: boolean }> {
    const build = await readSitePageBuild(this.bundleDir);
    const theme = (plan.theme ?? 'general') as SiteTheme;
    const fonts = build
      ? designFontThemes(theme, design.css)
          .map((name) => build.fonts[name])
          .filter((href): href is string => !!href)
      : [];

    // Each page once, the same HTML at both widths.
    const rendered = new Map<string, { html: string; csp: string }>();
    const checked: (CheckedPage & { path: string })[] = [];
    for (const page of pagesToCheck(hasShop, catalogue)) {
      const result = renderSitePage({
        plan,
        logoUrl: site.logoPath ? `${FILES_URL_PREFIX}${site.logoPath}` : undefined,
        logoAlt: site.logoAlt || `Logo de ${plan.businessName}`,
        domain: site.fullDomain,
        socials: readSocials(site),
        siteId: site.id,
        origin: CHECK_ORIGIN,
        templateId: DEFAULT_TEMPLATE,
        design,
        hasShop,
        route: page.route,
        catalogue,
        // As in the Step 6 preview: the runtime sends nothing and stays on the page, so the
        // account page shows its sample account instead of going to the login page.
        preview: true,
        assets: { fontStylesheets: fonts, runtimeSrc: build?.runtimeSrc },
      });
      // A page the plan has no section for (no FAQ, no contact section) isn't checked.
      if (result.status !== page.status) continue;
      const path = sitePath(page.route);
      rendered.set(path, { html: result.html, csp: sitePageCspFor(result) });
      checked.push({ ...page, path });
    }

    let browser: Browser;
    try {
      browser = await chromium.launch({ headless: true });
    } catch (error) {
      this.logger.error(
        `Chromium could not start (npm run e2e:install): ${error instanceof Error ? error.message.split('\n')[0] : 'error'}`,
      );
      throw new DesignCheckUnavailableError('the browser could not start');
    }
    const pages: DesignCheckPage[] = [];
    const found: FoundProblem[] = [];
    try {
      for (const width of DESIGN_CHECK_WIDTHS) {
        const context = await browser.newContext({
          viewport: { width, height: VIEWPORT_HEIGHT[width] },
          serviceWorkers: 'block',
          // Measured as the pages end up: under reduced motion platform.css ends every transition
          // and animation (delays included) at once, so a half-faded entrance never fails contrast.
          reducedMotion: 'reduce',
        });
        await context.route('**/*', (route) => this.answer(route, rendered, site.id, catalogue));
        // Under tsx (the scripts), esbuild wraps named functions in `__name()`, which the page
        // doesn't have when `measurePage` is sent to it.
        await context.addInitScript('globalThis.__name = globalThis.__name || ((f) => f);');
        // One product in the visitor's cart, so the cart, mini-cart and order pages show a line.
        const inCart = catalogue?.products.find((p) => p.stock > 0);
        if (inCart) {
          const carts = JSON.stringify({ [site.id]: [{ productId: inCart.id, quantity: 2 }] });
          await context.addInitScript(
            `try{localStorage.setItem(${JSON.stringify(CART_STORAGE_KEY)},${JSON.stringify(carts)})}catch(e){}`,
          );
        }
        try {
          // A few tabs at a time (axe and the layout are the slow part), results in page order.
          const results = await inPool(checked, PAGES_AT_ONCE, (page) =>
            this.measure(context, page, width),
          );
          results.forEach((result, index) => {
            pages.push(result.page);
            const path = checked[index].path;
            found.push(...result.problems.map((text) => ({ width, path, text })));
          });
        } finally {
          await context.close();
        }
      }
    } catch (error) {
      if (error instanceof DesignCheckUnavailableError) throw error;
      this.logger.error(
        `Design check failed in the browser: ${error instanceof Error ? error.message.split('\n')[0] : 'error'}`,
      );
      throw new DesignCheckUnavailableError('the browser failed');
    } finally {
      await browser.close().catch(() => undefined);
    }
    return { pages, problems: groupProblems(found), runtime: !!build };
  }

  private async measure(
    context: BrowserContext,
    page: CheckedPage & { path: string },
    width: number,
  ): Promise<{ page: DesignCheckPage; problems: string[] }> {
    const tab = await context.newPage();
    try {
      await tab.goto(`${CHECK_ORIGIN}${page.path}`, {
        waitUntil: 'load',
        timeout: NAVIGATION_TIMEOUT_MS,
      });
      // In preview mode the runtime adds no « reveal » (nothing waits below the fold): only let
      // the fonts and the first transitions settle.
      await tab.waitForTimeout(SETTLE_MS);
      const measure = await tab.evaluate(measurePage, page.parts);
      // Legacy mode: one `axe.run` in the page. The default runs each frame apart, then finishes in
      // a new tab with the results sent through Playwright, which under Jest made axe 3 to 5 times
      // slower (12 s a page). The pages have no iframe, so the rules and results are the same.
      const results = await new AxeBuilder({ page: tab })
        .setLegacyMode(true)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      const axe = results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({
          id: v.id,
          impact: v.impact ?? 'serious',
          help: v.help,
          targets: v.nodes.map((n) => n.target.map(String).join(' ')),
        }));
      return {
        page: {
          page: page.name,
          path: page.path,
          width,
          scrollWidth: measure.scrollWidth,
          overflowing: measure.overflowing.length,
          smallTargets: measure.smallTargets.length,
          tinyText: measure.tinyText.length,
          axe: axe.map((v) => v.id),
          hiddenParts: measure.hiddenParts,
        },
        problems: measureProblems(measure, axe),
      };
    } finally {
      await tab.close();
    }
  }

  /**
   * Every request of the checked pages: the rendered pages (with their CSP), the build's
   * `/assets/…`, the site's stored images, the shop's catalogue (the cart's live prices);
   * any other `/api/…` gets a 404, anything else is aborted.
   */
  private async answer(
    route: Route,
    rendered: Map<string, { html: string; csp: string }>,
    siteId: string,
    catalogue: ShopCatalogue | null,
  ): Promise<void> {
    const url = new URL(route.request().url());
    if (url.origin !== CHECK_ORIGIN) return route.abort();
    const page = rendered.get(url.pathname);
    if (page) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'Content-Security-Policy': page.csp },
        body: page.html,
      });
    }
    if (url.pathname.startsWith(FILES_URL_PREFIX)) {
      const file = await this.storedFile(
        decodeURIComponent(url.pathname.slice(FILES_URL_PREFIX.length)),
      );
      return file ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
    }
    if (url.pathname.startsWith('/assets/')) {
      const file = resolve(this.bundleDir, `.${decodeURIComponent(url.pathname)}`);
      if (file.startsWith(this.bundleDir + sep) && (await isFile(file))) {
        return route.fulfill({ path: file });
      }
      return route.fulfill({ status: 404, body: '' });
    }
    if (catalogue && url.pathname === `/api/public/sites/${siteId}/catalogue`) {
      return route.fulfill({ status: 200, json: catalogue });
    }
    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    }
    return route.abort();
  }

  /** A stored image's file (never a design's: `absolute()` refuses those), or null. */
  private async storedFile(path: string): Promise<string | null> {
    const absolute = this.files.absolute(path);
    return absolute && (await isFile(absolute)) ? absolute : null;
  }
}

/** `run` over `items`, at most `size` at a time; the results in the items' order. */
async function inPool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

async function isFile(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isFile() ?? false;
}

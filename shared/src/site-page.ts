// The complete HTML page of a generated site (step 38, T072, decision `standard-templates-html`):
// one function for the published page (sent by the server from the snapshot) and the Step 6
// preview (an `<iframe srcdoc>` on the current plan), so both render the same. The template is
// filled with the view of `planToTemplateView()`; the platform adds the `<head>` (title,
// description, Open Graph, fonts, CSS, palette, runtime) and its parts (contact form, cart…).
import type { ShopCatalogue } from './catalogue.js';
import { customSiteTemplate, sectionModelsCss, type SiteDesignFiles } from './design-files.js';
import { sectionModel, type SitePlanV2 } from './plan.js';
import { isLightColor, renderablePalette } from './palette.js';
import type { SiteTheme } from './sector.js';
import { sitePartials } from './site-parts.js';
import { siteCss, siteTemplate, themeContrastSurface } from './site-template.js';
import {
  notFoundSection,
  planToTemplateView,
  SECTION_NAV_LABELS,
  showcasePageSection,
  type SiteViewInput,
} from './site-view.js';
import {
  ACCOUNT_PATHS,
  CART_PATH,
  CHECKOUT_PATH,
  categoryPath,
  DEFAULT_SHOP_FILTERS,
  INFO_PATHS,
  isInfoRoute,
  isShopRoute,
  isShowcaseRoute,
  productPath,
  SHOP_PATH,
  SHOWCASE_PATHS,
  shopPageView,
  shopHomeView,
  shopMenuView,
  type ShopFilters,
  type ShopPageView,
  type SiteRoute,
} from './shop-view.js';
import { escapeHtml, renderTemplate, safeUrl } from './template.js';

export interface SitePageAssets {
  /** Stylesheets linked first: the theme's self-hosted fonts (decision `site-fonts`). */
  fontStylesheets?: readonly string[];
  /**
   * The template's CSS (base + theme): a URL to link (the published page), else inlined in a
   * `<style>` (the preview, and pages rendered without a server). Ignored with a custom design:
   * its CSS and the platform's behaviour-only CSS under it are always inlined (decision
   * `design-full`).
   */
  siteCssHref?: string;
  /** The platform runtime (`frontend/src/site-runtime/`, module `SITE_RUNTIME_ENTRY`): its URL. */
  runtimeSrc?: string;
  /** Or its code, inlined (pages opened from a file, tests). Ignored when `runtimeSrc` is set. */
  runtimeCode?: string;
}

/** The runtime's source, as Vite's manifest names it (`frontend/dist/.vite/manifest.json`). */
export const SITE_RUNTIME_ENTRY = 'src/site-runtime/index.ts';

/** A theme's font stylesheet (self-hosted `@fontsource`, decision `site-fonts`), as Vite names it. */
export function siteFontsEntry(theme: SiteTheme): string {
  return `src/site-runtime/fonts/${theme}.css`;
}

export interface SitePageInput extends Omit<
  SiteViewInput,
  'shopHome' | 'shopMenu' | 'pageSection' | 'page' | 'infoPage'
> {
  /** The site's id, for the contact form's and the shop's routes. */
  siteId?: string;
  /** The template id; the default one until step 42 adds a choice. */
  templateId?: string;
  /**
   * The custom design the site uses (step 37, decisions `design-storage`, `design-full`): its
   * cleaned and checked files, a whole template of their own (`customSiteTemplate()`, `templateId`
   * is then ignored). Absent or null: the standard template.
   */
  design?: SiteDesignFiles | null;
  /** The site's public address (`https://les-bles-dor.siteforge.fr`), for Open Graph and canonical. */
  origin?: string | null;
  assets?: SitePageAssets;
  /** The Step 6 preview: `noindex`, and the runtime sends nothing and doesn't navigate away. */
  preview?: boolean;
  /**
   * The page (`parseSitePath()`); the home page by default. A showcase page the plan has no
   * section for, or a shop page without `hasShop`, renders « Page introuvable » with status 404.
   */
  route?: SiteRoute;
  /** A category page's filters (`parseShopFilters()` of the query string). */
  filters?: ShopFilters;
  /** Pack 2: the catalogue (the storefront's part is taken from it, `visibleCatalogue()`). */
  catalogue?: ShopCatalogue | null;
  /** The time the « Nouveau » badges are judged at (tests); now by default. */
  now?: Date;
}

export interface SitePage {
  html: string;
  /** The text of every inline `<style>` of the page, for the server's Content-Security-Policy. */
  inlineStyles: string[];
  /** The text of every inline `<script>` (only with `runtimeCode`). */
  inlineScripts: string[];
  /**
   * 404 for a page the site doesn't have (a showcase page without its section, a shop page of a
   * showcase site) or a shop page whose category or product doesn't show; the page is complete.
   */
  status: 200 | 404;
}

/** The path of a route, as the site's links write it. */
export function sitePath(route: SiteRoute): string {
  switch (route.page) {
    case 'home':
      return '/';
    case 'about':
    case 'services':
    case 'gallery':
    case 'contact':
      return SHOWCASE_PATHS[route.page];
    case 'legal':
    case 'faq':
      return INFO_PATHS[route.page];
    case 'catalogue':
      return SHOP_PATH;
    case 'cart':
      return CART_PATH;
    case 'checkout':
      return CHECKOUT_PATH;
    case 'login':
    case 'account':
      return ACCOUNT_PATHS[route.page];
    case 'category':
      return categoryPath(route.slug);
    case 'product':
      return productPath(route.id);
  }
}

/** The page's `<title>`: the business name, and its tagline when it has one. */
export function sitePageTitle(name: string, tagline?: string | null): string {
  return tagline?.trim() ? `${name} — ${tagline.trim()}` : name;
}

/** `origin` + a path or an https address, for Open Graph; '' when it can't be made absolute. */
function absoluteUrl(value: string, origin: string): string {
  const url = safeUrl(value);
  if (!url) return '';
  if (url.startsWith('https:')) return url;
  return origin ? `${origin}${url}` : '';
}

/** A clean `https://host[:port]` (or `http://…localhost` in dev) origin, else ''. */
function cleanOrigin(origin: string | null | undefined): string {
  const value = origin?.trim().replace(/\/+$/, '') ?? '';
  return /^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(value) ? value : '';
}

/** Text that may sit inside a `<style>` or `<script>` element without closing it. */
function rawText(text: string, element: 'style' | 'script'): string {
  if (new RegExp(`</${element}`, 'i').test(text) || text.includes('<!--')) {
    throw new Error(`Unsafe text inside <${element}>`);
  }
  return text;
}

/**
 * Renders a page of a site as a complete HTML document: the home page (with « Explorez par
 * catégorie » and « Nos essentiels » on a Pack 2 site), a showcase page (`/a-propos`, `/services`,
 * `/contact`), an information page (`/mentions-legales`, and `/faq` when the plan has questions), a
 * shop page or « Page introuvable » (404). Any plan v2 renders, old
 * snapshots included: `planToTemplateView()` resolves the sector, theme and variants first.
 * Throws only on a broken template, which the unit tests rule out.
 */
export function renderSitePage(input: SitePageInput): SitePage {
  const template = input.design ? customSiteTemplate(input.design) : siteTemplate(input.templateId);
  const route: SiteRoute = input.route ?? { page: 'home' };
  const catalogue = input.catalogue ?? { categories: [], products: [] };
  const missing =
    (isShopRoute(route) && !input.hasShop) ||
    (isShowcaseRoute(route) && !showcasePageSection(input.plan, route.page)) ||
    (route.page === 'faq' && !input.plan.faq?.length);
  const shopPage: ShopPageView | null =
    !missing && isShopRoute(route)
      ? shopPageView(catalogue, route, input.filters ?? DEFAULT_SHOP_FILTERS, input.now)
      : null;
  const showcase = !missing && isShowcaseRoute(route) ? route.page : null;
  const info = !missing && isInfoRoute(route) ? route.page : null;
  const view = planToTemplateView({
    ...input,
    shopHome:
      input.hasShop && route.page === 'home' ? shopHomeView(catalogue, input.now) : undefined,
    shopMenu: input.hasShop ? shopMenuView(catalogue) : undefined,
    page: showcase,
    infoPage: info,
    // Every shop has customer accounts (step 38, T080): its privacy policy covers them.
    hasAccounts: input.hasShop,
    pageSection: missing ? notFoundSection() : shopPage?.section,
    // Step 51: a custom design's hero and services are the platform's section models.
    sectionModels: input.design ? { siteId: input.siteId } : null,
  });
  const theme = view.theme;
  const origin = cleanOrigin(input.origin);
  const assets = input.assets ?? {};
  const contrastSurface = themeContrastSurface(template, theme);
  const palette = renderablePalette(input.plan.palette, undefined, contrastSurface);
  // Text on the primary colour: white over a light page (the primary was darkened to read on
  // it); over a dark custom design the primary was lightened instead, so its text takes the
  // page's dark background (step 37: white on a lightened primary would fail the contrast).
  const onPrimary = isLightColor(contrastSurface) ? '#ffffff' : contrastSurface;

  const hero = view.sections.find((s) => s.type === 'hero');
  const section = view.sections[0];
  const homeDescription =
    view.site.tagline?.trim() ||
    (typeof hero?.subtitle === 'string' ? hero.subtitle.trim() : '') ||
    view.site.name;
  let title = sitePageTitle(view.site.name, view.site.tagline);
  let description = homeDescription;
  if (missing) {
    title = `Page introuvable — ${view.site.name}`;
  } else if (shopPage) {
    title = `${shopPage.title} — ${view.site.name}`;
    description = shopPage.description;
  } else if (showcase && view.pageBand) {
    title = `${SECTION_NAV_LABELS[showcase]} — ${view.site.name}`;
    const intro = typeof section?.intro === 'string' ? section.intro.trim() : '';
    const firstParagraph = Array.isArray(section?.paragraphs)
      ? String(section.paragraphs[0] ?? '')
      : '';
    description = (intro || firstParagraph || view.pageBand.intro)
      .replace(/\s+/g, ' ')
      .slice(0, 160);
  } else if (info && view.pageBand) {
    title = `${view.pageBand.title} — ${view.site.name}`;
    description = view.pageBand.intro;
  }
  const imageSource = shopPage
    ? shopPage.image
    : !missing && typeof (hero ?? section)?.image === 'string'
      ? {
          url: String((hero ?? section).image),
          alt: String((hero ?? section).imageAlt ?? ''),
        }
      : null;
  const image = imageSource ? absoluteUrl(imageSource.url, origin) : '';
  const imageAlt = imageSource?.alt ?? '';
  const pageUrl = origin && !missing ? `${origin}${sitePath(route)}` : '';
  const indexable = !input.preview && !missing && (shopPage?.indexable ?? true);

  const inlineStyles: string[] = [];
  const inlineScripts: string[] = [];
  const meta = (property: string, content: string) =>
    content ? `<meta property="${property}" content="${escapeHtml(content)}">` : '';
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    input.preview ? '<meta name="robots" content="noindex, nofollow">' : '',
    !input.preview && !indexable ? '<meta name="robots" content="noindex">' : '',
    input.preview ? '<meta name="sf-mode" content="preview">' : '',
    pageUrl && indexable ? `<link rel="canonical" href="${escapeHtml(pageUrl)}">` : '',
    meta('og:type', 'website'),
    meta('og:locale', 'fr_FR'),
    meta('og:site_name', view.site.name),
    meta('og:title', title),
    meta('og:description', description),
    meta('og:url', pageUrl),
    meta('og:image', image),
    image ? meta('og:image:alt', imageAlt) : '',
    ...(assets.fontStylesheets ?? []).map(
      (href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`,
    ),
  ];
  if (assets.siteCssHref && template.designCss === undefined) {
    head.push(`<link rel="stylesheet" href="${escapeHtml(assets.siteCssHref)}">`);
  } else {
    // Step 51: under a custom design, the CSS of the section models its hero and services use.
    const models = input.design
      ? sectionModelsCss(usedSectionModels(input.plan, input.siteId))
      : '';
    const css = rawText(
      models ? `${siteCss(template, theme)}\n${models}` : siteCss(template, theme),
      'style',
    );
    inlineStyles.push(css);
    head.push(`<style>${css}</style>`);
  }
  // The palette, made readable by the contrast rule; validated hex colors only. After a design's
  // CSS, which may not set it (`cleanDesignCss()`), so the client's colors always apply.
  // Under a custom design, the section models' text and tint colours for a design that doesn't
  // declare --sf-ink, --sf-ink-muted or --sf-surface-alt (step 51): readable on its surface.
  const light = isLightColor(contrastSurface);
  const modelColors = input.design
    ? `;--sf-auto-ink:${light ? '#1a1a1a' : '#f5f5f5'};--sf-auto-ink-muted:${light ? '#555555' : '#c4c4c4'};--sf-auto-surface-alt:color-mix(in srgb,${contrastSurface} ${light ? '95%,#000000' : '90%,#ffffff'})`
    : '';
  const paletteCss = `:root{--sf-primary:${palette.primary};--sf-secondary:${palette.secondary};--sf-accent:${palette.accent};--sf-on-primary:${onPrimary}${modelColors}}`;
  inlineStyles.push(paletteCss);
  head.push(`<style>${paletteCss}</style>`);
  if (assets.runtimeSrc) {
    // An ES module (Vite's build output): deferred by nature.
    head.push(`<script type="module" src="${escapeHtml(assets.runtimeSrc)}"></script>`);
  } else if (assets.runtimeCode) {
    const code = rawText(assets.runtimeCode, 'script');
    inlineScripts.push(code);
    // Inline scripts run at once: the runtime waits for the document itself.
    head.push(`<script>${code}</script>`);
  }
  const headHtml = head.filter(Boolean).join('\n');

  const html = renderTemplate(template.page, view, {
    partials: {
      ...sitePartials(theme, input.siteId),
      head: () => headHtml,
    },
  });
  return {
    html,
    inlineStyles,
    inlineScripts,
    status: missing ? 404 : (shopPage?.status ?? 200),
  };
}

/** The section models' CSS files (`hero-<model>`, `services-<model>`) a site's plan uses (step 51). */
function usedSectionModels(plan: SitePlanV2, siteId?: string): string[] {
  const files = new Set<string>();
  for (const page of plan.pages) {
    for (const section of page.sections) {
      if (section.type === 'hero' || section.type === 'services') {
        files.add(`${section.type}-${sectionModel(section, siteId)}`);
      }
    }
  }
  return [...files];
}

/**
 * The Content-Security-Policy of a generated site's page (decision `standard-templates-html`),
 * given the base64 SHA-256 of each inline `<style>` and `<script>` (`SitePage.inlineStyles`,
 * `inlineScripts`; the caller hashes them): scripts from our own origin only (the platform
 * runtime), styles from our origin plus the page's own inline palette, pictures from our files
 * and https addresses, fonts and requests to our origin, no framing, no `<base>`.
 */
export function sitePageCsp(hashes: { styleHashes: string[]; scriptHashes: string[] }): string {
  const list = (items: string[]) => items.map((hash) => ` 'sha256-${hash}'`).join('');
  return [
    "default-src 'none'",
    `script-src 'self'${list(hashes.scriptHashes)}`,
    `style-src 'self'${list(hashes.styleHashes)}`,
    "img-src 'self' https:",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

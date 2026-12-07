// The complete HTML page of a generated site (step 38, T072, decision `standard-templates-html`):
// one function for the published page (sent by the server from the snapshot) and the Step 6
// preview (an `<iframe srcdoc>` on the current plan), so both render the same. The template is
// filled with the view of `planToTemplateView()`; the platform adds the `<head>` (title,
// description, Open Graph, fonts, CSS, palette, runtime) and its parts (contact form, cart…).
import { renderablePalette } from './palette.js';
import type { SiteTheme } from './sector.js';
import { sitePartials } from './site-parts.js';
import { siteCss, siteTemplate, themeContrastSurface } from './site-template.js';
import { planToTemplateView, type SiteViewInput } from './site-view.js';
import { escapeHtml, renderTemplate, safeUrl } from './template.js';

export interface SitePageAssets {
  /** Stylesheets linked first: the theme's self-hosted fonts (decision `site-fonts`). */
  fontStylesheets?: readonly string[];
  /**
   * The template's CSS (base + theme): a URL to link (the published page), else inlined in a
   * `<style>` (the preview, and pages rendered without a server).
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

export interface SitePageInput extends SiteViewInput {
  /** The site's id, for the contact form's route (and the shop's, part E). */
  siteId?: string;
  /** The template id; the default one until step 42 adds a choice. */
  templateId?: string;
  /** The site's public address (`https://les-bles-dor.siteforge.fr`), for Open Graph and canonical. */
  origin?: string | null;
  assets?: SitePageAssets;
  /** The Step 6 preview: `noindex`, and the runtime sends nothing and doesn't navigate away. */
  preview?: boolean;
  /** Pack 2: the shop's selection on the home page (part E), platform HTML. */
  shopSelectionHtml?: () => string;
}

export interface SitePage {
  html: string;
  /** The text of every inline `<style>` of the page, for the server's Content-Security-Policy. */
  inlineStyles: string[];
  /** The text of every inline `<script>` (only with `runtimeCode`). */
  inlineScripts: string[];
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
 * Renders a site's page (the first of the plan, its home) as a complete HTML document. Any plan
 * v2 renders, old snapshots included: `planToTemplateView()` resolves the sector, theme and
 * variants first. Throws only on a broken template, which the unit tests rule out.
 */
export function renderSitePage(input: SitePageInput): SitePage {
  const template = siteTemplate(input.templateId);
  const view = planToTemplateView(input);
  const theme = view.theme;
  const origin = cleanOrigin(input.origin);
  const assets = input.assets ?? {};
  const palette = renderablePalette(
    input.plan.palette,
    undefined,
    themeContrastSurface(template, theme),
  );

  const hero = view.sections.find((s) => s.type === 'hero');
  const title = sitePageTitle(view.site.name, view.site.tagline);
  const description =
    view.site.tagline?.trim() ||
    (typeof hero?.subtitle === 'string' ? hero.subtitle.trim() : '') ||
    view.site.name;
  const image = typeof hero?.image === 'string' ? absoluteUrl(hero.image, origin) : '';
  const imageAlt = typeof hero?.imageAlt === 'string' ? hero.imageAlt : '';

  const inlineStyles: string[] = [];
  const inlineScripts: string[] = [];
  const meta = (property: string, content: string) =>
    content ? `<meta property="${property}" content="${escapeHtml(content)}">` : '';
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    input.preview ? '<meta name="robots" content="noindex, nofollow">' : '',
    input.preview ? '<meta name="sf-mode" content="preview">' : '',
    origin && !input.preview ? `<link rel="canonical" href="${escapeHtml(`${origin}/`)}">` : '',
    meta('og:type', 'website'),
    meta('og:locale', 'fr_FR'),
    meta('og:site_name', view.site.name),
    meta('og:title', title),
    meta('og:description', description),
    origin ? meta('og:url', `${origin}/`) : '',
    meta('og:image', image),
    image ? meta('og:image:alt', imageAlt) : '',
    ...(assets.fontStylesheets ?? []).map(
      (href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`,
    ),
  ];
  if (assets.siteCssHref) {
    head.push(`<link rel="stylesheet" href="${escapeHtml(assets.siteCssHref)}">`);
  } else {
    const css = rawText(siteCss(template, theme), 'style');
    inlineStyles.push(css);
    head.push(`<style>${css}</style>`);
  }
  // The palette, made readable by the contrast rule; validated hex colors only.
  const paletteCss = `:root{--sf-primary:${palette.primary};--sf-secondary:${palette.secondary};--sf-accent:${palette.accent};--sf-on-primary:#ffffff}`;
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
      'shop-selection': () => input.shopSelectionHtml?.() ?? '',
    },
  });
  return { html, inlineStyles, inlineScripts };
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

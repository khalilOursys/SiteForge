// The Step 6 preview of a generated site (step 38, T072): the same page as the published one,
// written by the shared `renderSitePage()` from the plan being edited, shown in an `<iframe srcdoc>`.
import {
  designFontThemes,
  SITE_RUNTIME_ENTRY,
  siteFontsEntry,
  type SitePageAssets,
  type SiteTheme,
} from '@siteforge/shared';

/** Written into `index.html` by `vite.site-assets.ts` (source paths in dev, hashed files in a build). */
const SITE_ASSETS_META = 'sf-site-assets';

interface SiteAssets {
  runtime: string;
  fonts: Partial<Record<SiteTheme, string>>;
}

let assets: SiteAssets | null = null;

/** Only our own files (`/…`, never `//host`), whatever the meta tag says. */
const ownPath = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');

function readAssets(): SiteAssets {
  if (assets) return assets;
  let parsed: Partial<SiteAssets> = {};
  try {
    const content = document
      .querySelector(`meta[name="${SITE_ASSETS_META}"]`)
      ?.getAttribute('content');
    if (content) parsed = JSON.parse(content) as Partial<SiteAssets>;
  } catch {
    parsed = {};
  }
  const fonts: SiteAssets['fonts'] = {};
  for (const [theme, href] of Object.entries(parsed.fonts ?? {})) {
    if (ownPath(href)) fonts[theme as SiteTheme] = href;
  }
  assets = {
    // Without the tag (it is always there), the dev source path is the best guess.
    runtime: ownPath(parsed.runtime) ? parsed.runtime : `/${SITE_RUNTIME_ENTRY}`,
    fonts,
  };
  return assets;
}

/**
 * The runtime and the fonts, linked by the preview page like the published one: the theme's, and
 * those of the other themes a custom design's CSS names (step 37, as the server does).
 */
export function sitePreviewAssets(theme: SiteTheme, designCss?: string | null): SitePageAssets {
  const { runtime, fonts } = readAssets();
  const fontStylesheets: string[] = [];
  for (const fontTheme of designFontThemes(theme, designCss)) {
    const font =
      fonts[fontTheme] ?? (import.meta.env.DEV ? `/${siteFontsEntry(fontTheme)}` : undefined);
    if (font) fontStylesheets.push(font);
  }
  return { runtimeSrc: runtime, fontStylesheets };
}

const linkedFonts = new Set<string>();

/**
 * Links a theme's font stylesheet into the builder page once (the « Design » tab's tiles show each
 * theme's heading font). The family names (`Fraunces Variable`…) don't clash with the builder's.
 */
export function linkSiteFonts(theme: SiteTheme): void {
  for (const href of sitePreviewAssets(theme).fontStylesheets ?? []) {
    if (linkedFonts.has(href)) continue;
    linkedFonts.add(href);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
}

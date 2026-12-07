// The Step 6 preview of a generated site (step 38, T072): the same page as the published one,
// written by the shared `renderSitePage()` from the plan being edited, shown in an `<iframe srcdoc>`.
import {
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

/** The runtime and the theme's fonts, linked by the preview page like the published one. */
export function sitePreviewAssets(theme: SiteTheme): SitePageAssets {
  const { runtime, fonts } = readAssets();
  const font = fonts[theme] ?? (import.meta.env.DEV ? `/${siteFontsEntry(theme)}` : undefined);
  return { runtimeSrc: runtime, fontStylesheets: font ? [font] : [] };
}

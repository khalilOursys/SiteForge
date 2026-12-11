import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  SITE_RUNTIME_ENTRY,
  SITE_THEMES,
  siteCss,
  siteFontsEntry,
  sitePageCsp,
  siteTemplate,
  siteTemplateIds,
  type SitePage,
  type SiteTheme,
} from '@siteforge/shared';

/** Default `PUBLIC_SITE_DIR`: the frontend's Vite build, from the backend workspace. */
export const DEFAULT_PUBLIC_SITE_DIR = '../frontend/dist';

/** Vite's manifest in the frontend build (`build.manifest`, step 38). */
export const VITE_MANIFEST = '.vite/manifest.json';

/** The built files a generated site's page links, as URLs on the site's host. */
export interface SitePageBuild {
  /** The platform script (`frontend/src/site-runtime/`). */
  runtimeSrc: string;
  /** Each theme's font stylesheet. */
  fonts: Partial<Record<SiteTheme, string>>;
}

interface ManifestEntry {
  file?: unknown;
}

let cached: { dir: string; mtimeMs: number; build: SitePageBuild | null } | null = null;

/**
 * The runtime and font files of the frontend build in `bundleDir`, from Vite's manifest (re-read
 * when it changes, so a new build needs no restart). Null when there is no build or it has no
 * runtime: the page can't work without it (the contact form would submit to the page itself).
 */
export async function readSitePageBuild(bundleDir: string): Promise<SitePageBuild | null> {
  const path = join(bundleDir, VITE_MANIFEST);
  let mtimeMs: number;
  try {
    mtimeMs = (await stat(path)).mtimeMs;
  } catch {
    return null;
  }
  if (cached && cached.dir === bundleDir && cached.mtimeMs === mtimeMs) return cached.build;
  let build: SitePageBuild | null = null;
  try {
    const manifest = JSON.parse(await readFile(path, 'utf8')) as Record<string, ManifestEntry>;
    const url = (key: string) => {
      const file = manifest[key]?.file;
      return typeof file === 'string' && file.startsWith('assets/') ? `/${file}` : null;
    };
    const runtimeSrc = url(SITE_RUNTIME_ENTRY);
    if (runtimeSrc) {
      const fonts: Partial<Record<SiteTheme, string>> = {};
      for (const theme of SITE_THEMES) {
        const href = url(siteFontsEntry(theme));
        if (href) fonts[theme] = href;
      }
      build = { runtimeSrc, fonts };
    }
  } catch {
    build = null;
  }
  cached = { dir: bundleDir, mtimeMs, build };
  return build;
}

/** Where a site's CSS (template base + theme) is served on its host. */
export const SITE_CSS_PREFIX = '/_sf/';

const cssCache = new Map<string, { css: string; version: string }>();

/** A template's CSS for a theme, with a short content hash for its URL. */
export function siteStylesheet(templateId: string, theme: SiteTheme) {
  const template = siteTemplate(templateId);
  const key = `${template.id}/${theme}`;
  let entry = cssCache.get(key);
  if (!entry) {
    const css = siteCss(template, theme);
    entry = { css, version: createHash('sha256').update(css).digest('hex').slice(0, 12) };
    cssCache.set(key, entry);
  }
  return {
    ...entry,
    href: `${SITE_CSS_PREFIX}${template.id}/${theme}.css?v=${entry.version}`,
  };
}

/** `/_sf/<template>/<theme>.css` → its parts, else null. */
export function parseStylesheetPath(path: string): { templateId: string; theme: SiteTheme } | null {
  const match = /^\/_sf\/([a-z][a-z0-9-]*)\/([a-z]+)\.css$/.exec(path);
  if (!match || !siteTemplateIds().includes(match[1])) return null;
  if (!(SITE_THEMES as readonly string[]).includes(match[2])) return null;
  return { templateId: match[1], theme: match[2] as SiteTheme };
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('base64');

/** The page's Content-Security-Policy (`sitePageCsp()`), with the hashes of its inline texts. */
export function sitePageCspFor(page: Pick<SitePage, 'inlineStyles' | 'inlineScripts'>): string {
  return sitePageCsp({
    styleHashes: page.inlineStyles.map(sha256),
    scriptHashes: page.inlineScripts.map(sha256),
  });
}

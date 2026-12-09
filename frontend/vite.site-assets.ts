import fs from 'fs';
import path from 'path';
import type { Plugin } from 'vite';
import { SITE_RUNTIME_ENTRY, SITE_THEMES, siteFontsEntry } from '@siteforge/shared';

/** The meta tag of the builder's `index.html` that names the generated sites' files (step 38). */
export const SITE_ASSETS_META = 'sf-site-assets';

/** What the Step 6 preview links: the platform runtime and each theme's font stylesheet. */
interface SiteAssets {
  runtime: string;
  fonts: Record<string, string>;
}

const escapeAttribute = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const metaTag = (assets: SiteAssets) =>
  `<meta name="${SITE_ASSETS_META}" content="${escapeAttribute(JSON.stringify(assets))}">`;

/** In dev Vite serves the sources, so the files are their own paths. */
function devAssets(): SiteAssets {
  return {
    runtime: `/${SITE_RUNTIME_ENTRY}`,
    fonts: Object.fromEntries(SITE_THEMES.map((theme) => [theme, `/${siteFontsEntry(theme)}`])),
  };
}

/** In a build, the hashed files from Vite's manifest (as the server reads them for the page). */
function builtAssets(distDir: string): SiteAssets | null {
  const manifestPath = path.join(distDir, '.vite/manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<
    string,
    { file?: string }
  >;
  const url = (key: string) => {
    const file = manifest[key]?.file;
    return typeof file === 'string' && file.startsWith('assets/') ? `/${file}` : null;
  };
  const runtime = url(SITE_RUNTIME_ENTRY);
  if (!runtime) return null;
  const fonts: Record<string, string> = {};
  for (const theme of SITE_THEMES) {
    const href = url(siteFontsEntry(theme));
    if (href) fonts[theme] = href;
  }
  return { runtime, fonts };
}

/**
 * The Step 6 preview renders the site's page in an `<iframe srcdoc>` (step 38) and links the same
 * runtime and fonts as the published page. Their URLs go into the builder's `index.html` as a
 * meta tag: the sources in dev, the hashed files of the manifest after a build (written once the
 * bundle and its manifest are on disk). `src/lib/sitePreview.ts` reads it.
 */
export function siteAssetsMeta(): Plugin[] {
  let distDir = '';
  return [
    {
      name: 'site-assets-meta-dev',
      apply: 'serve',
      transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
          if (!ctx.path.endsWith('/index.html') || ctx.path.includes('/vanilla/')) return html;
          return html.replace('</head>', `  ${metaTag(devAssets())}\n  </head>`);
        },
      },
    },
    {
      name: 'site-assets-meta-build',
      apply: 'build',
      configResolved(config) {
        distDir = path.resolve(config.root, config.build.outDir);
      },
      closeBundle(error?: Error) {
        if (error) return;
        const indexPath = path.join(distDir, 'index.html');
        if (!fs.existsSync(indexPath)) return;
        const assets = builtAssets(distDir);
        if (!assets) throw new Error('site-assets-meta: no site runtime in the Vite manifest');
        const html = fs.readFileSync(indexPath, 'utf8');
        if (html.includes(`name="${SITE_ASSETS_META}"`)) return;
        fs.writeFileSync(indexPath, html.replace('</head>', `  ${metaTag(assets)}\n  </head>`));
      },
    },
  ];
}

import { createHash } from 'crypto';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import * as sharedAtStart from '@siteforge/shared';
import {
  PUBLIC_SITE_PAGE_STATUS,
  publicSiteStatusPage,
  type PublicSite,
  type PublicSitePageKind,
  type SiteTheme,
} from '@siteforge/shared';
import type { Plugin, ViteDevServer } from 'vite';

/** The paths that show a published site; every other page of its host is a 404. */
const SITE_PAGE_PATHS = new Set(['/', '/index.html', '/public-site.html']);

/** The request's Host when it is `<something>.localhost[:port]`, else null. */
function siteHost(req: IncomingMessage): string | null {
  const host = req.headers.host ?? '';
  return host.toLowerCase().replace(/:\d+$/, '').endsWith('.localhost') ? host : null;
}

function sendStatusPage(res: ServerResponse, kind: PublicSitePageKind): void {
  res.statusCode = PUBLIC_SITE_PAGE_STATUS[kind];
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(publicSiteStatusPage(kind));
}

/**
 * Asks the backend for the published site of `host`, through the host-based route
 * (`GET /api/public/site`): the site when published, else 404 not found, anything else (backend
 * down, 429, 500) unavailable.
 */
async function fetchSite(
  apiTarget: string,
  host: string,
  req: IncomingMessage,
): Promise<PublicSite | PublicSitePageKind> {
  try {
    const res = await fetch(`${apiTarget}/api/public/site`, {
      headers: {
        'X-Forwarded-Host': host,
        'X-Forwarded-For': req.socket.remoteAddress ?? '127.0.0.1',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return (await res.json()) as PublicSite;
    await res.body?.cancel();
    return res.status === 404 ? 'not-found' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * `@siteforge/shared` through Vite's module graph, so a template or renderer change (rebuilt by
 * `npm run dev -w shared`) shows on the next reload without restarting Vite; the copy loaded with
 * this config if that fails.
 */
async function loadShared(server: ViteDevServer): Promise<typeof sharedAtStart> {
  try {
    return (await server.ssrLoadModule('@siteforge/shared')) as typeof sharedAtStart;
  } catch {
    return sharedAtStart;
  }
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('base64');

/** The page `renderSitePage()` writes for a published showcase site, as in production. */
async function renderPage(server: ViteDevServer, site: PublicSite, host: string) {
  const shared = await loadShared(server);
  const theme = (site.plan.theme ?? 'general') as SiteTheme;
  const page = shared.renderSitePage({
    plan: site.plan,
    logoUrl: site.logo?.url,
    logoAlt: site.logo?.alt,
    domain: site.domain,
    siteId: site.id,
    origin: `http://${host}`,
    assets: {
      // Vite serves the sources: the theme's font CSS and the runtime module. The template's CSS
      // is inlined (the server links it from /_sf/ in production).
      fontStylesheets: [`/${shared.siteFontsEntry(theme)}`],
      runtimeSrc: `/${shared.SITE_RUNTIME_ENTRY}`,
    },
  });
  const csp = shared.sitePageCsp({
    styleHashes: page.inlineStyles.map(sha256),
    scriptHashes: page.inlineScripts.map(sha256),
  });
  return { html: page.html, csp };
}

/**
 * Dev only (step 13, decision `public-render`): Vite on :3000 also answers for published sites at
 * `http://<sub>.localhost:3000`, as the backend does in production (`backend/src/publishing/
 * public-site-pages.ts`). For a `*.localhost` host, `/` asks the backend for the site; a published
 * showcase site gets the complete page of `renderSitePage()` (step 38, with the same
 * Content-Security-Policy), a Pack 2 shop still gets `public-site.html` (with HMR) until step 38
 * part E, anything else the shared French 404 page with HTTP 404. Other HTML pages of that host get
 * the 404 page too (Vite would fall back to the builder's index.html); modules, `/api` and Vite's
 * own paths go on as usual.
 */
export function publicSitePagesDev(apiTarget: string): Plugin {
  return {
    name: 'public-site-pages-dev',
    apply: 'serve',
    configureServer(server) {
      const pageFile = path.resolve(server.config.root, 'public-site.html');
      server.middlewares.use((req, res, next) => {
        const host = siteHost(req);
        if (!host || (req.method !== 'GET' && req.method !== 'HEAD')) {
          next();
          return;
        }
        const pathname = (req.url ?? '/').split('?')[0];
        if (!SITE_PAGE_PATHS.has(pathname)) {
          const isOtherPage =
            req.headers.accept?.includes('text/html') &&
            !pathname.startsWith('/api/') &&
            !pathname.startsWith('/@');
          if (isOtherPage) sendStatusPage(res, 'not-found');
          else next();
          return;
        }
        void (async () => {
          const site = await fetchSite(apiTarget, host, req);
          if (typeof site === 'string') {
            sendStatusPage(res, site);
            return;
          }
          try {
            if (site.pack !== 'ecommerce') {
              const { html, csp } = await renderPage(server, site, host);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('Content-Security-Policy', csp);
              res.end(html);
              return;
            }
            const html = await server.transformIndexHtml(
              req.url ?? '/',
              await fs.promises.readFile(pageFile, 'utf8'),
            );
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(html);
          } catch (error) {
            next(error);
          }
        })();
      });
    },
  };
}

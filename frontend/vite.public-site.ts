import { createHash } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import * as sharedAtStart from '@siteforge/shared';
import {
  isShopRoute,
  parseSitePath,
  PUBLIC_SITE_PAGE_STATUS,
  PUBLIC_SITE_STATUS_STYLES,
  publicSiteStatusPage,
  SITE_SUSPENDED_CODE,
  sitePageCsp,
  SUSPENDED_RETRY_AFTER_SECONDS,
  type PublicSite,
  type PublicSitePageKind,
  type SiteRoute,
  type SiteSuspendedBody,
  type SiteTheme,
} from '@siteforge/shared';
import type { Plugin, ViteDevServer } from 'vite';

/** The request's Host when it is `<something>.localhost[:port]`, else null. */
function siteHost(req: IncomingMessage): string | null {
  const host = req.headers.host ?? '';
  return host.toLowerCase().replace(/:\d+$/, '').endsWith('.localhost') ? host : null;
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('base64');

/** A page shown instead of a site; `ownerUrl` for a site blocked unpaid (step 45, T093). */
interface StatusPage {
  kind: PublicSitePageKind;
  ownerUrl?: string;
}

function sendStatusPage(res: ServerResponse, { kind, ownerUrl }: StatusPage): void {
  res.statusCode = PUBLIC_SITE_PAGE_STATUS[kind];
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    sitePageCsp({ styleHashes: PUBLIC_SITE_STATUS_STYLES.map(sha256), scriptHashes: [] }),
  );
  if (kind === 'suspended') res.setHeader('Retry-After', String(SUSPENDED_RETRY_AFTER_SECONDS));
  res.end(publicSiteStatusPage(kind, ownerUrl));
}

/**
 * Asks the backend for the published site of `host`, through the host-based route
 * (`GET /api/public/site`): the site when published, else 404 not found, 503 with its code a site
 * blocked unpaid, anything else (backend down, 429, 500) unavailable.
 */
async function fetchSite(
  apiTarget: string,
  host: string,
  req: IncomingMessage,
): Promise<{ site: PublicSite } | StatusPage> {
  try {
    const res = await fetch(`${apiTarget}/api/public/site`, {
      headers: {
        'X-Forwarded-Host': host,
        'X-Forwarded-For': req.socket.remoteAddress ?? '127.0.0.1',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return { site: (await res.json()) as PublicSite };
    if (res.status === 503) {
      const body = (await res.json()) as Partial<SiteSuspendedBody>;
      if (body.code === SITE_SUSPENDED_CODE) return { kind: 'suspended', ownerUrl: body.ownerUrl };
      return { kind: 'unavailable' };
    }
    await res.body?.cancel();
    return { kind: res.status === 404 ? 'not-found' : 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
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

/** The page `renderSitePage()` writes for a published site, as in production. */
async function renderPage(
  server: ViteDevServer,
  site: PublicSite,
  host: string,
  route: SiteRoute,
  search: string,
) {
  const shared = await loadShared(server);
  const theme = (site.plan.theme ?? 'general') as SiteTheme;
  const page = shared.renderSitePage({
    plan: site.plan,
    logoUrl: site.logo?.url,
    logoAlt: site.logo?.alt,
    domain: site.domain,
    socials: site.socials,
    siteId: site.id,
    origin: `http://${host}`,
    // The custom design it was published with (step 37); null: the standard template.
    design: site.design ?? null,
    hasShop: site.pack === 'ecommerce',
    route,
    filters:
      route.page === 'category' || route.page === 'catalogue'
        ? shared.parseShopFilters(search)
        : undefined,
    catalogue: site.catalogue,
    assets: {
      // Vite serves the sources: the theme's font CSS and the runtime module. The template's CSS
      // is inlined (the server links it from /_sf/ in production).
      fontStylesheets: shared
        .designFontThemes(theme, site.design?.css)
        .map((name) => `/${shared.siteFontsEntry(name)}`),
      runtimeSrc: `/${shared.SITE_RUNTIME_ENTRY}`,
    },
  });
  const csp = shared.sitePageCsp({
    styleHashes: page.inlineStyles.map(sha256),
    scriptHashes: page.inlineScripts.map(sha256),
  });
  return { html: page.html, csp, status: page.status };
}

/**
 * Dev only (step 13, decision `public-render`): Vite on :3000 also answers for published sites at
 * `http://<sub>.localhost:3000`, as the backend does in production (`backend/src/publishing/
 * public-site-pages.ts`). For a `*.localhost` host, a page of the site (`/`, `/a-propos`,
 * `/services`, `/contact`, and a shop's
 * `/boutique`, `/categorie/…`, `/produit/…`, `/panier`, `/commande`: `parseSitePath()`) asks the backend for the
 * site (`GET /api/public/site`, with the live catalogue) and gets the complete page of
 * `renderSitePage()` (step 38, with the same Content-Security-Policy and status), anything else the
 * shared French 404 page with HTTP 404. Other HTML pages of that host get the 404 page too (Vite
 * would fall back to the builder's index.html); modules, `/api` and Vite's own paths go on.
 */
export function publicSitePagesDev(apiTarget: string): Plugin {
  return {
    name: 'public-site-pages-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const host = siteHost(req);
        if (!host || (req.method !== 'GET' && req.method !== 'HEAD')) {
          next();
          return;
        }
        const [pathname, ...query] = (req.url ?? '/').split('?');
        const route = parseSitePath(pathname);
        if (!route) {
          const isOtherPage =
            req.headers.accept?.includes('text/html') &&
            !pathname.startsWith('/api/') &&
            !pathname.startsWith('/@');
          if (isOtherPage) sendStatusPage(res, { kind: 'not-found' });
          else next();
          return;
        }
        void (async () => {
          const found = await fetchSite(apiTarget, host, req);
          if (!('site' in found)) {
            sendStatusPage(res, found);
            return;
          }
          const { site } = found;
          if (isShopRoute(route) && site.pack !== 'ecommerce') {
            sendStatusPage(res, { kind: 'not-found' });
            return;
          }
          try {
            const { html, csp, status } = await renderPage(
              server,
              site,
              host,
              route,
              query.join('?'),
            );
            res.statusCode = status;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Security-Policy', csp);
            res.end(html);
          } catch (error) {
            next(error);
          }
        })();
      });
    },
  };
}

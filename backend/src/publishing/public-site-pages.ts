import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { HttpException, Logger } from '@nestjs/common';
import {
  designFontThemes,
  DEFAULT_TEMPLATE,
  isShopRoute,
  parseShopFilters,
  parseSitePath,
  PUBLIC_SITE_PAGE_STATUS,
  PUBLIC_SITE_STATUS_STYLES,
  publicSiteStatusPage,
  renderSitePage,
  sitePageCsp,
  SUSPENDED_RETRY_AFTER_SECONDS,
  type PublicSitePageKind,
  type SiteTheme,
} from '@siteforge/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { SitesUrlService } from '../sites/sites-url.service';
import {
  publishedContent,
  SiteSuspendedException,
  type PublicSiteResolver,
} from './public-site.resolver';
import {
  parseStylesheetPath,
  readSitePageBuild,
  SITE_CSS_PREFIX,
  sitePageCspFor,
  siteStylesheet,
} from './site-page-assets';

export { DEFAULT_PUBLIC_SITE_DIR } from './site-page-assets';
/** Vite's hashed assets, the only other files served on a site's host. */
const ASSETS_PREFIX = '/assets/';

/**
 * Single-site mode (step 31, the exported Pack 2 shop, decision `pack2-export-admin`): the owner's
 * « Gérer » space, the frontend build's `index.html` at `/sites/<id>/gerer…` (the React app picks
 * the space from the path, `MANAGE_PATH_PATTERN` in the frontend), and the short address `/gerer`.
 */
const MANAGE_PATH = /^\/sites\/([0-9a-f-]{36})\/gerer(?:\/|$)/i;
const MANAGE_SHORT_PATH = /^\/gerer\/?$/;

const logger = new Logger('PublicSitePages');

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/** The status pages run no script and load nothing: only their own inline style. */
const STATUS_PAGE_CSP = sitePageCsp({
  styleHashes: PUBLIC_SITE_STATUS_STYLES.map((css) =>
    createHash('sha256').update(css).digest('base64'),
  ),
  scriptHashes: [],
});

function sendStatusPage(res: Response, kind: PublicSitePageKind, ownerUrl?: string): void {
  pageHeaders(res);
  if (kind === 'suspended') res.set('Retry-After', String(SUSPENDED_RETRY_AFTER_SECONDS));
  res
    .status(PUBLIC_SITE_PAGE_STATUS[kind])
    .set('Content-Security-Policy', STATUS_PAGE_CSP)
    .type('html')
    .send(publicSiteStatusPage(kind, ownerUrl));
}

/** Headers of every page on a site's host. */
function pageHeaders(res: Response): void {
  res
    .set('Cache-Control', 'no-store')
    .set('X-Content-Type-Options', 'nosniff')
    .set('Referrer-Policy', 'strict-origin-when-cross-origin');
}

/**
 * Pages of the published sites (step 13, decision `public-render`; since step 38 rendered here,
 * decision `standard-templates-html`), as an Express middleware in front of the API: for a request
 * whose host is `<sub>.<base>` and whose path is outside `/api`,
 * - `/` (or `/index.html`) and, for a Pack 2 shop, `/boutique`, `/categorie/<slug>`,
 *   `/produit/<id>`, `/panier` and `/commande`, and on both packs `/a-propos`, `/services`, `/contact`
 *   (`parseSitePath()`, decision `shop-rendering`): resolve the host
 *   first; a published site gets the page's **complete HTML**, `renderSitePage()` (shared) on its
 *   snapshot and, for a shop, its live catalogue (prices and stock of now; a category's filters from
 *   the query string), with a strict Content-Security-Policy, the template's CSS linked from
 *   `/_sf/…` and the platform runtime and the theme's fonts from the frontend build (found in
 *   Vite's manifest; 503 « momentanément indisponible » without a build). A category or product
 *   that doesn't show (any more) gets the shop's page with HTTP 404. A site blocked for its unpaid
 *   subscription (step 45, T093) gets « Ce site est momentanément indisponible » on all of them,
 *   HTTP 503 with `Retry-After` and the owner's link to the payment. Anything else gets the French
 *   « Site introuvable » page with HTTP 404 (drafts, unpublished sites, unknown subdomains: T022,
 *   T023; a showcase site's shop paths);
 * - `/_sf/<template>/<theme>.css`: a template's CSS (the same for every site, so no lookup);
 * - `/assets/…`: the build's files (the same for every site, so no lookup);
 * - any other path: the 404 page.
 * Other hosts (the builder, health checks) go on to the API untouched. In dev, Vite serves these
 * pages instead (`frontend/vite.public-site.ts`), and the backend's copy answers on :3001 only once
 * the frontend is built.
 */
export function publicSitePages(
  resolver: PublicSiteResolver,
  urls: SitesUrlService,
  bundleDir: string,
): RequestHandler {
  const root = resolve(bundleDir);
  return (req: Request, res: Response, next: NextFunction) => {
    if (isApiPath(req.path) || !urls.subdomainOf(req.hostname)) {
      next();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendStatusPage(res, 'not-found');
      return;
    }
    if (req.path.startsWith(SITE_CSS_PREFIX)) {
      const sheet = parseStylesheetPath(req.path);
      if (!sheet) {
        sendStatusPage(res, 'not-found');
        return;
      }
      const { css, version } = siteStylesheet(sheet.templateId, sheet.theme);
      // Immutable only under its current version: an old `?v=` gets today's file, uncached.
      const current = req.query.v === version;
      res
        .status(200)
        .set('Cache-Control', current ? 'public, max-age=31536000, immutable' : 'no-cache')
        .set('X-Content-Type-Options', 'nosniff')
        .type('css')
        .send(css);
      return;
    }
    if (req.path.startsWith(ASSETS_PREFIX)) {
      // `root` keeps the path inside the bundle; dotfiles are refused.
      res.sendFile(
        req.path.slice(1),
        { root, dotfiles: 'deny', maxAge: '1y', immutable: true },
        (error?: Error) => {
          if (error && !res.headersSent) sendStatusPage(res, 'not-found');
        },
      );
      return;
    }
    if (
      urls.singleSiteSubdomain &&
      (MANAGE_PATH.test(req.path) || MANAGE_SHORT_PATH.test(req.path))
    ) {
      void sendManageSpace(req, res, resolver, root);
      return;
    }
    const route = parseSitePath(req.path);
    if (!route) {
      sendStatusPage(res, 'not-found');
      return;
    }
    void (async () => {
      try {
        const resolved = await resolver.find(req.hostname);
        if (!resolved) {
          sendStatusPage(res, 'not-found');
          return;
        }
        const hasShop = resolved.site.pack === 'ecommerce';
        if (isShopRoute(route) && !hasShop) {
          sendStatusPage(res, 'not-found');
          return;
        }
        const build = await readSitePageBuild(root);
        if (!build) {
          logger.error('Site runtime not found in the frontend build: build the frontend');
          sendStatusPage(res, 'unavailable');
          return;
        }
        const content = publishedContent(resolved);
        const theme = (content.plan.theme ?? 'general') as SiteTheme;
        const design = await resolver.designOf(resolved);
        // The theme's fonts, and those of the other themes the design's CSS names (step 37).
        const fonts = designFontThemes(theme, design?.css)
          .map((name) => build.fonts[name])
          .filter((href): href is string => !!href);
        const page = renderSitePage({
          plan: content.plan,
          logoUrl: content.logo?.url,
          logoAlt: content.logo?.alt,
          domain: content.domain,
          socials: content.socials,
          siteId: content.id,
          origin: urls.publicUrl(content.subdomain),
          templateId: DEFAULT_TEMPLATE,
          design,
          hasShop,
          route,
          filters:
            route.page === 'category' || route.page === 'catalogue'
              ? parseShopFilters(queryString(req))
              : undefined,
          catalogue: hasShop ? await resolver.catalogueOf(resolved.site) : null,
          assets: {
            fontStylesheets: fonts,
            siteCssHref: siteStylesheet(DEFAULT_TEMPLATE, theme).href,
            runtimeSrc: build.runtimeSrc,
          },
        });
        // Never cached: unpublishing takes the site offline at once.
        pageHeaders(res);
        res
          .status(page.status)
          .set('Content-Security-Policy', sitePageCspFor(page))
          .type('html')
          .send(page.html);
      } catch (error) {
        if (error instanceof SiteSuspendedException) {
          sendStatusPage(res, 'suspended', error.ownerUrl);
          return;
        }
        // An unreadable snapshot (logged by the resolver), the database, or a template error.
        if (!(error instanceof HttpException)) {
          logger.error(`Public site page failed: ${error instanceof Error ? error.name : 'error'}`);
        }
        sendStatusPage(res, 'unavailable');
      }
    })();
  };
}

/**
 * The « Gérer » space of the exported shop (single-site mode): `/gerer` redirects to
 * `/sites/<id>/gerer`, which gets the frontend build's `index.html` (only for the shop's own id;
 * the API checks the owner's session). 404 page without a published site or another id; 503
 * without a frontend build.
 */
async function sendManageSpace(
  req: Request,
  res: Response,
  resolver: PublicSiteResolver,
  root: string,
): Promise<void> {
  try {
    const resolved = await resolver.find(req.hostname);
    const siteId = resolved?.site.id;
    const asked = MANAGE_PATH.exec(req.path)?.[1]?.toLowerCase();
    if (!siteId || resolved.site.pack !== 'ecommerce' || (asked && asked !== siteId)) {
      sendStatusPage(res, 'not-found');
      return;
    }
    if (!asked) {
      res.set('Cache-Control', 'no-store').redirect(302, `/sites/${siteId}/gerer`);
      return;
    }
    pageHeaders(res);
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.sendFile('index.html', { root, dotfiles: 'deny' }, (error?: Error) => {
      if (error && !res.headersSent) {
        logger.error('index.html not found in the frontend build: build the frontend');
        sendStatusPage(res, 'unavailable');
      }
    });
  } catch (error) {
    if (error instanceof SiteSuspendedException) {
      sendStatusPage(res, 'suspended', error.ownerUrl);
      return;
    }
    if (!(error instanceof HttpException)) {
      logger.error(`Manage space failed: ${error instanceof Error ? error.name : 'error'}`);
    }
    sendStatusPage(res, 'unavailable');
  }
}

/** The raw query string of a request (`q=lin&tri=prix-croissant`), without the `?`. */
function queryString(req: Request): string {
  const at = req.originalUrl.indexOf('?');
  return at === -1 ? '' : req.originalUrl.slice(at + 1);
}

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { HttpException, Logger } from '@nestjs/common';
import {
  DEFAULT_TEMPLATE,
  PUBLIC_SITE_PAGE_STATUS,
  publicSiteStatusPage,
  renderSitePage,
  type PublicSitePageKind,
  type SiteTheme,
} from '@siteforge/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { SitesUrlService } from '../sites/sites-url.service';
import { publishedContent, type PublicSiteResolver } from './public-site.resolver';
import {
  parseStylesheetPath,
  readSitePageBuild,
  SITE_CSS_PREFIX,
  sitePageCspFor,
  siteStylesheet,
} from './site-page-assets';

/** Default `PUBLIC_SITE_DIR`: the frontend's Vite build, from the backend workspace. */
export const DEFAULT_PUBLIC_SITE_DIR = '../frontend/dist';
/** The React public bundle's page in that folder (`frontend/public-site.html`): Pack 2 until part E. */
export const PUBLIC_SITE_PAGE = 'public-site.html';
/** Vite's hashed assets, the only other files served on a site's host. */
const ASSETS_PREFIX = '/assets/';

const logger = new Logger('PublicSitePages');

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

function sendStatusPage(res: Response, kind: PublicSitePageKind): void {
  res
    .status(PUBLIC_SITE_PAGE_STATUS[kind])
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(publicSiteStatusPage(kind));
}

/** Headers of every page of a published site. */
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
 * - `/` (or `/index.html`): resolve the host first; a published site gets its **complete HTML
 *   page**, `renderSitePage()` (shared) on its snapshot, with a strict Content-Security-Policy, the
 *   template's CSS linked from `/_sf/…` and the platform runtime and the theme's fonts from the
 *   frontend build (found in Vite's manifest; 503 « momentanément indisponible » without a build).
 *   Until step 38 part E rebuilds the shop, a Pack 2 site still gets the React public bundle
 *   (`public-site.html`, which loads `GET /api/public/site`). Anything else gets the French
 *   « Site introuvable » page with HTTP 404 (drafts, unpublished sites, unknown subdomains: T022,
 *   T023);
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
    if (req.path !== '/' && req.path !== '/index.html') {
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
        if (resolved.site.pack === 'ecommerce') {
          await sendReactBundle(res, root);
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
        const font = build.fonts[theme];
        const page = renderSitePage({
          plan: content.plan,
          logoUrl: content.logo?.url,
          logoAlt: content.logo?.alt,
          domain: content.domain,
          siteId: content.id,
          origin: urls.publicUrl(content.subdomain),
          templateId: DEFAULT_TEMPLATE,
          assets: {
            fontStylesheets: font ? [font] : [],
            siteCssHref: siteStylesheet(DEFAULT_TEMPLATE, theme).href,
            runtimeSrc: build.runtimeSrc,
          },
        });
        // Never cached: unpublishing takes the site offline at once.
        pageHeaders(res);
        res
          .status(200)
          .set('Content-Security-Policy', sitePageCspFor(page))
          .type('html')
          .send(page.html);
      } catch (error) {
        // An unreadable snapshot (logged by the resolver), the database, or a template error.
        if (!(error instanceof HttpException)) {
          logger.error(`Public site page failed: ${error instanceof Error ? error.name : 'error'}`);
        }
        sendStatusPage(res, 'unavailable');
      }
    })();
  };
}

/** The React public bundle's page (Pack 2 until step 38 part E), or 503 without a build. */
async function sendReactBundle(res: Response, root: string): Promise<void> {
  // Read on each visit, so a new frontend build needs no restart.
  const page = await readFile(join(root, PUBLIC_SITE_PAGE), 'utf8').catch(
    (error: NodeJS.ErrnoException) => {
      logger.error(`Public site bundle not found (${error.code}): build the frontend`);
      return null;
    },
  );
  if (page === null) {
    sendStatusPage(res, 'unavailable');
    return;
  }
  // Never cached: unpublishing takes the site offline at once.
  res.status(200).set('Cache-Control', 'no-store').type('html').send(page);
}

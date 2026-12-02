import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { HttpException, Logger } from '@nestjs/common';
import {
  PUBLIC_SITE_PAGE_STATUS,
  publicSiteStatusPage,
  type PublicSitePageKind,
} from '@siteforge/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { SitesUrlService } from '../sites/sites-url.service';
import type { PublicSiteResolver } from './public-site.resolver';

/** Default `PUBLIC_SITE_DIR`: the frontend's Vite build, from the backend workspace. */
export const DEFAULT_PUBLIC_SITE_DIR = '../frontend/dist';
/** The public bundle's entry page in that folder (`frontend/public-site.html`, built by Vite). */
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

/**
 * Pages of the published sites (step 13, decision `public-render`), as an Express middleware in
 * front of the API: for a request whose host is `<sub>.<base>` and whose path is outside `/api`,
 * - `/` (or `/index.html`): resolve the host first; a published site gets the public bundle's page
 *   (`public-site.html`, which then loads `GET /api/public/site`), anything else the French
 *   « Site introuvable » page with HTTP 404 (drafts, unpublished sites, unknown subdomains: T022,
 *   T023);
 * - `/assets/…`: the bundle's files (the same for every site, so no lookup);
 * - any other path: the 404 page.
 * Other hosts (the builder, health checks) go on to the API untouched. In dev, Vite serves these
 * pages instead (`frontend/vite.config.ts`), and the backend's copy answers on :3001 only once the
 * frontend is built.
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
        if (!(await resolver.find(req.hostname))) {
          sendStatusPage(res, 'not-found');
          return;
        }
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
      } catch (error) {
        // An unreadable snapshot (logged by the resolver) or the database.
        if (!(error instanceof HttpException)) {
          logger.error(`Public site page failed: ${error instanceof Error ? error.name : 'error'}`);
        }
        sendStatusPage(res, 'unavailable');
      }
    })();
  };
}

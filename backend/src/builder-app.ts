import { Logger } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { extname, resolve } from 'node:path';

const logger = new Logger('BuilderApp');

/** Vite's hashed files: their name changes with their content. */
const ASSETS_PREFIX = '/assets/';

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/**
 * Whether the backend serves the builder's React build itself (step 14): `SERVE_BUILDER=true` or
 * `false`, otherwise only when `NODE_ENV=production` (in dev, Vite serves it on :3000).
 */
export function serveBuilderEnabled(raw: string | undefined, nodeEnv: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  if (value === 'true' || value === 'false') return value === 'true';
  return nodeEnv === 'production';
}

function builderHeaders(res: Response): void {
  res
    .set('X-Content-Type-Options', 'nosniff')
    .set('Referrer-Policy', 'strict-origin-when-cross-origin');
}

/**
 * The builder (and the admin panel at `/admin`, the « Gérer » spaces at `/sites/<id>/gerer`) on
 * every host that isn't a published site's, in production (step 14): the files of the frontend
 * build `root` (`PUBLIC_SITE_DIR`, `frontend/dist`), and its `index.html` for any other path
 * without an extension, so the React app picks the screen from the URL. Mounted after
 * `publicSitePages()`, which answers the sites' hosts and lets the others through.
 * - `/api…` goes on to the API untouched, and so does anything but GET and HEAD;
 * - `/assets/…` (hashed names): cached a year, immutable;
 * - dotfiles (`.vite/manifest.json`) are never served;
 * - a missing file with an extension: 404; `index.html` itself: `no-cache`.
 */
export function builderApp(bundleDir: string): RequestHandler {
  const root = resolve(bundleDir);
  const sendIndex = (res: Response, next: NextFunction) => {
    builderHeaders(res);
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root, dotfiles: 'deny' }, (error?: Error) => {
      if (!error || res.headersSent) return;
      logger.error('index.html not found in the frontend build: build the frontend');
      next();
    });
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (isApiPath(req.path) || (req.method !== 'GET' && req.method !== 'HEAD')) {
      next();
      return;
    }
    if (req.path === '/' || req.path === '/index.html') {
      sendIndex(res, next);
      return;
    }
    const immutable = req.path.startsWith(ASSETS_PREFIX);
    builderHeaders(res);
    // `root` keeps the path inside the build; dotfiles are refused.
    res.sendFile(
      req.path.slice(1),
      { root, dotfiles: 'deny', maxAge: immutable ? '1y' : '1h', immutable },
      (error?: Error) => {
        if (!error || res.headersSent) return;
        if (extname(req.path)) {
          res.status(404).type('text/plain').send('Not Found');
          return;
        }
        sendIndex(res, next);
      },
    );
  };
}

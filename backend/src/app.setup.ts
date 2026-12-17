import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';
import { builderApp, serveBuilderEnabled } from './builder-app';
import { DEFAULT_PUBLIC_SITE_DIR, publicSitePages } from './publishing/public-site-pages';
import { PublicSiteResolver } from './publishing/public-site.resolver';
import { SitesUrlService } from './sites/sites-url.service';

/**
 * Express `trust proxy` from TRUST_PROXY (default `loopback`: trust X-Forwarded-For only from a
 * proxy on the same machine, like Caddy later). A number means that many proxy hops.
 */
function trustProxyValue(raw: string): string | number | boolean {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === 'true' || raw === 'false') return raw === 'true';
  return raw;
}

/** Global HTTP setup shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  const trustProxy = config.get<string>('TRUST_PROXY', 'loopback');
  // So that req.ip, used by the rate limits and stored on sessions, is the real client IP.
  (app.getHttpAdapter().getInstance() as Express).set('trust proxy', trustProxyValue(trustProxy));
  app.setGlobalPrefix('api');
  // Fills req.cookies; the session cookie is read by AuthGuard and the auth routes.
  app.use(cookieParser());
  // Published sites' pages on `<sub>.<base>` hosts, outside /api (step 13; server-rendered HTML
  // since step 38), with the runtime and fonts built by Vite (PUBLIC_SITE_DIR, default
  // ../frontend/dist), or the French 404 page.
  const bundleDir = config.get<string>('PUBLIC_SITE_DIR')?.trim() || DEFAULT_PUBLIC_SITE_DIR;
  app.use(publicSitePages(app.get(PublicSiteResolver), app.get(SitesUrlService), bundleDir));
  // In production (the Docker image, step 14) the builder's own build on the other hosts too:
  // the React app, `/admin`, `/sites/<id>/gerer`. In dev Vite serves it on :3000.
  if (serveBuilderEnabled(config.get<string>('SERVE_BUILDER'), process.env.NODE_ENV)) {
    app.use(builderApp(bundleDir));
  }
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}

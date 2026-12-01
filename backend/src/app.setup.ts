import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';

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
  const trustProxy = app.get(ConfigService).get<string>('TRUST_PROXY', 'loopback');
  // So that req.ip, used by the rate limits and stored on sessions, is the real client IP.
  (app.getHttpAdapter().getInstance() as Express).set('trust proxy', trustProxyValue(trustProxy));
  app.setGlobalPrefix('api');
  // Fills req.cookies; the session cookie is read by AuthGuard and the auth routes.
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}

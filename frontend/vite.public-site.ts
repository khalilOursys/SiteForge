import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import {
  PUBLIC_SITE_PAGE_STATUS,
  publicSiteStatusPage,
  type PublicSitePageKind,
} from '@siteforge/shared';
import type { Plugin } from 'vite';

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
 * Asks the backend whether `host` is a published site, through the same host-based route the
 * page then loads (`GET /api/public/site`): 200 published, 404 not found, anything else (backend
 * down, 429, 500) unavailable.
 */
async function siteStatus(
  apiTarget: string,
  host: string,
  req: IncomingMessage,
): Promise<'published' | PublicSitePageKind> {
  try {
    const res = await fetch(`${apiTarget}/api/public/site`, {
      headers: {
        'X-Forwarded-Host': host,
        'X-Forwarded-For': req.socket.remoteAddress ?? '127.0.0.1',
      },
      signal: AbortSignal.timeout(5000),
    });
    await res.body?.cancel();
    if (res.ok) return 'published';
    return res.status === 404 ? 'not-found' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Dev only (step 13, decision `public-render`): Vite on :3000 also answers for published sites at
 * `http://<sub>.localhost:3000`, as the backend does in production (`backend/src/publishing/
 * public-site-pages.ts`). For a `*.localhost` host, `/` asks the backend first and serves
 * `public-site.html` (with HMR) when the site is published, else the shared French 404 page with
 * HTTP 404. Other HTML pages of that host get the 404 page too (Vite would fall back to the
 * builder's index.html); modules, `/api` and Vite's own paths go on as usual.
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
          const status = await siteStatus(apiTarget, host, req);
          if (status !== 'published') {
            sendStatusPage(res, status);
            return;
          }
          try {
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

# Production image (step 14, T036)

One image, `siteforge`, runs everything on one port: the NestJS API (`/api`), the builder's React build with the admin panel (`/admin`) and the « Gérer » spaces (`/sites/<id>/gerer`), and the published sites' pages on `<sub>.<base>` hosts. The database runs in its own container. Caddy, in front of it, comes in step 15.

## Build

```bash
docker build -t siteforge:local .
```

The root `Dockerfile` has three stages:

1. **deps**: `npm ci` for every workspace, dev dependencies included. Only the `package.json` files, the lock and the Prisma schema are copied first, so this layer is rebuilt only when the dependencies change.
2. **build**: `npm run build` (shared, then backend with `prisma generate` + `nest build`, then frontend with `vite build`).
3. **runtime** (`node:22-bookworm-slim`, decision `base-image`):
   - the production dependencies of `backend` and `shared` only (`npm ci --omit=dev --workspace backend --workspace shared`), not the frontend's, since its build is static;
   - headless Chromium and its system libraries (`playwright install --with-deps --only-shell chromium`). The custom designs are checked in a browser before they are offered (step 37, `DESIGN_CHECKS=browser`). Without Chromium, every design would be refused;
   - the sources the admin's site exports copy (step 31: `export-templates/`, `shared/src/` with the generated templates, `backend/`, `frontend/src/`, `package-lock.json`; `EXPORT_SOURCE_DIR=/app`);
   - the build outputs (`shared/dist`, `backend/dist`, `frontend/dist`).

`.dockerignore` keeps out `node_modules`, `dist`, every `.env` file except the examples, `backend/data`, `.git`, the tests, `e2e/`, `docs/` and the `CLAUDE.md` files. The frozen vanilla demo stays, because the builder links to `/vanilla/index.html`.

OpenSSL is installed **before** `npm ci`, because Prisma's engines download the build that matches the OpenSSL they find. Without it they take the openssl-1.1.x build, and `prisma migrate deploy` then fails at start with « Can't write to /app/node_modules/@prisma/engines ».

Size: about 2 GB uncompressed. Chromium is about 290 MB and its libraries about 330 MB. `node_modules` is about 540 MB, of which Prisma's CLI, kept for `migrate deploy`, is about 215 MB.

## Run

The container runs as the non-root user `node`, with `NODE_ENV=production`. At start, `docker/entrypoint.sh` runs `prisma migrate deploy` (skip it with `MIGRATE_ON_START=false`), then `node dist/main.js` in `/app/backend`.

| Variable | In the image | Notes |
|---|---|---|
| `PORT` | `3001` | |
| `DATA_DIR` | `/data` | Uploaded logos, images and designs. Mount a volume on `/data`. |
| `PUBLIC_SITE_DIR` | `/app/frontend/dist` | The frontend build, served by the backend. |
| `EXPORT_SOURCE_DIR` | `/app` | What the site exports copy. |
| `SERVE_BUILDER` | (on with `NODE_ENV=production`) | `false` leaves only the API and the sites. |
| `DATABASE_URL`, `SITES_BASE_URL`, `BUILDER_URL`, `ADMIN_*`, `GEMINI_*`, `STRIPE_*`, `TRUST_PROXY` | none | Pass them with `--env-file` or Compose, never baked in. See `backend/.env.example`. |

`HEALTHCHECK`: `GET /api/health` every 30 s, with a 40 s start period. The container is `unhealthy` when the API is down or the database is unreachable (503).

Cookies are `Secure` in production. Browsers accept them on `http://localhost`, but on any other host the site must be served over HTTPS (step 15).

## Local check with the dev database

```bash
npm run db:up
docker compose exec db sh -c 'createdb -U "$POSTGRES_USER" siteforge_image'
# image.env: DATABASE_URL=postgresql://siteforge:<password>@db:5432/siteforge_image?schema=public,
# SITES_BASE_URL=http://localhost:8080, BUILDER_URL=http://localhost:8080, SITE_GENERATOR=stub,
# ADMIN_EMAIL=…, ADMIN_PASSWORD=… (12+ characters)
docker run -d --name siteforge-image --network siteforge_default --env-file image.env \
  -v siteforge-image-data:/data -p 127.0.0.1:8080:3001 siteforge:local
docker inspect --format '{{.State.Health.Status}}' siteforge-image   # healthy
```

Then open http://localhost:8080/ (builder) and http://localhost:8080/admin. A published site answers on `http://<sub>.localhost:8080/`. Clean up with `docker rm -f siteforge-image`, `docker volume rm siteforge-image-data` and `docker compose exec db dropdb -U siteforge siteforge_image`.

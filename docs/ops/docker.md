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

## Production stack: `docker-compose.prod.yml`

```bash
cp .env.prod.example .env.prod          # fill it in; never commit it
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --wait
docker compose -f docker-compose.prod.yml --env-file .env.prod ps
```

The Compose project is named `siteforge-prod`, so it never touches the dev database (`docker-compose.yml`, project `siteforge`). It runs three services, each with `restart: unless-stopped` and logs capped at 3 × 10 MB:

- **`app`**: the image `${IMAGE_REPO}:${IMAGE_TAG}` (`siteforge:local` by default), its files in the volume `app-data` on `/data`, with no port on the host, since only Caddy reaches it. Its `DATABASE_URL` is built from the `POSTGRES_*` variables. `TRUST_PROXY=1`, because Caddy is one hop away in another container, not on loopback. Every other line of `.env.prod` is passed to it (`env_file`). It starts once `db` is healthy, and its health check is the image's.
- **`db`**: `postgres:16`, the volume `db-data`, a `pg_isready` health check, no port on the host, `/dev/shm` at 128 MB (Docker's 64 MB default is too small for parallel queries), and settings tuned to its limit (`shared_buffers=192MB`, `effective_cache_size=512MB`, `max_connections=50`).
- **`caddy`**: `caddy:2` on `${HTTP_PORT}` / `${HTTPS_PORT}` (80 / 443). For now it is a placeholder: `docker/Caddyfile` forwards plain HTTP on every host to `app:3001`. Step 15 adds the base domain, the wildcard and HTTPS.

`IMAGE_TAG` picks the image version to run. Building and pushing tagged images comes with the deployment (step 16).

## Limits (T038)

Every hosted site is served by the **one `app` container**: the builder, the API, the admin panel and every published site. A very busy site therefore shares its limits with all the other sites. What the limits guarantee is that the app, whatever the load, can't starve the **database** and **Caddy**, and that they can't starve the app either. Each container has its own memory ceiling: when the app goes over its own, only the app is killed and restarted, while PostgreSQL and Caddy keep running. Per-site isolation would need one container per site, which isn't planned. Between sites, the app's own protections apply: the rate limits, and the design checks run one at a time.

Sized for **2 vCPU / 4 GB** (decision `vps-size`, **provisional** until the VPS is chosen in step 15):

| Service | Memory (`mem_limit` = `memswap_limit`) | CPU (`cpus`) | PIDs | Why |
|---|---|---|---|---|
| `app` | 2 GB | 1.5 | 512 | Node at rest ≈ 200–250 MB. During a custom design's browser check (headless Chromium at 375 and 1280 px), measured at **568 MB and 104 PIDs** in this stack. The checks run one at a time (`DesignQualityService`'s queue). The rest is headroom for uploads, zips (site exports) and many requests at once. |
| `db` | 768 MB | 1.0 | 256 | `shared_buffers` 192 MB (a quarter), connections capped at 50: one app, whose pool (node-postgres through Prisma's adapter) holds at most 10. |
| `caddy` | 128 MB | 0.5 | 128 | A reverse proxy at ≈ 10 MB, with room for TLS and many connections (step 15). |
| **Total** | **≈ 2.9 GB** | | | ≈ 1 GB left for the system, `dockerd` and the page cache, which also speeds up PostgreSQL. |

- **Node's heap**: `NODE_OPTIONS=--max-old-space-size=1024` (`APP_HEAP_MB`) keeps V8's heap at half the container's limit. When the heap is full, Node itself stops with an error that names the cause, before the kernel kills the container. The other half is for Chromium, which runs outside Node's heap, for native buffers, and for Node itself.
- **No swap**: `memswap_limit` equals `mem_limit`. A container over its limit is OOM-killed (exit code 137) and restarted by `restart: unless-stopped`, rather than slowing the whole VPS down by swapping.
- **CPU** limits are ceilings, not reservations, so their sum (3.0) may exceed the 2 vCPUs. What matters is that the app alone can never take the whole machine: at least half a core always stays free for PostgreSQL and Caddy.
- **PIDs**: a leak of processes or threads (Chromium starts several) stops at the limit instead of exhausting the host.
- **Chromium and `/dev/shm`**: Playwright starts Chromium with `--disable-dev-shm-usage`, so the app's 64 MB default `/dev/shm` is enough. Chromium writes to `/tmp` instead.
- **Resizing**: each limit is a variable in `.env.prod` (`APP_MEM_LIMIT`, `APP_HEAP_MB`, `APP_CPUS`, `DB_MEM_LIMIT`, `DB_CPUS`, `CADDY_MEM_LIMIT`, `CADDY_CPUS`). Keep `APP_HEAP_MB` at about half of `APP_MEM_LIMIT`, keep the memory total about 1 GB under the VPS's RAM, and on a bigger `db` raise `shared_buffers` with it (in `docker-compose.prod.yml`). Then run `up -d` again.

Check them on a running stack: `docker stats`, or `docker inspect --format '{{.HostConfig.Memory}} {{.HostConfig.NanoCpus}} {{.HostConfig.PidsLimit}}' siteforge-prod-app-1`. The memory test, which shows that an over-limit container restarts while the others keep running, is recorded in [`limits-test.md`](limits-test.md).

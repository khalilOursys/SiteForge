# syntax=docker/dockerfile:1
# SiteForge production image (step 14, T036): the NestJS API, which in production also serves the
# builder's React build, the published sites' pages and the admin panel, on one port.
#   docker build -t siteforge:local .
#   docker run --env-file <prod env> -v siteforge-data:/data -p 8080:3001 siteforge:local
# Base image: decision `base-image` (Debian slim: Prisma, argon2 and Chromium without extra setup).
# Details: docs/ops/docker.md.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- deps: every workspace's dependencies, dev included, for the build ----------------------------
FROM ${NODE_IMAGE} AS deps
# Prisma's engines pick their build from the OpenSSL version found when they are installed.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Browsers are installed in the runtime stage only.
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY frontend/package.json frontend/
COPY backend/package.json backend/prisma.config.ts backend/
# The backend's postinstall runs `prisma generate`, which needs the schema.
COPY backend/prisma backend/prisma
RUN npm ci --no-audit --no-fund

# ---- build: shared → backend (prisma generate + nest build) → frontend (vite build) --------------
FROM deps AS build
COPY . .
RUN npm run build

# ---- runtime ---------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    DATA_DIR=/data \
    PUBLIC_SITE_DIR=/app/frontend/dist \
    EXPORT_SOURCE_DIR=/app \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    npm_config_update_notifier=false
# Prisma's engines pick their build from the OpenSSL version found when they are installed.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Production dependencies of the backend and shared only (not the frontend's: its build is static).
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY frontend/package.json frontend/
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
RUN npm ci --omit=dev --workspace backend --workspace shared --no-audit --no-fund \
    && npm cache clean --force

# Headless Chromium and its system libraries, for the custom designs' browser checks (step 37,
# `DESIGN_CHECKS=browser`). The version follows the installed `playwright` package.
RUN cd backend \
    && node "$(dirname "$(node -p "require.resolve('playwright/package.json')")")/cli.js" \
       install --with-deps --only-shell chromium \
    && rm -rf /var/lib/apt/lists/* /root/.cache /tmp/*

# The sources the site exports copy (step 31: export-templates/, shared/src with the generated
# templates, backend/, frontend/src…), then the build outputs.
COPY . .
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/shared/src/generated shared/src/generated
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/src/generated backend/src/generated
COPY --from=build /app/frontend/dist frontend/dist
COPY docker/entrypoint.sh /usr/local/bin/siteforge-entrypoint
RUN chmod 755 /usr/local/bin/siteforge-entrypoint \
    && mkdir -p /data && chown node:node /data

# Uploaded files (logos, images, designs): mount a volume here.
VOLUME ["/data"]
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["siteforge-entrypoint"]

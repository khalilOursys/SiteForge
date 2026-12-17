#!/bin/sh
# SiteForge container start (step 14): apply the database migrations, then run the API.
# MIGRATE_ON_START=false skips the migrations (e.g. when another container already ran them).
set -e
cd /app/backend

if [ "${MIGRATE_ON_START:-true}" != "false" ]; then
  echo "siteforge: applying database migrations (prisma migrate deploy)"
  /app/node_modules/.bin/prisma migrate deploy
fi

echo "siteforge: starting the API on port ${PORT:-3001}"
exec node dist/main.js

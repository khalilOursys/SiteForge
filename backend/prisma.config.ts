import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env itself. The CLI runs from backend/ (npm scripts), like ConfigModule.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // Not `env('DATABASE_URL')`, which throws when unset: `prisma generate` (postinstall, build)
  // must work without a database. Commands that connect fail with a clear error instead.
  datasource: { url: process.env.DATABASE_URL },
});

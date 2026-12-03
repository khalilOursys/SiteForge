import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import pg from 'pg';
import { E2E_EMAIL_DOMAIN } from './flows';

/**
 * Deletes the accounts the run created (their sites, plans, catalogues and orders cascade), with
 * the DATABASE_URL of backend/.env. The files are in e2e/.data, wiped by the next run.
 */
export default async function globalTeardown(): Promise<void> {
  const envFile = path.join(import.meta.dirname, '..', 'backend', '.env');
  const url = process.env.DATABASE_URL ?? parse(readFileSync(envFile)).DATABASE_URL;
  if (!url) return;
  const client = new pg.Client({ connectionString: url.replace(/[?&]schema=[^&]*/, '') });
  await client.connect();
  try {
    await client.query('DELETE FROM client WHERE email LIKE $1', [`e2e-%@${E2E_EMAIL_DOMAIN}`]);
  } finally {
    await client.end();
  }
}

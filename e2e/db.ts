import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import pg from 'pg';

/**
 * A connection to the local database the e2e API uses (`DATABASE_URL`, else backend/.env), for
 * what no route does: creating the e2e admin (step 40) and the final cleanup.
 */
export async function e2eDatabase(): Promise<pg.Client | null> {
  const envFile = path.join(import.meta.dirname, '..', 'backend', '.env');
  const url = process.env.DATABASE_URL ?? parse(readFileSync(envFile)).DATABASE_URL;
  if (!url) return null;
  const client = new pg.Client({ connectionString: url.replace(/[?&]schema=[^&]*/, '') });
  await client.connect();
  return client;
}

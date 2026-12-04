import { e2eDatabase } from './db';
import { E2E_EMAIL_DOMAIN } from './flows';

/**
 * Deletes the accounts the run created (their sites, plans, catalogues and orders cascade), with
 * the DATABASE_URL of backend/.env, then the e2e admins of the admin panel checks (step 40) with
 * their log entries. The files are in e2e/.data, wiped by the next run.
 */
export default async function globalTeardown(): Promise<void> {
  const client = await e2eDatabase();
  if (!client) return;
  try {
    // Also `e2e-…@<label>.siteforge.test`: the 254-character e-mail of the admin checklist (step 41).
    await client.query('DELETE FROM client WHERE email LIKE $1 OR email LIKE $2', [
      `e2e-%@${E2E_EMAIL_DOMAIN}`,
      `e2e-%@%.${E2E_EMAIL_DOMAIN}`,
    ]);
    const admins = `SELECT id FROM admin WHERE email LIKE 'e2e-admin-%@${E2E_EMAIL_DOMAIN}'`;
    await client.query(`DELETE FROM admin_action WHERE admin_id IN (${admins})`);
    await client.query(`DELETE FROM admin WHERE id IN (${admins})`);
  } finally {
    await client.end();
  }
}

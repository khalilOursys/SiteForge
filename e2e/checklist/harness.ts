import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import pg from 'pg';
import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { E2E_EMAIL_DOMAIN, E2E_PASSWORD, LOGO_FILE, SAMPLES, visible } from '../flows';

/**
 * Step 19 (T029): helpers of the backend test checklist (`docs/qa/checklist-backend.md`). Each
 * checklist item is run by `item()`, which records `OK` or `Échec` with a note in
 * e2e/.output/checklist/<project>.json instead of stopping the test, so one failure doesn't hide
 * the items after it.
 */

export const ROOT = path.join(import.meta.dirname, '..', '..');
export const DATA_DIR = path.join(ROOT, 'e2e', '.data');
const OUT_DIR = path.join(ROOT, 'e2e', '.output', 'checklist');

export type ItemStatus = 'OK' | 'Échec' | 's.o.';
export interface ItemResult {
  status: ItemStatus;
  note: string;
  at: string;
}

const isMobile = (testInfo: TestInfo): boolean => testInfo.project.name.startsWith('mobile');

function resultsFile(testInfo: TestInfo): string {
  return path.join(OUT_DIR, `${testInfo.project.name}.json`);
}

function record(testInfo: TestInfo, id: string, result: ItemResult): void {
  mkdirSync(OUT_DIR, { recursive: true });
  const file = resultsFile(testInfo);
  const all = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, ItemResult>)
    : {};
  all[id] = result;
  writeFileSync(file, JSON.stringify(all, null, 2));
}

/**
 * Runs one checklist item. `fn` returns an optional note; a thrown error records `Échec` with its
 * message (and a screenshot). `serverOnly` items run once, on desktop: mobile records `s.o.`.
 */
export async function item(
  page: Page,
  testInfo: TestInfo,
  id: string,
  fn: () => Promise<string | void>,
  options: { serverOnly?: boolean } = {},
): Promise<boolean> {
  if (options.serverOnly && isMobile(testInfo)) {
    record(testInfo, id, { status: 's.o.', note: 'vérification serveur', at: now() });
    return true;
  }
  try {
    const note = await fn();
    record(testInfo, id, { status: 'OK', note: note ?? '', at: now() });
    return true;
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error))
      .replace(ANSI_COLORS, '')
      .split('\n')
      .filter((line) => line.trim())
      .slice(0, 6)
      .join(' | ')
      .slice(0, 600);
    const shot = path.join(OUT_DIR, testInfo.project.name, `${id}.png`);
    mkdirSync(path.dirname(shot), { recursive: true });
    await page.screenshot({ path: shot, fullPage: true }).catch(() => undefined);
    record(testInfo, id, { status: 'Échec', note: message, at: now() });
    return false;
  }
}

const now = (): string => new Date().toISOString();

/** Terminal color codes in Playwright's error messages. */
const ANSI_COLORS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

// --- Database ------------------------------------------------------------------------------

let pool: pg.Pool | undefined;

/** A query on the local database (`DATABASE_URL` of backend/.env), for the « en base » checks. */
export async function db<T extends pg.QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (!pool) {
    const url =
      process.env.DATABASE_URL ??
      parse(readFileSync(path.join(ROOT, 'backend', '.env'))).DATABASE_URL;
    pool = new pg.Pool({ connectionString: url.replace(/[?&]schema=[^&]*/, ''), max: 2 });
  }
  return (await pool.query<T>(sql, params)).rows;
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

// --- Identities ----------------------------------------------------------------------------

let ipCounter = 0;

/**
 * Gives the context its own client IP (`X-Forwarded-For`, trusted by the API behind Vite's
 * loopback proxy), so each test has its own rate-limit budgets (auth 20/min per IP, contact,
 * orders) and the two widths don't trip each other.
 */
export async function useFreshIp(context: BrowserContext, testInfo: TestInfo): Promise<string> {
  ipCounter += 1;
  const project = isMobile(testInfo) ? 2 : 1;
  const ip = `10.${project}.${(Date.now() >> 8) % 250}.${ipCounter % 250}`;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  return ip;
}

export function freshEmail(testInfo: TestInfo, tag: string): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `e2e-ck-${testInfo.project.name}-${tag}-${id}@${E2E_EMAIL_DOMAIN}`;
}

export { E2E_PASSWORD, LOGO_FILE, SAMPLES, visible };

// --- Builder navigation --------------------------------------------------------------------

export const stepNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Étapes de création du site' });

/** Clicks a step of the wizard strip by its label (« Compte », « Domaine »…). */
export async function goToStep(page: Page, label: RegExp | string): Promise<void> {
  if (!(await stepNav(page).isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
  await stepNav(page).getByRole('button', { name: label }).click();
}

/** Opens the builder on the sign-up / login form (logged out). */
export async function openAuth(page: Page): Promise<void> {
  // Drops the session cookie, so a test can switch to a new account.
  await page.context().clearCookies();
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: 'Créer mon site' }).click();
  await expect(page.locator('#rauth-email')).toBeVisible();
}

/** Signs up a new account from the open auth form; lands on Step 2. */
export async function signUpAs(page: Page, name: string, email: string): Promise<void> {
  await page.getByRole('tab', { name: 'Créer un compte' }).click();
  await page.locator('#rauth-name').fill(name);
  await page.locator('#rauth-email').fill(email);
  await page.locator('#rauth-pw').fill(E2E_PASSWORD);
  await page.getByLabel('J’accepte les CGU et la Politique de confidentialité').check();
  await page.getByRole('button', { name: 'Créer mon compte et continuer' }).click();
  await expect(
    page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }),
  ).toBeVisible();
}

/** Logs in from the open auth form. */
export async function logIn(page: Page, email: string, password = E2E_PASSWORD): Promise<void> {
  await page.getByRole('tab', { name: 'Se connecter' }).click();
  await page.locator('#rauth-email').fill(email);
  await page.locator('#rauth-pw').fill(password);
  await page.locator('form').getByRole('button', { name: 'Se connecter' }).click();
}

/** Logs out from Step 1's account panel. */
export async function logOut(page: Page): Promise<void> {
  // The header button appears once the session is restored (after a reload).
  await visible(page.getByRole('banner').getByRole('button', { name: /Déconnexion/ })).click();
  await expect(page.locator('#rauth-email')).toBeVisible();
}

/** The logged-in client's sites, through the API (with the page's cookie). */
export async function apiSites(page: Page): Promise<Record<string, unknown>[]> {
  const res = await page.request.get('/api/sites');
  expect(res.status()).toBe(200);
  const body = (await res.json()) as unknown;
  return (Array.isArray(body) ? body : (body as { sites: unknown[] }).sites) as Record<
    string,
    unknown
  >[];
}

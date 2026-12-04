import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import path from 'node:path';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { ADMIN_MESSAGES, TERMS_VERSION } from '@siteforge/shared';
import argon2 from 'argon2';
import { auditScreen, checkFocusVisible, E2E_EMAIL_DOMAIN, type ScreenAudit } from '../flows';
import { db, E2E_PASSWORD, freshEmail, item, ROOT, SAMPLES, useFreshIp, visible } from './harness';

// Checklist section 11 (step 40, T075), run in full by step 41: the platform admin panel at /admin,
// at 1280 and 375 px. Items 11.1 to 11.12 are the ones step 40 wrote; 11.13 to 11.15 are step
// 41's (a client and the admin in two windows; keyboard only and the dialogs; empty states, long
// values and French text). Data goes through the API as clients; the admin is written to the
// database (no route creates one) and removed by global-teardown with its log entries. The admin
// login allows 5 tries per 15 minutes per IP and email, so each window has its own IP.

const ADMIN_PASSWORD = 'motdepasse-admin-checklist';
const ADMIN_NEW_PASSWORD = 'motdepasse-admin-checklist-2';
const SCREENS_DIR = path.join(ROOT, 'e2e', '.output', 'screens');

/** UI words in English, or a value that leaked as text, on a page that must be in French. */
const ENGLISH_UI =
  /\b(undefined|NaN|Invalid Date|Loading|Error|Submit|Cancel|Search|Previous|Next|Close|Delete|Restore|Unpublish|Sign in|Sign out|Log ?in|Log ?out|Password|Overview|Dashboard|Settings)\b|\[object Object\]|\bnull\b/;

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function ok<T = Record<string, unknown>>(
  response: Promise<APIResponse>,
  status = 200,
): Promise<T> {
  const res = await response;
  expect(res.status(), `${res.url()}: ${await res.text()}`).toBe(status);
  return (await res.json().catch(() => null)) as T;
}

/** A browser window of its own (cookies, IP), at the project's size. */
async function newWindow(
  browser: Browser,
  testInfo: TestInfo,
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    ...(testInfo.project.use as object),
    locale: 'fr-FR',
    reducedMotion: 'reduce',
  });
  await useFreshIp(ctx, testInfo);
  return { ctx, page: await ctx.newPage() };
}

async function register(api: APIRequestContext, name: string, email: string) {
  return ok<{ id: string }>(
    api.post('/api/auth/register', {
      data: { name, email, password: E2E_PASSWORD, acceptTerms: true, termsVersion: TERMS_VERSION },
    }),
    201,
  );
}

/** A site with its business info and a generated plan (stub); published when asked. */
async function site(
  api: APIRequestContext,
  name: string,
  options: { pack?: 'showcase' | 'ecommerce'; publish?: boolean } = {},
): Promise<{ id: string; name: string; subdomain: string | null }> {
  const sample = options.pack === 'ecommerce' ? SAMPLES.ecommerce : SAMPLES.vitrine;
  const created = await ok<{ id: string }>(
    api.post('/api/sites', { data: { pack: options.pack ?? 'showcase' } }),
    201,
  );
  await ok(
    api.patch(`/api/sites/${created.id}`, {
      data: {
        name,
        activity: sample.activity,
        description: sample.description,
        email: sample.email,
        phone: sample.phone,
        city: sample.city,
      },
    }),
  );
  await ok(api.post('/api/generate-site', { data: { siteId: created.id } }));
  if (!options.publish) return { id: created.id, name, subdomain: null };
  const published = await ok<{ subdomain: string }>(api.post(`/api/sites/${created.id}/publish`));
  return { id: created.id, name, subdomain: published.subdomain };
}

/** `count` orders on a published shop, with one product. */
async function orders(api: APIRequestContext, siteId: string, count: number): Promise<void> {
  const category = await ok<{ id: string }>(
    api.post(`/api/sites/${siteId}/categories`, { data: { name: 'Vêtements' } }),
    201,
  );
  const product = await ok<{ id: string }>(
    api.post(`/api/sites/${siteId}/products`, {
      data: { name: 'Tee-shirt lin', categoryId: category.id, price: 24.5, stock: 100 },
    }),
    201,
  );
  for (let i = 0; i < count; i++) {
    await ok(
      api.post(`/api/public/sites/${siteId}/orders`, {
        data: {
          customer: {
            name: `Acheteur ${i + 1}`,
            email: 'acheteur@example.fr',
            phone: '06 12 34 56 78',
            address: '12 rue des Lilas',
            postalCode: '44000',
            city: 'Nantes',
          },
          items: [{ productId: product.id, quantity: 1 }],
        },
      }),
      201,
    );
  }
}

/** An e-mail of exactly 254 characters (local part ≤ 64, domain labels ≤ 63) under the test domain. */
function longEmail(testInfo: TestInfo): string {
  const local = `e2e-ck-${testInfo.project.name}-long-${uid()}`;
  const remaining = 254 - local.length - 1 - E2E_EMAIL_DOMAIN.length;
  const count = Math.ceil(remaining / 64);
  const chars = remaining - count;
  const labels = Array.from({ length: count }, (_, i) =>
    'l'.repeat(Math.floor(chars / count) + (i < chars % count ? 1 : 0)),
  );
  return `${local}@${[...labels, E2E_EMAIL_DOMAIN].join('.')}`;
}

/** GET / on a `<sub>.localhost` host (Node doesn't resolve those names). */
function hostGet(subdomain: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port: 3200,
        path: '/',
        headers: { Host: `${subdomain}.localhost:3200` },
      },
      (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString('utf8')));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function adminLogin(page: Page, email: string, password = ADMIN_PASSWORD): Promise<void> {
  await page.goto('/admin');
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
}

const nav = (page: Page, label: string) =>
  page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: label });

/** While a new search loads, the panel keeps the previous rows (`aria-busy` on the region). */
async function settled(page: Page, region: string): Promise<void> {
  await expect(page.getByRole('region', { name: region })).toHaveAttribute('aria-busy', 'false');
}

async function search(page: Page, field: string, value: string, region: string): Promise<void> {
  await page.locator(field).fill(value);
  await page.locator(field).press('Enter');
  await expect(page).toHaveURL(/[?&](q|target)=/);
  await settled(page, region);
}

/** What the focused element is, for the keyboard-only walk. */
function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    return {
      id: el?.id ?? '',
      tag: el?.tagName.toLowerCase() ?? '',
      text: (el?.getAttribute('aria-label') || el?.textContent || '').replace(/\s+/g, ' ').trim(),
    };
  });
}

/** Presses Tab until the focused element matches; fails after `max` presses. */
async function tabTo(
  page: Page,
  match: (el: { id: string; tag: string; text: string }) => boolean,
  what: string,
  max = 80,
): Promise<number> {
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab');
    if (match(await focused(page))) return i;
  }
  throw new Error(`clavier : « ${what} » jamais atteint en ${max} appuis sur Tab`);
}

/**
 * A confirmation dialog: the focus moves in, never reaches the page behind on Tab and Shift+Tab,
 * Escape closes it and the focus goes back to the button that opened it. The panel uses a native
 * modal `<dialog>`: past its last control Chromium sends the focus to the browser's own toolbar
 * (`document.activeElement` is then `<body>`), and the next Tab comes back into the dialog. That
 * is the platform's behaviour, not a leak; an element of the page getting the focus is one.
 */
async function checkDialog(page: Page, opener: Locator, label: string): Promise<void> {
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const where = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (el?.closest('dialog[open]')) return 'dialog';
      return !el || el === document.body ? 'browser' : 'page';
    });
  expect(await where(), `${label} : focus dans le dialogue à l’ouverture`).toBe('dialog');
  for (const key of ['Tab', 'Shift+Tab']) {
    let outside = 0;
    for (let i = 1; i <= 8; i++) {
      await page.keyboard.press(key);
      const now = await where();
      expect(now, `${label} : focus sur la page derrière après ${key} × ${i}`).not.toBe('page');
      outside = now === 'browser' ? outside + 1 : 0;
      expect(outside, `${label} : focus pas revenu dans le dialogue (${key})`).toBeLessThan(2);
    }
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener, `${label} : focus rendu au bouton`).toBeFocused();
}

/** Visible text and labels in English, or `undefined` / `NaN` / `null` shown as text. */
function englishOn(page: Page): Promise<string[]> {
  return page.evaluate((source) => {
    const re = new RegExp(source);
    const texts = [
      document.title,
      ...document.body.innerText.split('\n'),
      ...Array.from(document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')).flatMap(
        (el) => ['aria-label', 'title', 'placeholder', 'alt'].map((a) => el.getAttribute(a) ?? ''),
      ),
    ];
    const lang = document.documentElement.lang;
    return [
      ...(lang.startsWith('fr') ? [] : [`<html lang="${lang}">`]),
      ...texts.filter((t) => re.test(t)).slice(0, 5),
    ];
  }, ENGLISH_UI.source);
}

/** The problems `auditScreen` found on a screen: overflow, small targets, tiny text, axe. */
function findings(testInfo: TestInfo, screen: string): string[] {
  const file = path.join(SCREENS_DIR, testInfo.project.name, `${screen}.json`);
  if (!existsSync(file)) return [`${screen} : pas d’audit`];
  const audit = JSON.parse(readFileSync(file, 'utf8')) as ScreenAudit;
  // On a mobile (touch) window, content wider than the screen widens the layout viewport itself
  // (375 → 423 px with a long unbroken name), so `scrollWidth` alone no longer shows it.
  const width = (testInfo.project.use as { viewport?: { width: number } }).viewport?.width ?? 0;
  return [
    ...(width && audit.viewportWidth > width
      ? [`${screen} : page élargie à ${audit.viewportWidth} px pour ${width}`]
      : []),
    ...(audit.scrollWidth > audit.viewportWidth
      ? [`${screen} : page de ${audit.scrollWidth} px pour ${audit.viewportWidth}`]
      : []),
    ...audit.overflowing.map((o) => `${screen} : déborde ${o.selector} (${o.left}–${o.right})`),
    ...audit.smallTargets.map((t) => `${screen} : cible ${t.width}×${t.height} « ${t.text} »`),
    ...audit.tinyText.map((t) => `${screen} : texte ${t.fontSize} px « ${t.text} »`),
    ...audit.axe
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${screen} : axe ${v.id} (${v.impact})`),
  ];
}

test('11. Panneau d’administration', async ({ page, context, browser, playwright }, testInfo) => {
  test.setTimeout(900_000);
  const project = testInfo.project.name;
  const baseURL = String((testInfo.project.use as { baseURL?: string }).baseURL);
  const run = uid();
  await useFreshIp(context, testInfo);
  /** Audited screens of this run, and the English found on them. */
  const screens: string[] = [];
  const english: string[] = [];
  const audit = async (p: Page, screen: string) => {
    await auditScreen(p, testInfo, screen);
    screens.push(screen);
    english.push(...(await englishOn(p)).map((t) => `${screen} : ${t}`));
  };
  /** A request context of its own (cookies, IP) for a client set up through the API. */
  let ipBlock = 0;
  const apiAs = () =>
    playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: {
        'X-Forwarded-For': `10.${project.startsWith('mobile') ? 4 : 3}.${(Date.now() >> 10) % 250}.${++ipBlock}`,
      },
    });

  // --- Window A: the shop owner, logged in through the builder's API (shares the window's cookies).
  const clientWin = await newWindow(browser, testInfo);
  const ca = clientWin.ctx.request;
  const owner = SAMPLES.ecommerce.owner;
  const ownerEmail = freshEmail(testInfo, 'adm-owner');
  const ownerId = (await register(ca, owner, ownerEmail)).id;
  const shop = await site(ca, `${SAMPLES.ecommerce.name} ${run}`, {
    pack: 'ecommerce',
    publish: true,
  });
  await orders(ca, shop.id, 8);
  const vitrine = await site(ca, `Atelier Couture ${run}`, { publish: true });
  const studio = await site(ca, `Studio Lumière ${run}`);
  const deleted = await site(ca, `Galerie Ancienne ${run}`);
  await ok(ca.delete(`/api/sites/${deleted.id}`), 204);
  const expired = await site(ca, `Kiosque Fermé ${run}`);
  await ok(ca.delete(`/api/sites/${expired.id}`), 204);
  await db(`UPDATE site SET deleted_at = now() - interval '31 days' WHERE id = $1`, [expired.id]);

  // A deleted account, whose site was deleted first (restore the account before the site).
  const goneApi = await apiAs();
  const goneEmail = freshEmail(testInfo, 'adm-gone');
  const goneName = `Paul Renard ${run}`;
  const goneId = (await register(goneApi, goneName, goneEmail)).id;
  const goneSite = await site(goneApi, `Menuiserie Renard ${run}`);
  await ok(goneApi.delete(`/api/sites/${goneSite.id}`), 204);
  await ok(goneApi.delete('/api/auth/account', { data: { password: E2E_PASSWORD } }), 204);
  await goneApi.dispose();

  // An account with no site (purged later), and one with the longest values.
  const emptyApi = await apiAs();
  const emptyEmail = freshEmail(testInfo, 'adm-vide');
  const emptyName = `Léa Martin ${run}`;
  const emptyId = (await register(emptyApi, emptyName, emptyEmail)).id;
  await emptyApi.dispose();
  const longApi = await apiAs();
  const longMail = longEmail(testInfo);
  const longName = `Établissements Rousseau-Delacroix et Fils ${run} `.padEnd(100, 'x');
  const longId = (await register(longApi, longName, longMail)).id;
  const longSite = await site(
    longApi,
    `Boulangerie-pâtisserie artisanale de la Grande Rue ${run} `.padEnd(100, 'y'),
    { publish: true },
  );
  await longApi.dispose();

  // --- The admin, written to the database (decision `admin-accounts`: no route creates one).
  const adminEmail = `e2e-admin-ck-${project}-${run}@${E2E_EMAIL_DOMAIN}`;
  await db(
    'INSERT INTO admin (id, email, password_hash, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, now(), now())',
    [adminEmail, await argon2.hash(ADMIN_PASSWORD, { type: argon2.argon2id })],
  );
  const adminId = (
    await db<{ id: string }>('SELECT id FROM admin WHERE email = $1', [adminEmail])
  )[0].id;
  /** A second admin window, logged in now: the password change (11.11) must end its session. */
  const other = await newWindow(browser, testInfo);

  try {
    await item(
      page,
      testInfo,
      '11.1',
      async () => {
        for (const path of ['/api/admin/admins', '/api/admin/auth/register', '/api/admin']) {
          const res = await page.request.post(path, {
            data: { email: `e2e-admin-x-${run}@${E2E_EMAIL_DOMAIN}`, password: ADMIN_PASSWORD },
          });
          expect([401, 404], path).toContain(res.status());
        }
        return 'aucune route ne crée d’administrateur (401/404) ; premier compte vérifié à l’étape 41 partie A sur une base jetable (siteforge_step41) : créé avec l’e-mail seul au journal, redémarrage sans effet, variable absente, e-mail invalide ou mot de passe de 11 caractères → avertissement, aucun compte, l’API démarre ; plus admin-bootstrap.service.spec.ts';
      },
      { serverOnly: true },
    );

    await item(page, testInfo, '11.2', async () => {
      // Nothing in the builder leads to /admin.
      await page.goto('/');
      await expect(page.getByRole('banner')).toBeVisible();
      const builderLinks = await page
        .locator('a[href]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
      expect(builderLinks.filter((h) => /(^|\/)admin(\/|$)/.test(h))).toEqual([]);

      await page.goto('/admin');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Espace administrateur' }),
      ).toBeVisible();
      // A client account doesn't open it, with the same message as a wrong password.
      await page.locator('#admin-email').fill(ownerEmail);
      await page.locator('#admin-password').fill(E2E_PASSWORD);
      await page.getByRole('button', { name: 'Se connecter' }).click();
      await expect(page.getByRole('alert')).toHaveText(ADMIN_MESSAGES.invalidCredentials);
      await page.locator('#admin-email').fill(adminEmail);
      await page.locator('#admin-password').fill('pas-le-bon-mot-de-passe');
      await page.getByRole('button', { name: 'Se connecter' }).click();
      await expect(page.getByRole('alert')).toHaveText(ADMIN_MESSAGES.invalidCredentials);

      // The sixth try in 15 minutes from one address with one e-mail: « Trop de tentatives ».
      const limited = await newWindow(browser, testInfo);
      try {
        await limited.page.goto('/admin');
        const unknown = `e2e-admin-inconnu-${run}@${E2E_EMAIL_DOMAIN}`;
        for (let i = 1; i <= 6; i++) {
          await limited.page.locator('#admin-email').fill(unknown);
          await limited.page.locator('#admin-password').fill(`mauvais-mot-de-passe-${i}`);
          const answer = limited.page.waitForResponse((r) =>
            r.url().includes('/api/admin/auth/login'),
          );
          await limited.page.getByRole('button', { name: 'Se connecter' }).click();
          const res = await answer;
          expect(res.status(), `essai ${i}`).toBe(i < 6 ? 401 : 429);
        }
        await expect(limited.page.getByRole('alert')).toHaveText(ADMIN_MESSAGES.tooManyAttempts);
        await audit(limited.page, 'c11-connexion-limite');
      } finally {
        await limited.ctx.close();
      }

      await page.locator('#admin-password').fill(ADMIN_PASSWORD);
      await page.getByRole('button', { name: 'Se connecter' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
      await adminLogin(other.page, adminEmail);
      return 'aucun lien vers /admin dans le créateur ; compte client et mauvais mot de passe → message générique ; sixième essai → 429 « Trop de tentatives… »';
    });

    await item(
      page,
      testInfo,
      '11.3',
      async () => {
        const cookie = (await context.cookies()).find((c) => c.name === 'sf_admin');
        expect(cookie, 'cookie sf_admin').toBeTruthy();
        expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/admin' });
        const hours = (cookie!.expires * 1000 - Date.now()) / 3_600_000;
        expect(hours).toBeGreaterThan(7.9);
        expect(hours).toBeLessThanOrEqual(8);
        expect(await page.evaluate(() => document.cookie)).not.toContain('sf_admin');
        const hash = createHash('sha256').update(cookie!.value).digest('hex');
        const rows = await db<{ token_hash: string }>(
          'SELECT token_hash FROM admin_session WHERE admin_id = $1',
          [adminId],
        );
        expect(rows.map((r) => r.token_hash)).toContain(hash);
        expect(JSON.stringify(rows)).not.toContain(cookie!.value);
        // The client's session opens no admin route, the admin's no client route.
        const clientCookie = (await clientWin.ctx.cookies()).find((c) => c.name === 'sf_session')!;
        const asClient = await page.request.get('/api/admin/overview', {
          headers: { Cookie: `sf_session=${clientCookie.value}` },
        });
        expect(asClient.status()).toBe(401);
        for (const path of ['/api/sites', '/api/dashboard', '/api/auth/me']) {
          const res = await page.request.get(path, {
            headers: { Cookie: `sf_admin=${cookie!.value}` },
          });
          expect(res.status(), path).toBe(401);
        }
        // After « Se déconnecter » (in a third window), its old session is refused.
        const third = await newWindow(browser, testInfo);
        try {
          await adminLogin(third.page, adminEmail);
          const token = (await third.ctx.cookies()).find((c) => c.name === 'sf_admin')!.value;
          await third.page.getByRole('button', { name: 'Se déconnecter' }).click();
          await expect(
            third.page.getByRole('heading', { level: 1, name: 'Espace administrateur' }),
          ).toBeVisible();
          const after = await page.request.get('/api/admin/auth/me', {
            headers: { Cookie: `sf_admin=${token}` },
          });
          expect(after.status()).toBe(401);
        } finally {
          await third.ctx.close();
        }
        return `HttpOnly, SameSite=Strict, Path=/api/admin, ${hours.toFixed(2)} h, absent de document.cookie ; SHA-256 seul en base ; client → admin 401, admin → client 401 ; session refusée après déconnexion (route par route : backend/test/admin-access.e2e-spec.ts)`;
      },
      { serverOnly: true },
    );
    // The next items need this window logged in, even if 11.2 stopped early.
    if ((await page.request.get('/api/admin/auth/me')).status() !== 200) {
      await adminLogin(page, adminEmail);
    }

    await item(page, testInfo, '11.4', async () => {
      await nav(page, 'Vue d’ensemble').click();
      await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
      for (const name of [
        'Suppressions en cours',
        'Dernières actions',
        'Inscriptions récentes',
        'Publications récentes',
      ]) {
        await expect(page.getByRole('heading', { name })).toBeVisible();
      }
      const main = page.getByRole('main');
      for (const tile of [
        'Clients',
        'Sites publiés',
        'Commandes · 30 jours',
        'En attente de purge',
      ]) {
        await expect(main.getByText(tile, { exact: true }).first()).toBeVisible();
      }
      const purges = page.getByRole('region', { name: 'Suppressions en cours' });
      await expect(purges.getByRole('button', { name: /^Restaurer/ }).first()).toBeVisible();
      await audit(page, 'c11-vue-ensemble');
      // The e-mail search opens « Clients » with the query.
      const box = page.locator('#overview-search');
      await box.fill(ownerEmail);
      await box.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`[?&]q=${encodeURIComponent(ownerEmail)}`));
      await settled(page, 'Liste des clients');
      await expect(page.getByRole('cell', { name: new RegExp(ownerEmail) })).toBeVisible();
      return 'quatre chiffres, quatre blocs, « Restaurer » dans « Suppressions en cours » ; la recherche ouvre « Clients » filtré';
    });

    await item(page, testInfo, '11.5', async () => {
      await nav(page, 'Clients').click();
      await settled(page, 'Liste des clients');
      const chips = page.getByRole('group', { name: /filtr|état/i });
      for (const chip of ['Tous', 'Actifs', 'Supprimés']) {
        await expect(
          chips.getByRole('button', { name: new RegExp(`^${chip}\\s*\\d+`) }),
        ).toBeVisible();
      }
      const paging = await page
        .getByText(/^(\d+ à \d+ sur \d+|0) clients$/)
        .first()
        .textContent();
      const rows = await page
        .getByRole('region', { name: 'Liste des clients' })
        .locator('tbody tr')
        .count();
      expect(rows).toBeLessThanOrEqual(25);
      await expect(page.getByRole('table')).not.toContainText('argon2');
      // Deleted accounts only.
      await chips.getByRole('button', { name: /^Supprimés/ }).click();
      await expect(page).toHaveURL(/state=deleted/);
      await search(page, '#client-search', goneEmail, 'Liste des clients');
      await expect(page.getByRole('cell', { name: new RegExp(goneEmail) })).toBeVisible();
      await expect(page.getByRole('table')).toContainText('Purge le');
      // On a phone the table scrolls in its box, not the page.
      const region = page.getByRole('region', { name: 'Liste des clients' });
      const sizes = await region.evaluate((el) => ({
        box: el.scrollWidth > el.clientWidth,
        page: document.documentElement.scrollWidth > window.innerWidth,
      }));
      expect(sizes.page).toBe(false);
      if (project.startsWith('mobile'))
        expect(sizes.box, 'le tableau défile dans sa boîte').toBe(true);
      await audit(page, 'c11-clients-supprimes');
      await page.getByRole('link', { name: new RegExp(`^${goneName}`) }).click();
      await expect(page.getByRole('heading', { level: 1, name: goneName })).toBeVisible();
      return `puces Tous / Actifs / Supprimés avec nombres ; « ${paging?.trim()} » (≤ 25 lignes) ; recherche par e-mail ; aucune empreinte ; ${project.startsWith('mobile') ? 'tableau défilant dans sa boîte, ' : ''}la ligne ouvre la fiche`;
    });

    await item(page, testInfo, '11.6', async () => {
      await page.goto(`/admin/clients/${ownerId}`);
      await expect(page.getByRole('heading', { level: 1, name: owner })).toBeVisible();
      await expect(
        page.getByText(/Ouverture de cette fiche inscrite dans le journal/),
      ).toBeVisible();
      const views = await db<{ n: string }>(
        `SELECT count(*) AS n FROM admin_action WHERE admin_id = $1 AND client_id = $2 AND action = 'client.view'`,
        [adminId, ownerId],
      );
      expect(Number(views[0].n)).toBeGreaterThanOrEqual(1);
      const main = page.getByRole('main');
      await expect(main).toContainText(shop.subdomain!);
      await expect(main).toContainText('Pas encore de sous-domaine');
      await expect(main).toContainText('Aucune action possible sur un brouillon.');
      await expect(main).toContainText('Délai de récupération dépassé.');
      await expect(main).toContainText('Jamais affiché');
      await expect(page.getByRole('heading', { name: /^Commandes/ })).toContainText('8');
      const ordersTable = page.getByRole('region', { name: 'Commandes du client' });
      await expect(ordersTable.locator('tbody tr')).toHaveCount(6);
      await audit(page, 'c11-fiche-client');
      const before = Number(
        (
          await db<{ n: string }>(
            `SELECT count(*) AS n FROM admin_action WHERE client_id = $1 AND details->>'part' = 'orders'`,
            [ownerId],
          )
        )[0].n,
      );
      await page.getByRole('button', { name: 'Afficher les 2 autres commandes' }).click();
      await expect(ordersTable.locator('tbody tr')).toHaveCount(8);
      const after = Number(
        (
          await db<{ n: string }>(
            `SELECT count(*) AS n FROM admin_action WHERE client_id = $1 AND details->>'part' = 'orders'`,
            [ownerId],
          )
        )[0].n,
      );
      expect(after).toBe(before + 1);
      await expect(page.getByRole('region', { name: 'Journal de ce client' })).toContainText(
        'Fiche consultée',
      );
      return 'client.view écrit à l’ouverture ; sites (statut, formule, sous-domaine, dates, domaine, commandes) ; 6 commandes puis « Afficher les 2 autres commandes » (journalisé) ; « Mot de passe : Jamais affiché » ; journal du client';
    });

    await item(page, testInfo, '11.7', async () => {
      await page.goto(`/admin/clients/${ownerId}`);
      await expect(page.getByRole('heading', { level: 1, name: owner })).toBeVisible();
      const opener = page.getByRole('button', { name: `Dépublier ${vitrine.name}` });
      await opener.click();
      const dialog = page.getByRole('dialog');
      await expect(
        dialog.getByRole('heading', { name: `Dépublier ${vitrine.subdomain} ?` }),
      ).toBeVisible();
      const reason = dialog.getByLabel('Motif, inscrit dans le journal (facultatif)');
      await expect(reason).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
      await opener.click();
      await reason.fill(`Contenu signalé ${run}`);
      await audit(page, 'c11-dialogue-depublier');
      await dialog.getByRole('button', { name: 'Dépublier le site' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'dépublié' })).toBeVisible();
      const res = await hostGet(vitrine.subdomain!);
      expect(res.status).toBe(404);
      expect(res.body).toContain('Site introuvable');
      const row = (
        await db<{ status: string; subdomain: string }>(
          'SELECT status, subdomain FROM site WHERE id = $1',
          [vitrine.id],
        )
      )[0];
      expect(row).toEqual({ status: 'draft', subdomain: vitrine.subdomain });
      const logged = await db<{ details: { reason?: string } }>(
        `SELECT details FROM admin_action WHERE site_id = $1 AND action = 'site.unpublish'`,
        [vitrine.id],
      );
      expect(logged.map((l) => l.details?.reason)).toEqual([`Contenu signalé ${run}`]);
      await nav(page, 'Sites').click();
      await search(page, '#site-search', vitrine.subdomain!, 'Liste des sites');
      await expect(page.getByRole('cell', { name: /Dépublié aujourd’hui/ }).first()).toBeVisible();
      return 'focus dans le motif, Échap ferme et rend le focus ; site public 404 « Site introuvable », sous-domaine gardé, motif au journal ; « Dépublié aujourd’hui » dans « Sites »';
    });

    await item(page, testInfo, '11.8', async () => {
      await page.goto(`/admin/clients/${ownerId}`);
      await expect(page.getByRole('heading', { level: 1, name: owner })).toBeVisible();
      await page.getByRole('button', { name: `Restaurer le site ${deleted.name}` }).click();
      await audit(page, 'c11-dialogue-restaurer-site');
      await page.getByRole('dialog').getByRole('button', { name: 'Restaurer le site' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'restauré' })).toBeVisible();
      const mine = (await ok<{ id: string; status: string }[]>(ca.get('/api/sites'))).find(
        (s) => s.id === deleted.id,
      );
      expect(mine?.status, 'brouillon chez le client').toBe('draft');
      // Past the window: no button, and the API refuses.
      await expect(
        page.getByRole('button', { name: `Restaurer le site ${expired.name}` }),
      ).toHaveCount(0);
      const late = await page.request.post(`/api/admin/sites/${expired.id}/restore`, { data: {} });
      expect(late.status()).toBe(404);

      // A deleted account: its site waits for the account, then « Restaurer le compte ».
      await page.goto(`/admin/clients/${goneId}`);
      await expect(page.getByRole('region', { name: 'Compte supprimé' })).toBeVisible();
      await expect(page.getByRole('main')).toContainText(
        'Restaurez d’abord le compte pour restaurer ce site.',
      );
      const first = await page.request.post(`/api/admin/sites/${goneSite.id}/restore`, {
        data: {},
      });
      expect(first.status()).toBe(409);
      await page.getByRole('button', { name: 'Restaurer le compte' }).click();
      await audit(page, 'c11-dialogue-restaurer-compte');
      await page.getByRole('dialog').getByRole('button', { name: 'Restaurer le compte' }).click();
      await expect(page.getByRole('region', { name: 'Compte supprimé' })).toBeHidden();
      const back = await apiAs();
      try {
        await ok(
          back.post('/api/auth/login', { data: { email: goneEmail, password: E2E_PASSWORD } }),
        );
        const sites = await ok<{ status: string }[]>(back.get('/api/sites'));
        expect(sites.every((s) => s.status === 'draft')).toBe(true);
      } finally {
        await back.dispose();
      }
      return 'site restauré → brouillon chez le client ; délai dépassé : pas de bouton, API 404 ; site d’un compte supprimé : « Restaurez d’abord le compte » (409) ; compte restauré → connexion possible, sites en brouillon';
    });

    await item(page, testInfo, '11.9', async () => {
      await page.goto(`/admin/clients/${ownerId}`);
      await page.getByRole('button', { name: 'Export RGPD' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(/Motif/).fill(`Demande d’accès ${run}`);
      await audit(page, 'c11-dialogue-export');
      const downloading = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Télécharger l’export' }).click();
      const download = await downloading;
      expect(download.suggestedFilename()).toBe(
        `siteforge-export-${ownerId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json`,
      );
      const fromPanel = JSON.parse(readFileSync(await download.path(), 'utf8')) as Record<
        string,
        unknown
      >;
      const own = await ok<Record<string, unknown>>(ca.get('/api/me/export'));
      const strip = ({ exportedAt: _e, ...rest }: Record<string, unknown>) => rest;
      expect(strip(fromPanel)).toEqual(strip(own));
      expect(JSON.stringify(fromPanel)).not.toMatch(/argon2|passwordHash|tokenHash|token_hash/);
      const logged = await db<{ details: { reason?: string; sites?: number } }>(
        `SELECT details FROM admin_action WHERE client_id = $1 AND action = 'client.export' ORDER BY created_at DESC LIMIT 1`,
        [ownerId],
      );
      expect(logged[0].details.reason).toBe(`Demande d’accès ${run}`);
      return `${download.suggestedFilename()} ; identique à « Télécharger mes données » (hors exportedAt) ; ni hachage ni jeton ; motif et ${logged[0].details.sites} sites au journal`;
    });

    await item(page, testInfo, '11.10', async () => {
      // A purged client: the purge deletes the client row (cascade); the log stays.
      await page.goto(`/admin/clients/${emptyId}`);
      await expect(page.getByRole('main')).toContainText('Aucun site.');
      await expect(page.getByRole('main')).toContainText('Aucune commande.');
      await audit(page, 'c11-fiche-sans-site');
      await db('DELETE FROM client WHERE id = $1', [emptyId]);

      await nav(page, 'Journal').click();
      await settled(page, 'Entrées du journal');
      const table = page.getByRole('table');
      const paging = await page
        .getByText(/^\d+ à \d+ sur \d+ entrées?$/)
        .first()
        .textContent();
      expect(await table.locator('tbody tr').count()).toBeLessThanOrEqual(25);
      // Filters: action, administrator, then the client by e-mail, name, subdomain and id.
      await page.locator('#action-filter').selectOption('site.unpublish');
      await page.locator('#admin-filter').selectOption(adminId);
      await search(page, '#target-filter', ownerEmail, 'Entrées du journal');
      await expect(table.locator('tbody tr')).toHaveCount(1);
      await expect(table).toContainText(`Motif : Contenu signalé ${run}`);
      await page.locator('#action-filter').selectOption('');
      for (const target of [owner, vitrine.subdomain!, ownerId.slice(0, 8)]) {
        await search(page, '#target-filter', target, 'Entrées du journal');
        await expect(table.getByText('Site dépublié', { exact: true }).first()).toBeVisible();
      }
      await search(page, '#target-filter', emptyId, 'Entrées du journal');
      await expect(table).toContainText('Client purgé');
      // The short id as `format.ts` shows it: the first and last 4 characters.
      await expect(table).toContainText(`Identifiant ${emptyId.slice(0, 4)}…${emptyId.slice(-4)}`);
      await audit(page, 'c11-journal-purge');
      return `« ${paging?.trim()} » (ordre : admin.e2e-spec.ts) ; filtres action, administrateur, e-mail, nom, sous-domaine, début d’identifiant ; client purgé → « Client purgé » et l’identifiant court`;
    });

    await item(page, testInfo, '11.13', async () => {
      const cp = clientWin.page;
      const openMySites = async () => {
        await cp.goto('/');
        await visible(cp.getByRole('button', { name: /^Mes sites/ })).click();
      };
      const card = (name: string) =>
        cp.locator('li').filter({ has: cp.getByRole('heading', { name }) });
      // Window A: the client deletes « Studio Lumière ».
      await openMySites();
      await card(studio.name).getByRole('button', { name: 'Supprimer', exact: true }).click();
      await cp.getByRole('dialog').getByRole('button', { name: 'Supprimer le site' }).click();
      await expect(cp.getByRole('region', { name: /Sites supprimés/ })).toContainText(studio.name);
      // Window B: the admin sees it with its purge date, and restores it.
      await page.goto(`/admin/clients/${ownerId}`);
      const adminCard = page.locator('article').filter({ hasText: studio.name });
      await expect(adminCard).toContainText(/Purge le \d/);
      await page.getByRole('button', { name: `Restaurer le site ${studio.name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Restaurer le site' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'restauré' })).toBeVisible();
      // Window A, after a reload: back among the sites, as a draft.
      await openMySites();
      await expect(card(studio.name)).toContainText('Brouillon');
      await expect(cp.getByRole('region', { name: /Sites supprimés/ })).toHaveCount(0);
      // Window B unpublishes the shop; window A sees a draft after a reload.
      await page.getByRole('button', { name: `Dépublier ${shop.name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Dépublier le site' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'dépublié' })).toBeVisible();
      await openMySites();
      await expect(card(shop.name)).toContainText('Brouillon');
      // The client's session held throughout; the journal shows both actions.
      await expect(cp.locator('#rauth-email')).toHaveCount(0);
      expect((await ca.get('/api/auth/me')).status()).toBe(200);
      await nav(page, 'Journal').click();
      await page.locator('#admin-filter').selectOption(adminId);
      await search(page, '#target-filter', ownerEmail, 'Entrées du journal');
      const table = page.getByRole('table');
      await expect(table.getByText('Restauration du site', { exact: true }).first()).toBeVisible();
      await expect(table.getByText('Site dépublié', { exact: true }).first()).toBeVisible();
      await expect(table).toContainText(shop.subdomain!);
      return 'A supprime → B voit « Purge le … » et restaure → A (rechargé) le revoit en brouillon ; B dépublie la boutique → A la voit en brouillon ; session du client gardée ; les deux actions au journal';
    });

    await item(page, testInfo, '11.14', async () => {
      // Keyboard only, from the login page to an action (a GDPR export).
      const kb = await newWindow(browser, testInfo);
      try {
        const k = kb.page;
        await k.goto('/admin');
        await tabTo(k, (el) => el.id === 'admin-email', 'champ E-mail');
        await k.keyboard.type(adminEmail);
        await tabTo(k, (el) => el.id === 'admin-password', 'champ Mot de passe');
        await k.keyboard.type(ADMIN_PASSWORD);
        await k.keyboard.press('Enter');
        await expect(k.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
        await tabTo(k, (el) => el.tag === 'a' && el.text === 'Clients', 'lien Clients');
        await k.keyboard.press('Enter');
        await expect(k.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
        await tabTo(k, (el) => el.id === 'client-search', 'recherche');
        await k.keyboard.type(ownerEmail);
        await k.keyboard.press('Enter');
        await settled(k, 'Liste des clients');
        await tabTo(k, (el) => el.tag === 'a' && el.text.startsWith(owner), 'ligne du client');
        await k.keyboard.press('Enter');
        await expect(k.getByRole('heading', { level: 1, name: owner })).toBeVisible();
        await tabTo(k, (el) => el.text === 'Export RGPD', 'bouton Export RGPD');
        await k.keyboard.press('Enter');
        await expect(k.getByRole('dialog')).toBeVisible();
        await k.keyboard.type('Demande au clavier');
        const downloading = k.waitForEvent('download');
        await tabTo(k, (el) => el.text === 'Télécharger l’export', 'Télécharger l’export', 10);
        await k.keyboard.press('Enter');
        expect((await downloading).suggestedFilename()).toMatch(/^siteforge-export-/);
      } finally {
        await kb.ctx.close();
      }
      // Each kind of dialog keeps the focus inside, closes on Escape and gives the focus back.
      await page.goto(`/admin/clients/${ownerId}`);
      await expect(page.getByRole('heading', { level: 1, name: owner })).toBeVisible();
      await checkDialog(page, page.getByRole('button', { name: 'Export RGPD' }), 'Export RGPD');
      await ok(ca.delete(`/api/sites/${studio.id}`), 204);
      await page.reload();
      await checkDialog(
        page,
        page.getByRole('button', { name: `Restaurer le site ${studio.name}` }),
        'Restaurer le site',
      );
      await ok(ca.post(`/api/sites/${studio.id}/restore`));
      await ok(ca.post(`/api/sites/${studio.id}/publish`));
      await page.reload();
      await checkDialog(
        page,
        page.getByRole('button', { name: `Dépublier ${studio.name}` }),
        'Dépublier',
      );
      await page.goto('/admin');
      const purges = page.getByRole('region', { name: 'Suppressions en cours' });
      await checkDialog(
        page,
        purges.getByRole('button', { name: /^Restaurer/ }).first(),
        'Restaurer (vue d’ensemble)',
      );
      // A fresh page: after a dialog the focus is back on its button, and Chromium starts the next
      // Tab from there even after a blur, so the skip link is checked from the top of the page.
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: 'Vue d’ensemble' })).toBeVisible();
      const reached = await checkFocusVisible(page, 'c11-vue-ensemble', 6);
      expect(reached[0]).toContain('Aller au contenu');
      return 'connexion → Clients → recherche → fiche → Export RGPD → téléchargement, au clavier seul ; 4 dialogues (<dialog> modal natif) : focus dedans, Tab et Maj+Tab (8 fois chacun) n’atteignent jamais la page derrière (après le dernier bouton, la barre du navigateur, puis retour dans le dialogue), Échap ferme, focus rendu au bouton';
    });

    await item(page, testInfo, '11.15', async () => {
      // Empty states.
      const none = `introuvable-${run}`;
      await nav(page, 'Clients').click();
      await search(page, '#client-search', none, 'Liste des clients');
      await expect(page.getByText('Aucun client ne correspond à cette recherche.')).toBeVisible();
      await audit(page, 'c11-clients-vide');
      await nav(page, 'Sites').click();
      await search(page, '#site-search', none, 'Liste des sites');
      await expect(page.getByText('Aucun site ne correspond à cette recherche.')).toBeVisible();
      await audit(page, 'c11-sites-vide');
      await nav(page, 'Journal').click();
      await search(page, '#target-filter', none, 'Entrées du journal');
      await expect(page.getByText('Aucune entrée pour ce filtre.')).toBeVisible();
      await audit(page, 'c11-journal-vide');
      // The longest values: a 254-character e-mail, 100-character names.
      expect(longMail).toHaveLength(254);
      await nav(page, 'Clients').click();
      await search(page, '#client-search', longMail, 'Liste des clients');
      await expect(
        page.getByRole('cell', { name: new RegExp(longMail.slice(0, 40)) }),
      ).toBeVisible();
      await audit(page, 'c11-clients-long');
      await page.goto(`/admin/clients/${longId}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(longName.slice(0, 40));
      await audit(page, 'c11-fiche-longue');
      // A dialog titled with the 254-character e-mail: the title wraps inside the dialog (T078).
      await page.getByRole('button', { name: 'Export RGPD' }).click();
      const dialogTitle = page.getByRole('dialog').getByRole('heading', { level: 2 });
      await expect(dialogTitle).toContainText(longMail.slice(-30));
      const titleOut = await dialogTitle.evaluate((el) => {
        const box = el.closest('dialog')!.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        return r.right > box.right + 1 || el.scrollWidth > el.clientWidth + 1;
      });
      expect(titleOut, 'titre du dialogue coupé avec un e-mail long').toBe(false);
      await audit(page, 'c11-dialogue-long');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await nav(page, 'Sites').click();
      await search(page, '#site-search', longSite.subdomain!, 'Liste des sites');
      await audit(page, 'c11-sites-long');
      await nav(page, 'Journal').click();
      await search(page, '#target-filter', longMail, 'Entrées du journal');
      await audit(page, 'c11-journal-long');
      await nav(page, 'Vue d’ensemble').click();
      await audit(page, 'c11-vue-ensemble-long');
      await page.getByRole('link', { name: 'Mot de passe' }).click();
      await audit(page, 'c11-mot-de-passe');
      const long = screens
        .filter((s) => /-(long|longue)$/.test(s))
        .flatMap((s) => findings(testInfo, s).filter((f) => /déborde|page de|élargie/.test(f)));
      expect(long, 'débordement avec les valeurs longues').toEqual([]);
      expect(english, 'texte en anglais ou valeur brute affichée').toEqual([]);
      return `listes vides (clients, sites, journal) et fiche sans site ni commande ; e-mail de 254 caractères (titre de dialogue compris) et noms de 100 : pas de débordement sur ${screens.filter((s) => /-(long|longue)$/.test(s)).length} écrans ; français partout (${screens.length} écrans, titres, aria-label, title, placeholder)`;
    });

    await item(page, testInfo, '11.11', async () => {
      await expect(
        page.getByRole('heading', { level: 1, name: 'Changer mon mot de passe' }),
      ).toBeVisible();
      const fill = async (current: string, next: string, confirm = next) => {
        await page.locator('#admin-current-password').fill(current);
        await page.locator('#admin-new-password').fill(next);
        await page.locator('#admin-confirm-password').fill(confirm);
        await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
      };
      await fill(ADMIN_PASSWORD, 'court-11car');
      await expect(page.getByRole('alert')).toHaveText(ADMIN_MESSAGES.newPasswordTooShort);
      await fill('pas-le-bon-mot-de-passe', ADMIN_NEW_PASSWORD);
      await expect(page.getByRole('alert')).toHaveText(ADMIN_MESSAGES.currentPasswordWrong);
      await audit(page, 'c11-mot-de-passe-erreur');
      expect((await other.page.request.get('/api/admin/auth/me')).status()).toBe(200);
      await fill(ADMIN_PASSWORD, ADMIN_NEW_PASSWORD);
      await expect(
        page.getByRole('status').filter({ hasText: 'Mot de passe changé' }),
      ).toBeVisible();
      expect((await other.page.request.get('/api/admin/auth/me')).status()).toBe(401);
      expect((await page.request.get('/api/admin/auth/me')).status()).toBe(200);
      const logged = await db(
        `SELECT 1 FROM admin_action WHERE admin_id = $1 AND action = 'admin.password'`,
        [adminId],
      );
      expect(logged).toHaveLength(1);
      return 'trop court et mauvais mot de passe actuel refusés (messages en français) ; changé : l’autre session fermée, celle-ci gardée, admin.password au journal';
    });

    await item(page, testInfo, '11.12', async () => {
      const all = screens.flatMap((s) => findings(testInfo, s));
      expect(all).toEqual([]);
      return `${screens.length} écrans du passage (dont dialogues, listes vides, valeurs longues, limite de connexion) : 0 débordement, 0 cible < 44 px, 0 texte < 12 px, 0 violation axe grave ou critique ; focus visible et « Aller au contenu » (11.14) ; écrans a01 à a09 : npm run e2e`;
    });
  } finally {
    await other.ctx.close();
    await clientWin.ctx.close();
    // Not matched by global-teardown (its domain is a subdomain of the test domain).
    await db('DELETE FROM client WHERE id = $1', [longId]);
  }
});

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  apiSites,
  closeDb,
  db,
  E2E_PASSWORD,
  freshEmail,
  item,
  logIn,
  logOut,
  openAuth,
  signUpAs,
  useFreshIp,
  visible,
} from './harness';

// Checklist section 1: inscription, connexion et RGPD.

test.afterAll(closeDb);

test('1. Inscription, connexion et RGPD', async ({ page, context }, testInfo) => {
  await useFreshIp(context, testInfo);
  const email = freshEmail(testInfo, 'compte');
  const name = 'Claire Martin';

  await item(page, testInfo, '1.2', async () => {
    await openAuth(page);
    await page.locator('#rauth-name').fill(name);
    await page.locator('#rauth-email').fill(email);
    await page.locator('#rauth-pw').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Créer mon compte et continuer' }).click();
    await expect(page.getByRole('alert')).toContainText('Vous devez accepter les CGU');
    for (const [link, hash, heading] of [
      ['Conditions générales d’utilisation', '#cgu', 'Conditions générales d’utilisation'],
      ['Politique de confidentialité', '#confidentialite', 'Politique de confidentialité'],
    ]) {
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        page.locator('#rauth-terms-links').getByRole('link', { name: link }).click(),
      ]);
      await popup.waitForLoadState();
      expect(popup.url()).toContain(hash);
      await expect(popup.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await popup.close();
    }
    await expect(page.locator('#rauth-name')).toHaveValue(name);
    await expect(page.locator('#rauth-email')).toHaveValue(email);
  });

  await item(page, testInfo, '1.1', async () => {
    await page.getByLabel('J’accepte les CGU et la Politique de confidentialité').check();
    await page.getByRole('button', { name: 'Créer mon compte et continuer' }).click();
    await expect(
      page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }),
    ).toBeVisible();
    await logOut(page);
    // Same e-mail again (different case): refused.
    await page.getByRole('tab', { name: 'Créer un compte' }).click();
    await page.locator('#rauth-name').fill('Autre');
    await page.locator('#rauth-email').fill(email.toUpperCase());
    await page.locator('#rauth-pw').fill(E2E_PASSWORD);
    await page.getByLabel('J’accepte les CGU et la Politique de confidentialité').check();
    await page.getByRole('button', { name: 'Créer mon compte et continuer' }).click();
    await expect(page.getByRole('alert')).toContainText('Un compte existe déjà');
    // Password under 8 characters: refused before the API.
    await page.locator('#rauth-email').fill(freshEmail(testInfo, 'court'));
    await page.locator('#rauth-pw').fill('court');
    await page.getByRole('button', { name: 'Créer mon compte et continuer' }).click();
    await expect(page.getByRole('alert')).toContainText('8');
    return 'doublon refusé (« Un compte existe déjà… »), mot de passe < 8 refusé';
  });

  await item(
    page,
    testInfo,
    '1.3',
    async () => {
      const [row] = await db<{
        password_hash: string;
        terms_accepted_at: Date | null;
        terms_version: string | null;
      }>('SELECT password_hash, terms_accepted_at, terms_version FROM client WHERE email = $1', [
        email,
      ]);
      expect(row, 'compte en base').toBeTruthy();
      expect(row.password_hash.startsWith('$argon2id$')).toBe(true);
      expect(row.terms_accepted_at).not.toBeNull();
      expect(row.terms_version).toBeTruthy();
      const keys = await page.evaluate(() => Object.keys(localStorage));
      return `hash $argon2id$, CGU ${row.terms_version} acceptées ; localStorage : [${keys.join(', ')}]`;
    },
    { serverOnly: true },
  );

  await logIn(page, email);
  await expect(page.locator('#rauth-email')).toBeHidden();

  await item(
    page,
    testInfo,
    '1.4',
    async () => {
      const cookie = (await context.cookies()).find((c) => c.name === 'sf_session');
      expect(cookie, 'cookie sf_session').toBeTruthy();
      expect(cookie?.httpOnly).toBe(true);
      expect(await page.evaluate(() => document.cookie)).not.toContain('sf_session');
      const sessions = await db<{ token_hash: string }>(
        'SELECT s.token_hash FROM session s JOIN client c ON c.id = s.client_id WHERE c.email = $1',
        [email],
      );
      expect(sessions.length).toBeGreaterThan(0);
      for (const s of sessions) {
        expect(s.token_hash).toMatch(/^[0-9a-f]{64}$/);
        expect(s.token_hash).not.toBe(cookie?.value);
      }
      return `HttpOnly=${cookie?.httpOnly}, SameSite=${cookie?.sameSite} ; ${sessions.length} session(s), SHA-256 seulement`;
    },
    { serverOnly: true },
  );

  await item(page, testInfo, '1.5', async () => {
    await page.reload();
    await expect(visible(page.getByRole('button', { name: /^Mes sites/ }))).toBeVisible();
    await expect(page.locator('#rauth-email')).toBeHidden();
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);
  });

  await item(page, testInfo, '1.6', async () => {
    await logOut(page);
    await logIn(page, email, 'mauvais-mot-de-passe');
    await expect(page.getByRole('alert')).toContainText(
      'Adresse e-mail ou mot de passe incorrect.',
    );
    await logIn(page, email);
    await expect(page.locator('#rauth-email')).toBeHidden();
  });

  await item(page, testInfo, '1.10', async () => {
    await visible(page.getByRole('button', { name: /^Mes sites/ })).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Télécharger mes données' }).first().click(),
    ]);
    const file = await download.path();
    const text = readFileSync(file, 'utf8');
    const data = JSON.parse(text) as Record<string, unknown>;
    expect(text).not.toMatch(/argon2|password|passwordHash|token/i);
    expect(JSON.stringify(data)).toContain(email);
    return `${download.suggestedFilename()} : clés ${Object.keys(data).join(', ')}`;
  });

  await item(page, testInfo, '1.7', async () => {
    await logOut(page);
    await page.goto('/');
    await visible(page.getByRole('button', { name: /^Mes sites/ })).click();
    await expect(page.locator('#rauth-email')).toBeVisible();
    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: 'Créer mon site' }).click();
    await page
      .getByRole('navigation', { name: 'Étapes de création du site' })
      .getByRole('button', { name: /Domaine/ })
      .click({ force: true });
    await expect(page.locator('#rauth-email')).toBeVisible();
  });

  await item(page, testInfo, '1.8', async () => {
    // A fresh IP: the logins above already drew on this IP + e-mail budget (5 per minute).
    await useFreshIp(context, testInfo);
    await openAuth(page);
    for (let i = 1; i <= 6; i += 1) {
      await logIn(page, email, `faux-${i}-motdepasse`);
      const alert = page.getByRole('alert');
      await expect(alert).toBeVisible();
      if (i < 6) await expect(alert).toContainText('incorrect');
      else await expect(alert).toContainText('Trop de tentatives');
    }
    return 'la 6e tentative affiche « Trop de tentatives… »';
  });

  await item(page, testInfo, '1.9', async () => {
    await useFreshIp(context, testInfo);
    await openAuth(page);
    await logIn(page, 'demo@siteforge.local', 'demo-siteforge');
    await expect(page.locator('#rauth-email')).toBeHidden();
    const sites = await apiSites(page);
    await logOut(page);
    return `${sites.length} site(s) sur le compte de démonstration`;
  });

  await item(page, testInfo, '1.11', async () => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo').getByRole('link', { name: /Démo hors ligne/ });
    await expect(footer).toHaveAttribute('href', /vanilla/);
    const link = visible(page.getByRole('link', { name: /Démo HTML\/JS/ }));
    const target = await link.getAttribute('target');
    const [demo] = await Promise.all([
      target === '_blank' ? page.waitForEvent('popup') : Promise.resolve(page),
      link.click(),
    ]);
    await demo.waitForLoadState();
    expect(demo.url()).toContain('/vanilla/');
    await expect(demo.getByText(/Démo hors ligne/).first()).toBeVisible();
    const keys = await demo.evaluate(() => Object.keys(localStorage));
    return `bandeau présent ; localStorage de la démo : [${keys.join(', ')}]`;
  });

  // Sign-up form with a plain helper, so the next sections can reuse `signUpAs`.
  void signUpAs;
});

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, test, type APIResponse, type Page, type TestInfo } from '@playwright/test';
import { CUSTOMER_MESSAGES, SHOP_PRIVACY_VERSION, TERMS_VERSION } from '@siteforge/shared';
import { auditScreen, E2E_EMAIL_DOMAIN, E2E_PASSWORD, SAMPLES, type ScreenAudit } from './flows';

// Step 28, part C (T058): a shop customer's « Mot de passe oublié ? ». The e2e API has no Brevo key,
// so each e-mail is written to e2e/.data/emails/ (decision `email-sender`): the test reads the link
// there, opens it, chooses a new password and logs in with it. Screens `28-…` at 375 and 1280 px,
// no serious or critical axe violation.

test.describe.configure({ mode: 'serial' });

const EMAILS_DIR = path.join(import.meta.dirname, '.data', 'emails');
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function ok(response: Promise<APIResponse>, status = 200) {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return res.json().catch(() => null);
}

async function audit(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await auditScreen(page, testInfo, screen);
  const file = path.join(
    import.meta.dirname,
    '.output',
    'screens',
    testInfo.project.name,
    `${screen}.json`,
  );
  const result = JSON.parse(readFileSync(file, 'utf8')) as ScreenAudit;
  const serious = result.axe.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect.soft(serious, `${screen}: ${JSON.stringify(serious, null, 1)}`).toEqual([]);
}

/** The reset link of the newest e-mail written for `to`. */
async function resetLinkFor(to: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      async () => {
        const files = (await readdir(EMAILS_DIR).catch(() => [] as string[]))
          .filter((name) => name.endsWith('.txt'))
          .sort()
          .reverse();
        for (const name of files) {
          const text = await readFile(path.join(EMAILS_DIR, name), 'utf8');
          if (!text.includes(`<${to}>`)) continue;
          link = /https?:\/\/\S+#reinitialiser=[A-Za-z0-9_-]{43}/.exec(text)?.[0] ?? '';
          return link;
        }
        return '';
      },
      { timeout: 15_000 },
    )
    .not.toBe('');
  return link;
}

test('mot de passe oublié : lien par e-mail, nouveau mot de passe, connexion', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const api = page.request;
  await ok(
    api.post('/api/auth/register', {
      data: {
        name: SAMPLES.ecommerce.owner,
        email: `e2e-mail28-${testInfo.project.name}-${unique()}@${E2E_EMAIL_DOMAIN}`,
        password: E2E_PASSWORD,
        acceptTerms: true,
        termsVersion: TERMS_VERSION,
      },
    }),
    201,
  );
  const sample = SAMPLES.ecommerce;
  const site = await ok(api.post('/api/sites', { data: { pack: 'ecommerce' } }), 201);
  await ok(
    api.patch(`/api/sites/${site.id}`, {
      data: {
        name: sample.name,
        activity: sample.activity,
        description: sample.description,
        email: sample.email,
        phone: sample.phone,
        city: sample.city,
      },
    }),
  );
  await ok(api.post('/api/generate-site', { data: { siteId: site.id } }));
  const published = await ok(api.post(`/api/sites/${site.id}/publish`));

  const shopper = await browser.newContext({
    baseURL: published.publicUrl as string,
    viewport: page.viewportSize() ?? undefined,
  });
  const shop = await shopper.newPage();
  const customerEmail = `client-${unique()}@example.fr`;
  // Through the builder's origin: Node doesn't resolve `*.localhost` on Windows (Chromium does).
  await ok(
    api.post(`/api/public/sites/${site.id}/account/signup`, {
      data: {
        firstName: 'Camille',
        lastName: 'Durand',
        email: customerEmail,
        phone: '06 12 34 56 78',
        password: 'ancien-motdepasse',
        acceptPrivacy: true,
        privacyVersion: SHOP_PRIVACY_VERSION,
      },
    }),
    201,
  );

  // --- « Mot de passe oublié ? »: the address typed in « Connexion » fills the window's field.
  await shop.goto('/connexion');
  await shop.locator('#sf-login-email').fill(customerEmail);
  await shop.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  const dialog = shop.getByRole('dialog', { name: 'Mot de passe oublié ?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Adresse e-mail')).toHaveValue(customerEmail);
  await dialog.getByRole('button', { name: 'Recevoir le lien' }).click();
  await expect(dialog.getByText(CUSTOMER_MESSAGES.resetSent)).toBeVisible();
  await audit(shop, testInfo, '28-mot-de-passe-oublie');
  await dialog.getByRole('button', { name: 'Fermer' }).last().click();

  // --- The e-mailed link: the new password card, the token gone from the address bar.
  const link = await resetLinkFor(customerEmail);
  expect(link.startsWith(`${published.publicUrl}/connexion#reinitialiser=`)).toBe(true);
  await shop.goto(link);
  const card = shop.locator('[data-sf-password-reset]');
  await expect(card.getByRole('heading', { name: 'Nouveau mot de passe' })).toBeVisible();
  await expect(shop.locator('[data-sf-auth-forms]')).toBeHidden();
  expect(new URL(shop.url()).hash).toBe('');
  await audit(shop, testInfo, '28-nouveau-mot-de-passe');
  await card.getByLabel('Nouveau mot de passe').fill('court');
  await card.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(card.getByRole('alert')).toBeVisible();
  await card.getByLabel('Nouveau mot de passe').fill('nouveau-motdepasse');
  await card.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(shop.getByText(CUSTOMER_MESSAGES.resetDone)).toBeVisible();
  await expect(card).toBeHidden();

  // --- The new password works; the used link doesn't any more.
  await shop.locator('#sf-login-email').fill(customerEmail);
  await shop.locator('#sf-login-password').fill('nouveau-motdepasse');
  await shop.getByRole('button', { name: 'Se connecter' }).click();
  await expect(shop).toHaveURL(/\/compte$/);
  // Off « Mon compte » first: without its cookie it sends itself to /connexion meanwhile.
  await shop.goto('about:blank');
  await shopper.clearCookies();
  await shop.goto(link);
  await card.getByLabel('Nouveau mot de passe').fill('troisieme-motdepasse');
  await card.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(card.getByRole('alert')).toContainText(CUSTOMER_MESSAGES.resetInvalid);
  await shopper.close();
});

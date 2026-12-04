import { expect, test, type Page } from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import { E2E_EMAIL_DOMAIN, E2E_PASSWORD, SAMPLES, visible } from './flows';

// T073: the wizard once kept showing « Étape 2 sur 8 » while the step strip pointed at step 6
// (a « Créateur » click followed at once by a step click), and once after a reload on step 7.
// The cause was `<AnimatePresence mode="wait">` around the main view in `App.tsx`, which could
// keep the outgoing view when the key changed again during its exit animation; it was removed.
// This test changes steps without waiting, several times, and after reloads, and checks every
// time that the step shown is the one the strip marks as current.

const stepNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Étapes de création du site' });

/** The number on the strip's current step, and the « Étape N sur 8 » shown in the content. */
async function stepsInView(page: Page): Promise<string> {
  const current = await stepNav(page).locator('[aria-current="step"]').first().innerText();
  const shown = await page
    .locator('p', { hasText: /^Étape \d sur 8/ })
    .allInnerTexts()
    .then((texts) => texts.map((t) => /^Étape (\d)/.exec(t)?.[1]).join(','));
  return `strip ${/\d/.exec(current)?.[0]} / shown ${shown}`;
}

async function expectStep(page: Page, step: number): Promise<void> {
  await expect
    .poll(() => stepsInView(page), { timeout: 8_000 })
    .toBe(`strip ${step} / shown ${step}`);
}

async function openBuilder(page: Page): Promise<void> {
  if (!(await stepNav(page).isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
}

test('the step shown always matches the step strip (T073)', async ({ page, context }, testInfo) => {
  test.setTimeout(6 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.73.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.ecommerce;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: `e2e-steps-${testInfo.project.name}-${id}@${E2E_EMAIL_DOMAIN}`,
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (await api.post('/api/sites', { data: { pack: 'ecommerce' } })).json()) as {
    id: string;
  };
  const info = await api.patch(`/api/sites/${site.id}`, {
    data: {
      name: sample.name,
      activity: sample.activity,
      description: sample.description,
      email: sample.email,
      phone: sample.phone,
      city: sample.city,
    },
  });
  expect(info.status(), await info.text()).toBe(200);
  const gen = await api.post('/api/generate-site', { data: { siteId: site.id } });
  expect(gen.status(), await gen.text()).toBe(200);

  // « Créateur » then a step at once, from the home page, as in the ticket.
  for (let round = 0; round < 8; round += 1) {
    await page.goto('/');
    await openBuilder(page);
    await stepNav(page)
      .getByRole('button', { name: /Aperçu direct/ })
      .click();
    await expectStep(page, 6);
  }

  // Several step clicks in a row without waiting for any of them.
  for (let round = 0; round < 4; round += 1) {
    for (const label of [/Pack/, /Aperçu direct/, /Domaine/, /Génération IA/, /Catalogue/]) {
      await stepNav(page).getByRole('button', { name: label }).click();
    }
    await expectStep(page, 7);
  }

  // A reload while on a step: the view comes back during the session restore.
  for (let round = 0; round < 4; round += 1) {
    await page.reload();
    await openBuilder(page);
    await expect(stepNav(page).locator('[aria-current="step"]')).toBeVisible();
    const current = await stepNav(page).locator('[aria-current="step"]').first().innerText();
    await expectStep(page, Number(/\d/.exec(current)?.[0]));
    await stepNav(page)
      .getByRole('button', { name: /Catalogue/ })
      .click();
    await expectStep(page, 7);
  }
});

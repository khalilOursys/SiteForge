import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import {
  DESIGN_BRIEF_EXAMPLES,
  DESIGN_MESSAGES,
  DESIGNS_PER_DAY,
  designLabel,
  STANDARD_DESIGN_LABEL,
  TERMS_VERSION,
} from '@siteforge/shared';
import { e2eDatabase } from './db';
import {
  auditScreen,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  SAMPLES,
  sitePreview,
  visible,
} from './flows';

// Step 44 (T090, decisions `design-at-creation` and `design-at-creation-mockup`): Step 5 offers
// « Design standard » / « Design sur mesure par l'IA » (pre-selected) before the first plan, with
// the description field and its examples. The custom choice generates the plan, then asks a
// design (the stub generator, with the API's browser checks: 15 to 20 s), shows the waiting panel
// and applies the design when it is ready; a refused request leaves the standard design with a
// French message. The other flows pick « Design standard » (`flows.ts`).

/** A logged-in client with one showcase site whose business info is complete, and no plan yet. */
async function siteWithoutPlan(
  api: APIRequestContext,
  testInfo: TestInfo,
  tag: string,
): Promise<string> {
  const sample = SAMPLES.vitrine;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: `e2e-${tag}-${testInfo.project.name}-${id}@${E2E_EMAIL_DOMAIN}`,
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  const site = (await (await api.post('/api/sites', { data: { pack: 'showcase' } })).json()) as {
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
  return site.id;
}

async function openStep5(page: Page): Promise<void> {
  await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Étapes de création du site' });
  if (!(await steps.isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
  await steps.getByRole('button', { name: /Génération IA/ }).click();
  await expect(page.getByRole('group', { name: 'Design du site' })).toBeVisible();
}

const customChoice = (page: Page) => page.getByRole('radio', { name: /^Design sur mesure/ });
const briefField = (page: Page) =>
  page.getByLabel('Décrivez le design que vous souhaitez (facultatif)');

test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.44.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
});

test('Step 5: a custom design at creation, applied when it is ready (T090)', async ({
  page,
}, testInfo) => {
  test.setTimeout(5 * 60_000);
  const api = page.request;
  const siteId = await siteWithoutPlan(api, testInfo, 'design-creation');
  await openStep5(page);

  // The AI's design is pre-selected; an example fills the field and the count follows.
  await expect(customChoice(page)).toBeChecked();
  await expect(page.getByRole('radio', { name: /^Design standard/ })).not.toBeChecked();
  const example = DESIGN_BRIEF_EXAMPLES[0];
  await page.getByRole('button', { name: example }).click();
  await expect(briefField(page)).toHaveValue(example);
  await expect(
    page.getByText(new RegExp(`^${example.length} / 2\\s000 caractères$`)),
  ).toBeVisible();
  await auditScreen(page, testInfo, '44-design-choice');

  // « Générer »: the plan, then the waiting panel; the preview can already be opened.
  await page.getByRole('button', { name: 'Générer mon site avec l’IA' }).click();
  await expect(page.getByText(DESIGN_MESSAGES.creating)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Ouvrir l’aperçu en direct →' })).toBeEnabled();
  await expect(customChoice(page)).toHaveCount(0);
  await auditScreen(page, testInfo, '44-design-waiting');

  // Ready: the design is the site's, with the client's description, and the choice stays gone.
  await expect(page.getByText(designLabel(1), { exact: true })).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText(DESIGN_MESSAGES.creating)).toBeHidden();
  const designs = await (await api.get(`/api/sites/${siteId}/designs`)).json();
  expect(designs).toMatchObject({ usedCount: 1, generating: false });
  expect(designs.activeDesignId).toBe(designs.designs[0].id);
  expect(designs.designs[0].brief).toBe(example);
  await auditScreen(page, testInfo, '44-design-ready');

  // « Régénérer le plan » asks no design; the preview shows the custom design (the stub's `dz`).
  const regenerated = page.waitForResponse((r) => r.url().includes('/api/generate-site'));
  await page.getByRole('button', { name: 'Régénérer le plan' }).click();
  expect((await regenerated).status()).toBe(200);
  await expect(page.getByText(DESIGN_MESSAGES.creating)).toBeHidden();
  expect((await (await api.get(`/api/sites/${siteId}/designs`)).json()).todayCount).toBe(1);
  await page.getByRole('button', { name: 'Ouvrir l’aperçu en direct →' }).click();
  await expect
    .poll(() =>
      sitePreview(page)
        .locator('body')
        .evaluate((body) => body.classList.contains('dz'))
        .catch(() => null),
    )
    .toBe(true);
});

test('Step 5: a refused design leaves the standard design, with a French message (T090)', async ({
  page,
}, testInfo) => {
  test.setTimeout(3 * 60_000);
  const db = await e2eDatabase();
  test.skip(!db, 'No database URL for the e2e API');
  const api = page.request;
  const siteId = await siteWithoutPlan(api, testInfo, 'design-fallback');
  // The day's designs used up (failed tries count): the request answers 429.
  for (let i = 0; i < DESIGNS_PER_DAY; i++) {
    await db!.query(
      "INSERT INTO site_design (id, site_id, status, source, model, failure_reason) VALUES (gen_random_uuid(), $1, 'failed', 'stub', 'stub', 'e2e step 44')",
      [siteId],
    );
  }
  await db!.end();

  await openStep5(page);
  await briefField(page).fill('Tout en noir et or, très épuré.');
  await page.getByRole('button', { name: 'Générer mon site avec l’IA' }).click();
  const alert = page.getByRole('alert').filter({ hasText: DESIGN_MESSAGES.standardFallback });
  await expect(alert).toContainText(DESIGN_MESSAGES.dailyLimit, { timeout: 60_000 });
  await expect(alert).toContainText(DESIGN_MESSAGES.retryInDesignTab);
  await expect(page.getByText(STANDARD_DESIGN_LABEL, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ouvrir l’aperçu en direct →' })).toBeEnabled();
  await auditScreen(page, testInfo, '44-design-fallback');
  const designs = await (await api.get(`/api/sites/${siteId}/designs`)).json();
  expect(designs).toMatchObject({ activeDesignId: null, usedCount: 0, generating: false });
});

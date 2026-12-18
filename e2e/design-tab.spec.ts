import { expect, test, type Page } from '@playwright/test';
import {
  confirmPriceText,
  DESIGN_MESSAGES,
  designLabel,
  extraDesignsToBillLabel,
  freeDesignsUsedLabel,
  SECTION_MODEL_LABELS,
  SECTION_MODEL_VARIANTS,
  STANDARD_DESIGN_LABEL,
  type SectionModel,
  TERMS_VERSION,
  type SiteDesignsResponse,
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

// Step 37 (T071): the Step 6 « Design » tab's custom designs (decisions `design-tab`,
// `custom-design-access`). With the stub generator, and the API's browser checks on (each design
// takes 15 to 20 s): a design made on request is applied to the preview, the client goes back to
// the standard template and to the design, and from the 4th design the confirmation modal comes
// first, with the extra design's price read from Stripe (step 47, T095). The 3 free designs are set
// in the database to keep the run short.

/** A custom design's row in the tab's list. */
const designRow = (page: Page, label: string) =>
  page.getByRole('list', { name: 'Designs disponibles' }).getByRole('listitem').filter({
    hasText: label,
  });

/** The stub's designs put `dz` on the page's `<body>` (`backend/src/designs/stub/`). */
const previewHasCustomDesign = (page: Page) =>
  sitePreview(page)
    .locator('body')
    .evaluate((body) => body.classList.contains('dz'))
    // The frame reloads after each change: a read during the reload is tried again by the poll.
    .catch(() => null);

async function openDesignTab(page: Page): Promise<void> {
  await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Étapes de création du site' });
  if (!(await steps.isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
  await steps.getByRole('button', { name: /Aperçu direct/ }).click();
  await page.getByRole('tab', { name: 'Design' }).click();
  await expect(page.getByRole('heading', { name: 'Design du site' })).toBeVisible();
}

test('Step 6 « Design »: a custom design on request, used, and back (T071)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(8 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.37.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.vitrine;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: `e2e-design-${testInfo.project.name}-${id}@${E2E_EMAIL_DOMAIN}`,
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
  const gen = await api.post('/api/generate-site', { data: { siteId: site.id } });
  expect(gen.status(), await gen.text()).toBe(200);

  // A new site uses its sector's standard template.
  await openDesignTab(page);
  await expect(
    designRow(page, STANDARD_DESIGN_LABEL).getByText('Utilisé', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(freeDesignsUsedLabel(0))).toBeVisible();
  await expect.poll(() => previewHasCustomDesign(page)).toBe(false);
  await auditScreen(page, testInfo, '37-design-tab');

  // « Générer un design avec l'IA » with a wish: the waiting state, then the design, applied.
  await page
    .getByLabel('Décrivez le design que vous souhaitez (facultatif)')
    .fill('plus moderne, très aéré');
  await page.getByRole('button', { name: 'Générer un design avec l’IA' }).click();
  await expect(page.getByText(DESIGN_MESSAGES.generating)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Création en cours…' })).toBeDisabled();
  await auditScreen(page, testInfo, '37-design-generation');
  const first = designRow(page, designLabel(1));
  await expect(first.getByText('Utilisé', { exact: true })).toBeVisible({ timeout: 150_000 });
  await expect(first.getByText('Souhait : plus moderne, très aéré')).toBeVisible();
  await expect(page.getByText(freeDesignsUsedLabel(1))).toBeVisible();
  await expect.poll(() => previewHasCustomDesign(page)).toBe(true);
  await auditScreen(page, testInfo, '37-design-ready');

  // Step 51 (T102): under the design, the hero and services are drawn by section models, picked
  // from tiles (a radio group); the design set one of each. Arrow keys move the choice, the
  // preview follows at once, the autosave keeps it.
  const heroModel = async () => {
    const plan = (await (await api.get(`/api/sites/${site.id}/plan`)).json()) as {
      plan: { pages: { sections: { type: string; model?: string }[] }[] };
    };
    return plan.plan.pages[0].sections.find((s) => s.type === 'hero')?.model ?? null;
  };
  const picked = await heroModel();
  expect(SECTION_MODEL_VARIANTS.hero).toContain(picked);
  const heroPicker = page.getByRole('group', { name: /^Accueil : modèle/ });
  await expect(heroPicker.getByRole('radio')).toHaveCount(SECTION_MODEL_VARIANTS.hero.length);
  await expect(
    page.getByRole('group', { name: /^Services : modèle/ }).getByRole('radio'),
  ).toHaveCount(SECTION_MODEL_VARIANTS.services.length);
  const current = heroPicker.getByRole('radio', {
    name: SECTION_MODEL_LABELS.hero[picked as SectionModel<'hero'>],
  });
  await expect(current).toBeChecked();
  const index = SECTION_MODEL_VARIANTS.hero.indexOf(picked as SectionModel<'hero'>);
  const next = SECTION_MODEL_VARIANTS.hero[(index + 1) % SECTION_MODEL_VARIANTS.hero.length];
  await current.focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    heroPicker.getByRole('radio', { name: SECTION_MODEL_LABELS.hero[next] }),
  ).toBeChecked();
  await expect(heroPicker).toHaveAccessibleName(
    `Accueil : modèle « ${SECTION_MODEL_LABELS.hero[next]} »`,
  );
  await expect
    .poll(() =>
      sitePreview(page)
        .locator('section[data-sf-variant]')
        .first()
        .getAttribute('data-sf-variant')
        .catch(() => null),
    )
    .toBe(next);
  await expect.poll(heroModel, { timeout: 10_000 }).toBe(next);
  await auditScreen(page, testInfo, '51-section-models');

  // The services' model, picked with a click on its tile.
  const servicesModel = async () => {
    const plan = (await (await api.get(`/api/sites/${site.id}/plan`)).json()) as {
      plan: { pages: { sections: { type: string; model?: string }[] }[] };
    };
    return plan.plan.pages[0].sections.find((s) => s.type === 'services')?.model ?? null;
  };
  const servicesBefore = await servicesModel();
  expect(SECTION_MODEL_VARIANTS.services).toContain(servicesBefore);
  const service = SECTION_MODEL_VARIANTS.services.find((m) => m !== servicesBefore)!;
  const servicesPicker = page.getByRole('group', { name: /^Services : modèle/ });
  await servicesPicker
    .locator('label')
    .filter({ hasText: SECTION_MODEL_LABELS.services[service] })
    .click();
  await expect(
    servicesPicker.getByRole('radio', { name: SECTION_MODEL_LABELS.services[service] }),
  ).toBeChecked();
  await expect
    .poll(() =>
      sitePreview(page)
        .locator(`section[data-sf-variant="${service}"]`)
        .count()
        .catch(() => 0),
    )
    .toBeGreaterThan(0);
  await expect.poll(servicesModel, { timeout: 10_000 }).toBe(service);

  // Both kept after a reload, and in the published site (the publish snapshot).
  await page.reload();
  await openDesignTab(page);
  await expect(
    page
      .getByRole('group', { name: /^Accueil : modèle/ })
      .getByRole('radio', { name: SECTION_MODEL_LABELS.hero[next] }),
  ).toBeChecked();
  await expect(
    page
      .getByRole('group', { name: /^Services : modèle/ })
      .getByRole('radio', { name: SECTION_MODEL_LABELS.services[service] }),
  ).toBeChecked();
  const pub = await api.post(`/api/sites/${site.id}/publish`);
  expect(pub.status(), await pub.text()).toBeLessThan(300);
  const { publicUrl } = (await (await api.get(`/api/sites/${site.id}`)).json()) as {
    publicUrl: string;
  };
  const published = await context.newPage();
  expect((await published.goto(publicUrl))?.status()).toBe(200);
  await expect(published.locator('section[data-sf-variant]').first()).toHaveAttribute(
    'data-sf-variant',
    next,
  );
  await expect(published.locator(`section[data-sf-variant="${service}"]`).first()).toBeVisible();
  await published.close();

  // Back to the standard template, then to the design: the preview follows at once.
  await page.getByRole('button', { name: 'Utiliser le design standard du secteur' }).click();
  await expect(
    designRow(page, STANDARD_DESIGN_LABEL).getByText('Utilisé', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => previewHasCustomDesign(page)).toBe(false);
  await expect
    .poll(
      async () => (await (await api.get(`/api/sites/${site.id}/designs`)).json()).activeDesignId,
    )
    .toBeNull();
  await page.getByRole('button', { name: `Utiliser le ${designLabel(1)}` }).click();
  await expect(first.getByText('Utilisé', { exact: true })).toBeVisible();
  await expect.poll(() => previewHasCustomDesign(page)).toBe(true);

  // The free designs used up: the next one asks for a confirmation first.
  const db = await e2eDatabase();
  test.skip(!db, 'No database URL for the e2e API');
  await db!.query('UPDATE site SET custom_design_count = 3 WHERE id = $1', [site.id]);
  await db!.end();
  await openDesignTab(page);
  await expect(page.getByText(freeDesignsUsedLabel(3))).toBeVisible();
  const designs = (await (
    await api.get(`/api/sites/${site.id}/designs`)
  ).json()) as SiteDesignsResponse;
  expect(designs.needsConfirmation).toBe(true);
  const generateButton = page.getByRole('button', { name: 'Générer un design avec l’IA' });
  const price = designs.extraPrice;
  if (!price) {
    // No `STRIPE_PRICE_EXTRA_DESIGN` for the e2e API: refused, never generated for free.
    expect(designs.extraRefusal).toBe('unavailable');
    await expect(page.getByText(DESIGN_MESSAGES.extraRefused.unavailable)).toBeVisible();
    await expect(generateButton).toBeDisabled();
    return;
  }
  await generateButton.click();
  const modal = page.getByRole('dialog', { name: DESIGN_MESSAGES.confirmTitle });
  await expect(modal).toContainText(DESIGN_MESSAGES.confirmText);
  await expect(modal).toContainText(confirmPriceText(price));
  await expect(modal).toContainText(DESIGN_MESSAGES.confirmNotCharged);
  await auditScreen(page, testInfo, '37-design-confirm');
  // « Annuler » starts nothing.
  await modal.getByRole('button', { name: 'Annuler' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByText(DESIGN_MESSAGES.generating)).toBeHidden();
  await generateButton.click();
  await modal.getByRole('button', { name: DESIGN_MESSAGES.confirmButton }).click();
  const second = designRow(page, designLabel(2));
  await expect(second.getByText('Utilisé', { exact: true })).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText('4 designs créés au total')).toBeVisible();
  // The extra design waits for the first « Payer » (never published site, `paid-design-trial`).
  const toBill = extraDesignsToBillLabel({
    toBill: 1,
    toBillCents: price.amountCents,
    invoiced: 0,
    paid: 0,
    unitAmountCents: price.amountCents,
    currency: price.currency,
  })!;
  await expect(page.getByText(toBill)).toBeVisible();
  await auditScreen(page, testInfo, '47-design-a-facturer');
});

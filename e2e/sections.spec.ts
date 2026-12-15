import { expect, test, type Page } from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import {
  auditScreen,
  E2E_EMAIL_DOMAIN,
  E2E_PASSWORD,
  SAMPLES,
  sitePreview,
  visible,
} from './flows';

// Step 21 (T043): Step 6's « Sections du site » list. With the stub generator: a section moves
// with « Monter » / « Descendre » (decision `reorder-ux`; the preview's menu follows, decision
// `section-order`), is deleted after the confirmation and added back from « Ajouter une
// section », which offers only the missing types (decision `section-one-per-type`). The order is
// read back from the API, so it was saved.

/** The page menu's labels in the preview frame (hidden behind « Menu » at 375 px: read as text). */
const previewMenu = (page: Page) =>
  sitePreview(page)
    .locator('nav.sf-nav a')
    .evaluateAll((links) => links.map((a) => a.textContent?.trim() ?? ''))
    // The frame reloads after each change: a read during the reload is tried again by the poll.
    .catch(() => null);

const listLabels = (page: Page) =>
  page
    .getByRole('region', { name: 'Sections du site' })
    .getByRole('listitem')
    .evaluateAll((items) => items.map((li) => li.querySelector('p')?.textContent?.trim() ?? ''));

test('Step 6 « Sections du site »: move, delete and add a section (T043)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(3 * 60_000);
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.21.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.vitrine;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: `e2e-sections-${testInfo.project.name}-${id}@${E2E_EMAIL_DOMAIN}`,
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
  const savedTypes = async () => {
    const res = await api.get(`/api/sites/${site.id}/plan`);
    const plan = (await res.json()).plan as { pages: { sections: { type: string }[] }[] };
    return plan.pages[0].sections.map((s) => s.type);
  };
  expect(await savedTypes()).toEqual(['hero', 'about', 'services', 'contact', 'footer']);

  await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Étapes de création du site' });
  if (!(await steps.isVisible())) {
    await visible(page.getByRole('button', { name: 'Créateur', exact: true })).click();
  }
  await steps.getByRole('button', { name: /Aperçu direct/ }).click();
  await page.getByRole('tab', { name: 'Textes' }).click();
  const list = page.getByRole('region', { name: 'Sections du site' });
  await expect(list).toBeVisible();
  await expect
    .poll(() => listLabels(page))
    .toEqual(['1. Accueil', '2. À propos', '3. Services', '4. Contact', '5. Pied de page']);
  await expect(list.getByRole('button', { name: 'Monter la section « Accueil »' })).toBeDisabled();
  await expect(
    list.getByRole('button', { name: 'Descendre la section « Contact »' }),
  ).toBeDisabled();
  await expect
    .poll(() => previewMenu(page))
    .toEqual(['Accueil', 'À propos', 'Services', 'Contact']);
  await auditScreen(page, testInfo, '21-sections-list');

  // « Descendre » on « À propos », with the keyboard: saved, the preview's menu follows, and the
  // focus stays on the moved section's button.
  await list.getByRole('button', { name: 'Descendre la section « À propos »' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(savedTypes).toEqual(['hero', 'services', 'about', 'contact', 'footer']);
  await expect
    .poll(() => previewMenu(page))
    .toEqual(['Accueil', 'Services', 'À propos', 'Contact']);
  await expect(
    list.getByRole('button', { name: 'Descendre la section « À propos »' }),
  ).toBeFocused();

  // « Supprimer » asks first; then the section is gone, and its type can be added again.
  await list.getByRole('button', { name: 'Supprimer la section « À propos »' }).click();
  await page.getByRole('button', { name: 'Supprimer la section', exact: true }).click();
  await expect.poll(savedTypes).toEqual(['hero', 'services', 'contact', 'footer']);
  await expect.poll(() => previewMenu(page)).toEqual(['Accueil', 'Services', 'Contact']);
  const picker = list.getByLabel('Ajouter une section');
  await expect(picker.locator('option')).toHaveText(['À propos']);

  await list.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect.poll(savedTypes).toEqual(['hero', 'services', 'contact', 'about', 'footer']);
  await expect(list.getByText('Le site a déjà une section de chaque type.')).toBeVisible();
  // The new section opens in the editor with its starting text.
  await expect(page.getByRole('heading', { name: 'Section : À propos' })).toBeVisible();
  await expect
    .poll(() => previewMenu(page))
    .toEqual(['Accueil', 'Services', 'Contact', 'À propos']);
  await auditScreen(page, testInfo, '21-sections-added');
});

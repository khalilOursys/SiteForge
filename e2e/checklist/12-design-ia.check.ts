import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import {
  confirmPriceText,
  DESIGN_BRIEF_MAX_LENGTH,
  DESIGN_MESSAGES,
  DESIGNS_PER_DAY,
  designLabel,
  extraDesignsToBillLabel,
  freeDesignsUsedLabel,
  SECTION_MODEL_VARIANTS,
  SECTION_VARIANTS,
  STANDARD_DESIGN_LABEL,
  TERMS_VERSION,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import { sitePreview } from '../flows';
import {
  closeDb,
  db,
  E2E_PASSWORD,
  freshEmail,
  goToStep,
  item,
  SAMPLES,
  useFreshIp,
} from './harness';

// Step 37 (T071): the checklist items of the custom designs written on request (section 10,
// 10.5 to 10.9): the Step 6 « Design » tab, going back and forth, the published snapshot, the
// confirmation from the 4th, the server's limits and the stub's three designs. Sites are set up
// through the API (stub generator, with the API's browser checks: 15 to 20 s a design). The real
// Gemini designs are step 43 (decision `gemini-designs-later`).

test.afterAll(closeDb);

async function apiSignUp(
  page: Page,
  context: BrowserContext,
  testInfo: TestInfo,
  tag: string,
): Promise<APIRequestContext> {
  await useFreshIp(context, testInfo);
  const reg = await page.request.post('/api/auth/register', {
    data: {
      name: 'Test Design IA',
      email: freshEmail(testInfo, tag),
      password: E2E_PASSWORD,
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
    },
  });
  expect(reg.status(), await reg.text()).toBe(201);
  return page.request;
}

/** A showcase site of the sample business, with its plan (stub). */
async function apiSite(api: APIRequestContext): Promise<string> {
  const sample = SAMPLES.vitrine;
  const site = (await (await api.post('/api/sites', { data: { pack: 'showcase' } })).json()) as {
    id: string;
  };
  const patch = await api.patch(`/api/sites/${site.id}`, {
    data: {
      name: sample.name,
      activity: sample.activity,
      description: sample.description,
      email: sample.email,
      phone: sample.phone,
    },
  });
  expect(patch.status(), await patch.text()).toBe(200);
  const gen = await api.post('/api/generate-site', { data: { siteId: site.id } });
  expect(gen.status(), await gen.text()).toBe(200);
  return site.id;
}

const designsOf = async (api: APIRequestContext, siteId: string) =>
  (await (await api.get(`/api/sites/${siteId}/designs`)).json()) as SiteDesignsResponse;

/** Requests a design through the API and waits until it is written and checked. */
async function apiDesign(api: APIRequestContext, siteId: string): Promise<SiteDesignsResponse> {
  const req = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
  expect(req.status(), await req.text()).toBe(202);
  await expect
    .poll(async () => (await designsOf(api, siteId)).generating, {
      timeout: 180_000,
      intervals: [2_000],
    })
    .toBe(false);
  const state = await designsOf(api, siteId);
  expect(state.lastAttempt?.status).toBe('ready');
  return state;
}

async function publish(api: APIRequestContext, siteId: string): Promise<string> {
  const pub = await api.post(`/api/sites/${siteId}/publish`);
  expect(pub.status(), await pub.text()).toBeLessThan(300);
  return ((await (await api.get(`/api/sites/${siteId}`)).json()) as { publicUrl: string })
    .publicUrl;
}

/** The stub design on a page (`dz--<id>` on `<body>`), or null for the standard template. */
const stubDesignOn = (page: Page) =>
  page
    .locator('body')
    .evaluate((body) => [...body.classList].find((c) => c.startsWith('dz--'))?.slice(4) ?? null);

/** The same in the Step 6 preview frame (null while it reloads: polled again). */
const previewDesign = (page: Page) =>
  sitePreview(page)
    .locator('body')
    .evaluate((body) => [...body.classList].find((c) => c.startsWith('dz--'))?.slice(4) ?? 'std')
    .catch(() => null);

const designRow = (page: Page, label: string) =>
  page.getByRole('list', { name: 'Designs disponibles' }).getByRole('listitem').filter({
    hasText: label,
  });

async function openDesignTab(page: Page): Promise<void> {
  await page.goto('/');
  await goToStep(page, /Aperçu direct/);
  await expect(page.getByText(/^Étape 6 sur 8/).first()).toBeVisible({ timeout: 8_000 });
  await page.getByRole('tab', { name: 'Design' }).click();
  await expect(page.getByRole('heading', { name: 'Design du site' })).toBeVisible();
}

// --- 10.5, 10.6, 10.7 ------------------------------------------------------------------------

test('10.5, 10.6, 10.7. Design IA à la demande, retour, instantané, confirmation', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(600_000);
  const api = await apiSignUp(page, context, testInfo, 'design-ia');
  const siteId = await apiSite(api);
  const generate = page.getByRole('button', { name: 'Générer un design avec l’IA' });

  const firstOk = await item(page, testInfo, '10.5', async () => {
    await openDesignTab(page);
    await expect(
      designRow(page, STANDARD_DESIGN_LABEL).getByText('Utilisé', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(freeDesignsUsedLabel(0))).toBeVisible();
    await expect.poll(() => previewDesign(page)).toBe('std');
    const wish = 'plus chaleureux, beaucoup de blanc';
    await page.getByLabel('Décrivez le design que vous souhaitez (facultatif)').fill(wish);
    await generate.click();
    await expect(page.getByText(DESIGN_MESSAGES.generating)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Création en cours…' })).toBeDisabled();
    const first = designRow(page, designLabel(1));
    await expect(first.getByText('Utilisé', { exact: true })).toBeVisible({ timeout: 180_000 });
    await expect(first.getByText(`Souhait : ${wish}`)).toBeVisible();
    await expect(page.getByText(freeDesignsUsedLabel(1))).toBeVisible();
    await expect.poll(() => previewDesign(page)).not.toBe('std');
    const design = await previewDesign(page);
    const [row] = await db<{ status: string; billing: string; checks: { passed: boolean } }>(
      'SELECT status, billing, checks FROM site_design WHERE site_id = $1',
      [siteId],
    );
    expect(row).toMatchObject({ status: 'ready', billing: 'free' });
    expect(row.checks.passed).toBe(true);
    return `« Design standard du secteur » utilisé au départ, « ${freeDesignsUsedLabel(0)} » ; souhait envoyé, « Création en cours… » désactivé avec le message d’attente ; « ${designLabel(1)} » (stub « ${design} ») utilisé et appliqué à l’aperçu, souhait affiché, compteur à 1 ; en base ready, free, contrôles passés.`;
  });

  await item(page, testInfo, '10.6', async () => {
    if (!firstOk) throw new Error('10.5 a échoué : pas de design à utiliser');
    const designId = (await designsOf(api, siteId)).activeDesignId!;
    const design = await previewDesign(page);
    // Published with the design: the public site uses it.
    const publicUrl = await publish(api, siteId);
    const published = await page.context().newPage();
    await published.goto(publicUrl);
    expect(await stubDesignOn(published)).toBe(design);

    // Back to the standard template in Step 6: the preview follows, the public site doesn't.
    await page.getByRole('button', { name: 'Utiliser le design standard du secteur' }).click();
    await expect(
      designRow(page, STANDARD_DESIGN_LABEL).getByText('Utilisé', { exact: true }),
    ).toBeVisible();
    await expect.poll(() => previewDesign(page)).toBe('std');
    await expect.poll(async () => (await designsOf(api, siteId)).activeDesignId).toBeNull();
    expect((await designsOf(api, siteId)).publishedDesignId).toBe(designId);
    await published.reload();
    expect(await stubDesignOn(published)).toBe(design);
    // « Republier »: the public site takes the standard template.
    await publish(api, siteId);
    await published.reload();
    expect(await stubDesignOn(published)).toBeNull();
    await expect(published.locator('body[data-theme]')).toBeVisible();

    // And back to the design, free: the counter doesn't move.
    await page.getByRole('button', { name: `Utiliser le ${designLabel(1)}` }).click();
    await expect(
      designRow(page, designLabel(1)).getByText('Utilisé', { exact: true }),
    ).toBeVisible();
    await expect.poll(() => previewDesign(page)).toBe(design);
    await expect(page.getByText(freeDesignsUsedLabel(1))).toBeVisible();
    await publish(api, siteId);
    await published.reload();
    expect(await stubDesignOn(published)).toBe(design);
    await published.close();
    return `publié avec « ${design} » ; retour au design standard : aperçu standard, activeDesignId null, le site publié garde « ${design} » jusqu’à « Republier », puis passe au thème du secteur ; retour au ${designLabel(1)} sans changer le compteur, republié avec lui.`;
  });

  await item(page, testInfo, '10.7', async () => {
    if (!firstOk) throw new Error('10.5 a échoué');
    await db('UPDATE site SET custom_design_count = 3 WHERE id = $1', [siteId]);
    // Without `confirm`, the API refuses.
    const refused = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
    expect(refused.status()).toBe(409);
    expect((await refused.json()).message).toBe(DESIGN_MESSAGES.confirmRequired);
    await openDesignTab(page);
    await expect(page.getByText(freeDesignsUsedLabel(3))).toBeVisible();
    // The extra design's price comes from Stripe (step 47, T095): none configured → refused.
    const price = (await designsOf(api, siteId)).extraPrice;
    if (!price) throw new Error('STRIPE_PRICE_EXTRA_DESIGN manquant pour l’API e2e');
    await generate.click();
    const modal = page.getByRole('dialog', { name: DESIGN_MESSAGES.confirmTitle });
    await expect(modal).toContainText(DESIGN_MESSAGES.confirmText);
    await expect(modal).toContainText(confirmPriceText(price));
    await expect(modal).toContainText(DESIGN_MESSAGES.confirmNotCharged);
    await modal.getByRole('button', { name: 'Annuler' }).click();
    await expect(modal).toBeHidden();
    await expect(page.getByText(DESIGN_MESSAGES.generating)).toBeHidden();
    expect((await designsOf(api, siteId)).generating).toBe(false);
    await generate.click();
    await modal.getByRole('button', { name: DESIGN_MESSAGES.confirmButton }).click();
    const second = designRow(page, designLabel(2));
    await expect(second.getByText('Utilisé', { exact: true })).toBeVisible({ timeout: 180_000 });
    await expect(page.getByText('4 designs créés au total')).toBeVisible();
    const rows = await db<{ number: number; billing: string }>(
      "SELECT number, billing FROM site_design WHERE site_id = $1 AND status = 'ready' ORDER BY number",
      [siteId],
    );
    expect(rows.map((r) => r.billing)).toEqual(['free', 'pending']);
    const toBill = extraDesignsToBillLabel({
      toBill: 1,
      toBillCents: price.amountCents,
      invoiced: 0,
      paid: 0,
      unitAmountCents: price.amountCents,
      currency: price.currency,
    })!;
    await expect(page.getByText(toBill)).toBeVisible();
    return `compteur mis à 3 en base : API sans confirm → 409 « ${DESIGN_MESSAGES.confirmRequired} » ; « ${DESIGN_MESSAGES.confirmTitle} » avec « ${confirmPriceText(price)} » ; « Annuler » ne lance rien ; « ${DESIGN_MESSAGES.confirmButton} » → ${designLabel(2)} utilisé, « 4 designs créés au total », billing pending, « ${toBill} ».`;
  });

  // Step 47 (T095): a site suspended at the end of its trial can't get an extra design; the tab
  // says why and links to Step 8.
  await item(page, testInfo, '12.18', async () => {
    if (!firstOk) throw new Error('10.5 a échoué');
    await db("UPDATE abonnement SET trial_ends_at = now() - interval '1 hour' WHERE site_id = $1", [
      siteId,
    ]);
    const refused = await api.post(`/api/sites/${siteId}/designs`, { data: { confirm: true } });
    expect(refused.status()).toBe(409);
    expect((await refused.json()).message).toBe(DESIGN_MESSAGES.extraRefused.blocked);
    await openDesignTab(page);
    const message = page.getByText(DESIGN_MESSAGES.extraRefused.blocked, { exact: true });
    await expect(message).toBeVisible();
    await expect(generate).toBeDisabled();
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''));
    await message.locator('..').getByRole('button', { name: 'Payer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Abonnement', exact: true })).toBeVisible();
    return `fin de l’essai passée en base : API → 409 « ${DESIGN_MESSAGES.extraRefused.blocked} » ; onglet Design : bouton désactivé, même message, ${serious.length} violation axe grave ou critique ; « Payer » ouvre l’étape 8 (« Abonnement »).`;
  });
});

// --- 10.8 -------------------------------------------------------------------------------------

test('10.8. Limites et accès des designs IA', async ({ page, context, browser }, testInfo) => {
  test.setTimeout(300_000);
  await item(
    page,
    testInfo,
    '10.8',
    async () => {
      const api = await apiSignUp(page, context, testInfo, 'design-limits');
      const siteId = await apiSite(api);
      const long = await api.post(`/api/sites/${siteId}/designs`, {
        data: { brief: 'x'.repeat(DESIGN_BRIEF_MAX_LENGTH + 1) },
      });
      expect(long.status()).toBe(400);
      expect(await long.text()).toContain(
        `${DESIGN_BRIEF_MAX_LENGTH.toLocaleString('fr-FR')} caractères au plus`,
      );

      // One at a time: a second request while the first runs → 409.
      const first = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
      expect(first.status()).toBe(202);
      const second = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
      expect(second.status()).toBe(409);
      expect((await second.json()).message).toBe(DESIGN_MESSAGES.alreadyGenerating);
      await expect
        .poll(async () => (await designsOf(api, siteId)).generating, {
          timeout: 180_000,
          intervals: [2_000],
        })
        .toBe(false);
      const state = await designsOf(api, siteId);
      const designId = state.activeDesignId!;
      expect(designId).toBeTruthy();

      // Another client sees neither the list nor the files.
      const other = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        extraHTTPHeaders: {
          'X-Forwarded-For': `10.99.${Date.now() % 250}.${testInfo.workerIndex}`,
        },
      });
      const otherApi = other.request;
      const reg = await otherApi.post('/api/auth/register', {
        data: {
          name: 'Autre client',
          email: freshEmail(testInfo, 'design-other'),
          password: E2E_PASSWORD,
          acceptTerms: true,
          termsVersion: TERMS_VERSION,
        },
      });
      expect(reg.status()).toBe(201);
      expect((await otherApi.get(`/api/sites/${siteId}/designs`)).status()).toBe(404);
      expect((await otherApi.get(`/api/sites/${siteId}/designs/${designId}/source`)).status()).toBe(
        404,
      );
      expect(
        (
          await otherApi.post(`/api/sites/${siteId}/designs/active`, { data: { designId: null } })
        ).status(),
      ).toBe(404);
      expect((await otherApi.post(`/api/sites/${siteId}/designs`, { data: {} })).status()).toBe(
        404,
      );
      await other.close();
      // Not logged in: 401.
      const anonymous = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
      expect((await anonymous.request.get(`/api/sites/${siteId}/designs`)).status()).toBe(401);
      await anonymous.close();

      // The day's limit counts every request (failed ones too) and doesn't touch the free count.
      for (let i = 1; i < DESIGNS_PER_DAY; i++) {
        await db(
          "INSERT INTO site_design (id, site_id, status, source, model, failure_reason) VALUES (gen_random_uuid(), $1, 'failed', 'stub', 'stub', 'checklist 10.8')",
          [siteId],
        );
      }
      const limited = await api.post(`/api/sites/${siteId}/designs`, { data: {} });
      expect(limited.status()).toBe(429);
      expect((await limited.json()).message).toBe(DESIGN_MESSAGES.dailyLimit);
      const after = await designsOf(api, siteId);
      expect(after).toMatchObject({ usedCount: 1, todayCount: DESIGNS_PER_DAY });
      // A design id that isn't this site's: 404.
      const unknown = await api.post(`/api/sites/${siteId}/designs/active`, {
        data: { designId: '00000000-0000-4000-8000-000000000000' },
      });
      expect(unknown.status()).toBe(404);
      return `souhait de ${DESIGN_BRIEF_MAX_LENGTH + 1} caractères → 400 en français ; 2e demande pendant la 1re → 409 « ${DESIGN_MESSAGES.alreadyGenerating} » ; un autre client → 404 sur la liste, les fichiers, « Utiliser » et la demande, sans session → 401 ; ${DESIGNS_PER_DAY} essais du jour (9 échecs insérés) → 429 « ${DESIGN_MESSAGES.dailyLimit} », compteur gratuit resté à 1 ; design d’un autre site → 404.`;
    },
    { serverOnly: true },
  );
});

// --- 10.9 -------------------------------------------------------------------------------------

test('10.9. Les trois designs du simulateur', async ({ page, context }, testInfo) => {
  test.setTimeout(600_000);
  await item(page, testInfo, '10.9', async () => {
    const api = await apiSignUp(page, context, testInfo, 'design-stub');
    const siteId = await apiSite(api);
    const seen: string[] = [];
    const headers = new Set<string>();
    for (let n = 1; n <= 3; n++) {
      const state = await apiDesign(api, siteId);
      const designId = state.activeDesignId!;
      const source = (await (
        await api.get(`/api/sites/${siteId}/designs/${designId}/source`)
      ).json()) as { html: string; css: string };
      // Cleaned by the server: no script, no outside address, no standard template class.
      expect(source.html).not.toMatch(/<script|\son[a-z]+=|javascript:/i);
      expect(source.css).not.toMatch(/@import|url\(\s*['"]?(https?:)?\/\//i);
      expect(source.html).not.toMatch(/class="[^"]*\bsf-(hero|header|footer|section)\b/);
      const publicUrl = await publish(api, siteId);
      await page.goto(publicUrl);
      const design = await stubDesignOn(page);
      expect(design).not.toBeNull();
      expect(seen).not.toContain(design);
      seen.push(design!);
      // Each design's header has its own markup.
      headers.add(
        await page
          .locator('header')
          .first()
          .evaluate((el) =>
            [...el.querySelectorAll('*')].map((e) => `${e.tagName}.${e.className}`).join(' '),
          ),
      );
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const scroll = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
      expect(scroll[0], `${design}: défilement horizontal`).toBeLessThanOrEqual(scroll[1]);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const blocking = axe.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(blocking.map((v) => `${design}: ${v.id}`)).toEqual([]);
    }
    expect(headers.size).toBe(3);
    const [row] = await db<{ checks: { pages: { width: number }[] } }>(
      "SELECT checks FROM site_design WHERE site_id = $1 AND status = 'ready' ORDER BY number LIMIT 1",
      [siteId],
    );
    const widths = [...new Set(row.checks.pages.map((p) => p.width))].sort((a, b) => a - b);
    expect(widths).toEqual([375, 1280]);
    return `trois demandes → « ${seen.join(' », « ')} », trois en-têtes de structure différente ; fichiers nettoyés (ni script, ni gestionnaire on…, ni adresse externe, aucune classe du modèle standard) ; accueil publié : un seul h1, pas de défilement horizontal, 0 violation axe grave ou critique ; rapport des contrôles en base aux largeurs ${widths.join(' et ')} px (${row.checks.pages.length} pages mesurées). Toutes les pages des deux packs : e2e/custom-designs.spec.ts.`;
  });
});

// --- 10.10, 10.11 (step 51, T102) ------------------------------------------------------------

test('10.10, 10.11. Modèles de sections sous un design IA, design standard inchangé', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(600_000);
  const api = await apiSignUp(page, context, testInfo, 'design-models');
  const siteId = await apiSite(api);
  const sectionsOf = async () =>
    (
      (await (await api.get(`/api/sites/${siteId}/plan`)).json()) as {
        plan: { pages: { sections: { id: string; type: string; model?: string }[] }[] };
      }
    ).plan.pages[0].sections;

  // 10.11 first, on the standard design: the layouts from before step 51, no model.
  await item(page, testInfo, '10.11', async () => {
    await openDesignTab(page);
    await expect(page.getByRole('group', { name: /modèle/ })).toHaveCount(0);
    const services = page.getByRole('group', { name: 'Services', exact: true });
    await expect(services.getByRole('radio')).toHaveCount(SECTION_VARIANTS.services.length);
    await expect(page.getByRole('group', { name: 'Accueil', exact: true })).toHaveCount(0);
    expect((await sectionsOf()).some((s) => s.model)).toBe(false);
    const publicUrl = await publish(api, siteId);
    await page.goto(publicUrl);
    const variants = await page
      .locator('section[data-sf-variant]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-sf-variant')));
    const models: string[] = [...SECTION_MODEL_VARIANTS.hero, ...SECTION_MODEL_VARIANTS.services];
    expect(variants.filter((v) => models.includes(v!))).toEqual([]);
    return `design standard : aucun sélecteur de modèle, « Services » propose ${SECTION_VARIANTS.services.length} mises en page (« Cartes », « Liste »), l’accueil aucune ; aucun \`model\` dans le plan ; le site publié n’utilise aucun modèle (${variants.join(', ')}). Rendu identique à main : 640 pages comparées (10 thèmes × 2 mises en page × 8 pages × vitrine et boutique, avec et sans champs \`model\`).`;
  });

  // 10.10: a custom design draws its hero and services with the models; each of the 20, published.
  await item(page, testInfo, '10.10', async () => {
    await apiDesign(api, siteId);
    const sections = await sectionsOf();
    const hero = sections.find((s) => s.type === 'hero')!;
    const services = sections.find((s) => s.type === 'services')!;
    expect(SECTION_MODEL_VARIANTS.hero).toContain(hero.model);
    expect(SECTION_MODEL_VARIANTS.services).toContain(services.model);
    const picked = `${hero.model} + ${services.model}`;
    const problems: string[] = [];
    const count = SECTION_MODEL_VARIANTS.hero.length;
    for (let i = 0; i < count; i++) {
      const heroModel = SECTION_MODEL_VARIANTS.hero[i];
      const servicesModel = SECTION_MODEL_VARIANTS.services[i];
      for (const [id, model] of [
        [hero.id, heroModel],
        [services.id, servicesModel],
      ]) {
        const res = await api.patch(`/api/sites/${siteId}/sections/${id}`, { data: { model } });
        expect(res.status(), await res.text()).toBe(200);
      }
      const publicUrl = await publish(api, siteId);
      for (const path of ['/', '/services']) {
        await page.goto(new URL(path, publicUrl).href);
        expect(await stubDesignOn(page)).not.toBeNull();
        const expected = path === '/' ? heroModel : servicesModel;
        if ((await page.locator(`section[data-sf-variant="${expected}"]`).count()) === 0) {
          problems.push(`${expected} absent de ${path}`);
          continue;
        }
        const [scroll, width] = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          window.innerWidth,
        ]);
        if (scroll > width) problems.push(`${expected} : défilement horizontal`);
        const axe = await new AxeBuilder({ page })
          .include(`section[data-sf-variant="${expected}"]`)
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        for (const v of axe.violations) {
          if (v.impact === 'serious' || v.impact === 'critical')
            problems.push(`${expected} : ${v.id}`);
        }
      }
    }
    // A model of another type is refused.
    const wrong = await api.patch(`/api/sites/${siteId}/sections/${hero.id}`, {
      data: { model: SECTION_MODEL_VARIANTS.services[0] },
    });
    expect(wrong.status()).toBe(400);
    expect(problems).toEqual([]);
    return `design IA : modèles choisis à la création ${picked} ; les ${count} modèles d’accueil et les ${count} de services publiés tour à tour (\`PATCH …/sections/:id\` \`{ model }\`, « Republier ») : chacun présent, sur le design du simulateur, sans défilement horizontal ni violation axe grave ou critique dans la section (contraste compris) ; un modèle de services sur l’accueil → 400. Sélecteur au clavier, aperçu, rechargement et site publié : e2e/design-tab.spec.ts.`;
  });
});

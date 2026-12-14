import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  apiSites,
  closeDb,
  DATA_DIR,
  db,
  freshEmail,
  item,
  LOGO_FILE,
  openAuth,
  SAMPLES,
  signUpAs,
  useFreshIp,
} from './harness';

// Checklist sections 3 (vérification de domaine RDAP) and 4 (logo, informations, sortie IA).

test.afterAll(closeDb);

type Sim = 'live' | 'sim-404' | 'sim-200' | 'sim-error';

async function checkDomain(page: Page, name: string, tld: string, sim: Sim = 'live') {
  await page.locator('#rdom-name').fill(name);
  await page.locator('#rdom-tld').selectOption(tld);
  const details = page.getByText('Options de test RDAP (développement uniquement)');
  if (!(await page.locator('#rdom-sim').isVisible())) await details.click();
  await page.locator('#rdom-sim').selectOption(sim);
  await page.getByRole('button', { name: 'Vérifier la disponibilité' }).click();
  await expect(page.getByRole('button', { name: 'Vérifier la disponibilité' })).toBeEnabled({
    timeout: 30_000,
  });
}

const statusBox = (page: Page) => page.getByText(/^Statut : /);
const continueBtn = (page: Page) =>
  page.getByRole('button', { name: /Continuer vers le logo et l’activité/ });

/** Sign-up, Step 2 (pack), lands on Step 3. */
async function newSiteAtDomain(
  page: Page,
  testInfo: Parameters<typeof freshEmail>[0],
  tag: string,
  pack = 1,
) {
  await openAuth(page);
  await signUpAs(page, 'Test Domaine', freshEmail(testInfo, tag));
  await page
    .getByRole('button', { name: new RegExp(`Choisir le Pack ${pack}|Pack ${pack} sélectionné`) })
    .click();
  await page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }).click();
  await expect(page.locator('#rdom-name')).toBeVisible();
}

test('3. Vérification de domaine RDAP', async ({ page, context }, testInfo) => {
  await useFreshIp(context, testInfo);
  await newSiteAtDomain(page, testInfo, 'rdap-a');

  await item(page, testInfo, '3.1', async () => {
    await expect(continueBtn(page)).toBeDisabled();
    await expect(
      page.getByText('Vérifiez la disponibilité du nom de domaine pour continuer.'),
    ).toBeVisible();
    await checkDomain(page, `essai-${Date.now().toString(36)}`, '.com', 'sim-404');
    await expect(continueBtn(page)).toBeEnabled();
    await page.locator('#rdom-name').fill('autre-nom-essai');
    await expect(continueBtn(page)).toBeDisabled();
    await expect(page.getByText(/Le nom ou l’extension a changé/)).toBeVisible();
  });

  await item(page, testInfo, '3.2', async () => {
    await checkDomain(page, `boulangerie-${Date.now().toString(36)}`, '.fr', 'sim-404');
    await expect(
      page.getByRole('heading', { name: 'Règles d’éligibilité de l’AFNIC pour un nom en .fr' }),
    ).toBeVisible();
    const charter = page.getByRole('link', { name: /Lire la charte de nommage de l’AFNIC/ });
    await expect(charter).toHaveAttribute('target', '_blank');
    await expect(continueBtn(page)).toBeDisabled();
    await page.getByLabel(/J’ai lu ces règles/).check();
    await expect(continueBtn(page)).toBeEnabled();
  });

  await item(page, testInfo, '3.3', async () => {
    const calls: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/domains/check')) calls.push(r.url());
    });
    for (const name of ['co', 'mairie-gouv']) {
      await page.locator('#rdom-name').fill(name);
      await page.locator('#rdom-tld').selectOption('.fr');
      await page.getByRole('button', { name: 'Vérifier la disponibilité' }).click();
      await expect(page.getByRole('alert')).toContainText(
        'Ce nom ne peut pas être enregistré en .fr : il est réservé ou interdit par la charte de nommage de l’AFNIC',
      );
    }
    expect(calls, 'aucune requête pour les noms interdits').toEqual([]);
    await page.locator('#rdom-name').fill('ab--cd');
    await page.locator('#rdom-tld').selectOption('.com');
    await page.getByRole('button', { name: 'Vérifier la disponibilité' }).click();
    await expect(page.getByRole('alert')).toContainText('Nom de domaine invalide');
    await checkDomain(page, 'co', '.com', 'live');
    await expect(statusBox(page)).toBeVisible();
    return `co.com : ${await statusBox(page).innerText()}`;
  });

  await item(page, testInfo, '3.4', async () => {
    await checkDomain(page, 'google', '.com', 'live');
    await expect(statusBox(page)).toHaveText('Statut : Pris');
  });

  await item(page, testInfo, '3.5', async () => {
    await checkDomain(page, 'exemple-inexistant-987654', '.com', 'live');
    await expect(statusBox(page)).toHaveText('Statut : Libre (à confirmer)');
    const box = page.locator('div', { has: statusBox(page) }).last();
    return (await box.innerText()).replace(/\s+/g, ' ').slice(0, 200);
  });

  // A second account: the domain budget is 10 checks per minute per client.
  await useFreshIp(context, testInfo);
  await newSiteAtDomain(page, testInfo, 'rdap-b');

  await item(page, testInfo, '3.6', async () => {
    await checkDomain(page, 'exemple-inexistant-987654', '.com', 'live');
    await checkDomain(page, 'exemple-inexistant-987654', '.com', 'live');
    await expect(page.getByText(/Résultat en cache \(10 min\)/)).toBeVisible();
    const rows = await db<{ checked_at: Date; expires_at: Date; http_status: number | null }>(
      "SELECT checked_at, expires_at, http_status FROM verification_domaine WHERE domain = 'exemple-inexistant-987654.com' AND expires_at > now()",
    );
    expect(rows.length).toBe(1);
    const minutes = (rows[0].expires_at.getTime() - rows[0].checked_at.getTime()) / 60000;
    expect(minutes).toBeCloseTo(10, 1);
    return `1 ligne valide en cache, http ${rows[0].http_status}, durée ${minutes} min`;
  });

  await item(page, testInfo, '3.7', async () => {
    await checkDomain(page, 'europa', '.eu', 'live');
    await expect(statusBox(page)).toHaveText('Statut : Inconnu');
  });

  await item(page, testInfo, '3.8', async () => {
    await checkDomain(page, `essai-erreur-${Date.now().toString(36)}`, '.com', 'sim-error');
    await expect(statusBox(page)).toHaveText('Statut : Inconnu');
    const retry = page.getByRole('button', { name: 'Réessayer' });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(statusBox(page)).toHaveText('Statut : Inconnu');
    // Server unreachable: the request fails in the browser.
    await page.route('**/api/domains/check**', (route) => route.abort('connectionrefused'));
    await checkDomain(page, `essai-coupure-${Date.now().toString(36)}`, '.com', 'live');
    await expect(page.getByRole('alert')).toContainText('Impossible de joindre le serveur');
    await page.unroute('**/api/domains/check**');
    return 'simulation 503 → Inconnu + Réessayer ; requête coupée → « Impossible de joindre le serveur… »';
  });

  await item(
    page,
    testInfo,
    '3.10',
    async () => {
      const siteId = String((await apiSites(page))[0].id);
      await checkDomain(page, `simule-${Date.now().toString(36)}`, '.com', 'sim-404');
      await continueBtn(page).click();
      await expect(page.locator('#rsite-name')).toBeVisible();
      let [row] = await db<{ full_domain: string; domain_status: string | null }>(
        'SELECT full_domain, domain_status FROM site WHERE id = $1',
        [siteId],
      );
      expect(row.full_domain).toMatch(/^simule-/);
      expect(row.domain_status, 'statut vide après une réponse simulée').toBeNull();
      await page
        .getByRole('navigation', { name: 'Étapes de création du site' })
        .getByRole('button', { name: /Domaine/ })
        .click();
      await checkDomain(page, 'google', '.com', 'live');
      await continueBtn(page).click();
      await expect(page.locator('#rsite-name')).toBeVisible();
      [row] = await db('SELECT full_domain, domain_status FROM site WHERE id = $1', [siteId]);
      expect(row.full_domain).toBe('google.com');
      expect(row.domain_status).toBe('taken');
      return 'simulé → domain_status NULL ; google.com réel → taken';
    },
    { serverOnly: true },
  );

  // A third account for the rate limit.
  await useFreshIp(context, testInfo);
  await newSiteAtDomain(page, testInfo, 'rdap-c');

  await item(page, testInfo, '3.9', async () => {
    const base = `limite-${Date.now().toString(36)}`;
    for (let i = 1; i <= 10; i += 1) {
      await checkDomain(page, `${base}-${i}`, '.com', 'sim-404');
      await expect(page.getByText(`${base}-${i}.com`).first()).toBeVisible();
    }
    await checkDomain(page, `${base}-11`, '.com', 'sim-404');
    await expect(page.getByRole('alert')).toContainText(
      'Limite de 10 vérifications par minute atteinte',
    );
    await expect(page.getByText(`${base}-10.com`).first()).toBeVisible();
  });
});

// --- Section 4 ----------------------------------------------------------------------------

function tmpFile(
  testInfo: Parameters<typeof freshEmail>[0],
  name: string,
  content: Buffer | string,
): string {
  const file = testInfo.outputPath(name);
  writeFileSync(file, content);
  return file;
}

const logoImg = (page: Page) => page.locator('img[src*="/api/files/logos/"]').first();

async function logoFilesOf(siteId: string): Promise<string[]> {
  const dir = path.join(DATA_DIR, 'logos', siteId);
  const { readdirSync } = await import('node:fs');
  return existsSync(dir) ? readdirSync(dir) : [];
}

test('4. Logo, informations et sortie IA invalide', async ({ page, context }, testInfo) => {
  await useFreshIp(context, testInfo);
  const sample = SAMPLES.vitrine;
  let siteId = '';

  await item(page, testInfo, '4.1', async () => {
    await openAuth(page);
    await signUpAs(page, sample.owner, freshEmail(testInfo, 'ia'));
    await page.getByRole('button', { name: /Choisir le Pack 1|Pack 1 sélectionné/ }).click();
    await page.getByRole('button', { name: 'Continuer vers le nom de domaine →' }).click();
    await expect(page.locator('#rdom-name')).toBeVisible();
    const sites = await apiSites(page);
    expect(sites).toHaveLength(1);
    expect(sites[0].status).toBe('draft');
    expect(sites[0].pack).toBe('showcase');
    siteId = String(sites[0].id);
    await checkDomain(page, `${sample.domainLabel}-${Date.now().toString(36)}`, '.com', 'sim-404');
    await continueBtn(page).click();
    await expect(page.locator('#rsite-name')).toBeVisible();
    return `site ${siteId.slice(0, 8)}… en brouillon, pack showcase`;
  });

  await item(page, testInfo, '4.2', async () => {
    await page.locator('#rlogo-file').setInputFiles(LOGO_FILE);
    await expect(logoImg(page)).toBeVisible();
    const files = await logoFilesOf(siteId);
    expect(files.length).toBe(1);
    await page.locator('#rlogo-alt').fill(sample.logoAlt);
    await page.locator('#rbiz-desc').fill(sample.description);
    await expect(page.getByText(`${sample.description.length} / `)).toBeVisible();
    return `fichier logos/${siteId.slice(0, 8)}…/${files[0]}`;
  });

  await item(page, testInfo, '4.3', async () => {
    const before = await logoImg(page).getAttribute('src');
    const big = Buffer.alloc(2 * 1024 * 1024 + 10, 0);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(big);
    const cases: [string, string][] = [
      [tmpFile(testInfo, 'gros.png', big), 'trop gros'],
      [tmpFile(testInfo, 'anim.gif', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;')), 'gif'],
      [tmpFile(testInfo, 'faux.png', 'ceci est un texte, pas une image'), 'texte .png'],
    ];
    const messages: string[] = [];
    for (const [file] of cases) {
      await page.locator('#rlogo-file').setInputFiles(file);
      const error = page.locator('#rlogo-error');
      await expect(error).toBeVisible();
      messages.push(await error.innerText());
      await expect(logoImg(page)).toHaveAttribute('src', before ?? '');
    }
    expect((await logoFilesOf(siteId)).length).toBe(1);
    return messages.join(' / ');
  });

  await item(page, testInfo, '4.4', async () => {
    const before = await logoFilesOf(siteId);
    const evil = tmpFile(
      testInfo,
      'piege.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="alert(1)"><script>alert(2)</script><circle cx="20" cy="20" r="18" fill="#c2410c"/></svg>',
    );
    await page.locator('#rlogo-file').setInputFiles(evil);
    await expect(logoImg(page)).not.toHaveAttribute(
      'src',
      `/api/files/logos/${siteId}/${before[0]}`,
    );
    const src = String(await logoImg(page).getAttribute('src'));
    const res = await page.request.get(src);
    const body = await res.text();
    expect(body).not.toMatch(/<script|onload/i);
    const csp = res.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("default-src 'none'");
    const after = await logoFilesOf(siteId);
    expect(after.length).toBe(1);
    expect(after[0]).not.toBe(before[0]);
    await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect(logoImg(page)).toHaveCount(0);
    // The file goes once the API has answered, maybe after the image left the page.
    await expect.poll(async () => (await logoFilesOf(siteId)).length).toBe(0);
    // Back to the colored logo for the palette (5.1).
    await page.locator('#rlogo-file').setInputFiles(LOGO_FILE);
    await expect(logoImg(page)).toBeVisible();
    return `SVG nettoyé, CSP « ${csp.slice(0, 60)} » ; ancien fichier supprimé ; « Supprimer » vide le dossier`;
  });

  const next = page.getByRole('button', { name: 'Continuer vers la génération IA →' });

  await item(page, testInfo, '4.5', async () => {
    for (const id of [
      '#rsite-name',
      '#rsite-activity',
      '#rbiz-desc',
      '#rbiz-email',
      '#rbiz-phone',
    ]) {
      await page.locator(id).fill('');
    }
    await next.click();
    const alert = page.getByRole('alert').filter({ hasText: 'Veuillez corriger' });
    await expect(alert).toBeVisible();
    const text = (await alert.innerText()).replace(/\s+/g, ' ');
    await expect(page.getByRole('button', { name: 'Générer mon site avec l’IA' })).toHaveCount(0);
    await page.locator('#rsite-name').fill(sample.name);
    await page.locator('#rsite-activity').fill(sample.activity);
    await page.locator('#rbiz-desc').fill(sample.description);
    await page.locator('#rbiz-phone').fill('12 34');
    await next.click();
    await expect(page.getByRole('alert').filter({ hasText: /téléphone/i })).toBeVisible();
    return text.slice(0, 250);
  });

  await item(page, testInfo, '4.6', async () => {
    await page.locator('#rbiz-phone').fill(sample.phone);
    await page.locator('#rbiz-email').fill(sample.email);
    await page.locator('#rbiz-city').fill(sample.city);
    await next.click();
    await expect(page.getByRole('button', { name: 'Générer mon site avec l’IA' })).toBeVisible();
    const [site] = await apiSites(page);
    expect(site.name).toBe(sample.name);
    expect(site.activity).toBe(sample.activity);
    expect(site.phone).toBeTruthy();
    expect(site.email).toBe(sample.email);
  });

  const generate = page.getByRole('button', {
    name: /Générer mon site avec l’IA|Régénérer le plan/,
  });
  const counter = page.getByText(/^Générations :/);

  await item(page, testInfo, '4.7', async () => {
    const response = page.waitForResponse((r) => r.url().includes('/api/generate-site'));
    await page.getByRole('radio', { name: /^Design standard/ }).check();
    await generate.click();
    expect((await response).status()).toBe(200);
    await expect(page.getByRole('button', { name: 'Régénérer le plan' })).toBeVisible({
      timeout: 60_000,
    });
    await expect(counter).toHaveText('Générations : 1');
    const log = readFileSync(
      path.join(process.env.CHECKLIST_API_LOG ?? path.join(DATA_DIR, '..', '.api.log')),
      'utf8',
    )
      .split('\n')
      .filter((l) => /generat|stub|gemini/i.test(l))
      .slice(-3)
      .join(' | ');
    expect(log).not.toMatch(/AIza/);
    return `200, compteur 1 ; journal : ${log.slice(0, 200)}`;
  });

  await item(page, testInfo, '4.8', async () => {
    await page.getByText('Simulation de sortie IA invalide (développement uniquement)').click();
    await page.locator('#rai-sim').selectOption('invalid-once');
    await generate.click();
    await expect(page.getByText(/nouvelle tentative automatique \(1\/1\)/)).toBeVisible({
      timeout: 60_000,
    });
    await expect(counter).toHaveText('Générations : 2');
  });

  await item(page, testInfo, '4.9', async () => {
    await page.locator('#rai-sim').selectOption('invalid-always');
    const response = page.waitForResponse((r) => r.url().includes('/api/generate-site'));
    await generate.click();
    expect((await response).status()).toBe(502);
    await expect(
      page.getByRole('alert').filter({ hasText: 'Échec de la génération IA' }),
    ).toContainText('La génération n’a pas abouti. Veuillez réessayer dans quelques instants.');
    await expect(page.getByRole('button', { name: 'Régénérer le plan' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ouvrir l’aperçu en direct/ })).toBeVisible();
  });

  await item(page, testInfo, '4.10', async () => {
    await page.locator('#rai-sim').selectOption('normal');
    const statuses: number[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/generate-site')) statuses.push(r.status());
    });
    // 3 requests already made (4.7 to 4.9); the 11th of the hour is refused.
    for (let i = 4; i <= 11; i += 1) {
      await generate.click();
      await expect(page.getByRole('button', { name: 'Régénérer le plan' })).toBeEnabled({
        timeout: 60_000,
      });
      await expect.poll(() => statuses.length).toBe(i - 3);
    }
    expect(statuses.slice(0, 7).every((s) => s === 200)).toBe(true);
    expect(statuses[7]).toBe(429);
    await expect(page.getByRole('alert')).toContainText(
      'Vous avez atteint la limite de générations',
    );
    return `requêtes 4 à 11 : ${statuses.join(', ')}`;
  });
});

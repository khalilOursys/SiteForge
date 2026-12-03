import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { TERMS_VERSION } from '@siteforge/shared';
import { freshEmail, item, ROOT, useFreshIp } from './harness';

// Checklist section 9: legal pages, dev-only simulations absent from the production build.

test('8.3. Sous-domaines réservés', async ({ page, context }, testInfo) => {
  await item(
    page,
    testInfo,
    '8.3',
    async () => {
      await useFreshIp(context, testInfo);
      const api = page.request;
      const reg = await api.post('/api/auth/register', {
        data: {
          name: 'Test Réservé',
          email: freshEmail(testInfo, 'reserve'),
          password: 'motdepasse-e2e-solide',
          acceptTerms: true,
          termsVersion: TERMS_VERSION,
        },
      });
      expect(reg.status()).toBe(201);
      const subdomains: string[] = [];
      for (const name of ['www', 'api', 'admin']) {
        const site = (await (
          await api.post('/api/sites', { data: { pack: 'showcase' } })
        ).json()) as { id: string };
        const patch = await api.patch(`/api/sites/${site.id}`, {
          data: {
            name,
            activity: 'Test des adresses réservées',
            description:
              'Site de test pour vérifier que les sous-domaines réservés ne sont jamais attribués.',
            email: 'test@exemple.fr',
          },
        });
        expect(patch.status(), await patch.text()).toBe(200);
        expect((await api.post('/api/generate-site', { data: { siteId: site.id } })).status()).toBe(
          200,
        );
        const pub = await api.post(`/api/sites/${site.id}/publish`);
        expect(pub.status(), await pub.text()).toBeLessThan(300);
        const after = (await (await api.get(`/api/sites/${site.id}`)).json()) as {
          subdomain: string;
        };
        expect(after.subdomain).not.toBe(name);
        subdomains.push(`${name} → ${after.subdomain}`);
      }
      return subdomains.join(', ');
    },
    { serverOnly: true },
  );
});

test('9. Hors de la liste du README', async ({ page }, testInfo) => {
  await item(page, testInfo, '9.1', async () => {
    const found: string[] = [];
    for (const [link, heading] of [
      ['Mentions légales', 'Mentions légales'],
      ['Conditions d’utilisation', 'Conditions générales d’utilisation'],
      ['Politique de confidentialité', 'Politique de confidentialité'],
    ]) {
      await page.goto('/');
      await page
        .getByRole('contentinfo')
        .getByRole('link', { name: link })
        .or(page.getByRole('contentinfo').getByRole('button', { name: link }))
        .first()
        .click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByText(/Projet — à faire relire/).first()).toBeVisible();
      const todo = await page.getByText(/à compléter/).count();
      found.push(`${heading} (${todo} « à compléter »)`);
    }
    return found.join(', ');
  });

  await item(
    page,
    testInfo,
    '9.2',
    async () => {
      execSync('npm run build -w frontend', { cwd: ROOT, stdio: 'ignore' });
      const assets = path.join(ROOT, 'frontend', 'dist', 'assets');
      const js = readdirSync(assets)
        .filter((f) => f.endsWith('.js'))
        .map((f) => readFileSync(path.join(assets, f), 'utf8'))
        .join('\n');
      for (const text of [
        'Options de test RDAP',
        'Simulation de sortie IA invalide',
        'sim-404',
        'invalid-once',
      ]) {
        expect(js.includes(text), `« ${text} » dans le bundle`).toBe(false);
      }
      return 'aucun des blocs de simulation dans frontend/dist ; côté API : generation.e2e-spec « ignores the simulation in production » et DomainsService.isProduction()';
    },
    { serverOnly: true },
  );
});

import { expect, test } from '@playwright/test';
import { SECTION_VARIANTS, SITE_THEMES, TERMS_VERSION, type SectionType } from '@siteforge/shared';
import { E2E_PASSWORD, PALE_PRIMARY, SAMPLES, auditScreen, e2eEmail } from './flows';

// Step 35 (T070), step 38 (T072): the sample vitrine site in each of the 10 themes of the template
// « classic » (the server-rendered page), with both layouts of every section (first variants, then
// second variants), published and audited like the sample sites, with the theme's own fonts loaded:
// screenshot, overflow, tap targets, and no serious or critical axe violation (`t-…` screens).
// Set up through the API (one generation, the stub), then the theme and variants change and the
// site is republished for each render. A pale primary color checks the contrast rule (T025) on
// every theme's surfaces. Screens: e2e/.output/screens/<project>/t-<theme>-<1|2>.png.

test.describe.configure({ mode: 'serial' });

test('every site theme, both layouts', async ({ page, context }, testInfo) => {
  test.setTimeout(15 * 60_000);
  // Own IP per project, so the sign-up limit isn't shared with the other tests.
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `10.35.${testInfo.project.name.length}.${Date.now() % 250}`,
  });
  const api = page.request;
  const sample = SAMPLES.vitrine;

  const reg = await api.post('/api/auth/register', {
    data: {
      name: sample.owner,
      email: e2eEmail(testInfo, 'vitrine').replace('@', '-themes@'),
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
  const plan = (await gen.json()).plan as {
    palette: Record<string, string>;
    pages: { sections: { id: string; type: SectionType; content: unknown }[] }[];
  };
  const palette = await api.patch(`/api/sites/${site.id}/palette`, {
    data: { ...plan.palette, primary: PALE_PRIMARY },
  });
  expect(palette.status(), await palette.text()).toBe(200);
  const sections = plan.pages.flatMap((p) => p.sections);

  for (const theme of SITE_THEMES) {
    for (const set of [0, 1] as const) {
      const themeRes = await api.patch(`/api/sites/${site.id}/theme`, { data: { theme } });
      expect(themeRes.status(), await themeRes.text()).toBe(200);
      for (const section of sections) {
        const variants: readonly string[] = SECTION_VARIANTS[section.type];
        const res = await api.patch(`/api/sites/${site.id}/sections/${section.id}`, {
          data: { variant: variants[set] ?? variants[0] },
        });
        expect(res.status(), await res.text()).toBe(200);
      }
      const pub = await api.post(`/api/sites/${site.id}/publish`);
      expect(pub.status(), await pub.text()).toBeLessThan(300);
      const { publicUrl } = (await (await api.get(`/api/sites/${site.id}`)).json()) as {
        publicUrl: string;
      };

      await page.goto(publicUrl);
      await expect(page.locator(`body[data-theme="${theme}"]`)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // The heading and body fonts are the theme's self-hosted ones, and they loaded.
      const fonts = await page.evaluate(async () => {
        await document.fonts.ready;
        const first = (el: Element | null) =>
          el ? getComputedStyle(el).fontFamily.split(',')[0].trim() : '';
        const heading = first(document.querySelector('h1'));
        const body = first(document.body);
        const loaded = (family: string) =>
          [...document.fonts].some(
            (f) =>
              f.family.replace(/["']/g, '') === family.replace(/["']/g, '') &&
              f.status === 'loaded',
          );
        return { heading, body, ok: loaded(heading) && loaded(body) };
      });
      expect(fonts.ok, `${theme}: ${JSON.stringify(fonts)}`).toBe(true);
      await auditScreen(page, testInfo, `t-${theme}-${set + 1}`);
    }
  }
});

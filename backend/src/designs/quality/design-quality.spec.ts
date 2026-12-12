import { ConfigService } from '@nestjs/config';
import type { SiteDesignFiles } from '@siteforge/shared';
import { v2Sample } from '../../../test/plan-fixtures';
import type { CatalogueService } from '../../catalogue/catalogue.service';
import type { FilesService } from '../../files/files.service';
import type { Site } from '../../generated/prisma/client';
import type { PlanService } from '../../plans/plan.service';
import { STUB_DESIGNS, stubDesign, stubDesignFiles } from '../stub/stub-designs';
import {
  DesignQualityService,
  groupProblems,
  measureProblems,
  pagesToCheck,
} from './design-quality.service';
import type { PageMeasure } from './measure-page';
import { SAMPLE_CATALOGUE } from './sample-catalogue';

// Step 37 (T071), part D: the browser checks of a custom design (decision `design-checks`), in a
// real headless Chromium (`npm run e2e:install` once). The plan, catalogue and files are fakes:
// no database. Part H: every page of the pack at 2 widths, about 30 s for a showcase site and
// 80 s for a shop (3 tabs at a time); the shop's empty catalogue is replaced by the sample one.

const SITE = {
  id: '6f1c0a52-3d1e-4c43-9b8e-6a3f1d2e9c01',
  pack: 'ecommerce',
  name: 'Boulangerie du Test',
  activity: 'Boulangerie',
  description: 'Pain au levain et viennoiseries maison.',
  logoPath: null,
  logoAlt: null,
  fullDomain: null,
} as unknown as Site;

function service(env: Record<string, string> = { DESIGN_CHECKS: 'browser' }) {
  const plan = {
    ...v2Sample(),
    faq: [
      { topic: 'Commandes', question: 'Peut-on commander la veille ?', answer: 'Oui, avant 18 h.' },
      { topic: 'Allergènes', question: 'Avez-vous du sans gluten ?', answer: 'Quelques pains.' },
    ],
  };
  const plans = { loadPlan: () => Promise.resolve(plan) } as unknown as PlanService;
  const catalogue = {
    getCatalogue: () => Promise.resolve({ categories: [], products: [] }),
  } as unknown as CatalogueService;
  const files = { absolute: () => null } as unknown as FilesService;
  return new DesignQualityService(new ConfigService(env), plans, catalogue, files);
}

/** A good stub design, broken on purpose by extra CSS. */
function broken(): SiteDesignFiles {
  const good = stubDesign(SITE.name, 0);
  return {
    html: good.html,
    css: `${good.css}
footer{width:150vw;}
form[data-sf="contact-form"]{display:none;}
footer a{font-size:10px;min-width:0;min-height:0;line-height:1;}
footer nav[aria-label="Informations légales"]{visibility:hidden;}
p{color:#f2f2f2;}
`,
  };
}

describe('DesignQualityService', () => {
  it('is off under Jest unless DESIGN_CHECKS says otherwise, and then checks nothing', async () => {
    expect(service({}).mode).toBe('off');
    expect(service({ DESIGN_CHECKS: 'off' }).mode).toBe('off');
    expect(service({ DESIGN_CHECKS: 'browser' }).mode).toBe('browser');
    expect(service({ DESIGN_CHECKS: 'yes' }).mode).toBe('browser');
    const report = await service({}).check(SITE, broken());
    expect(report).toMatchObject({ mode: 'off', passed: true, pages: [], problems: [] });
  });

  it('writes each problem as a sentence for the retry, a few details each', () => {
    const measure: PageMeasure = {
      viewportWidth: 375,
      scrollWidth: 500,
      overflowing: [{ selector: 'div.a', left: 0, right: 500 }],
      smallTargets: Array.from({ length: 7 }, (_, i) => ({
        selector: `a.l${i}`,
        text: 'x',
        width: 20,
        height: 20,
      })),
      tinyText: [{ selector: 'p.small', text: 'x', fontSize: 10 }],
      hiddenParts: ['contact form'],
    };
    const problems = measureProblems(measure, [
      { id: 'color-contrast', impact: 'serious', help: 'Contrast', targets: ['h1'] },
    ]);
    expect(problems).toEqual([
      'the page is 500 px wide on a 375 px screen (horizontal scrolling)',
      '1 element(s) stick out of the screen: div.a (0 to 500 px)',
      '7 link(s) or button(s) smaller than 44 × 44 px: a.l0 "x" (20 × 20 px), a.l1 "x" (20 × 20 px), a.l2 "x" (20 × 20 px), a.l3 "x" (20 × 20 px), a.l4 "x" (20 × 20 px), …',
      'text smaller than 12 px: p.small (10 px)',
      "the platform's contact form is missing or hidden by the CSS",
      'accessibility rule color-contrast (serious): Contrast: h1',
    ]);
  });

  it('gives a problem found on several pages and widths once, its places first', () => {
    expect(
      groupProblems([
        { width: 375, path: '/', text: 'tiny text' },
        { width: 375, path: '/contact', text: 'tiny text' },
        { width: 375, path: '/contact', text: 'form hidden' },
        { width: 1280, path: '/', text: 'tiny text' },
      ]),
    ).toEqual([
      'At 375 px on / and /contact, at 1280 px on /: tiny text',
      'At 375 px on /contact: form hidden',
    ]);
  });

  it('lists every page of the pack, the shop pages from its catalogue', () => {
    const paths = (hasShop: boolean) =>
      pagesToCheck(hasShop, hasShop ? SAMPLE_CATALOGUE : null).map(
        (p) => `${p.route.page} ${p.status} ${p.parts.map((part) => part.name).join(', ')}`,
      );
    expect(paths(false)).toEqual([
      'home 200 legal links in the footer',
      'about 200 legal links in the footer',
      'services 200 legal links in the footer',
      'contact 200 legal links in the footer, contact form',
      'legal 200 legal links in the footer',
      'faq 200 legal links in the footer',
      'catalogue 404 legal links in the footer',
    ]);
    const common = 'legal links in the footer, cart button in the header';
    expect(paths(true)).toEqual([
      `home 200 ${common}`,
      `about 200 ${common}`,
      `services 200 ${common}`,
      `contact 200 ${common}, contact form`,
      `legal 200 ${common}`,
      `faq 200 ${common}`,
      `catalogue 200 ${common}, product filters (or their « Filtres » button)`,
      `category 200 ${common}, product filters (or their « Filtres » button)`,
      `product 200 ${common}, purchase form`,
      `cart 200 ${common}, cart`,
      `checkout 200 ${common}, order form`,
      `login 200 ${common}, login forms`,
      `account 200 ${common}, customer account`,
      `product 404 ${common}`,
    ]);
  });

  it.each(STUB_DESIGNS.map((d) => [d.id, d] as const))(
    'passes the stub design « %s » on every page of a shop at 375 and 1280 px',
    async (_id, source) => {
      const report = await service().check(SITE, stubDesignFiles(source));
      expect(report.problems).toEqual([]);
      expect(report).toMatchObject({ mode: 'browser', passed: true });
      const product = `/produit/${SAMPLE_CATALOGUE.products[0].id}`;
      const paths = ['/', '/a-propos', '/services', '/contact', '/mentions-legales', '/faq'];
      const shop = ['/boutique', '/categorie/selection', product, '/panier', '/commande'];
      const missing = '/produit/00000000-0000-4000-8000-000000000000';
      const all = [...paths, ...shop, '/connexion', '/compte', missing];
      expect(report.pages.map((p) => `${p.width} ${p.path}`)).toEqual([
        ...all.map((path) => `375 ${path}`),
        ...all.map((path) => `1280 ${path}`),
      ]);
    },
    300_000,
  );

  it('fails a broken design and says why: overflow, small targets, tiny text, hidden parts, contrast', async () => {
    const report = await service().check({ ...SITE, pack: 'showcase' } as Site, broken());
    expect(report.passed).toBe(false);
    const text = report.problems.join('\n');
    expect(text).toContain('horizontal scrolling');
    // A bare footer link is named after its nearest ancestor with a class, and its text is given.
    expect(text).toMatch(/smaller than 44 × 44 px: [\w.#-]+ a "[^"]+" \(\d+ × \d+ px\)/);
    expect(text).toContain('text smaller than 12 px');
    expect(text).toContain(
      "At 375 px on /contact, at 1280 px on /contact: the platform's contact form is missing or hidden by the CSS",
    );
    expect(text).toContain("the platform's legal links in the footer is missing");
    expect(text).toContain('accessibility rule color-contrast (serious)');
    const contact = report.pages.find((p) => p.width === 1280 && p.path === '/contact');
    expect(contact?.hiddenParts).toEqual(['legal links in the footer', 'contact form']);
  }, 180_000);
});

import { ConfigService } from '@nestjs/config';
import type { SiteDesignFiles } from '@siteforge/shared';
import { v2Sample } from '../../../test/plan-fixtures';
import type { CatalogueService } from '../../catalogue/catalogue.service';
import type { FilesService } from '../../files/files.service';
import type { Site } from '../../generated/prisma/client';
import type { PlanService } from '../../plans/plan.service';
import { stubDesign } from '../stub/stub-designs';
import { DesignQualityService, groupProblems, measureProblems } from './design-quality.service';
import type { PageMeasure } from './measure-page';

// Step 37 (T071), part D: the browser checks of a custom design (decision `design-checks`), in a
// real headless Chromium (`npm run e2e:install` once). The plan, catalogue and files are fakes:
// no database. Each check opens 2 or 3 pages at 2 widths, about 15 to 20 s.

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
  const plan = v2Sample();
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
.dz-footer{width:150vw;}
form[data-sf="contact-form"]{display:none;}
.dz-footer__link{font-size:10px;min-width:0;min-height:0;line-height:1;}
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
      '7 link(s) or button(s) smaller than 44 × 44 px: a.l0 (20 × 20 px), a.l1 (20 × 20 px), a.l2 (20 × 20 px), a.l3 (20 × 20 px), a.l4 (20 × 20 px), …',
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

  it('passes a good design on every checked page of a shop at 375 and 1280 px', async () => {
    const report = await service().check(SITE, stubDesign(SITE.name, 0));
    expect(report.problems).toEqual([]);
    expect(report).toMatchObject({ mode: 'browser', passed: true });
    expect(report.pages.map((p) => `${p.width} ${p.path}`)).toEqual([
      '375 /',
      '375 /contact',
      '375 /boutique',
      '1280 /',
      '1280 /contact',
      '1280 /boutique',
    ]);
  }, 120_000);

  it('fails a broken design and says why: overflow, small targets, tiny text, hidden parts, contrast', async () => {
    const report = await service().check(SITE, broken());
    expect(report.passed).toBe(false);
    const text = report.problems.join('\n');
    expect(text).toContain('horizontal scrolling');
    expect(text).toContain('smaller than 44 × 44 px: a.dz-footer__link');
    expect(text).toContain('text smaller than 12 px');
    expect(text).toContain(
      "At 375 px on /contact, at 1280 px on /contact: the platform's contact form is missing or hidden by the CSS",
    );
    expect(text).toContain(
      "At 1280 px on / and /contact and /boutique: the platform's legal links in the footer is missing",
    );
    expect(text).toContain('accessibility rule color-contrast (serious)');
    const contact = report.pages.find((p) => p.width === 1280 && p.path === '/contact');
    expect(contact?.hiddenParts).toEqual(['legal links in the footer', 'contact form']);
  }, 120_000);
});

import {
  isLegacyPlan,
  legacyPlanToV2,
  normalizePlan,
  planJsonSchema,
  resolvePlanDesign,
  sitePlanSchema,
  type SitePlanV2,
} from '@siteforge/shared';
import { legacySample, v2Sample } from '../../test/plan-fixtures';

describe('sitePlanSchema', () => {
  it('accepts a valid five-section plan', () => {
    const result = sitePlanSchema.safeParse(v2Sample());
    expect(result.success).toBe(true);
    expect(result.success && result.data.pages[0].sections.map((s) => s.type)).toEqual([
      'hero',
      'about',
      'services',
      'contact',
      'footer',
    ]);
  });

  it('accepts a plan of four sections on a single page', () => {
    const plan = v2Sample();
    plan.pages[0].sections = plan.pages[0].sections.filter((s) => s.type !== 'about');
    expect(sitePlanSchema.safeParse(plan).success).toBe(true);
  });

  it.each([
    ['no version', (p: Record<string, unknown>) => delete p.version],
    ['version 1', (p: Record<string, unknown>) => (p.version = 1)],
    ['blank business name', (p: Record<string, unknown>) => (p.businessName = '   ')],
    ['missing palette', (p: Record<string, unknown>) => delete p.palette],
    ['bad color', (p: SitePlanV2) => (p.palette.accent = 'orange')],
    ['no pages', (p: SitePlanV2) => (p.pages = [])],
    ['page without sections', (p: SitePlanV2) => (p.pages[0].sections = [])],
    ['bad slug', (p: SitePlanV2) => (p.pages[0].slug = 'Accueil Page')],
    [
      'unknown section type',
      (p: SitePlanV2) => ((p.pages[0].sections[0] as { type: string }).type = 'gallery'),
    ],
    [
      'hero content of the wrong type',
      (p: SitePlanV2) => ((p.pages[0].sections[0].content as { title: unknown }).title = 42),
    ],
    [
      'hero without highlights',
      (p: SitePlanV2) => {
        const hero = p.pages[0].sections[0];
        if (hero.type === 'hero') hero.content.highlights = [];
      },
    ],
    [
      'services without items',
      (p: SitePlanV2) => {
        const services = p.pages[0].sections[2];
        if (services.type === 'services') services.content.items = [];
      },
    ],
    [
      'missing contact field',
      (p: SitePlanV2) => delete (p.pages[0].sections[3].content as { email?: string }).email,
    ],
    ['invalid section id', (p: SitePlanV2) => (p.pages[0].sections[0].id = 'hero section')],
    ['duplicate section id', (p: SitePlanV2) => (p.pages[0].sections[1].id = 'hero')],
    [
      'duplicate page slug',
      (p: SitePlanV2) =>
        p.pages.push({ ...p.pages[0], sections: [{ ...p.pages[0].sections[4], id: 'footer-2' }] }),
    ],
  ])('rejects a plan with %s', (_label, mutate) => {
    const plan = v2Sample();
    (mutate as (p: SitePlanV2) => void)(plan);
    expect(sitePlanSchema.safeParse(plan).success).toBe(false);
  });
});

describe('legacyPlanToV2', () => {
  it('keeps every field of the v1 plan, in one page of sections', () => {
    const legacy = legacySample();
    const plan = legacyPlanToV2(legacy);
    expect(sitePlanSchema.parse(plan)).toEqual(plan);

    expect(plan.version).toBe(2);
    expect(plan.businessName).toBe(legacy.businessName);
    expect(plan.tagline).toBe(legacy.tagline);
    expect(plan.palette).toEqual(legacy.palette);
    expect(plan.meta).toEqual({ ...legacy.meta, pack: 'showcase' });
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0]).toMatchObject({ slug: 'accueil', title: 'Accueil' });

    const byType = Object.fromEntries(plan.pages[0].sections.map((s) => [s.type, s.content]));
    expect(byType.hero).toEqual(legacy.pages.accueil);
    expect(byType.about).toEqual(legacy.pages.apropos);
    expect(byType.services).toEqual(legacy.pages.services);
    expect(byType.contact).toEqual(legacy.pages.contact);
    expect(byType.footer).toEqual({ text: legacy.tagline });
  });

  it('survives a JSON round-trip (localStorage) unchanged', () => {
    const plan = v2Sample();
    // normalizePlan also fills in the design defaults (step 35).
    expect(normalizePlan(JSON.parse(JSON.stringify(plan)))).toEqual(resolvePlanDesign(plan));
  });

  it('maps the e-commerce pack and an unknown style', () => {
    const legacy = legacySample();
    legacy.meta = { ...legacy.meta!, pack: 'ecommerce', style: 'inconnu' };
    expect(legacyPlanToV2(legacy).meta).toMatchObject({ pack: 'ecommerce', style: 'moderne' });
  });
});

describe('normalizePlan', () => {
  it('tells v1 from v2', () => {
    expect(isLegacyPlan(legacySample())).toBe(true);
    expect(isLegacyPlan(v2Sample())).toBe(false);
    expect(isLegacyPlan(null)).toBe(false);
  });

  it('converts a v1 plan and passes a v2 plan through, with the design defaults', () => {
    expect(normalizePlan(legacySample())).toEqual(resolvePlanDesign(v2Sample()));
    expect(normalizePlan(v2Sample())).toEqual(resolvePlanDesign(v2Sample()));
  });

  it('returns null for anything invalid, including a broken v1 plan', () => {
    expect(normalizePlan(undefined)).toBeNull();
    expect(normalizePlan({ version: 2 })).toBeNull();
    const broken = legacySample() as unknown as { pages: Record<string, unknown> };
    delete broken.pages.services;
    expect(normalizePlan(broken)).toBeNull();
  });
});

describe('planJsonSchema', () => {
  it('describes the plan without meta nor theme, with the section union as anyOf', () => {
    const schema = planJsonSchema as Record<string, unknown> & {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.properties)).toEqual([
      'version',
      'businessName',
      'tagline',
      'palette',
      'sector',
      'reassurance',
      'faq',
      'pages',
    ]);
    expect(schema.required).toEqual(expect.arrayContaining(['sector', 'reassurance', 'faq']));
    // The legal details are the owner's: never asked of the AI (step 38).
    expect(schema.properties).not.toHaveProperty('legal');
    const text = JSON.stringify(schema);
    expect(text).not.toContain('oneOf');
    for (const type of ['hero', 'about', 'services', 'contact', 'footer']) {
      expect(text).toContain(`"const":"${type}"`);
    }
  });
});

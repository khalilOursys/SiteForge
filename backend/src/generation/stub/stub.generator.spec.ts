import {
  DEFAULT_REASSURANCE,
  detectSector,
  findSection,
  heroSlides,
  PACK_TYPES,
  SECTORS,
  sitePlanSchema,
  STYLE_PRESETS,
  STYLE_VARIANTS,
  type GeneratedSectionType,
  type Sector,
} from '@siteforge/shared';
import type { GenerationInput } from '../generation.types';
import { sectorTemplate } from './sector-templates';
import { buildStubFaq } from './stub-faq';
import { buildStubPlan, STUB_SOURCE, StubGenerator } from './stub.generator';

function input(overrides: Partial<GenerationInput> = {}): GenerationInput {
  return {
    businessName: 'Boulangerie Martin',
    activity: 'Boulangerie artisanale',
    description: 'Pains au levain naturel, viennoiseries pur beurre et tartes de saison.',
    pack: 'showcase',
    style: 'chaleureux',
    palette: { primary: '#9a3412', secondary: '#292524', accent: '#15803d' },
    hasLogo: true,
    contact: {
      email: ' Contact@Boulangerie-Martin.fr ',
      phone: '05 56 00 12 34',
      address: '12 rue Sainte-Catherine',
      city: 'Bordeaux',
      postalCode: '33000',
    },
    ...overrides,
  };
}

const SECTOR_SAMPLES: Record<Sector, string> = {
  food: 'Restaurant traditionnel',
  fashion: 'Boutique de vêtements',
  craft: 'Plombier chauffagiste',
  beauty: 'Institut de beauté',
  advisory: 'Cabinet comptable',
  health: 'Cabinet de kinésithérapie',
  sport: 'Salle de sport',
  tourism: 'Chambres d’hôtes',
  auto: 'Garage automobile',
  general: 'Location de vélos',
};

describe('StubGenerator (T009)', () => {
  it('detects the sector from the activity and description', () => {
    for (const [sector, activity] of Object.entries(SECTOR_SAMPLES)) {
      expect(detectSector(activity)).toBe(sector);
    }
  });

  it('passes the shared plan validation for every sector and pack', async () => {
    const generator = new StubGenerator();
    for (const activity of Object.values(SECTOR_SAMPLES)) {
      for (const pack of PACK_TYPES) {
        const output = await generator.generate(
          input({ activity, pack, description: 'Une entreprise locale au service de tous.' }),
        );
        expect(sitePlanSchema.safeParse(output).error?.issues).toBeUndefined();
      }
    }
  });

  it('fills the plan with the business info, palette and meta', () => {
    const now = new Date('2026-12-02T09:00:00.000Z');
    const plan = buildStubPlan(input(), now);
    expect(plan.businessName).toBe('Boulangerie Martin');
    expect(plan.palette).toEqual(input().palette);
    expect(plan.meta).toEqual({
      generatedAt: now.toISOString(),
      pack: 'showcase',
      style: 'chaleureux',
      usedLogo: true,
      source: STUB_SOURCE,
    });
    expect(plan.pages[0].sections.map((s) => s.type)).toEqual([
      'hero',
      'about',
      'services',
      'contact',
      'footer',
    ]);
    expect(findSection(plan, 'hero')?.content.subtitle).toBe(input().description);
    expect(findSection(plan, 'contact')?.content).toMatchObject({
      address: '12 rue Sainte-Catherine, 33000 Bordeaux',
      phone: '05 56 00 12 34',
      email: 'contact@boulangerie-martin.fr',
    });
  });

  it('stays valid at the maximum field lengths', () => {
    const plan = buildStubPlan(
      input({
        businessName: 'N'.repeat(100),
        description: 'D'.repeat(1500),
        contact: {
          email: '',
          phone: '0102030405',
          address: 'A'.repeat(200),
          city: 'C'.repeat(100),
          postalCode: '75001',
        },
      }),
      new Date(),
    );
    expect(sitePlanSchema.safeParse(plan).success).toBe(true);
    expect(findSection(plan, 'contact')?.content.address).toHaveLength(300);
  });

  it('sets the sector and the variants of the style (step 35)', () => {
    for (const [sector, activity] of Object.entries(SECTOR_SAMPLES)) {
      const description = 'Une entreprise locale au service de tous.';
      expect(buildStubPlan(input({ activity, description }), new Date()).sector).toBe(sector);
    }
    for (const style of STYLE_PRESETS) {
      const plan = buildStubPlan(input({ style }), new Date());
      expect(plan.theme).toBeUndefined();
      for (const section of plan.pages[0].sections) {
        expect(section.variant).toBe(STYLE_VARIANTS[style][section.type as GeneratedSectionType]);
      }
    }
  });

  it('sets the reassurance strip of the sector, as a copy (step 38)', () => {
    for (const activity of Object.values(SECTOR_SAMPLES)) {
      const plan = buildStubPlan(input({ activity, description: 'Une entreprise.' }), new Date());
      expect(plan.reassurance).toEqual(DEFAULT_REASSURANCE[plan.sector!]);
      expect(plan.reassurance).not.toBe(DEFAULT_REASSURANCE[plan.sector!]);
    }
  });

  it('writes 3 hero slides, each with its alt, for every sector (step 38)', () => {
    for (const activity of Object.values(SECTOR_SAMPLES)) {
      const plan = buildStubPlan(input({ activity, description: 'Une entreprise.' }), new Date());
      const hero = findSection(plan, 'hero')!;
      expect(heroSlides(hero.content)).toHaveLength(3);
      for (const slide of hero.content.extraSlides ?? []) {
        expect(slide.title.trim()).not.toBe('');
        expect(slide.imageAlt.trim()).not.toBe('');
        expect(slide.image).toBe('');
      }
    }
  });

  it('writes a FAQ from the business info, per pack (step 38)', () => {
    for (const pack of PACK_TYPES) {
      const plan = sitePlanSchema.parse(buildStubPlan(input({ pack }), new Date()));
      expect(plan.faq!.length).toBeGreaterThanOrEqual(3);
      const text = JSON.stringify(plan.faq);
      expect(text).toContain('05 56 00 12 34');
      expect(text).toContain('contact@boulangerie-martin.fr');
      expect(text).toContain('12 rue Sainte-Catherine, 33000 Bordeaux');
      expect(text.includes('Comment passer commande')).toBe(pack === 'ecommerce');
    }
    const bare = buildStubFaq(
      input({ contact: { email: '', phone: '0600000000', address: '', city: '', postalCode: '' } }),
    );
    expect(bare.map((item) => item.question)).not.toContain('Où vous trouver ?');
    expect(JSON.stringify(bare)).toContain('par téléphone au 0600000000 ou avec le formulaire');
  });

  it('drafts the same FAQ alone (step 38)', async () => {
    expect(await new StubGenerator().generateFaq(input())).toEqual({ faq: buildStubFaq(input()) });
  });

  it('has its own texts for every sector (step 35)', () => {
    const taglines = SECTORS.map((sector) => sectorTemplate(sector, 'X', 'showcase').tagline);
    expect(new Set(taglines).size).toBe(SECTORS.length);
  });
});

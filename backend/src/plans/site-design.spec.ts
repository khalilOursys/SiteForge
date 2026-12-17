import {
  defaultVariant,
  detectSector,
  normalizePlan,
  planJsonSchema,
  resolvePlanDesign,
  GENERATED_SECTION_TYPES,
  SECTION_TYPES,
  SECTION_MODEL_VARIANTS,
  SECTION_VARIANTS,
  sectionVariant,
  SECTORS,
  sitePlanSchema,
  themeForSector,
  type Sector,
} from '@siteforge/shared';
import { legacySample, v2Sample } from '../../test/plan-fixtures';

// Step 35 (T070): the 10 sectors, their keywords, and the design defaults of plans saved before.

/** Activities (and descriptions) each sector must recognise; several per sector. */
const SECTOR_SAMPLES: Record<Sector, string[]> = {
  food: [
    'Boulangerie artisanale',
    'Pâtisserie et salon de thé',
    'Restaurant traditionnel',
    'Traiteur pour mariages',
    'Pizzeria au feu de bois',
    'Boucherie charcuterie',
    'Fromagerie',
  ],
  fashion: [
    'Boutique de vêtements',
    'Prêt-à-porter femme',
    'Bijouterie et montres',
    'Créatrice de sacs en cuir',
    'Magasin de chaussures',
  ],
  craft: [
    'Plombier chauffagiste',
    'Électricien',
    'Menuiserie et ébénisterie',
    'Maçon, rénovation de maisons',
    'Peintre en bâtiment',
    'Couvreur zingueur',
  ],
  beauty: [
    'Institut de beauté',
    'Salon de coiffure',
    'Esthéticienne à domicile',
    'Onglerie et manucure',
    'Barbier',
    'Massages bien-être',
  ],
  advisory: [
    'Cabinet comptable',
    'Avocat en droit des affaires',
    'Agence de communication',
    'Consultant en informatique',
    'Organisme de formation',
    'Agence immobilière',
  ],
  health: [
    'Cabinet de kinésithérapie',
    'Kiné du sport',
    'Ostéopathe',
    'Cabinet dentaire',
    'Médecin généraliste',
    'Infirmière libérale',
    'Orthophoniste',
    'Psychologue',
  ],
  sport: [
    'Salle de sport',
    'Coach sportif à domicile',
    'Studio de yoga',
    'Cours de Pilates',
    'Club de boxe',
    'École de danse',
  ],
  tourism: [
    'Hôtel 3 étoiles',
    'Gîte rural',
    'Chambres d’hôtes',
    "Chambre d'hôtes en Provence",
    'Camping familial',
    'Hôtel-restaurant du Lac',
    'Agence de voyages',
  ],
  auto: [
    'Garage automobile',
    'Carrosserie et peinture',
    'Auto-école',
    'Mécanicien, entretien et vidange',
    'Vente de pneus',
    'Contrôle technique',
  ],
  general: ['Location de vélos', 'Fleuriste', 'Librairie', 'Pressing', ''],
};

describe('detectSector (step 35)', () => {
  it('lists 10 sectors, general last', () => {
    expect(SECTORS).toHaveLength(10);
    expect(SECTORS.at(-1)).toBe('general');
  });

  it.each(Object.entries(SECTOR_SAMPLES).flatMap(([s, list]) => list.map((a) => [s, a])))(
    'reads %s from « %s »',
    (sector, activity) => {
      expect(detectSector(activity)).toBe(sector);
    },
  );

  it('ignores case and accents', () => {
    expect(detectSector('KINÉSITHÉRAPEUTE')).toBe('health');
    expect(detectSector('hotel de charme')).toBe('tourism');
  });

  it('does not take words inside other words', () => {
    // « mode » in « moderne », « sport » in « transport », « montre » in « montrer ».
    expect(detectSector('Plombier moderne')).toBe('craft');
    expect(detectSector('Transport de colis')).toBe('general');
    expect(detectSector('Nous aimons montrer notre savoir-faire')).toBe('general');
  });

  it('gives each sector its own theme', () => {
    for (const sector of SECTORS) expect(themeForSector(sector)).toBe(sector);
  });
});

describe('section variants (step 35)', () => {
  it('keeps the existing variants first, the first by default, then the section models (step 51)', () => {
    for (const type of SECTION_TYPES) {
      const models: readonly string[] =
        type in SECTION_MODEL_VARIANTS
          ? SECTION_MODEL_VARIANTS[type as keyof typeof SECTION_MODEL_VARIANTS]
          : [];
      const own = SECTION_VARIANTS[type].length - models.length;
      expect(own).toBe(type === 'hero' ? 1 : 2);
      expect(SECTION_VARIANTS[type].slice(own)).toEqual(models);
      expect(defaultVariant(type)).toBe(SECTION_VARIANTS[type][0]);
    }
  });

  it('reads a retired hero « split » as the banner (decision lina-hero-banner)', () => {
    expect(SECTION_VARIANTS.hero[0]).toBe('centered');
    expect(SECTION_VARIANTS.hero).not.toContain('split');
    expect(sectionVariant({ type: 'hero', variant: 'split' })).toBe('centered');
    const plan = v2Sample();
    (plan.pages[0].sections[0] as { variant?: string }).variant = 'split';
    expect(plan.pages[0].sections[0].type).toBe('hero');
    expect(sitePlanSchema.safeParse(plan).success).toBe(true);
    expect(resolvePlanDesign(plan).pages[0].sections[0].variant).toBe('centered');
  });

  it('falls back to the default for a missing or unknown variant', () => {
    expect(sectionVariant({ type: 'services', variant: 'list' })).toBe('list');
    expect(sectionVariant({ type: 'services' })).toBe('cards');
    expect(sectionVariant({ type: 'services', variant: 'split' })).toBe('cards');
  });

  it('refuses an unknown variant, sector or theme in a plan', () => {
    const badVariant = v2Sample();
    (badVariant.pages[0].sections[0] as { variant?: string }).variant = 'cards';
    expect(sitePlanSchema.safeParse(badVariant).success).toBe(false);
    expect(sitePlanSchema.safeParse({ ...v2Sample(), sector: 'bakery' }).success).toBe(false);
    expect(sitePlanSchema.safeParse({ ...v2Sample(), theme: 'dark' }).success).toBe(false);
  });

  it('accepts a plan with a sector, a theme and variants', () => {
    const plan = v2Sample();
    plan.pages[0].sections = plan.pages[0].sections.map((s) => ({
      ...s,
      variant: SECTION_VARIANTS[s.type].at(-1),
    })) as (typeof plan.pages)[0]['sections'];
    const result = sitePlanSchema.safeParse({ ...plan, sector: 'food', theme: 'tourism' });
    expect(result.error?.issues).toBeUndefined();
  });
});

describe('resolvePlanDesign and normalizePlan (step 35)', () => {
  it('fills in a v2 plan saved before step 35 from the activity', () => {
    const plan = v2Sample();
    expect(plan.sector).toBeUndefined();
    const resolved = resolvePlanDesign(plan, {
      activity: 'Ostéopathe',
      description: 'Consultations au cabinet et à domicile.',
    });
    expect(resolved.sector).toBe('health');
    expect(resolved.theme).toBe('health');
    expect(resolved.pages[0].sections.map((s) => s.variant)).toEqual(
      resolved.pages[0].sections.map((s) => SECTION_VARIANTS[s.type][0]),
    );
    // The input is left as is.
    expect(plan.sector).toBeUndefined();
    expect(plan.pages[0].sections[0]).not.toHaveProperty('variant');
  });

  it('keeps the choices a plan already has', () => {
    const plan = { ...v2Sample(), sector: 'auto' as const, theme: 'sport' as const };
    plan.pages[0].sections[0] = { ...plan.pages[0].sections[0], variant: 'centered' } as never;
    const resolved = resolvePlanDesign(plan, { activity: 'Boulangerie' });
    expect(resolved.sector).toBe('auto');
    expect(resolved.theme).toBe('sport');
    expect(resolved.pages[0].sections[0].variant).toBe('centered');
  });

  it('uses the plan’s own texts without hints', () => {
    const plan = { ...v2Sample(), businessName: 'Garage du Centre', tagline: '' };
    expect(resolvePlanDesign(plan).sector).toBe('auto');
  });

  it('normalizes an old v1 plan with the defaults', () => {
    const plan = normalizePlan(legacySample(), { activity: 'Boulangerie' });
    expect(plan?.sector).toBe('food');
    expect(plan?.theme).toBe('food');
    expect(plan?.pages[0].sections.every((s) => s.variant === defaultVariant(s.type))).toBe(true);
    expect(normalizePlan({ nonsense: true })).toBeNull();
  });
});

describe('planJsonSchema (step 35)', () => {
  type Json = {
    required?: string[];
    properties: Record<string, Json>;
    items?: Json;
    anyOf?: Json[];
  };
  const schema = planJsonSchema as unknown as Json;

  it('asks the AI for the sector, but not the theme', () => {
    expect(schema.required).toContain('sector');
    expect(schema.properties).not.toHaveProperty('theme');
    expect(schema.properties.sector).toMatchObject({ enum: [...SECTORS] });
  });

  it('asks the AI for a variant in every section', () => {
    const branches = schema.properties.pages.items!.properties.sections.items!.anyOf!;
    expect(branches).toHaveLength(GENERATED_SECTION_TYPES.length);
    for (const branch of branches) {
      expect(branch.required).toContain('variant');
    }
  });
});

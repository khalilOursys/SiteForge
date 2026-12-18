// Site plan v2 (step 06): a site is a list of pages, each made of ordered sections.
// The Zod schemas are the single source of truth: the TypeScript types are inferred from them,
// the backend validates with them, and `planJsonSchema` is what the AI is asked to produce.
import { z } from 'zod';
import { BRAND_LIMITS, type SiteBrand } from './brands.js';
import { FAQ_LIMITS, type FaqItem } from './faq.js';
import { REASSURANCE_ICONS, REASSURANCE_LIMITS, type ReassuranceItem } from './reassurance.js';
import {
  isValidSiret,
  LEGAL_FORMS,
  LEGAL_LIMITS,
  VAT_NUMBER_PATTERN,
  type SiteLegalInfo,
} from './site-legal.js';
import { detectSector, SECTORS, SITE_THEMES, themeForSector, type Sector } from './sector.js';

export const PLAN_VERSION = 2;

/**
 * Section types, in the order a generated vitrine page lists them. The gallery, the opening hours
 * and the map link (step 21, T044) are added by the client in Step 6, never by the AI
 * (`GENERATED_SECTION_TYPES`).
 */
export const SECTION_TYPES = [
  'hero',
  'about',
  'services',
  'gallery',
  'hours',
  'map',
  'contact',
  'footer',
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

/** The section types the AI writes: every generated plan has one of each, in this order. */
export const GENERATED_SECTION_TYPES = ['hero', 'about', 'services', 'contact', 'footer'] as const;
export type GeneratedSectionType = (typeof GENERATED_SECTION_TYPES)[number];

/**
 * The user's section models (step 51, T102, decisions `section-models-step` and
 * `section-models-design`; `docs/section-models/`, table in `docs/steps/site-design-plan.md`
 * « Étape 51 »): under a custom AI design (step 37) the hero is drawn by one of the `hero.*`
 * models and the services by one of the `features.*` ones (decision `section-models-features`),
 * named by the section's `model` (`sectionModel()`), in the design's colours and fonts. The
 * standard design never shows them (decision `section-models-standard`): its layouts stay
 * `SECTION_VARIANTS`.
 */
export const SECTION_MODEL_VARIANTS = {
  hero: [
    'arch-showcase',
    'bento-mosaic',
    'centered-gradient',
    'diagonal-split',
    'editorial-framed',
    'floating-card',
    'fullbleed-overlay',
    'playful-blobs',
    'split-image',
    'typo-minimal',
  ],
  services: [
    'alternating-rows',
    'arch-gallery',
    'bento-asymmetric',
    'cards-grid',
    'gradient-showcase',
    'horizontal-carousel',
    'minimal-table',
    'numbered-steps',
    'playful-stickers',
    'sticky-split',
  ],
} as const;

/**
 * The section models' French names (step 51; proposed in `docs/steps/site-design-plan.md`
 * « Étape 51 », confirmed by the user in part D): the Step 6 picker under a custom design.
 */
export const SECTION_MODEL_LABELS: {
  [T in keyof typeof SECTION_MODEL_VARIANTS]: Record<
    (typeof SECTION_MODEL_VARIANTS)[T][number],
    string
  >;
} = {
  hero: {
    'arch-showcase': 'Arche',
    'bento-mosaic': 'Mosaïque bento',
    'centered-gradient': 'Dégradé centré',
    'diagonal-split': 'Diagonale',
    'editorial-framed': 'Éditorial encadré',
    'floating-card': 'Carte flottante',
    'fullbleed-overlay': 'Plein écran voilé',
    'playful-blobs': 'Formes ludiques',
    'split-image': 'Image à droite',
    'typo-minimal': 'Typographie',
  },
  services: {
    'alternating-rows': 'Rangées alternées',
    'arch-gallery': 'Galerie en arches',
    'bento-asymmetric': 'Bento asymétrique',
    'cards-grid': 'Grille de cartes',
    'gradient-showcase': 'Vitrine dégradée',
    'horizontal-carousel': 'Carrousel horizontal',
    'minimal-table': 'Tableau épuré',
    'numbered-steps': 'Étapes numérotées',
    'playful-stickers': 'Stickers ludiques',
    'sticky-split': 'Colonne fixe',
  },
};

/**
 * Layout variants of each section type (step 35, T070, decision `site-variants`: 2 per type). The
 * AI picks one per section; the first is the default for sections saved before step 35. What each
 * variant looks like is in `docs/steps/site-design-plan.md` and the section components. Since
 * 2026-12-10 (decision `lina-hero-banner`) the hero has a single one, Boutique Lina's full-width
 * banner: a type with one variant has no choice in Step 6 (see `RETIRED_VARIANTS`).
 */
export const SECTION_VARIANTS = {
  hero: ['centered'],
  about: ['split', 'stacked'],
  services: ['cards', 'list'],
  // Step 21 (T044): the photo grid or a mosaic with a large first photo; the week as a table or
  // as day cards; the map link as a card or a full-width band.
  gallery: ['grid', 'mosaic'],
  hours: ['table', 'cards'],
  map: ['card', 'band'],
  contact: ['split', 'stacked'],
  footer: ['simple', 'columns'],
} as const satisfies Record<SectionType, readonly [string, ...string[]]>;

/**
 * Variants a type no longer has (decision `lina-hero-banner`: the hero's « split », text beside
 * the picture; step 51: the section models, layouts of the standard design for a few hours of
 * development on 2026-12-17 before they moved to `model`, decision `section-models-design`).
 * Plans and published snapshots that still name one keep parsing, and `sectionVariant()` reads it
 * as the type's default, so they render as the banner (the cards for the services).
 */
export const RETIRED_VARIANTS = {
  hero: ['split', ...SECTION_MODEL_VARIANTS.hero],
  services: SECTION_MODEL_VARIANTS.services,
} as const;
export type SectionModelType = keyof typeof SECTION_MODEL_VARIANTS;
export type SectionModel<T extends SectionModelType = SectionModelType> =
  (typeof SECTION_MODEL_VARIANTS)[T][number];
export type SectionVariant<T extends SectionType = SectionType> =
  (typeof SECTION_VARIANTS)[T][number];

/** Style presets, as stored in `site.style`. Since step 35 a hint for the AI (texts, variants), not the theme. */
export const STYLE_PRESETS = ['moderne', 'editorial', 'chaleureux', 'minimaliste'] as const;
export type StylePreset = (typeof STYLE_PRESETS)[number];

/**
 * The variants each step 4 style suggests (step 35, decision `site-style-role`; table in
 * `docs/steps/site-design-plan.md`). The stub follows it exactly; the Gemini prompt gives it as a
 * suggestion the model may leave when the content fits another layout better.
 */
export const STYLE_VARIANTS: {
  [S in StylePreset]: { [T in GeneratedSectionType]: SectionVariant<T> };
} = {
  moderne: {
    hero: 'centered',
    about: 'split',
    services: 'cards',
    contact: 'split',
    footer: 'columns',
  },
  editorial: {
    hero: 'centered',
    about: 'stacked',
    services: 'list',
    contact: 'stacked',
    footer: 'simple',
  },
  chaleureux: {
    hero: 'centered',
    about: 'split',
    services: 'cards',
    contact: 'stacked',
    footer: 'columns',
  },
  minimaliste: {
    hero: 'centered',
    about: 'stacked',
    services: 'list',
    contact: 'split',
    footer: 'simple',
  },
};

/** Pack values (decision `enum-values`: English values, French labels in the UI). */
export const PACK_TYPES = ['showcase', 'ecommerce'] as const;
export type PackType = (typeof PACK_TYPES)[number];

/** A string that must contain something other than whitespace. */
function requiredText(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, { message: 'Must not be blank' });
}

function optionalText(max: number) {
  return z.string().max(max);
}

/** Usable both as an HTML id and in a URL: letters, digits, `-` and `_`. UUIDs match. */
const SECTION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Lowercase kebab-case, e.g. `accueil`, `mentions-legales`. */
const PAGE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #rrggbb color');

export const paletteSchema = z.object({
  primary: hexColorSchema,
  secondary: hexColorSchema,
  accent: hexColorSchema,
});

export const highlightSchema = z.object({
  title: requiredText(120),
  text: optionalText(600),
});

/** A services item as the AI writes it (`planJsonSchema`): no picture. */
const generatedServiceItemSchema = z.object({
  title: requiredText(120),
  description: optionalText(1000),
  priceHint: optionalText(120),
});

/**
 * A services item. Since step 51 (decision `section-models-item-images`) an optional picture the
 * client uploads in Step 6 (never the AI's); the section models show it, `cards` and `list` don't.
 */
export const serviceItemSchema = generatedServiceItemSchema.extend({
  image: optionalText(2048).optional(),
  imageAlt: optionalText(250).optional(),
});

/** One item of the reassurance strip (step 38, T082): a platform icon, a short title, one line. */
export const reassuranceItemSchema = z.object({
  icon: z.enum(REASSURANCE_ICONS),
  title: requiredText(REASSURANCE_LIMITS.title),
  text: optionalText(REASSURANCE_LIMITS.text),
}) satisfies z.ZodType<ReassuranceItem>;

export const reassuranceSchema = z
  .array(reassuranceItemSchema)
  .min(REASSURANCE_LIMITS.minItems)
  .max(REASSURANCE_LIMITS.maxItems);

/** One question of the FAQ (step 38, T081): its topic (the group), the question and the answer. */
export const faqItemSchema = z.object({
  topic: requiredText(FAQ_LIMITS.topic),
  question: requiredText(FAQ_LIMITS.question),
  answer: requiredText(FAQ_LIMITS.answer),
}) satisfies z.ZodType<FaqItem>;

export const faqSchema = z.array(faqItemSchema).min(FAQ_LIMITS.minItems).max(FAQ_LIMITS.maxItems);

/**
 * One partner brand of a shop site's home page (step 38, decision `lina-home-blocks`), entered by
 * the owner in Step 6: a name, a short line, a place and an optional photo (URL, with its alt).
 */
export const brandSchema = z.object({
  name: requiredText(BRAND_LIMITS.name),
  text: optionalText(BRAND_LIMITS.text),
  place: optionalText(BRAND_LIMITS.place),
  image: optionalText(BRAND_LIMITS.image),
  imageAlt: optionalText(BRAND_LIMITS.imageAlt),
}) satisfies z.ZodType<SiteBrand>;

export const brandsSchema = z.array(brandSchema).min(1).max(BRAND_LIMITS.maxItems);

/**
 * The company details of the legal page (step 38, T081), as `normalizeLegalInfo()` stores them:
 * every field optional, SIRET as 14 digits passing its checksum, VAT number without spaces.
 */
export const legalInfoSchema = z.object({
  legalForm: z.enum(LEGAL_FORMS).optional(),
  siret: z
    .string()
    .regex(/^\d{14}$/)
    .refine(isValidSiret, { message: 'Invalid SIRET' })
    .optional(),
  registration: requiredText(LEGAL_LIMITS.registration).optional(),
  vatNumber: z.string().regex(VAT_NUMBER_PATTERN).optional(),
  director: requiredText(LEGAL_LIMITS.director).optional(),
  registeredAddress: requiredText(LEGAL_LIMITS.registeredAddress).optional(),
}) satisfies z.ZodType<SiteLegalInfo>;

// Section contents: the fields of the old fixed plan (`pages.accueil`, `pages.apropos`…),
// moved into their section. `image` is a URL, or empty when the section has no picture.

/** The hero's slides (step 38, decision `lina-hero-slides`): its own fields, then 0 to 2 more. */
export const HERO_SLIDES_MAX = 3;

/**
 * A hero slide after the first (step 38, decision `lina-hero-slides`): the same fields as the
 * hero's own, which stay slide 1, so plans saved before have one slide as they are.
 */
export const heroSlideSchema = z.object({
  title: requiredText(160),
  subtitle: optionalText(400),
  ctaLabel: optionalText(60),
  image: optionalText(2048),
  imageAlt: optionalText(250),
});

export const heroContentSchema = z.object({
  title: requiredText(160),
  subtitle: optionalText(400),
  ctaLabel: optionalText(60),
  image: optionalText(2048),
  imageAlt: optionalText(250),
  highlights: z.array(highlightSchema).min(1).max(6),
  /** Slides 2 and 3; absent or empty: one slide. Written by the AI, edited in Step 6. */
  extraSlides: z
    .array(heroSlideSchema)
    .max(HERO_SLIDES_MAX - 1)
    .optional(),
});

export const aboutContentSchema = z.object({
  title: requiredText(160),
  story: optionalText(3000),
  image: optionalText(2048),
  imageAlt: optionalText(250),
  values: z.array(highlightSchema).max(6),
});

export const servicesContentSchema = z.object({
  title: requiredText(160),
  intro: optionalText(1000),
  items: z.array(serviceItemSchema).min(1).max(12),
});

/** The services content the AI writes: items without a picture (step 51). */
const generatedServicesContentSchema = servicesContentSchema.extend({
  items: z.array(generatedServiceItemSchema).min(1).max(12),
});

export const contactContentSchema = z.object({
  title: requiredText(160),
  intro: optionalText(1000),
  address: optionalText(300),
  phone: optionalText(40),
  email: optionalText(254),
  hours: optionalText(500),
});

/** The gallery's limits (decision `gallery-limits`): 12 photos of at most 2 MB, each with its alt. */
export const GALLERY_LIMITS = { maxImages: 12, maxBytes: 2 * 1024 * 1024 } as const;
/** How many photos the home page's gallery teaser shows (decision `section-pages`). */
export const GALLERY_TEASER_IMAGES = 4;

/**
 * One photo of the gallery: an uploaded image's URL, its text alternative (required to publish,
 * `missingImageAlts()`; empty while the owner types it, like the hero's) and an optional caption.
 */
export const galleryImageSchema = z.object({
  image: requiredText(2048),
  imageAlt: optionalText(250),
  caption: optionalText(160),
});

/** The gallery (step 21, T044): its own page `/galerie` and a teaser on the home page. */
export const galleryContentSchema = z.object({
  title: requiredText(160),
  intro: optionalText(600),
  /** Empty while the owner hasn't uploaded any: no page, no teaser, no menu link then. */
  images: z.array(galleryImageSchema).max(GALLERY_LIMITS.maxImages),
});

/** `HH:MM`, 00:00 to 23:59. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeSchema = z.string().regex(TIME_PATTERN, 'Expected HH:MM');

/** Opening time ranges per day: a morning and an afternoon at most. */
export const HOURS_RANGES_MAX = 2;

/** One range of a day, e.g. 09:00–12:30. A close before the open means past midnight. */
export const hoursRangeSchema = z.object({ open: timeSchema, close: timeSchema });

/** One day of the week: closed, or open in 1 or 2 ranges. */
export const hoursDaySchema = z.object({
  closed: z.boolean(),
  ranges: z.array(hoursRangeSchema).max(HOURS_RANGES_MAX),
});

/**
 * The opening hours (step 21, T044): the week from Monday to Sunday, plus a free note (« Fermé les
 * jours fériés »). On the Contact page under the details, and in the footer (`section-pages`).
 */
export const hoursContentSchema = z.object({
  title: requiredText(160),
  /** Monday first. */
  days: z.array(hoursDaySchema).length(7),
  note: optionalText(300),
});

/**
 * The map link (step 21, T044, decision `map-link`): the address and a button that opens it in
 * OpenStreetMap or Google Maps, never an embedded map (no third-party cookies, no consent).
 */
export const mapContentSchema = z.object({
  title: requiredText(160),
  address: requiredText(300),
  /** A line under the address, e.g. « Parking gratuit devant la boutique ». */
  label: optionalText(200),
});

export const footerContentSchema = z.object({
  /** Short line shown next to the business name (the tagline by default). */
  text: optionalText(300),
});

const sectionIdSchema = z.string().regex(SECTION_ID_PATTERN, 'Invalid section id');

export const heroSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('hero'),
  /** Absent in sections saved before step 35: the first variant then. « split » is retired. */
  variant: z.enum([...SECTION_VARIANTS.hero, ...RETIRED_VARIANTS.hero]).optional(),
  /**
   * The section model drawing it under a custom design (step 51, `sectionModel()`): chosen with
   * the design or in Step 6, never written by the plan's AI. Ignored by the standard design.
   */
  model: z.enum(SECTION_MODEL_VARIANTS.hero).optional(),
  content: heroContentSchema,
});
export const aboutSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('about'),
  /** Absent in sections saved before step 35: the first variant then. */
  variant: z.enum(SECTION_VARIANTS.about).optional(),
  content: aboutContentSchema,
});
export const servicesSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('services'),
  /** Absent in sections saved before step 35: the first variant then. */
  variant: z.enum([...SECTION_VARIANTS.services, ...RETIRED_VARIANTS.services]).optional(),
  /** The section model drawing it under a custom design (step 51, like the hero's). */
  model: z.enum(SECTION_MODEL_VARIANTS.services).optional(),
  content: servicesContentSchema,
});
export const gallerySectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('gallery'),
  variant: z.enum(SECTION_VARIANTS.gallery).optional(),
  content: galleryContentSchema,
});
export const hoursSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('hours'),
  variant: z.enum(SECTION_VARIANTS.hours).optional(),
  content: hoursContentSchema,
});
export const mapSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('map'),
  variant: z.enum(SECTION_VARIANTS.map).optional(),
  content: mapContentSchema,
});
export const contactSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('contact'),
  /** Absent in sections saved before step 35: the first variant then. */
  variant: z.enum(SECTION_VARIANTS.contact).optional(),
  content: contactContentSchema,
});
export const footerSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('footer'),
  /** Absent in sections saved before step 35: the first variant then. */
  variant: z.enum(SECTION_VARIANTS.footer).optional(),
  content: footerContentSchema,
});

export const sectionSchema = z.discriminatedUnion('type', [
  heroSectionSchema,
  aboutSectionSchema,
  servicesSectionSchema,
  gallerySectionSchema,
  hoursSectionSchema,
  mapSectionSchema,
  contactSectionSchema,
  footerSectionSchema,
]);

/** The sections the AI writes (`GENERATED_SECTION_TYPES`): what `planJsonSchema` offers it. */
const generatedSectionSchema = z.discriminatedUnion('type', [
  heroSectionSchema.omit({ model: true }),
  aboutSectionSchema,
  servicesSectionSchema.omit({ model: true }).extend({ content: generatedServicesContentSchema }),
  contactSectionSchema,
  footerSectionSchema,
]);

/** Content schema of each section type, e.g. to validate one section's content on its own. */
export const sectionContentSchemas = {
  hero: heroContentSchema,
  about: aboutContentSchema,
  services: servicesContentSchema,
  gallery: galleryContentSchema,
  hours: hoursContentSchema,
  map: mapContentSchema,
  contact: contactContentSchema,
  footer: footerContentSchema,
} as const satisfies Record<SectionType, z.ZodType>;

const pageSlugSchema = z.string().regex(PAGE_SLUG_PATTERN, 'Invalid page slug').max(60);

export const pageSchema = z.object({
  slug: pageSlugSchema,
  title: requiredText(80),
  sections: z.array(sectionSchema).min(1).max(30),
});

/** Set by the generator, not by the AI. */
export const planMetaSchema = z.object({
  generatedAt: z.string().max(40),
  pack: z.enum(PACK_TYPES),
  style: z.enum(STYLE_PRESETS),
  usedLogo: z.boolean(),
  source: z.string().max(80),
});

const planObjectSchema = z.object({
  version: z.literal(PLAN_VERSION),
  businessName: requiredText(120),
  tagline: optionalText(200),
  palette: paletteSchema,
  /**
   * Business sector (step 35), chosen by the AI. Absent in plans saved before step 35:
   * `resolvePlanDesign()` works it out from the activity then.
   */
  sector: z.enum(SECTORS).optional(),
  /** Site theme: the sector's own unless the client chose another in Step 6. Absent: the sector's. */
  theme: z.enum(SITE_THEMES).optional(),
  /**
   * The reassurance strip before the footer (step 38, T082), written by the AI for the sector.
   * Absent in older plans: the site shows the sector's `DEFAULT_REASSURANCE` then.
   */
  reassurance: reassuranceSchema.optional(),
  /**
   * The FAQ (step 38, T081), drafted by the AI, edited by the owner. Absent: no FAQ page (older
   * plans, or the owner removed every question).
   */
  faq: faqSchema.optional(),
  /**
   * The owner's company details for the legal page (step 38, T081), entered in Step 6, never by
   * the AI. Absent: every one shows « à compléter ».
   */
  legal: legalInfoSchema.optional(),
  /**
   * The partner brands of a shop's home page (step 38, decision `lina-home-blocks`), entered in
   * Step 6, never by the AI. Absent: no carousel (older plans, or no brand).
   */
  brands: brandsSchema.optional(),
  meta: planMetaSchema.optional(),
  pages: z.array(pageSchema).min(1).max(20),
});

/** Full plan check: the shape, plus unique page slugs and section ids across the plan. */
export const sitePlanSchema = planObjectSchema.superRefine((plan, ctx) => {
  const slugs = new Set<string>();
  const sectionIds = new Set<string>();
  plan.pages.forEach((page, pageIndex) => {
    if (slugs.has(page.slug)) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate page slug "${page.slug}"`,
        path: ['pages', pageIndex, 'slug'],
      });
    }
    slugs.add(page.slug);
    page.sections.forEach((section, sectionIndex) => {
      if (sectionIds.has(section.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate section id "${section.id}"`,
          path: ['pages', pageIndex, 'sections', sectionIndex, 'id'],
        });
      }
      sectionIds.add(section.id);
    });
  });
});

export type SitePalette = z.infer<typeof paletteSchema>;
export type SiteHighlight = z.infer<typeof highlightSchema>;
export type SiteServiceItem = z.infer<typeof serviceItemSchema>;
export type HeroContent = z.infer<typeof heroContentSchema>;
export type HeroSlide = z.infer<typeof heroSlideSchema>;
export type AboutContent = z.infer<typeof aboutContentSchema>;
export type ServicesContent = z.infer<typeof servicesContentSchema>;
export type ContactContent = z.infer<typeof contactContentSchema>;
export type FooterContent = z.infer<typeof footerContentSchema>;
export type GalleryContent = z.infer<typeof galleryContentSchema>;
export type GalleryImage = z.infer<typeof galleryImageSchema>;
export type HoursContent = z.infer<typeof hoursContentSchema>;
export type HoursDay = z.infer<typeof hoursDaySchema>;
export type HoursRange = z.infer<typeof hoursRangeSchema>;
export type MapContent = z.infer<typeof mapContentSchema>;
export type PlanSection = z.infer<typeof sectionSchema>;
/** The section of one type, e.g. `SectionOfType<'hero'>`. */
export type SectionOfType<T extends SectionType> = Extract<PlanSection, { type: T }>;
/** The content of one section type, e.g. `SectionContent<'services'>`. */
export type SectionContent<T extends SectionType> = SectionOfType<T>['content'];
export type PlanPage = z.infer<typeof pageSchema>;
export type PlanMeta = z.infer<typeof planMetaSchema>;
export type SitePlanV2 = z.infer<typeof sitePlanSchema>;

/** First section of a type in the plan (pages in order), or undefined. */
export function findSection<T extends SectionType>(
  plan: Pick<SitePlanV2, 'pages'>,
  type: T,
): SectionOfType<T> | undefined {
  for (const page of plan.pages) {
    const section = page.sections.find((s): s is SectionOfType<T> => s.type === type);
    if (section) return section;
  }
  return undefined;
}

/** Section types that can hold an uploaded image (and its `imageAlt`); the gallery holds several. */
export const IMAGE_SECTION_TYPES = ['hero', 'about'] as const;
export type ImageSectionType = (typeof IMAGE_SECTION_TYPES)[number];

/**
 * Sections whose uploaded image has no text alternative (step 18, T025). The plan schema accepts an
 * empty `imageAlt` (the owner types it after the upload, and the draft autosaves meanwhile), but
 * publishing is refused while this list isn't empty.
 */
export function missingImageAlts(
  plan: Pick<SitePlanV2, 'pages'>,
): (ImageSectionType | 'gallery' | 'services')[] {
  const missing: (ImageSectionType | 'gallery' | 'services')[] = [];
  const lacksAlt = (picture: { image?: string; imageAlt?: string }) =>
    (picture.image ?? '').trim() !== '' && !(picture.imageAlt ?? '').trim();
  const hero = findSection(plan, 'hero');
  if (hero && heroSlides(hero.content).some(lacksAlt)) missing.push('hero');
  const about = findSection(plan, 'about');
  if (about && lacksAlt(about.content)) missing.push('about');
  const gallery = findSection(plan, 'gallery');
  if (gallery && gallery.content.images.some(lacksAlt)) missing.push('gallery');
  // The services items' pictures (step 51, decision `section-models-item-images`).
  const services = findSection(plan, 'services');
  if (services && services.content.items.some(lacksAlt)) missing.push('services');
  return missing;
}

/**
 * The hero's slides in order (step 38, decision `lina-hero-slides`): its own fields as slide 1,
 * then `extraSlides`, never more than `HERO_SLIDES_MAX`.
 */
export function heroSlides(content: HeroContent): HeroSlide[] {
  const { title, subtitle, ctaLabel, image, imageAlt } = content;
  return [{ title, subtitle, ctaLabel, image, imageAlt }, ...(content.extraSlides ?? [])].slice(
    0,
    HERO_SLIDES_MAX,
  );
}

/** What a slide's fields can be changed to (Step 6). */
export type HeroSlidePatch = Partial<HeroSlide>;

/**
 * Changes slide `index` (0: the hero's own fields) of the hero's content in place (Step 6, decision
 * `lina-hero-slides`). An index past the last slide changes nothing.
 */
export function updateHeroSlide(content: HeroContent, index: number, patch: HeroSlidePatch): void {
  if (index === 0) {
    Object.assign(content, pickSlideFields(patch));
    return;
  }
  const slide = content.extraSlides?.[index - 1];
  if (slide) Object.assign(slide, pickSlideFields(patch));
}

/** Adds an empty slide (title « Nouvelle diapositive ») unless the hero has 3; returns its index. */
export function addHeroSlide(content: HeroContent): number | null {
  const count = heroSlides(content).length;
  if (count >= HERO_SLIDES_MAX) return null;
  content.extraSlides = [
    ...(content.extraSlides ?? []),
    { title: 'Nouvelle diapositive', subtitle: '', ctaLabel: '', image: '', imageAlt: '' },
  ];
  return count;
}

/**
 * Removes slide `index` unless it is the last one left. Removing slide 1 moves slide 2 into the
 * hero's own fields. The highlights stay. Returns whether a slide was removed.
 */
export function removeHeroSlide(content: HeroContent, index: number): boolean {
  const slides = heroSlides(content);
  if (slides.length <= 1 || index < 0 || index >= slides.length) return false;
  const rest = slides.filter((_, i) => i !== index);
  Object.assign(content, rest[0]);
  if (rest.length > 1) content.extraSlides = rest.slice(1);
  else delete content.extraSlides;
  return true;
}

function pickSlideFields(patch: HeroSlidePatch): HeroSlidePatch {
  const fields: HeroSlidePatch = {};
  for (const key of ['title', 'subtitle', 'ctaLabel', 'image', 'imageAlt'] as const) {
    if (patch[key] !== undefined) fields[key] = patch[key];
  }
  return fields;
}

/**
 * JSON Schema of what the AI must produce: the plan without `meta`, which the generator adds, nor
 * `theme`, which follows the sector. Unlike stored plans, the AI must give the `sector` and each
 * section's `variant` (step 35), and the `reassurance` strip and the `faq` (step 38). The `legal`
 * details and the partner `brands` are the owner's, never the AI's, and so are the gallery, hours
 * and map sections (step 21): the AI's sections are `GENERATED_SECTION_TYPES` only.
 * Refinements (non-blank strings, unique ids) aren't expressible in it, so always re-check the
 * answer with `sitePlanSchema`.
 * Zod writes the section union as `oneOf`; it becomes `anyOf`, which Gemini's structured output
 * supports. The branches can't overlap (each has its own `type` const), so the meaning is equal.
 */
export const planJsonSchema = z.toJSONSchema(
  planObjectSchema.omit({ meta: true, theme: true, legal: true, brands: true }).extend({
    pages: z
      .array(
        z.object({
          slug: pageSlugSchema,
          title: requiredText(80),
          sections: z.array(generatedSectionSchema).min(1).max(30),
        }),
      )
      .min(1)
      .max(20),
  }),
  {
    override: (ctx) => {
      const schema = ctx.jsonSchema;
      if (schema.oneOf) {
        schema.anyOf = schema.oneOf;
        delete schema.oneOf;
      }
      const properties = schema.properties ?? {};
      const required = (name: string) => {
        if (name in properties && !schema.required?.includes(name)) {
          schema.required = [...(schema.required ?? []), name];
        }
      };
      if ('pages' in properties) {
        required('sector');
        required('reassurance');
        required('faq');
      }
      if ('content' in properties) {
        required('variant');
        // A retired variant still parses but isn't offered to the AI (decision `lina-hero-banner`).
        const variant = properties.variant as { enum?: unknown[] } | undefined;
        const type = (properties.type as { const?: unknown } | undefined)?.const;
        const retired: readonly unknown[] =
          typeof type === 'string' && type in RETIRED_VARIANTS
            ? RETIRED_VARIANTS[type as keyof typeof RETIRED_VARIANTS]
            : [];
        if (variant?.enum) variant.enum = variant.enum.filter((name) => !retired.includes(name));
      }
      // The hero's content: the AI writes 3 slides (step 38, decision `lina-hero-slides`).
      if ('extraSlides' in properties) required('extraSlides');
    },
  },
);

// ---------------------------------------------------------------------------------------------
// Design choices (step 35, T070): sector, theme and section variants, with their defaults.

/** The default (first) variant of a section type. */
export function defaultVariant<T extends SectionType>(type: T): SectionVariant<T> {
  return SECTION_VARIANTS[type][0] as SectionVariant<T>;
}

/** The section's variant, or its type's default when it has none or an unknown one. */
export function sectionVariant<T extends SectionType>(section: {
  type: T;
  variant?: string;
}): SectionVariant<T> {
  const variants: readonly string[] = SECTION_VARIANTS[section.type];
  return (
    section.variant && variants.includes(section.variant)
      ? section.variant
      : defaultVariant(section.type)
  ) as SectionVariant<T>;
}

/** FNV-1a, for a stable pick by site. */
function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Whether `name` is one of the section models of `type` (step 51). */
export function isSectionModel<T extends SectionModelType>(
  type: T,
  name: unknown,
): name is SectionModel<T> {
  return (
    typeof name === 'string' && (SECTION_MODEL_VARIANTS[type] as readonly string[]).includes(name)
  );
}

/**
 * The model a site's hero or services shows when its section names none (a custom design made
 * before step 51): one of the type's models picked by a hash of the site id, so sites differ and
 * a site keeps the same one.
 */
export function defaultSectionModel<T extends SectionModelType>(
  type: T,
  siteId = '',
): SectionModel<T> {
  const models = SECTION_MODEL_VARIANTS[type];
  return models[hashText(`${type}:${siteId}`) % models.length] as SectionModel<T>;
}

/**
 * The section model drawing a hero or services section under a custom design (step 51, decision
 * `section-models-design`): its own `model`, else `defaultSectionModel()` for the site.
 */
export function sectionModel<T extends SectionModelType>(
  section: { type: T; model?: string },
  siteId = '',
): SectionModel<T> {
  return isSectionModel(section.type, section.model)
    ? section.model
    : defaultSectionModel(section.type, siteId);
}

/** What `resolvePlanDesign()` works the sector out from when the plan has none. */
export interface PlanDesignHints {
  activity?: string | null;
  description?: string | null;
}

/**
 * The plan with every design choice filled in: the sector (else `detectSector` on the activity and
 * description, or on the plan's own texts without hints), the theme (else the sector's) and each
 * section's variant (else its type's first). Plans and published snapshots saved before step 35
 * have none of them. Returns a new plan; the input is left as is.
 */
export function resolvePlanDesign<P extends SitePlanV2>(
  plan: P,
  hints: PlanDesignHints = {},
): P & { sector: Sector; theme: Sector } {
  const hintText = [hints.activity, hints.description].filter(Boolean).join(' ');
  const sector =
    plan.sector ??
    detectSector(hintText.trim() ? hintText : [plan.businessName, plan.tagline].join(' '));
  return {
    ...plan,
    sector,
    theme: plan.theme ?? themeForSector(sector),
    pages: plan.pages.map((page) => ({
      ...page,
      sections: page.sections.map((section) => ({ ...section, variant: sectionVariant(section) })),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Legacy plan (v1): the fixed four-page structure the prototype stored in localStorage.

export interface LegacySitePlan {
  businessName: string;
  tagline: string;
  palette: SitePalette;
  meta?: {
    generatedAt: string;
    /** French values in the prototype (`vitrine`). */
    pack: string;
    style: string;
    usedLogo: boolean;
    source: string;
  };
  pages: {
    accueil: HeroContent;
    apropos: AboutContent;
    services: ServicesContent;
    contact: ContactContent;
  };
}

/** Slug and title of the single vitrine page (decision `page-structure`). */
export const HOME_PAGE = { slug: 'accueil', title: 'Accueil' } as const;

/** True for a v1 plan: no `version`, and `pages` is an object rather than an array. */
export function isLegacyPlan(value: unknown): value is LegacySitePlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Record<string, unknown>;
  return (
    plan.version === undefined &&
    !!plan.pages &&
    typeof plan.pages === 'object' &&
    !Array.isArray(plan.pages)
  );
}

function legacyMeta(meta: LegacySitePlan['meta']): PlanMeta | undefined {
  if (!meta) return undefined;
  const style = (STYLE_PRESETS as readonly string[]).includes(meta.style)
    ? (meta.style as StylePreset)
    : 'moderne';
  return {
    generatedAt: meta.generatedAt,
    pack: meta.pack === 'ecommerce' ? 'ecommerce' : 'showcase',
    style,
    usedLogo: meta.usedLogo,
    source: meta.source,
  };
}

/**
 * Converts a v1 plan into a v2 plan: one `accueil` page with the hero, about, services, contact
 * and footer sections, in that order. Every field is kept; the footer shows the tagline.
 * The result isn't validated here: pass it to `sitePlanSchema` (or `normalizePlan`).
 */
export function legacyPlanToV2(legacy: LegacySitePlan): SitePlanV2 {
  const { accueil, apropos, services, contact } = legacy.pages;
  const meta = legacyMeta(legacy.meta);
  return {
    version: PLAN_VERSION,
    businessName: legacy.businessName,
    tagline: legacy.tagline,
    palette: { ...legacy.palette },
    ...(meta ? { meta } : {}),
    pages: [
      {
        ...HOME_PAGE,
        sections: [
          {
            id: 'hero',
            type: 'hero',
            content: {
              title: accueil.title,
              subtitle: accueil.subtitle,
              ctaLabel: accueil.ctaLabel,
              image: accueil.image,
              imageAlt: accueil.imageAlt,
              highlights: accueil.highlights.map((h) => ({ title: h.title, text: h.text })),
            },
          },
          {
            id: 'about',
            type: 'about',
            content: {
              title: apropos.title,
              story: apropos.story,
              image: apropos.image,
              imageAlt: apropos.imageAlt,
              values: apropos.values.map((v) => ({ title: v.title, text: v.text })),
            },
          },
          {
            id: 'services',
            type: 'services',
            content: {
              title: services.title,
              intro: services.intro,
              items: services.items.map((item) => ({
                title: item.title,
                description: item.description,
                priceHint: item.priceHint,
              })),
            },
          },
          {
            id: 'contact',
            type: 'contact',
            content: {
              title: contact.title,
              intro: contact.intro,
              address: contact.address,
              phone: contact.phone,
              email: contact.email,
              hours: contact.hours,
            },
          },
          { id: 'footer', type: 'footer', content: { text: legacy.tagline } },
        ],
      },
    ],
  };
}

/**
 * Accepts a v2 plan or a v1 plan (converted first) and returns a valid v2 plan with its design
 * choices filled in (`resolvePlanDesign`, from `hints` when it has no sector), or null when it
 * doesn't validate. Use it on anything read from storage.
 */
export function normalizePlan(value: unknown, hints?: PlanDesignHints): SitePlanV2 | null {
  let candidate: unknown = value;
  if (isLegacyPlan(value)) {
    try {
      candidate = legacyPlanToV2(value);
    } catch {
      return null; // a v1 plan with missing pages or arrays
    }
  }
  const result = sitePlanSchema.safeParse(candidate);
  return result.success ? resolvePlanDesign(result.data, hints) : null;
}

// Site plan v2 (step 06): a site is a list of pages, each made of ordered sections.
// The Zod schemas are the single source of truth: the TypeScript types are inferred from them,
// the backend validates with them, and `planJsonSchema` is what the AI is asked to produce.
import { z } from 'zod';

export const PLAN_VERSION = 2;

/** Section types, in the order a generated vitrine page lists them. */
export const SECTION_TYPES = ['hero', 'about', 'services', 'contact', 'footer'] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

/** Style presets, as stored in `site.style`. */
export const STYLE_PRESETS = ['moderne', 'editorial', 'chaleureux', 'minimaliste'] as const;
export type StylePreset = (typeof STYLE_PRESETS)[number];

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

export const serviceItemSchema = z.object({
  title: requiredText(120),
  description: optionalText(1000),
  priceHint: optionalText(120),
});

// Section contents: the fields of the old fixed plan (`pages.accueil`, `pages.apropos`…),
// moved into their section. `image` is a URL, or empty when the section has no picture.

export const heroContentSchema = z.object({
  title: requiredText(160),
  subtitle: optionalText(400),
  ctaLabel: optionalText(60),
  image: optionalText(2048),
  imageAlt: optionalText(250),
  highlights: z.array(highlightSchema).min(1).max(6),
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

export const contactContentSchema = z.object({
  title: requiredText(160),
  intro: optionalText(1000),
  address: optionalText(300),
  phone: optionalText(40),
  email: optionalText(254),
  hours: optionalText(500),
});

export const footerContentSchema = z.object({
  /** Short line shown next to the business name (the tagline by default). */
  text: optionalText(300),
});

const sectionIdSchema = z.string().regex(SECTION_ID_PATTERN, 'Invalid section id');

export const heroSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('hero'),
  content: heroContentSchema,
});
export const aboutSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('about'),
  content: aboutContentSchema,
});
export const servicesSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('services'),
  content: servicesContentSchema,
});
export const contactSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('contact'),
  content: contactContentSchema,
});
export const footerSectionSchema = z.object({
  id: sectionIdSchema,
  type: z.literal('footer'),
  content: footerContentSchema,
});

export const sectionSchema = z.discriminatedUnion('type', [
  heroSectionSchema,
  aboutSectionSchema,
  servicesSectionSchema,
  contactSectionSchema,
  footerSectionSchema,
]);

/** Content schema of each section type, e.g. to validate one section's content on its own. */
export const sectionContentSchemas = {
  hero: heroContentSchema,
  about: aboutContentSchema,
  services: servicesContentSchema,
  contact: contactContentSchema,
  footer: footerContentSchema,
} as const satisfies Record<SectionType, z.ZodType>;

export const pageSchema = z.object({
  slug: z.string().regex(PAGE_SLUG_PATTERN, 'Invalid page slug').max(60),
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
export type AboutContent = z.infer<typeof aboutContentSchema>;
export type ServicesContent = z.infer<typeof servicesContentSchema>;
export type ContactContent = z.infer<typeof contactContentSchema>;
export type FooterContent = z.infer<typeof footerContentSchema>;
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

/** Section types that can hold an uploaded image (and its `imageAlt`). */
export const IMAGE_SECTION_TYPES = ['hero', 'about'] as const;
export type ImageSectionType = (typeof IMAGE_SECTION_TYPES)[number];

/**
 * Sections whose uploaded image has no text alternative (step 18, T025). The plan schema accepts an
 * empty `imageAlt` (the owner types it after the upload, and the draft autosaves meanwhile), but
 * publishing is refused while this list isn't empty.
 */
export function missingImageAlts(plan: Pick<SitePlanV2, 'pages'>): ImageSectionType[] {
  const missing: ImageSectionType[] = [];
  for (const type of IMAGE_SECTION_TYPES) {
    const section = findSection(plan, type);
    if (section?.content.image.trim() && !section.content.imageAlt.trim()) missing.push(type);
  }
  return missing;
}

/**
 * JSON Schema of what the AI must produce: the plan without `meta`, which the generator adds.
 * Refinements (non-blank strings, unique ids) aren't expressible in it, so always re-check the
 * answer with `sitePlanSchema`.
 * Zod writes the section union as `oneOf`; it becomes `anyOf`, which Gemini's structured output
 * supports. The branches can't overlap (each has its own `type` const), so the meaning is equal.
 */
export const planJsonSchema = z.toJSONSchema(planObjectSchema.omit({ meta: true }), {
  override: (ctx) => {
    const schema = ctx.jsonSchema;
    if (schema.oneOf) {
      schema.anyOf = schema.oneOf;
      delete schema.oneOf;
    }
  },
});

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
 * Accepts a v2 plan or a v1 plan (converted first) and returns a valid v2 plan, or null when it
 * doesn't validate. Use it on anything read from storage.
 */
export function normalizePlan(value: unknown): SitePlanV2 | null {
  let candidate: unknown = value;
  if (isLegacyPlan(value)) {
    try {
      candidate = legacyPlanToV2(value);
    } catch {
      return null; // a v1 plan with missing pages or arrays
    }
  }
  const result = sitePlanSchema.safeParse(candidate);
  return result.success ? result.data : null;
}

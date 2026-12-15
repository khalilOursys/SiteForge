import {
  FAQ_LIMITS,
  faqItemSchema,
  type FaqItem,
  HERO_SLIDES_MAX,
  heroSlideSchema,
  type HeroSlide,
  HOME_PAGE,
  isSector,
  PLAN_VERSION,
  planJsonSchema,
  REASSURANCE_LIMITS,
  reassuranceItemSchema,
  type ReassuranceItem,
  GENERATED_SECTION_TYPES,
  sectionVariant,
  type SectionType,
} from '@siteforge/shared';
import type { GenerationInput } from '../generation.types';

// What Gemini writes, and what the server adds (T027). The response schema is `planJsonSchema`
// (the shared source of truth) minus the fields the server owns: the model never sees or writes
// them, which saves tokens and removes whole kinds of errors (an altered name, invented contact
// details, image URLs, duplicate ids). `completeGeminiPlan()` then puts them back, so the result
// is a full plan for `sitePlanSchema`. The prompt (`prompt.ts`) describes the same fields.

/** Plan fields set by the server: the version, the site's name and its palette (step 08). */
export const SERVER_PLAN_FIELDS = ['version', 'businessName', 'palette'] as const;
/** Page fields set by the server: the plan has one page (decision `page-structure`). */
export const SERVER_PAGE_FIELDS = ['slug', 'title'] as const;
/** Section ids are set by the server (`savePlan()` turns them into UUIDs anyway). */
export const SERVER_SECTION_FIELDS = ['id'] as const;
/**
 * Content fields set by the server: no image yet (the client adds photos in the editor), and the
 * contact details come from the site record, never from the model.
 */
export const SERVER_CONTENT_FIELDS: Readonly<Partial<Record<SectionType, readonly string[]>>> = {
  hero: ['image'],
  about: ['image'],
  contact: ['address', 'phone', 'email'],
};
/** Fields of the hero's extra slides set by the server (step 38): no picture either. */
export const SERVER_SLIDE_FIELDS = ['image'] as const;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The object at `path`, or a loud error: a change in the shared schema must fail the tests. */
function objectAt(value: unknown, path: string): JsonObject {
  if (!isObject(value)) throw new Error(`Gemini response schema: no object at ${path}`);
  return value;
}

function removeProperties(schema: JsonObject, names: readonly string[], path: string): void {
  const properties = objectAt(schema.properties, `${path}.properties`);
  for (const name of names) {
    if (!(name in properties)) throw new Error(`Gemini response schema: no ${path}.${name}`);
    delete properties[name];
  }
  if (Array.isArray(schema.required)) {
    schema.required = schema.required.filter((name) => !names.includes(name as string));
  }
}

/**
 * Array bounds Gemini can't serve: with the nested `minItems`/`maxItems` of the plan (pages,
 * sections, highlights, items), `gemini-3.5-flash-lite` answers 400 INVALID_ARGUMENT « The
 * specified schema produces a constraint that has too many states for serving » (checked live on
 * 2026-12-02; string `maxLength` and `pattern` are accepted). The prompt states the counts, and
 * `sitePlanSchema` still enforces them.
 */
const UNSERVABLE_KEYWORDS = ['minItems', 'maxItems'];

function removeKeywords(node: unknown, keywords: readonly string[]): void {
  if (Array.isArray(node)) {
    node.forEach((child) => removeKeywords(child, keywords));
  } else if (isObject(node)) {
    for (const key of keywords) delete node[key];
    for (const [key, child] of Object.entries(node)) {
      // `properties` maps names to schemas: a property named like a keyword stays.
      if (key === 'properties' && isObject(child)) {
        Object.values(child).forEach((property) => removeKeywords(property, keywords));
      } else {
        removeKeywords(child, keywords);
      }
    }
  }
}

/** `planJsonSchema` without the server-owned fields nor the array bounds Gemini can't serve. */
export function buildGeminiResponseSchema(source: unknown = planJsonSchema): JsonObject {
  const schema = objectAt(structuredClone(source), 'root');
  delete schema.$schema; // meaningless to Gemini
  removeProperties(schema, SERVER_PLAN_FIELDS, 'plan');

  const pages = objectAt(objectAt(schema.properties, 'plan.properties').pages, 'plan.pages');
  const page = objectAt(pages.items, 'pages.items');
  removeProperties(page, SERVER_PAGE_FIELDS, 'page');

  const sections = objectAt(objectAt(page.properties, 'page.properties').sections, 'sections');
  const branches = objectAt(sections.items, 'sections.items').anyOf;
  if (!Array.isArray(branches)) throw new Error('Gemini response schema: no sections anyOf');

  const seen = new Set<string>();
  for (const [index, branchValue] of branches.entries()) {
    const branch = objectAt(branchValue, `sections.anyOf[${index}]`);
    const properties = objectAt(branch.properties, `sections.anyOf[${index}].properties`);
    const type = objectAt(properties.type, `sections.anyOf[${index}].type`).const;
    if (typeof type !== 'string') throw new Error('Gemini response schema: section without type');
    seen.add(type);
    removeProperties(branch, SERVER_SECTION_FIELDS, `section ${type}`);
    const content = objectAt(properties.content, `section ${type}.content`);
    removeProperties(content, SERVER_CONTENT_FIELDS[type as SectionType] ?? [], `${type}.content`);
    if (type === 'hero') {
      const slides = objectAt(
        objectAt(content.properties, 'hero.content.properties').extraSlides,
        'hero.content.extraSlides',
      );
      removeProperties(objectAt(slides.items, 'extraSlides.items'), SERVER_SLIDE_FIELDS, 'slide');
    }
  }
  const missing = GENERATED_SECTION_TYPES.filter((type) => !seen.has(type));
  if (missing.length > 0) {
    throw new Error(`Gemini response schema: no branch for ${missing.join(', ')}`);
  }
  removeKeywords(schema, UNSERVABLE_KEYWORDS);
  return schema;
}

/** The `responseJsonSchema` sent with every request. */
export const geminiResponseSchema = buildGeminiResponseSchema();

/**
 * The `responseJsonSchema` of a FAQ draft alone (step 38, T081): an object with the plan's `faq`
 * property only, taken from the schema above so the two never differ.
 */
export function buildGeminiFaqSchema(planSchema: JsonObject = geminiResponseSchema): JsonObject {
  const faq = objectAt(objectAt(planSchema.properties, 'plan.properties').faq, 'plan.faq');
  return {
    type: 'object',
    properties: { faq: structuredClone(faq) },
    required: ['faq'],
    additionalProperties: false,
  };
}

export const geminiFaqSchema = buildGeminiFaqSchema();

/** The meta of the plan, set by the generator. */
export interface GeminiPlanMeta {
  generatedAt: string;
  source: string;
}

/** The address line of the contact section: street, then postal code and city. */
export function contactAddress(contact: GenerationInput['contact']): string {
  const town = [contact.postalCode.trim(), contact.city.trim()].filter(Boolean).join(' ');
  return [contact.address.trim(), town].filter(Boolean).join(', ').slice(0, 300);
}

function completeContent(type: unknown, content: unknown, input: GenerationInput): unknown {
  if (!isObject(content)) return content;
  if (type === 'hero') {
    const { extraSlides, ...rest } = content;
    return { ...rest, image: '', ...completeHeroSlides(extraSlides) };
  }
  if (type === 'about') return { ...content, image: '' };
  if (type === 'contact') {
    return {
      ...content,
      address: contactAddress(input.contact),
      phone: input.contact.phone.trim().slice(0, 40),
      email: input.contact.email.trim().toLowerCase().slice(0, 254),
    };
  }
  return content;
}

/**
 * The section's variant: the model's when it is one of its type's, else the type's default (step
 * 35). A layout isn't worth a retry. An unknown type is left alone, for the schema to reject.
 */
function completeVariant(type: unknown, variant: unknown): { variant?: string } {
  if (typeof type !== 'string' || !(GENERATED_SECTION_TYPES as readonly string[]).includes(type))
    return {};
  return {
    variant: sectionVariant({
      type: type as SectionType,
      variant: typeof variant === 'string' ? variant : undefined,
    }),
  };
}

/**
 * The hero's slides 2 and 3 the model wrote (step 38, decision `lina-hero-slides`), cleaned like
 * the strip: the valid slides are kept (non-blank title, lengths within the limits), at most 2,
 * without a picture (the owner adds them). Fewer than asked is not worth a retry: the hero then
 * has 1 or 2 slides.
 */
export function completeHeroSlides(value: unknown): { extraSlides?: HeroSlide[] } {
  if (!Array.isArray(value)) return {};
  const slides = value
    .map((slide) =>
      heroSlideSchema.safeParse(
        isObject(slide) ? { subtitle: '', ctaLabel: '', imageAlt: '', ...slide, image: '' } : slide,
      ),
    )
    .flatMap((result) => (result.success ? [result.data] : []))
    .slice(0, HERO_SLIDES_MAX - 1);
  return slides.length > 0 ? { extraSlides: slides } : {};
}

/**
 * The reassurance strip the model wrote (step 38, T082), cleaned like the variants: the valid
 * items (known icon, non-blank title, lengths within the limits) are kept, at most 4. With fewer
 * than 3 the field is left out and the site shows the sector's fixed strip: not worth a retry.
 */
export function completeReassurance(value: unknown): { reassurance?: ReassuranceItem[] } {
  if (!Array.isArray(value)) return {};
  const items = value
    .map((item) => reassuranceItemSchema.safeParse(item))
    .flatMap((result) => (result.success ? [result.data] : []))
    .slice(0, REASSURANCE_LIMITS.maxItems);
  return items.length >= REASSURANCE_LIMITS.minItems ? { reassurance: items } : {};
}

/**
 * The FAQ the model wrote (step 38, T081), cleaned like the strip: the valid questions are kept,
 * at most `FAQ_LIMITS.maxItems`. With none left the field is left out (no FAQ page; the owner can
 * ask for a draft in Step 6): not worth a retry of the whole site.
 */
export function completeFaq(value: unknown): { faq?: FaqItem[] } {
  if (!Array.isArray(value)) return {};
  const items = value
    .map((item) => faqItemSchema.safeParse(item))
    .flatMap((result) => (result.success ? [result.data] : []))
    .slice(0, FAQ_LIMITS.maxItems);
  return items.length >= FAQ_LIMITS.minItems ? { faq: items } : {};
}

/**
 * French typography and the one grammar slip the model makes (step 11 evaluation): the straight
 * apostrophe becomes ’, a hyphen between spaces an en dash, and « je » before a vowel is elided
 * (« Je exerce » → « J’exerce »; not after a hyphen: « puis-je avoir »). Never longer than the
 * input, so the schema limits still hold.
 */
export function polishFrenchText(text: string): string {
  return text
    .replace(/'/g, '’')
    .replace(/ - /g, ' – ')
    .replace(/(?<![\p{L}-])([Jj])e (?=[aeiouyéèêëàâîïôûü])/gu, '$1’');
}

/** Applies `polishFrenchText` to every string of the model's output (not to object keys). */
export function polishStrings(value: unknown): unknown {
  if (typeof value === 'string') return polishFrenchText(value);
  if (Array.isArray(value)) return value.map(polishStrings);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, polishStrings(child)]),
    );
  }
  return value;
}

/**
 * Turns the model's JSON into a full plan: polishes its French typography, adds the server-owned
 * fields and overwrites any the model wrote anyway (those keep the site's own spelling). Works on
 * unknown input: what isn't the expected shape is left as is, for `sitePlanSchema` to reject (and
 * the service to retry).
 */
export function completeGeminiPlan(
  modelOutput: JsonObject,
  input: GenerationInput,
  meta: GeminiPlanMeta,
): JsonObject {
  const output = polishStrings(modelOutput) as JsonObject;
  const usedIds = new Set<string>();
  const sectionId = (type: unknown): string => {
    const base = typeof type === 'string' && /^[a-z]+$/.test(type) ? type : 'section';
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
    usedIds.add(id);
    return id;
  };

  const pages = Array.isArray(output.pages)
    ? output.pages.map((page: unknown, index) => {
        if (!isObject(page)) return page;
        const header =
          index === 0 ? HOME_PAGE : { slug: `page-${index + 1}`, title: `Page ${index + 1}` };
        const sections = Array.isArray(page.sections)
          ? page.sections.map((section: unknown) =>
              isObject(section)
                ? {
                    ...section,
                    id: sectionId(section.type),
                    ...completeVariant(section.type, section.variant),
                    content: completeContent(section.type, section.content, input),
                  }
                : section,
            )
          : page.sections;
        return { ...page, ...header, sections };
      })
    : output.pages;

  // The theme is the client's choice (Step 6): the plan follows the sector until they pick one.
  // The legal details and the partner brands are the owner's (step 38): a model that writes some
  // anyway is ignored.
  const { theme: _theme, legal: _legal, brands: _brands, reassurance, faq, ...rest } = output;
  return {
    ...rest,
    ...completeReassurance(reassurance),
    ...completeFaq(faq),
    // An unknown or missing sector falls back to `general` instead of costing a retry (step 35).
    sector: isSector(output.sector) ? output.sector : 'general',
    version: PLAN_VERSION,
    businessName: input.businessName.trim().slice(0, 120),
    palette: { ...input.palette },
    pages,
    meta: {
      generatedAt: meta.generatedAt,
      pack: input.pack,
      style: input.style,
      usedLogo: input.hasLogo,
      source: meta.source.slice(0, 80),
    },
  };
}

// The site templates (step 38, T072, decision `template-folders`): each folder
// `shared/templates/<id>/` (`site.html`, `base.css`, `themes/<theme>.css`) reaches the code through
// the generated module `generated/templates.ts` (`npm run templates -w shared`). This file parses
// and checks a template once, and lists what the platform requires of every template (the
// standard ones here, and step 37's custom designs, which the server checks the same way).
import { TEMPLATE_FILES } from './generated/templates.js';
import { darkestColor } from './palette.js';
import { SECTION_TYPES, SECTION_VARIANTS, type SectionType } from './plan.js';
import { SITE_THEMES, type SiteTheme } from './sector.js';
import { DEFAULT_TEMPLATE } from './site-view.js';
import { parseTemplate, SECTION_LISTS, type ParsedTemplate } from './template.js';

/** The platform parts a template may ask for with `{{> name}}`. */
export const PLATFORM_PARTS = [
  'head',
  ...SECTION_LISTS,
  'contact-form',
  'cart',
  'placeholder',
  'shop-selection',
] as const;
export type PlatformPart = (typeof PLATFORM_PARTS)[number];

/**
 * The parts every site page must have: the platform's head (title, CSS, palette, runtime), the
 * sections, the footer and the contact form (the only way visitors reach the business).
 */
export const REQUIRED_PARTS: readonly PlatformPart[] = [
  'head',
  'sections',
  'footer',
  'contact-form',
];

/** The blocks a site page defines: one per section type, plus the shop's selection (Pack 2). */
export const TEMPLATE_DEFINES: readonly string[] = [...SECTION_TYPES, 'shop'];

type Node = ParsedTemplate['body'][number];

/** The variant names a define's blocks name, and whether it reads `section.variant` itself. */
function variantUse(nodes: readonly Node[]): { names: Set<string>; readsVariant: boolean } {
  const names = new Set<string>();
  let readsVariant = false;
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (node.kind === 'variant') {
        node.names.forEach((name) => names.add(name));
        walk(node.body);
      } else if (node.kind === 'if') {
        if (node.path.join('.') === 'section.variant') readsVariant = true;
        walk(node.then);
        walk(node.otherwise);
      } else if (node.kind === 'each') {
        walk(node.body);
      } else if (node.kind === 'value' && node.path.join('.') === 'section.variant') {
        readsVariant = true;
      }
    }
  };
  walk(nodes);
  return { names, readsVariant };
}

/**
 * What is wrong with a parsed site page, in English (for the tests and step 37's server checks;
 * never shown to clients): a missing required part, an unknown part, a missing or unknown define,
 * a variant block naming an unknown variant, or a variant no block handles. A define handles every
 * variant when it has no variant block (one layout for all) or reads `{{section.variant}}`
 * (a class modifier); otherwise each variant needs its `{{#variant}}` block.
 */
export function checkSiteTemplate(template: ParsedTemplate): string[] {
  const problems: string[] = [];
  for (const part of REQUIRED_PARTS) {
    if (!template.partials.has(part)) problems.push(`Missing {{> ${part}}}`);
  }
  for (const part of template.partials) {
    if (!(PLATFORM_PARTS as readonly string[]).includes(part)) {
      problems.push(`Unknown part {{> ${part}}}`);
    }
  }
  for (const name of template.defines.keys()) {
    if (!TEMPLATE_DEFINES.includes(name)) problems.push(`Unknown define "${name}"`);
  }
  for (const name of TEMPLATE_DEFINES) {
    const define = template.defines.get(name);
    if (!define) {
      problems.push(`Missing {{#define ${name}}}`);
      continue;
    }
    const known: readonly string[] =
      name in SECTION_VARIANTS ? SECTION_VARIANTS[name as SectionType] : [];
    const { names, readsVariant } = variantUse(define);
    for (const variant of names) {
      if (!known.includes(variant)) problems.push(`Unknown variant "${variant}" in "${name}"`);
    }
    if (names.size && !readsVariant) {
      for (const variant of known) {
        if (!names.has(variant))
          problems.push(`No block for the variant "${variant}" of "${name}"`);
      }
    }
  }
  return problems;
}

/** A template ready to render: its page parsed and checked, its CSS by theme. */
export interface SiteTemplate {
  id: string;
  page: ParsedTemplate;
  /** `base.css`: layout, components and states, through the `--sf-*` variables. */
  baseCss: string;
  /** `themes/<theme>.css`, for the themes the template has a file for. */
  themeCss: Partial<Record<SiteTheme, string>>;
}

const cache = new Map<string, SiteTemplate>();

/** The ids of the templates in the repo. */
export function siteTemplateIds(): string[] {
  return Object.keys(TEMPLATE_FILES);
}

/**
 * The template `id` (the default one when absent or unknown), parsed and checked once. Throws when
 * the template itself is broken: the unit tests catch that before it ships.
 */
export function siteTemplate(id: string = DEFAULT_TEMPLATE): SiteTemplate {
  const key = Object.hasOwn(TEMPLATE_FILES, id) ? id : DEFAULT_TEMPLATE;
  const cached = cache.get(key);
  if (cached) return cached;
  const files = TEMPLATE_FILES[key];
  if (!files?.['site.html'] || files['base.css'] === undefined) {
    throw new Error(`Site template "${key}" is incomplete`);
  }
  const page = parseTemplate(files['site.html']);
  const problems = checkSiteTemplate(page);
  if (problems.length) throw new Error(`Site template "${key}": ${problems.join('; ')}`);
  const themeCss: Partial<Record<SiteTheme, string>> = {};
  for (const theme of SITE_THEMES) {
    const css = files[`themes/${theme}.css`];
    if (css !== undefined) themeCss[theme] = css;
  }
  const template: SiteTemplate = { id: key, page, baseCss: files['base.css'], themeCss };
  cache.set(key, template);
  return template;
}

/** The `--sf-surface…` colors declared in the first `:root { … }` block of a CSS text. */
export function rootSurfaces(css: string): Record<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const surfaces: Record<string, string> = {};
  for (const match of root.matchAll(/--sf-(surface(?:-[a-z]+)?)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    surfaces[match[1]] = match[2].toLowerCase();
  }
  return surfaces;
}

/**
 * The background the palette's contrast is checked against for a theme (the « Contrast rule »
 * of `docs/steps/site-design-plan.md`): the darkest of its light surfaces (`--sf-surface`,
 * `-alt`, `-deep`; the theme's values over the base's). Palette colors are drawn on all of them.
 */
export function themeContrastSurface(template: SiteTemplate, theme: SiteTheme): string {
  const surfaces = {
    ...rootSurfaces(template.baseCss),
    ...rootSurfaces(template.themeCss[theme] ?? ''),
  };
  return darkestColor(Object.values(surfaces));
}

/** The CSS of a site in `theme`: the template's base, then the theme's file (when it has one). */
export function siteCss(template: SiteTemplate, theme: SiteTheme): string {
  return `${template.baseCss}
${template.themeCss[theme] ?? ''}`;
}

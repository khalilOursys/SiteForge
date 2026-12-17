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
  'search',
  'account-link',
  'shop-dialogs',
  'placeholder',
  'add-to-cart',
  'quick-add',
  'quick-view',
  'shop-filters',
  'shop-sort',
  'cart-page',
  'checkout-page',
  'login-page',
  'account-page',
  'icon',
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

/**
 * The blocks a site page defines: one per section type, plus the Pack 2 shop's (decision
 * `shop-rendering`): `categories` and `shop` (the home page's « Explorez par catégorie » and
 * « Nos essentiels », Lina's `index.html`), `listing` (`/boutique` and
 * the category pages, decision `lina-layout-match`), `product`, `cart` and `checkout` (`/commande`,
 * decision `lina-checkout-page`; `shopPageView()`), the information pages `legal`
 * (`/mentions-legales`) and `faq` (decision `lina-extra-pages`), and the customer's `login`
 * (`/connexion`) and `account` (`/compte`, T080).
 */
export const TEMPLATE_DEFINES: readonly string[] = [
  ...SECTION_TYPES,
  'categories',
  'shop',
  'arrivals',
  'brands',
  'listing',
  'product',
  'cart',
  'checkout',
  'cta',
  'notfound',
  'legal',
  'faq',
  'login',
  'account',
];

/**
 * The section types added after step 37's custom designs (step 21, T044): a design may define
 * them, and when it doesn't the platform's own blocks show (`platform-sections.html`,
 * `customSiteTemplate()`), so designs saved before keep passing `checkDesignTemplate()`. A
 * standard template must define them like every other block.
 */
export const OPTIONAL_DESIGN_DEFINES: readonly SectionType[] = ['gallery', 'hours', 'map'];

/**
 * Optional defines a template calls itself with `{{> name}}` (template.ts): `product-card`, one
 * product of a grid (inside `{{#each}}`, the item is the card, `productCardView()`), `socials`,
 * `legal-text`, a paragraph of the legal page (the item has `parts`, « à compléter » marked), and
 * `hero-slide`, one slide of the hero (the item is a slide of the hero view's `slides`).
 */
export const TEMPLATE_FRAGMENTS: readonly string[] = [
  'product-card',
  'socials',
  'legal-text',
  'hero-slide',
];

/** Parts a define must hold: without them a visitor couldn't order. */
export const DEFINE_PARTS: Readonly<Record<string, readonly PlatformPart[]>> = {
  product: ['add-to-cart'],
  cart: ['cart-page'],
  checkout: ['checkout-page'],
  login: ['login-page'],
  account: ['account-page'],
};

export type TemplateNodeOf = ParsedTemplate['body'][number];
type Node = TemplateNodeOf;

/** The platform parts (and fragments) a list of template nodes asks for, at any depth. */
export function partsIn(nodes: readonly Node[]): Set<string> {
  const parts = new Set<string>();
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (node.kind === 'partial') parts.add(node.name);
      else if (node.kind === 'variant' || node.kind === 'each') walk(node.body);
      else if (node.kind === 'if') {
        walk(node.then);
        walk(node.otherwise);
      }
    }
  };
  walk(nodes);
  return parts;
}

/**
 * The first names of the view paths a list of template nodes reads (`nav` for `{{#each nav}}`,
 * `site` for `{{site.name}}`), at any depth; `this`, `section` and `@…` included as they are.
 */
export function rootPathsIn(nodes: readonly Node[]): Set<string> {
  const names = new Set<string>();
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (node.kind === 'value') names.add(node.path[0]);
      else if (node.kind === 'each') {
        names.add(node.path[0]);
        walk(node.body);
      } else if (node.kind === 'if') {
        names.add(node.path[0]);
        walk(node.then);
        walk(node.otherwise);
      } else if (node.kind === 'variant') walk(node.body);
    }
  };
  walk(nodes);
  return names;
}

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
 * (a class modifier); otherwise each variant needs its `{{#variant}}` block, unless
 * `everyVariant` is false (a custom design, step 37: a section whose layout it has no block for
 * renders with its first block, `blockVariant()` in `template.ts`, so layouts added later, step 51,
 * never break a stored design).
 */
export function checkSiteTemplate(
  template: ParsedTemplate,
  optionalDefines: readonly string[] = [],
  everyVariant = true,
): string[] {
  const problems: string[] = [];
  for (const part of REQUIRED_PARTS) {
    if (!template.partials.has(part)) problems.push(`Missing {{> ${part}}}`);
  }
  for (const part of template.partials) {
    if (TEMPLATE_FRAGMENTS.includes(part)) {
      if (!template.defines.has(part)) problems.push(`Missing {{#define ${part}}}`);
    } else if (!(PLATFORM_PARTS as readonly string[]).includes(part)) {
      problems.push(`Unknown part {{> ${part}}}`);
    }
  }
  for (const name of template.defines.keys()) {
    if (!TEMPLATE_DEFINES.includes(name) && !TEMPLATE_FRAGMENTS.includes(name)) {
      problems.push(`Unknown define "${name}"`);
    }
  }
  for (const name of TEMPLATE_DEFINES) {
    const define = template.defines.get(name);
    if (!define) {
      if (!optionalDefines.includes(name)) problems.push(`Missing {{#define ${name}}}`);
      continue;
    }
    const parts = partsIn(define);
    for (const part of DEFINE_PARTS[name] ?? []) {
      if (!parts.has(part)) problems.push(`Missing {{> ${part}}} in "${name}"`);
    }
    const known: readonly string[] =
      name in SECTION_VARIANTS ? SECTION_VARIANTS[name as SectionType] : [];
    const { names, readsVariant } = variantUse(define);
    for (const variant of names) {
      if (!known.includes(variant)) problems.push(`Unknown variant "${variant}" in "${name}"`);
    }
    if (everyVariant && names.size && !readsVariant) {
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
  /**
   * `base.css`: layout, components and states, through the `--sf-*` variables; for a custom design
   * (step 37), the platform's behaviour-only `platform.css`.
   */
  baseCss: string;
  /** `themes/<theme>.css`, for the themes the template has a file for. */
  themeCss: Partial<Record<SiteTheme, string>>;
  /**
   * A custom design's `style.css` (step 37, `customSiteTemplate()`), loaded after the platform's
   * CSS (no theme CSS under it, decision `design-full`); absent for a standard template.
   */
  designCss?: string;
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
  // Step 51 (T102): the section models' CSS, one `sections/<type>-<model>.css` each (`_hero.css`
  // first: what the hero models share), after base.css.
  const sectionCss = Object.keys(files)
    .filter((name) => name.startsWith('sections/') && name.endsWith('.css'))
    .sort()
    .map((name) => files[name]);
  const baseCss = [files['base.css'], ...sectionCss].join('\n');
  const template: SiteTemplate = { id: key, page, baseCss, themeCss };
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
    ...rootSurfaces(template.designCss ?? ''),
  };
  return darkestColor(Object.values(surfaces));
}

/** The `--sf-*` declarations of the first `:root { … }` block of a CSS text (name without `--sf-`). */
export function rootVariables(css: string): Record<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const vars: Record<string, string> = {};
  for (const match of root.matchAll(/--sf-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars[match[1]] = match[2].replace(/\s+/g, ' ').trim();
  }
  return vars;
}

/**
 * What the Step 6 « Design » tab shows of a theme: its name and font names from
 * `themes/<theme>.json`, its look read from the CSS (so the tile never drifts from the site).
 */
export interface TemplateThemeCard {
  theme: SiteTheme;
  /** French mood word (« Chaleureux »…), or the empty string when the theme has no JSON. */
  name: string;
  /** Display names of the heading and body fonts. */
  fonts: string[];
  fontHeading: string;
  headingWeight: string;
  headingCase: string;
  radius: string;
  radiusButton: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  border: string;
  band: string;
}

const COLOR = /^#[0-9a-fA-F]{6}$/;
const SAFE_CSS = /^[\w\s'",.\-/%()]*$/;

/** The « Design » tab's card of `theme` in `template` (only plain values pass: colors, font stacks). */
export function templateThemeCard(template: SiteTemplate, theme: SiteTheme): TemplateThemeCard {
  const vars = {
    ...rootVariables(template.baseCss),
    ...rootVariables(template.themeCss[theme] ?? ''),
  };
  const css = (name: string, fallback: string) =>
    vars[name] && SAFE_CSS.test(vars[name]) ? vars[name] : fallback;
  const color = (name: string, fallback: string) =>
    vars[name] && COLOR.test(vars[name]) ? vars[name].toLowerCase() : fallback;
  let info: { name?: unknown; fonts?: unknown } = {};
  try {
    info = JSON.parse(TEMPLATE_FILES[template.id]?.[`themes/${theme}.json`] ?? '{}') as typeof info;
  } catch {
    info = {};
  }
  return {
    theme,
    name: typeof info.name === 'string' ? info.name : '',
    fonts: Array.isArray(info.fonts) ? info.fonts.filter((f) => typeof f === 'string') : [],
    fontHeading: css('font-heading', 'system-ui, sans-serif'),
    headingWeight: css('heading-weight', '600'),
    headingCase: css('heading-case', 'none'),
    radius: css('radius', '0px'),
    radiusButton: css('radius-button', '0px'),
    surface: color('surface', '#ffffff'),
    surfaceAlt: color('surface-alt', '#f8fafc'),
    ink: color('ink', '#111111'),
    border: color('border', '#e5e7eb'),
    band: color('band', '#111111'),
  };
}

/**
 * The CSS of a site in `theme`: the template's base, then the theme's file (when it has one); for
 * a custom design (step 37) the platform's CSS, then the design's `style.css`.
 */
export function siteCss(template: SiteTemplate, theme: SiteTheme): string {
  const css = `${template.baseCss}
${template.themeCss[theme] ?? ''}`;
  return template.designCss
    ? `${css}
${template.designCss}`
    : css;
}

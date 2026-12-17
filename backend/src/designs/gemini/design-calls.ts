import { designContractSource, type PackType } from '@siteforge/shared';
import type { StubPartsSection } from '../stub/stub-parts';

// One Gemini design in 3 calls (step 37 part I, decision `design-full`): a whole design (every
// page of both packs) in one answer was too long to come out right. Each call writes some blocks
// with the neutral contract of those blocks only; the later ones get the earlier calls' CSS, so
// they reuse its variables and classes. The texts below are cut from `designContractSource()`.

/** The three calls, in order. */
export type DesignCallId = 'skeleton' | 'shop' | 'pages';

export interface DesignCall {
  id: DesignCallId;
  /** The `{{#define}}` blocks this call writes. */
  blocks: readonly string[];
  /**
   * The sections of the stub's platform-parts sheet given as the example of the `sf-` classes the
   * platform parts of these blocks write (`STUB_PARTS_SECTIONS`).
   */
  partsCss: readonly StubPartsSection[];
  /** Per try: the skeleton call writes the most (page, design system, 8 blocks). */
  timeoutMs: number;
  /** Thinking included. A cut answer (`MAX_TOKENS`) is retried once. */
  maxOutputTokens: number;
}

/**
 * The skeleton, the design system and the showcase blocks: every site. No hero nor services since
 * step 51 (decision `section-models-design`): the platform's section models draw them.
 */
const SKELETON: DesignCall = {
  id: 'skeleton',
  blocks: ['about', 'contact', 'cta', 'socials', 'footer'],
  partsCss: ['common'],
  timeoutMs: 180_000,
  maxOutputTokens: 65_536,
};

/** The Pack 2 home and catalogue blocks: skipped for a showcase site. */
const SHOP: DesignCall = {
  id: 'shop',
  blocks: ['product-card', 'categories', 'shop', 'arrivals', 'brands', 'listing', 'product'],
  partsCss: ['windows', 'product', 'filters'],
  timeoutMs: 150_000,
  maxOutputTokens: 49_152,
};

/**
 * The information pages, and for Pack 2 the cart, order, login and account pages. Since step 21
 * (T044) the gallery, opening hours and map link too: designs made before have no block for them
 * and show the platform's own (`OPTIONAL_DESIGN_DEFINES`).
 */
const INFO_BLOCKS = ['gallery', 'hours', 'map', 'legal', 'legal-text', 'faq', 'notfound'] as const;
const ACCOUNT_BLOCKS = ['cart', 'checkout', 'login', 'account'] as const;

/**
 * The calls of one design. A showcase site skips the shop call and its pages call leaves out the
 * shop pages: those blocks keep the contract's bare markup (`contractDefines()`), valid but
 * unstyled, so a site moved to Pack 2 later should get a new design.
 */
export function designCalls(pack: PackType): DesignCall[] {
  const shop = pack === 'ecommerce';
  const pages: DesignCall = {
    id: 'pages',
    blocks: shop ? [...ACCOUNT_BLOCKS, ...INFO_BLOCKS] : [...INFO_BLOCKS],
    partsCss: shop ? ['cart', 'checkout', 'login', 'account'] : [],
    timeoutMs: 150_000,
    maxOutputTokens: 49_152,
  };
  return shop ? [SKELETON, SHOP, pages] : [SKELETON, pages];
}

const DEFINE = /\{\{#define ([\w-]+)\}\}[\s\S]*?\{\{\/define\}\}/g;

/** Every `{{#define name}}…{{/define}}` of a template text, tags included, by name (first kept). */
export function definesIn(html: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of html.matchAll(DEFINE)) {
    if (!found.has(match[1])) found.set(match[1], match[0]);
  }
  return found;
}

/** The text without its defines, except those `keep` accepts. */
export function withoutDefines(
  html: string,
  keep: (name: string) => boolean = () => false,
): string {
  return html.replace(DEFINE, (whole: string, name: string) => (keep(name) ? whole : ''));
}

/** The text with some defines added before its last `</body>` (at the end when there is none). */
export function withDefines(html: string, defines: Iterable<string>): string {
  const text = [...defines].join('\n\n');
  if (!text) return html;
  const body = html.toLowerCase().lastIndexOf('</body>');
  if (body === -1) return `${html.trimEnd()}\n\n${text}\n`;
  return `${html.slice(0, body).trimEnd()}\n\n${text}\n${html.slice(body)}`;
}

/** The text with each define of `replacements` in place of the one of the same name. */
export function replaceDefines(html: string, replacements: Map<string, string>): string {
  return html.replace(DEFINE, (whole: string, name: string) => replacements.get(name) ?? whole);
}

/** The contract's blocks, by name. */
export function contractDefines(): Map<string, string> {
  return definesIn(designContractSource());
}

/**
 * The contract's page skeleton: everything before its first block, without the comment lines
 * that only head the blocks' list, then the closing tags.
 */
export function contractSkeleton(): string {
  const source = designContractSource();
  const first = source.search(/\{\{#define /);
  const lines = (first === -1 ? source : source.slice(0, first)).trimEnd().split('\n');
  while (lines.length && /^\{\{!.*\}\}\s*$/.test(lines[lines.length - 1])) lines.pop();
  return `${lines.join('\n').trimEnd()}\n</body>\n</html>\n`;
}

/** The reference of one call: the skeleton with its blocks (first call), or its blocks only. */
export function contractExcerpt(call: DesignCall): string {
  const defines = contractDefines();
  const blocks = call.blocks.map((name) => defines.get(name) ?? '').filter(Boolean);
  return call.id === 'skeleton'
    ? withDefines(contractSkeleton(), blocks)
    : `${blocks.join('\n\n')}\n`;
}

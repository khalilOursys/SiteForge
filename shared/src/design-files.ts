// A custom design's files (step 37, T071, decisions `site-design-files`, `design-scope`,
// `design-storage`): the AI's `index.html` (markers, the page skeleton and the showcase blocks) and
// `style.css` are cleaned (`cleanDesignHtml()`, `cleanDesignCss()`), checked
// (`checkDesignTemplate()`) and merged over the standard template (`customSiteTemplate()`): the
// design's defines replace the standard ones, every other block (the shop, account, legal and FAQ
// pages) keeps the standard markup, restyled by the design's CSS. `renderSitePage()` takes the
// result through its `design` input. No DOM here: `shared` runs in Node and in the browser.
//
// The cleaning is an allowlist (elements, attributes, CSS rules), so anything it doesn't know goes;
// the page's Content-Security-Policy (`sitePageCsp()`) is the second wall.
import { DESIGN_DEFINES, designSizeProblems } from './design.js';
import { TEMPLATE_FILES } from './generated/templates.js';
import { SITE_THEMES, type SiteTheme } from './sector.js';
import {
  checkSiteTemplate,
  partsIn,
  rootPathsIn,
  rootVariables,
  siteTemplate,
  type SiteTemplate,
} from './site-template.js';
import { parseTemplate, TemplateError, type ParsedTemplate } from './template.js';
import { DEFAULT_TEMPLATE } from './site-view.js';

/** A design's two files, as stored (`DATA_DIR/designs/<siteId>/<designId>/`). */
export interface SiteDesignFiles {
  html: string;
  css: string;
}

/** What the cleaning took out, in English (logs, tests, the retry prompt); never shown to clients. */
export interface CleanResult {
  text: string;
  removed: string[];
}

// ---------------------------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------------------------

/** Markers are swapped for these while the HTML is cleaned, so the scanner never splits one. */
const OPEN = '\uE000';
const CLOSE = '\uE001';
const MARKER = /\{\{[\s\S]*?\}\}/g;
const PLACEHOLDER = /\uE000(\d+)\uE001/g;

/** Elements removed with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'textarea',
  'select',
  'title',
  'xmp',
  'noembed',
  'noframes',
  'plaintext',
  'math',
  'foreignobject',
  'frameset',
  'frame',
  'applet',
  'video',
  'audio',
  'canvas',
]);

/** The elements a design may write, by lower-case name → the name written back (SVG's case). */
const ELEMENTS: ReadonlyMap<string, string> = new Map(
  [
    'html',
    'head',
    'body',
    'meta',
    'main',
    'header',
    'footer',
    'nav',
    'section',
    'article',
    'aside',
    'div',
    'span',
    'p',
    'a',
    'img',
    'figure',
    'figcaption',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'dl',
    'dt',
    'dd',
    'strong',
    'em',
    'b',
    'i',
    'u',
    's',
    'small',
    'mark',
    'sub',
    'sup',
    'br',
    'hr',
    'blockquote',
    'q',
    'cite',
    'abbr',
    'time',
    'address',
    'button',
    'details',
    'summary',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    'caption',
    'svg',
    'g',
    'path',
    'circle',
    'ellipse',
    'rect',
    'line',
    'polyline',
    'polygon',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
  ].map((name) => [name.toLowerCase(), name]),
);

const VOID_ELEMENTS = new Set(['meta', 'img', 'br', 'hr']);
const SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
]);

const GLOBAL_ATTRIBUTES = new Set([
  'id',
  'class',
  'role',
  'title',
  'lang',
  'dir',
  'hidden',
  'tabindex',
]);

const SVG_ATTRIBUTES = [
  'viewbox',
  'xmlns',
  'width',
  'height',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-opacity',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'clip-path',
  'opacity',
  'focusable',
  'preserveaspectratio',
  'transform',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'clippathunits',
];

/** Attributes allowed per element, on top of the global ones, `aria-*` and `data-sf*`. */
const ELEMENT_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  html: ['lang'],
  body: ['data-theme'],
  meta: ['charset', 'name', 'content'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
  button: ['type', 'disabled'],
  time: ['datetime'],
  th: ['colspan', 'rowspan', 'scope', 'headers'],
  td: ['colspan', 'rowspan', 'headers'],
  ol: ['start', 'reversed'],
  li: ['value'],
  details: ['open'],
  ...Object.fromEntries([...SVG_ELEMENTS].map((name) => [name, SVG_ATTRIBUTES])),
};

/** SVG attribute names written back in their case. */
const ATTRIBUTE_CASE: Readonly<Record<string, string>> = {
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  clippathunits: 'clipPathUnits',
};

/** Fixed values of some attributes. */
const ATTRIBUTE_VALUES: Readonly<Record<string, readonly string[]>> = {
  target: ['_blank', '_self'],
  loading: ['lazy', 'eager'],
  decoding: ['async', 'auto', 'sync'],
  type: ['button'],
};

/**
 * The platform behaviours (`frontend/src/site-runtime/`) a design may ask for with `data-sf`; the
 * others (contact form, cart, search…) belong to the platform's parts.
 */
export const DESIGN_BEHAVIOURS: readonly string[] = [
  'header',
  'menu',
  'dropdown',
  'slider',
  'tabs',
  'reveal',
  'accordion',
  'drawer',
];

const ANCHOR = /^#[A-Za-z0-9_-]+$/;
/** A page of the site itself (not `//host`, not our API), with an optional anchor. */
const SITE_PAGE = /^\/(?![/\\]|api\/)[A-Za-z0-9\-._~/]*(?:#[A-Za-z0-9_-]+)?$/;
const TEL = /^tel:\+?[0-9 ().-]{3,30}$/;
const MAILTO = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;
const ONLY_PLACEHOLDER = /^\uE000\d+\uE001$/;
/** `url(#id)`, the only `url()` an attribute (SVG paint, clip path) may hold. */
const LOCAL_URL = /url\(\s*#[A-Za-z0-9_-]+\s*\)/gi;

/**
 * Whether a design may write `value` in a URL attribute: one `{{url …}}` marker alone (the engine
 * filters what it gives), a fixed `#`, `tel:` or `mailto:` start followed by markers, or a plain
 * anchor, page of the site, phone number or e-mail address. Never an outside address.
 */
function urlAllowed(value: string): boolean {
  const at = value.indexOf(OPEN);
  if (at === 0) return ONLY_PLACEHOLDER.test(value);
  if (at > 0) return ['#', 'tel:', 'mailto:'].includes(value.slice(0, at).toLowerCase());
  return ANCHOR.test(value) || SITE_PAGE.test(value) || TEL.test(value) || MAILTO.test(value);
}

interface RawAttribute {
  name: string;
  value: string | null;
  quote: string;
}

/** Reads a start tag's attributes from `source` at `index` (just after the name); null if unclosed. */
function readAttributes(
  source: string,
  index: number,
): { attributes: RawAttribute[]; end: number; selfClosing: boolean } | null {
  const attributes: RawAttribute[] = [];
  let i = index;
  let selfClosing = false;
  while (i < source.length) {
    const c = source[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '>') return { attributes, end: i + 1, selfClosing };
    if (c === '/') {
      selfClosing = source[i + 1] === '>';
      i++;
      continue;
    }
    const name = /^[^\s"'>/=]+/.exec(source.slice(i))?.[0];
    if (!name) {
      // A stray quote or `=`: skip it.
      i++;
      continue;
    }
    selfClosing = false;
    i += name.length;
    while (/\s/.test(source[i] ?? '')) i++;
    if (source[i] !== '=') {
      attributes.push({ name, value: null, quote: '' });
      continue;
    }
    i++;
    while (/\s/.test(source[i] ?? '')) i++;
    const quote = source[i];
    if (quote === '"' || quote === "'") {
      const close = source.indexOf(quote, i + 1);
      if (close === -1) return null;
      attributes.push({ name, value: source.slice(i + 1, close), quote });
      i = close + 1;
    } else {
      const value = /^[^\s>]*/.exec(source.slice(i))?.[0] ?? '';
      attributes.push({ name, value, quote: '' });
      i += value.length;
    }
  }
  return null;
}

/** The attributes of `element` a design keeps, written back; what goes is added to `removed`. */
function cleanAttributes(
  element: string,
  attributes: RawAttribute[],
  removed: Set<string>,
): string | null {
  const allowed = ELEMENT_ATTRIBUTES[element] ?? [];
  const seen = new Set<string>();
  let out = '';
  for (const { name: raw, value, quote } of attributes) {
    const name = raw.toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    const known =
      GLOBAL_ATTRIBUTES.has(name) ||
      allowed.includes(name) ||
      /^aria-[a-z]+$/.test(name) ||
      name === 'data-sf' ||
      /^data-sf-[a-z][a-z0-9-]*$/.test(name);
    if (!known) {
      removed.add(name.startsWith('on') ? 'event handler attribute' : `attribute "${name}"`);
      continue;
    }
    if (value === null) {
      out += ` ${ATTRIBUTE_CASE[name] ?? name}`;
      continue;
    }
    const plain = value.replace(PLACEHOLDER, '');
    let ok = true;
    if (name === 'href' || name === 'src') {
      ok = urlAllowed(value) && !(name === 'src' && value.indexOf(OPEN) !== 0);
    } else if (name === 'data-sf') {
      ok = DESIGN_BEHAVIOURS.includes(value);
    } else if (name in ATTRIBUTE_VALUES) {
      // `loading` may also be the view's own value (`{{this.loading}}` of a hero slide).
      ok =
        ATTRIBUTE_VALUES[name].includes(value.toLowerCase()) ||
        (name === 'loading' && ONLY_PLACEHOLDER.test(value));
    } else if (element === 'meta' && name === 'name') {
      ok = value.toLowerCase() === 'viewport';
    } else if (element === 'meta' && name === 'charset') {
      ok = /^utf-8$/i.test(value);
    }
    if (ok && /url\s*\(/i.test(plain.replace(LOCAL_URL, ''))) ok = false;
    if (ok && /(?:javascript|vbscript|data)\s*:/i.test(plain) && name !== 'content') ok = false;
    if (!ok) {
      removed.add(`attribute "${name}" value`);
      continue;
    }
    const written = ATTRIBUTE_CASE[name] ?? name;
    out +=
      quote === "'"
        ? ` ${written}='${value}'`
        : ` ${written}="${quote ? value : value.replace(/"/g, '&quot;')}"`;
  }
  if (element === 'meta' && !/ (?:charset|name)=/.test(out)) return null;
  return out;
}

/**
 * Cleans a design's `index.html` (decision `site-design-files` (4)): keeps only the allowed
 * elements and attributes (no `<script>`, `<style>`, `<iframe>`, `<object>`, `<link>`, `<base>`,
 * `<form>` or `<meta http-equiv>`, no `on*` or `style` attributes), links only to the site's own
 * pages, anchors, phone numbers and e-mail addresses (outside addresses come only from the plan
 * through `{{url …}}`), `data-sf` only for `DESIGN_BEHAVIOURS`, no HTML comments. Markers pass
 * untouched: the template engine checks them (`parseTemplate()`), and `checkDesignTemplate()` after.
 */
export function cleanDesignHtml(html: string): CleanResult {
  const markers: string[] = [];
  const source = html
    // eslint-disable-next-line no-control-regex
    .replace(/[\uE000\uE001\u0000]/g, '')
    .replace(MARKER, (marker) => `${OPEN}${markers.push(marker) - 1}${CLOSE}`);
  const removed = new Set<string>();
  let out = '';
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt === -1) {
      out += source.slice(i);
      break;
    }
    out += source.slice(i, lt);
    i = lt;
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end === -1 ? source.length : end + 3;
      continue;
    }
    if (source[i + 1] === '!' || source[i + 1] === '?') {
      const end = source.indexOf('>', i);
      if (/^<!doctype\s+html\s*>$/i.test(source.slice(i, end + 1))) out += '<!doctype html>';
      else removed.add('declaration');
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    const closing = source[i + 1] === '/';
    const name = /^[A-Za-z][A-Za-z0-9-]*/.exec(source.slice(i + (closing ? 2 : 1)))?.[0];
    if (!name) {
      out += '&lt;';
      i++;
      continue;
    }
    const lower = name.toLowerCase();
    if (closing) {
      const end = source.indexOf('>', i);
      i = end === -1 ? source.length : end + 1;
      const element = ELEMENTS.get(lower);
      if (element && !VOID_ELEMENTS.has(lower)) out += `</${element}>`;
      continue;
    }
    const tag = readAttributes(source, i + 1 + name.length);
    if (!tag) {
      removed.add('unclosed tag');
      break;
    }
    i = tag.end;
    if (DROP_WITH_CONTENT.has(lower)) {
      removed.add(`<${lower}> element`);
      if (!tag.selfClosing) {
        const close = new RegExp(`</${lower}[\\s/>]`, 'i').exec(source.slice(i));
        if (!close) break;
        const end = source.indexOf('>', i + close.index);
        i = end === -1 ? source.length : end + 1;
      }
      continue;
    }
    const element = ELEMENTS.get(lower);
    if (!element) {
      removed.add(`<${lower}> element`);
      continue;
    }
    const attributes = cleanAttributes(lower, tag.attributes, removed);
    if (attributes === null) {
      removed.add(`<${lower}> element`);
      continue;
    }
    const slash = tag.selfClosing && SVG_ELEMENTS.has(lower) ? ' /' : '';
    out += `<${element}${attributes}${slash}>`;
  }
  return {
    text: out.replace(PLACEHOLDER, (_match, index: string) => markers[Number(index)] ?? ''),
    removed: [...removed],
  };
}

// ---------------------------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------------------------

/** At-rules a design may write; the others (`@import`, `@font-face`, `@namespace`…) go. */
const BLOCK_AT_RULES = new Set(['media', 'supports', 'container']);
const KEYFRAMES = new Set(['keyframes', '-webkit-keyframes']);

/** Properties a design may not set: old script hooks, and the palette the client chooses. */
const DENIED_PROPERTIES = new Set([
  'behavior',
  '-moz-binding',
  '-ms-behavior',
  '--sf-primary',
  '--sf-secondary',
  '--sf-accent',
  '--sf-on-primary',
]);

/** Functions that fetch something; only `url()` of our own files or a local `#id` is kept. */
const FETCHING =
  /(?:^|[^-\w])(?:url|image-set|-webkit-image-set|image|cross-fade|-webkit-cross-fade|element|-moz-element|src|expression|paint)\s*\(/i;
const OWN_URL = /url\(\s*(["']?)(?:\/api\/files\/[A-Za-z0-9._/-]+|#[A-Za-z0-9_-]+)\1\s*\)/gi;
const STRINGS = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;

/** Font families every page may name without loading anything: generic and system fonts. */
const SYSTEM_FONTS = [
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'roboto',
  'helvetica',
  'helvetica neue',
  'arial',
  'arial narrow',
  'georgia',
  'times new roman',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'courier new',
  'inherit',
  'initial',
  'unset',
];

/**
 * The self-hosted families each theme's font stylesheet loads (decision `site-fonts`), read from
 * the standard template's `--sf-font-heading` and `--sf-font-body`: the quoted names that are not
 * system fonts.
 */
export function themeFontFamilies(
  template: SiteTemplate = siteTemplate(),
): Record<SiteTheme, string[]> {
  const families = {} as Record<SiteTheme, string[]>;
  for (const theme of SITE_THEMES) {
    const vars = rootVariables(template.themeCss[theme] ?? '');
    const names = `${vars['font-heading'] ?? ''},${vars['font-body'] ?? ''}`
      .split(',')
      .map((name) => name.trim().replace(/^['"]|['"]$/g, ''))
      .filter((name) => name && !SYSTEM_FONTS.includes(name.toLowerCase()));
    families[theme] = [...new Set(names)];
  }
  return families;
}

/**
 * The themes whose font stylesheet a page in `theme` with this design CSS links: the site's own
 * first, then each theme with a family the design names (a design may pick any self-hosted font).
 */
export function designFontThemes(theme: SiteTheme, css: string | null | undefined): SiteTheme[] {
  const themes: SiteTheme[] = [theme];
  if (!css) return themes;
  const lower = css.toLowerCase();
  for (const [other, families] of Object.entries(themeFontFamilies()) as [SiteTheme, string[]][]) {
    if (other !== theme && families.some((family) => lower.includes(family.toLowerCase()))) {
      themes.push(other);
    }
  }
  return themes;
}

/** Whether every family of a `font-family` value is self-hosted, a system font or a variable. */
function fontFamilyAllowed(value: string): boolean {
  const known = new Set(
    Object.values(themeFontFamilies())
      .flat()
      .map((name) => name.toLowerCase()),
  );
  return value
    .replace(/\s*!important\s*$/i, '')
    .split(',')
    .every((item) => {
      const name = item.trim();
      if (/^var\(--[\w-]+\)$/.test(name)) return true;
      const bare = name.replace(/^(['"])(.*)\1$/, '$2').toLowerCase();
      return known.has(bare) || SYSTEM_FONTS.includes(bare);
    });
}

/** Index of the next `;`, `{` or `}` outside strings and parentheses, or -1. */
function nextStop(css: string, from: number): number {
  let depth = 0;
  for (let i = from; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      STRINGS.lastIndex = i;
      const match = STRINGS.exec(css);
      i = match && match.index === i ? i + match[0].length - 1 : css.length;
    } else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (c === ';' || c === '{' || c === '}')) return i;
  }
  return -1;
}

/** Index of the `}` closing the block opened at `open`, or the text's length. */
function blockEnd(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      STRINGS.lastIndex = i;
      const match = STRINGS.exec(css);
      i = match && match.index === i ? i + match[0].length - 1 : css.length;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return css.length;
}

/** One declaration, cleaned; '' when it goes. */
function cleanDeclaration(text: string, removed: Set<string>): string {
  const match = /^\s*(--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)\s*:([\s\S]*)$/.exec(text);
  if (!match) {
    if (text.trim()) removed.add('invalid declaration');
    return '';
  }
  const property = match[1].startsWith('--') ? match[1] : match[1].toLowerCase();
  const value = match[2].trim();
  if (!value) return '';
  if (DENIED_PROPERTIES.has(property)) {
    removed.add(`property ${property}`);
    return '';
  }
  const bare = value.replace(OWN_URL, 'x').replace(STRINGS, '""');
  if (bare.includes('\\') || FETCHING.test(bare) || /(?:javascript|vbscript):/i.test(value)) {
    removed.add(`value of ${property}`);
    return '';
  }
  if (property === 'font') {
    removed.add('font shorthand');
    return '';
  }
  if (property === 'font-family' && !fontFamilyAllowed(value)) {
    removed.add('font-family not self-hosted');
    return '';
  }
  return `${property}:${value}`;
}

/**
 * Cleans a list of rules (and, inside a style rule, declarations). `declarations`: whether bare
 * declarations belong here (a style rule's or a keyframe's body).
 */
function cleanCssList(
  css: string,
  removed: Set<string>,
  declarations: boolean,
  depth: number,
): string {
  const out: string[] = [];
  let i = 0;
  while (i < css.length) {
    const stop = nextStop(css, i);
    if (stop === -1 || css[stop] !== '{') {
      const text = css.slice(i, stop === -1 ? css.length : stop).trim();
      if (text) {
        if (text.startsWith('@')) removed.add(`${/^@[-\w]*/.exec(text)?.[0]} rule`);
        else if (declarations) {
          const declaration = cleanDeclaration(text, removed);
          if (declaration) out.push(`${declaration};`);
        } else removed.add('declaration outside a rule');
      }
      if (stop === -1) break;
      i = stop + 1;
      continue;
    }
    const prelude = css.slice(i, stop).trim();
    const end = blockEnd(css, stop);
    const body = css.slice(stop + 1, end);
    i = end + 1;
    if (depth > 6) {
      removed.add('nesting too deep');
      continue;
    }
    if (!prelude || prelude.includes('\\') || FETCHING.test(prelude.replace(STRINGS, '""'))) {
      removed.add('rule');
      continue;
    }
    if (prelude.startsWith('@')) {
      const name = /^@([-\w]+)/.exec(prelude)?.[1].toLowerCase() ?? '';
      if (BLOCK_AT_RULES.has(name)) {
        out.push(`${prelude}{${cleanCssList(body, removed, declarations, depth + 1)}}`);
      } else if (KEYFRAMES.has(name) && depth === 0) {
        out.push(`${prelude}{${cleanCssList(body, removed, false, depth + 1)}}`);
      } else {
        removed.add(`@${name} rule`);
      }
      continue;
    }
    out.push(`${prelude}{${cleanCssList(body, removed, true, depth + 1)}}`);
  }
  return out.join(declarations ? '' : '\n');
}

/**
 * Cleans a design's `style.css` (decision `site-design-files` (4)): no `@import`, `@font-face` or
 * other at-rule but `@media`, `@supports`, `@container` and `@keyframes`; no `url()` but our own
 * files (`/api/files/…`) and local `#id`s, nor any other function that fetches; no escapes outside
 * strings, no `<`; fonts only from the self-hosted list (`themeFontFamilies()`) or the system's; the
 * palette variables (`--sf-primary`…) stay the client's. The comments go too.
 */
export function cleanDesignCss(css: string): CleanResult {
  const removed = new Set<string>();
  let text = '';
  // Comments out (outside strings), and no `<` at all (`</style>`, `<!--`).
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      STRINGS.lastIndex = i;
      const match = STRINGS.exec(css);
      const string = match && match.index === i ? match[0] : css.slice(i);
      text += string;
      i += string.length - 1;
    } else if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 1;
    } else {
      text += c;
    }
  }
  if (text.includes('<')) removed.add('"<" character');
  text = text.replace(/</g, '');
  return { text: cleanCssList(text, removed, false, 0), removed: [...removed] };
}

// ---------------------------------------------------------------------------------------------
// Checks and merge
// ---------------------------------------------------------------------------------------------

/** Platform parts a design's skeleton must call (outside its blocks), per pack. */
export const DESIGN_SKELETON_PARTS = ['head', 'sections', 'footer'] as const;
/** The Pack 2 header's parts: the search window, the account link, the cart and its dialogs. */
export const DESIGN_SHOP_PARTS = ['search', 'account-link', 'cart', 'shop-dialogs'] as const;
/**
 * View values the skeleton must show: the menu (`nav`), the page band of the inner pages (their
 * `<h1>` and breadcrumb) and the reassurance strip the client fills in Step 6.
 */
export const DESIGN_SKELETON_VALUES = ['nav', 'pageBand', 'reassurance'] as const;

/** What a design's own block must hold, when it writes that block. */
const DESIGN_DEFINE_NEEDS: Readonly<Record<string, { parts?: string[]; values?: string[] }>> = {
  contact: { parts: ['contact-form'] },
  footer: { values: ['legalLinks'] },
};

/** The design's page merged over the standard template's: its defines win. */
function mergeTemplates(design: ParsedTemplate, standard: ParsedTemplate): ParsedTemplate {
  const defines = new Map([...standard.defines, ...design.defines]);
  const partials = new Set(partsIn(design.body));
  for (const nodes of defines.values()) partsIn(nodes).forEach((part) => partials.add(part));
  return { body: design.body, defines, partials };
}

/**
 * What is wrong with a cleaned design, in English (the generator's retry prompt and the logs;
 * never shown to clients). Empty when it can be used: sizes within the limits, markers that parse,
 * only `DESIGN_DEFINES` blocks, the skeleton's parts and values (`DESIGN_SKELETON_PARTS`, the Pack 2
 * `DESIGN_SHOP_PARTS`, `DESIGN_SKELETON_VALUES`), the contact form in its contact block, the legal
 * links in its footer, and the merged page passing `checkSiteTemplate()`.
 */
export function checkDesignTemplate(files: SiteDesignFiles, templateId?: string): string[] {
  const problems = designSizeProblems(files.html, files.css);
  if (problems.length) return problems;
  let design: ParsedTemplate;
  try {
    design = parseTemplate(files.html);
  } catch (error) {
    return [error instanceof TemplateError ? error.message : 'index.html does not parse'];
  }
  for (const name of design.defines.keys()) {
    if (!DESIGN_DEFINES.includes(name)) {
      problems.push(
        `{{#define ${name}}} is not allowed in a design (allowed: ${DESIGN_DEFINES.join(', ')})`,
      );
    }
  }
  const skeletonParts = partsIn(design.body);
  for (const part of [...DESIGN_SKELETON_PARTS, ...DESIGN_SHOP_PARTS]) {
    if (!skeletonParts.has(part)) problems.push(`Missing {{> ${part}}} in the page skeleton`);
  }
  const skeletonValues = rootPathsIn(design.body);
  for (const value of DESIGN_SKELETON_VALUES) {
    if (!skeletonValues.has(value)) problems.push(`The page skeleton never uses "${value}"`);
  }
  for (const [name, needs] of Object.entries(DESIGN_DEFINE_NEEDS)) {
    const define = design.defines.get(name);
    if (!define) continue;
    const parts = partsIn(define);
    for (const part of needs.parts ?? []) {
      if (!parts.has(part)) problems.push(`Missing {{> ${part}}} in "${name}"`);
    }
    const values = rootPathsIn(define);
    for (const value of needs.values ?? []) {
      if (!values.has(value)) problems.push(`"${name}" never uses "${value}"`);
    }
  }
  if (problems.length) return problems;
  return checkSiteTemplate(mergeTemplates(design, siteTemplate(templateId).page));
}

const MERGED_CACHE_SIZE = 16;
const merged = new Map<string, SiteTemplate>();

/**
 * The standard template `templateId` with a design over it, ready for `renderSitePage()`: the
 * design's skeleton and blocks, the standard blocks it leaves out, its CSS after the base and theme
 * (`siteCss()`). The files must be the cleaned ones; throws (`TemplateError` or `Error`) when they
 * fail `checkDesignTemplate()`, which the server ran before saving them. The last few are cached.
 */
export function customSiteTemplate(files: SiteDesignFiles, templateId?: string): SiteTemplate {
  const standard = siteTemplate(templateId);
  const key = `${standard.id}\u0000${files.html}\u0000${files.css}`;
  const cached = merged.get(key);
  if (cached) {
    merged.delete(key);
    merged.set(key, cached);
    return cached;
  }
  const problems = checkDesignTemplate(files, standard.id);
  if (problems.length) throw new Error(`Custom design: ${problems.join('; ')}`);
  const template: SiteTemplate = {
    ...standard,
    page: mergeTemplates(parseTemplate(files.html), standard.page),
    designCss: files.css,
  };
  merged.set(key, template);
  if (merged.size > MERGED_CACHE_SIZE) merged.delete(merged.keys().next().value as string);
  return template;
}

/**
 * The part of a standard template a design rewrites (decision `design-scope`), as source text
 * without the `{{! … }}` comments: the page skeleton, then its `DESIGN_DEFINES` blocks. The
 * Gemini prompt gives it as the reference of the markers, parts and view values to use.
 */
export function standardDesignSource(templateId: string = DEFAULT_TEMPLATE): string {
  const key = Object.hasOwn(TEMPLATE_FILES, templateId) ? templateId : DEFAULT_TEMPLATE;
  const html = (TEMPLATE_FILES[key]?.['site.html'] ?? '').replace(/\{\{![\s\S]*?\}\}/g, '');
  const firstDefine = html.indexOf('{{#define ');
  const skeleton = (firstDefine < 0 ? html : html.slice(0, firstDefine)).trimEnd();
  const blocks: string[] = [];
  for (const match of html.matchAll(/\{\{#define ([a-z-]+)\}\}[\s\S]*?\{\{\/define\}\}/g)) {
    if (DESIGN_DEFINES.includes(match[1])) blocks.push(match[0]);
  }
  const source = [skeleton, '</body>', '</html>', ...blocks].join('\n');
  return `${source.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')}\n`;
}

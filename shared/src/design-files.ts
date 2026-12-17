// A custom design's files (step 37, T071, decisions `site-design-files`, `design-full`,
// `design-storage`): the AI's `index.html` (markers: the page skeleton and every block of both
// packs, decision `design-full`) and `style.css` are cleaned (`cleanDesignHtml()`,
// `cleanDesignCss()`) and checked (`checkDesignTemplate()`); `customSiteTemplate()` makes them a
// template of their own, rendered with the platform's behaviour-only CSS (`platform.css`) under
// the design's and nothing of the standard templates. `renderSitePage()` takes it through its
// `design` input. The neutral contract every design follows is `designContractSource()`. No DOM
// here: `shared` runs in Node and in the browser.
//
// The cleaning is an allowlist (elements, attributes, CSS rules), so anything it doesn't know goes;
// the page's Content-Security-Policy (`sitePageCsp()`) is the second wall.
import { DESIGN_DEFINES, designSizeProblems } from './design.js';
import { PLATFORM_FILES } from './generated/templates.js';
import { SITE_THEMES, type SiteTheme } from './sector.js';
import {
  checkSiteTemplate,
  OPTIONAL_DESIGN_DEFINES,
  partsIn,
  rootPathsIn,
  rootSurfaces,
  rootVariables,
  siteTemplate,
  type SiteTemplate,
} from './site-template.js';
import { parseTemplate, TemplateError, type ParsedTemplate } from './template.js';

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
  button: ['type', 'disabled', 'data-alt'],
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
  'gallery',
];

/**
 * The entrance effects a design may put next to `data-sf="reveal"` with `data-sf-anim` (step 43
 * part B, `shared/templates/platform.css`); without it the element fades up. `stagger`: the
 * element's children fade up one after another (the runtime numbers them in `--sf-i`).
 */
export const DESIGN_ANIMATIONS: readonly string[] = [
  'fade-up',
  'fade',
  'slide-left',
  'slide-right',
  'zoom',
  'stagger',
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
    } else if (name === 'data-sf-anim') {
      ok = DESIGN_ANIMATIONS.includes(value);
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
 * The themes whose font stylesheet a page links: the site's theme for the standard template; with
 * a custom design's CSS, only the themes with a family the design names (a design may pick any
 * self-hosted font, and the theme's own fonts aren't used under it: decision `design-full`).
 */
export function designFontThemes(theme: SiteTheme, css: string | null | undefined): SiteTheme[] {
  if (css === null || css === undefined) return [theme];
  const lower = css.toLowerCase();
  return (Object.entries(themeFontFamilies()) as [SiteTheme, string[]][])
    .filter(([, families]) => families.some((family) => lower.includes(family.toLowerCase())))
    .map(([name]) => name);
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

/**
 * What each block must hold besides `checkSiteTemplate()`'s `DEFINE_PARTS` (decision
 * `design-full`): the parts without which a visitor couldn't reach the business, find, see or order
 * a product, and the view values without which the block would lose the client's content.
 */
export const DESIGN_DEFINE_NEEDS: Readonly<
  Record<string, { parts?: readonly string[]; values?: readonly string[] }>
> = {
  hero: { values: ['section'] },
  'hero-slide': { values: ['this'] },
  about: { values: ['section'] },
  services: { values: ['section'] },
  gallery: { values: ['section'] },
  hours: { values: ['section'] },
  map: { values: ['section'] },
  contact: { parts: ['contact-form'], values: ['section'] },
  cta: { values: ['section'] },
  footer: { values: ['legalLinks', 'site'] },
  socials: { values: ['socials'] },
  'legal-text': { values: ['this'] },
  'product-card': { parts: ['quick-view', 'quick-add'], values: ['this'] },
  categories: { values: ['section'] },
  shop: { parts: ['product-card'], values: ['section'] },
  arrivals: { parts: ['product-card'], values: ['section'] },
  brands: { values: ['section'] },
  listing: { parts: ['shop-sort', 'shop-filters', 'product-card'], values: ['section'] },
  product: { parts: ['add-to-cart'], values: ['section'] },
  cart: { parts: ['cart-page'], values: ['section'] },
  checkout: { parts: ['checkout-page'], values: ['section'] },
  login: { parts: ['login-page'], values: ['section'] },
  account: { parts: ['account-page'], values: ['section'] },
  legal: { parts: ['legal-text'], values: ['section'] },
  faq: { values: ['section'] },
  notfound: { values: ['section'] },
};

/**
 * The only platform classes (`sf-…`) a design's markup may carry: the skip link and the text for
 * screen readers, both styled by `platform.css`. Every other `sf-` class belongs to the platform's
 * parts or to the standard templates (decision `design-full`: nothing of Lina's markup).
 */
export const DESIGN_PLATFORM_CLASSES: readonly string[] = ['sf-skip', 'sf-visually-hidden'];

/** The `sf-` classes of a design's markup that `DESIGN_PLATFORM_CLASSES` doesn't allow. */
function reservedClasses(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/\sclass\s*=\s*(["'])([\s\S]*?)\1/gi)) {
    const text = match[2].replace(MARKER, ' ');
    for (const name of text.split(/\s+/)) {
      if (/^sf-/i.test(name) && !DESIGN_PLATFORM_CLASSES.includes(name)) found.add(name);
    }
  }
  return [...found];
}

/** Splits a track list at its top level (spaces outside brackets and parentheses). */
function topLevelTracks(value: string): string[] {
  const tracks: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth -= 1;
    if (/\s/.test(char) && depth === 0) {
      if (current) tracks.push(current);
      current = '';
    } else current += char;
  }
  if (current) tracks.push(current);
  return tracks;
}

/** A fixed breadth: a length or a percentage (not fr, auto or a content size). */
const FIXED_BREADTH =
  /^-?(?:\d*\.)?\d+(?:px|r?em|%|ch|ex|vw|vh|vmin|vmax|svw|svh|dvw|dvh|lvw|lvh|cqw|cqi|pt|cm|mm|in)$|^0$|^(?:calc|clamp|min|max)\(/i;

/** A track that may sit next to `repeat(auto-fill|auto-fit, …)` (CSS Grid's « fixed size »). */
function isFixedTrack(track: string): boolean {
  if (track.startsWith('[')) return true;
  const minmax = /^minmax\((.*)\)$/i.exec(track);
  if (minmax) {
    const parts = topLevelTracks(minmax[1].replace(/,/, ' '));
    return parts.some((part) => FIXED_BREADTH.test(part));
  }
  if (/^repeat\(/i.test(track)) {
    const inner = /^repeat\(\s*[^,]+,(.*)\)$/i.exec(track);
    return !!inner && topLevelTracks(inner[1]).every(isFixedTrack);
  }
  return FIXED_BREADTH.test(track);
}

/**
 * The `grid-template-columns` / `-rows` declarations that CSS refuses because they put a
 * `repeat(auto-fill|auto-fit, …)` next to a flexible or content-sized track (`1.4fr repeat(auto-fit,
 * minmax(11rem, 1fr))`): the browser drops them and the grid falls back to one column (step 43
 * part B, a Gemini footer). Values with `var()` are left alone (only known at computed time).
 */
export function invalidGridTemplates(css: string): string[] {
  const found: string[] = [];
  for (const match of css.matchAll(
    /(?:^|[;{\s])(grid-template-(?:columns|rows))\s*:\s*([^;{}]+)/gi,
  )) {
    const value = match[2].replace(/\s*!important\s*$/i, '').trim();
    if (/var\(/i.test(value)) continue;
    const tracks = topLevelTracks(value);
    const auto = tracks.filter((track) => /^repeat\(\s*auto-(?:fill|fit)\s*,/i.test(track));
    if (!auto.length) continue;
    const others = tracks.filter((track) => !auto.includes(track));
    if (auto.length > 1 || !others.every(isFixedTrack)) found.push(`${match[1]}: ${value}`);
  }
  return [...new Set(found)];
}

/** A class name the rename can write in the HTML and match in the CSS (no escapes needed). */
const RENAMABLE = /^sf-[A-Za-z0-9_-]+$/;
const CSS_STRING_OR_SF_CLASS = new RegExp(`${STRINGS.source}|\\.(sf-[A-Za-z0-9_-]+)`, 'g');

/**
 * Renames the `sf-` classes a design's markup may not carry (all but `DESIGN_PLATFORM_CLASSES`)
 * to `dz-…`: Gemini still writes some of its own (`sf-btn`, `sf-eyebrow`) despite the prompt, and
 * a refusal cost a whole call (step 37 part I). In `html` only the class attributes change, outside
 * markers; a name cut by a marker (`sf-btn--{{this.kind}}`) is renamed as a prefix. In `css` every
 * selector `.sf-x` (or `.sf-x…` for a prefix) becomes `:is(.sf-x,.dz-x)`, same specificity: a
 * platform part may carry `sf-x` itself and keeps its style. Run on cleaned files, before
 * `checkDesignTemplate()`; a name with other characters stays and is refused there.
 */
export function renameReservedClasses(
  html: string,
  css: string,
): { html: string; css: string; renamed: string[] } {
  const names = reservedClasses(html).filter((name) => RENAMABLE.test(name));
  if (!names.length) return { html, css, renamed: [] };
  const exact = new Set(names);
  const toDz = (name: string) => `dz-${name.slice(3)}`;
  const renameTokens = (segment: string) =>
    segment.replace(/(^|\s)(sf-[A-Za-z0-9_-]+)(?=\s|$)/g, (match, space: string, name: string) =>
      exact.has(name) ? `${space}${toDz(name)}` : match,
    );
  const newHtml = html.replace(
    /(\sclass\s*=\s*)(["'])([\s\S]*?)\2/gi,
    (_match, before: string, quote: string, value: string) =>
      `${before}${quote}${value
        .split(/(\{\{[\s\S]*?\}\})/)
        .map((part, index) => (index % 2 ? part : renameTokens(part)))
        .join('')}${quote}`,
  );
  // A prefix is a name the detection cut at a marker: it ends the text before `{{`.
  const prefixes = names.filter((name) => new RegExp(`[\\s"'}]${name}\\{\\{`).test(html));
  const newCss = css.replace(
    CSS_STRING_OR_SF_CLASS,
    (match, ident: string | undefined, offset: number, whole: string) => {
      if (!ident) return match;
      if (!exact.has(ident) && !prefixes.some((prefix) => ident.startsWith(prefix))) return match;
      const target = toDz(ident);
      // Already widened by an earlier call of the same design.
      if (whole.startsWith(`,.${target})`, offset + match.length)) return match;
      return `:is(.${ident},.${target})`;
    },
  );
  return { html: newHtml, css: newCss, renamed: names };
}

/** The platform's behaviour-only CSS, the only CSS under a design's own (`platform.css`). */
export function platformCss(): string {
  return PLATFORM_FILES['platform.css'] ?? '';
}

/**
 * What is wrong with a cleaned design, in English (the generator's retry prompt and the logs;
 * never shown to clients). Empty when it can be used: sizes within the limits, markers that parse,
 * only `DESIGN_DEFINES` blocks, every block a site of either pack can show with its parts and
 * values (`checkSiteTemplate()`, `DESIGN_DEFINE_NEEDS`), the skeleton's parts and values
 * (`DESIGN_SKELETON_PARTS`, the Pack 2 `DESIGN_SHOP_PARTS`, `DESIGN_SKELETON_VALUES`), no
 * reserved `sf-` class, and a CSS that declares the page's background `--sf-surface` in `:root`.
 */
export function checkDesignTemplate(files: SiteDesignFiles): string[] {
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
  const reserved = reservedClasses(files.html);
  if (reserved.length) {
    problems.push(
      `Classes starting with "sf-" belong to the platform (only ${DESIGN_PLATFORM_CLASSES.join(', ')} are allowed): ${reserved.slice(0, 12).join(', ')}`,
    );
  }
  if (!rootSurfaces(files.css).surface) {
    problems.push('style.css must declare the page background as --sf-surface: #rrggbb; in :root');
  }
  for (const declaration of invalidGridTemplates(files.css).slice(0, 6)) {
    problems.push(
      `style.css: "${declaration}" is invalid CSS, so the browser ignores it and the grid becomes one column: repeat(auto-fill|auto-fit, …) can only sit next to fixed sizes (18rem, minmax(12rem, 1fr)), never next to fr, auto or content sizes; use e.g. minmax(16rem, 1.4fr) repeat(auto-fit, minmax(11rem, 1fr)) or a plain column count in a media query`,
    );
  }
  return [
    ...problems,
    ...checkSiteTemplate(design, [...OPTIONAL_DESIGN_DEFINES, ...MODEL_DEFINES]),
  ];
}

/**
 * The blocks the platform's section models draw under every custom design (step 51, decision
 * `section-models-design`, `section-models.html`): a design no longer writes them, and those
 * written before stay unused.
 */
export const MODEL_DEFINES: readonly string[] = ['hero', 'services'];

/** The section models' blocks (`section-models.html`), parsed once. */
let sectionModels: ParsedTemplate | undefined;
function sectionModelDefines(): ParsedTemplate['defines'] {
  sectionModels ??= parseTemplate(PLATFORM_FILES['section-models.html'] ?? '');
  return sectionModels.defines;
}

/**
 * The section models' CSS (step 51, `section-models/*.css`): what every model shares (`_base`,
 * `_hero`, `_services`), then the files of `models` only (e.g. `hero-arch-showcase`), so a page
 * carries the CSS of the two models its site uses. Self-contained: classes `sf-sm-*`, `sf-hm-*`,
 * `sf-fm-*`, the design's `--sf-*` variables with fallbacks.
 */
export function sectionModelsCss(models: readonly string[]): string {
  return Object.keys(PLATFORM_FILES)
    .filter((name) => name.startsWith('section-models/') && name.endsWith('.css'))
    .sort()
    .filter((name) => {
      const file = name.slice('section-models/'.length, -'.css'.length);
      return file.startsWith('_') || models.includes(file);
    })
    .map((name) => PLATFORM_FILES[name])
    .join('\n');
}

/**
 * The platform's blocks of `OPTIONAL_DESIGN_DEFINES` (`platform-sections.html`, step 21), parsed
 * once: what a custom design shows for a gallery, opening hours or map it has no block for.
 */
let platformSections: ParsedTemplate | undefined;
function platformSectionDefines(): ParsedTemplate['defines'] {
  platformSections ??= parseTemplate(PLATFORM_FILES['platform-sections.html'] ?? '');
  return platformSections.defines;
}

/**
 * The design with the platform's block for each optional section type it doesn't define, and the
 * section models' hero and services (with their slide fragment) in place of its own (step 51).
 */
function withPlatformSections(design: ParsedTemplate): ParsedTemplate {
  const missing = OPTIONAL_DESIGN_DEFINES.filter((name) => !design.defines.has(name));
  const defines = new Map(design.defines);
  const fallback = platformSectionDefines();
  for (const name of missing) {
    const define = fallback.get(name);
    if (define) defines.set(name, define);
  }
  for (const [name, define] of sectionModelDefines()) defines.set(name, define);
  return { ...design, defines };
}

const DESIGN_CACHE_SIZE = 16;
const designs = new Map<string, SiteTemplate>();

/**
 * A custom design ready for `renderSitePage()` (decision `design-full`): its own page and blocks,
 * its CSS over the platform's behaviour-only CSS (`baseCss`), no standard template and no theme
 * CSS under it. The files must be the cleaned ones; throws (`TemplateError` or `Error`) when they
 * fail `checkDesignTemplate()`, which the server ran before saving them. The last few are cached.
 */
export function customSiteTemplate(files: SiteDesignFiles): SiteTemplate {
  const key = `${files.html}\u0000${files.css}`;
  const cached = designs.get(key);
  if (cached) {
    designs.delete(key);
    designs.set(key, cached);
    return cached;
  }
  const problems = checkDesignTemplate(files);
  if (problems.length) throw new Error(`Custom design: ${problems.join('; ')}`);
  const template: SiteTemplate = {
    id: CUSTOM_TEMPLATE_ID,
    page: withPlatformSections(parseTemplate(files.html)),
    baseCss: platformCss(),
    themeCss: {},
    designCss: files.css,
  };
  designs.set(key, template);
  if (designs.size > DESIGN_CACHE_SIZE) designs.delete(designs.keys().next().value as string);
  return template;
}

/** The `id` of a custom design's `SiteTemplate` (never a template folder's name). */
export const CUSTOM_TEMPLATE_ID = 'custom';

/**
 * The custom design contract (decision `design-full`, `shared/templates/design-contract.html`):
 * the page skeleton and every block of both packs with their markers, platform parts and view
 * values in bare markup, no class but the platform's and no layout, each with a `{{! … }}` comment
 * saying what it shows. The Gemini prompt gives it as the reference; it is itself a valid design
 * (`checkDesignTemplate()` with any CSS declaring `--sf-surface`), the tests' bare design.
 */
export function designContractSource(): string {
  return PLATFORM_FILES['design-contract.html'] ?? '';
}

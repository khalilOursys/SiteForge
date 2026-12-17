// Template engine of the generated sites (step 38, T072, decision `standard-templates-html`): fills
// a template (`shared/templates/<id>/site.html`, or a custom design of step 37) with the view built
// from the plan. A strict subset of Mustache, written for us (no dependency), safe by construction:
//
// - `{{a.b}}`: a value, always HTML-escaped (quotes too). There is no raw-HTML marker.
// - `{{url a.b}}`: a URL, only at the start of a URL attribute; anything but our own files
//   (`/api/…`) and `https:` addresses becomes an empty string. In a link (`href`, `action`) the
//   site's own pages (`/boutique`, `/produit/…?q=…`, `/#s-about`) and anchors (`#s-about`) pass too.
// - `{{#if a}}…{{else}}…{{/if}}`, `{{#each a}}…{{/each}}` (with `this`, `@index`, `@number`,
//   `@first`, `@last`), `{{#define type}}…{{/define}}` (the block of a section type, top level
//   only), `{{#variant a b}}…{{/variant}}` (inside a define: kept for those variants only),
//   `{{> name}}` (a platform part, filled by the platform's code, or `sections` / `footer`; else the
//   template's own `{{#define name}}`, a fragment such as a product card, rendered in the same
//   scope), `{{! comment}}`.
//
// Markers are refused where escaping is not enough: inside `<script>` or `<style>`, in `on…` and
// `style` attributes, outside a quoted attribute value inside a tag, and (plain values) in a URL
// attribute unless it starts with a fixed `#`, `tel:` or `mailto:`. Unknown markers are errors.
// Templates are parsed once (`parseTemplate`) and rendered many times (`renderTemplate`).

/** A template mistake (unknown marker, misplaced block, missing define…). Never shown to visitors. */
export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateError';
  }
}

type TemplateNode =
  | { kind: 'text'; value: string }
  | { kind: 'value'; path: string[]; url: boolean; link?: boolean }
  | { kind: 'if'; path: string[]; then: TemplateNode[]; otherwise: TemplateNode[] }
  | { kind: 'each'; path: string[]; body: TemplateNode[] }
  | { kind: 'variant'; names: string[]; body: TemplateNode[] }
  | { kind: 'partial'; name: string };

export interface ParsedTemplate {
  body: TemplateNode[];
  /** The `{{#define type}}` blocks, by section type. */
  defines: ReadonlyMap<string, TemplateNode[]>;
  /** Every platform part the template asks for (`{{> name}}`), `sections` included. */
  partials: ReadonlySet<string>;
}

/** The scope a platform part is rendered in. */
export interface TemplateScope {
  /** The whole view. */
  root: Record<string, unknown>;
  /** The section being rendered (inside a define), else undefined. */
  section?: Record<string, unknown>;
  /** The innermost `#each` item, else undefined. */
  item?: unknown;
}

export interface RenderOptions {
  /**
   * Platform parts: `{{> name}}` is replaced by what the function returns, **unescaped**, so they
   * must be platform code, never template or plan content. `sections` and `footer` are built in.
   */
  partials?: Record<string, (scope: TemplateScope) => string>;
}

/**
 * Built-in parts that render a list of sections (`{ type, variant, … }[]`) held by the view key of
 * the same name, each with the `define` of its type: `{{> sections}}` (the page's content, inside
 * `<main>`) and `{{> footer}}` (the footer section, outside it).
 */
export const SECTION_LISTS: readonly string[] = ['sections', 'footer'];

const PATH_PATTERN = /^(?:@(?:index|number|first|last)|[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*)$/;
const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const MARKER_PATTERN = /\{\{([\s\S]*?)\}\}/g;

/** Attributes whose value is a URL. */
const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'srcset',
  'action',
  'formaction',
  'poster',
  'cite',
  'data',
  'xlink:href',
]);
/** An https address with a plain host name; no spaces, backslashes or control characters. */
const HTTPS_URL =
  // eslint-disable-next-line no-control-regex
  /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::\d{1,5})?(?:[/?#][^\s\\\x00-\x1f]*)?$/;
/** Attributes where `{{url}}` also takes the site's own pages and anchors (`safeLink`). */
const LINK_ATTRIBUTES = new Set(['href', 'action']);
/** A path of the site itself (never `//host`), with an optional query and anchor. */
const SITE_PATH =
  /^\/(?![/\\])[A-Za-z0-9\-._~/%]*(?:\?[A-Za-z0-9\-._~=&%+]*)?(?:#[A-Za-z0-9_-]+)?$/;
const ANCHOR = /^#[A-Za-z0-9_-]+$/;
/** Fixed starts that make a plain value safe in a URL attribute. */
const SAFE_URL_PREFIXES = ['#', 'tel:', 'mailto:'];

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

/**
 * The URL as a template may write it in an attribute: our own files (`/api/…`, not `//`) and
 * `https:` addresses pass, anything else (`javascript:`, `data:`, `http:`, relative paths) gives ''.
 */
export function safeUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (/^\/api\/[^\s\\]*$/.test(url) && !url.startsWith('//')) return url;
  return HTTPS_URL.test(url) ? url : '';
}

/**
 * A link as a template may write it in `href` or `action`: what `safeUrl()` lets through, the
 * site's own pages (`/panier`, `/categorie/robes?tri=prix-croissant`, `/#s-about`) and anchors.
 */
export function safeLink(value: unknown): string {
  const url = safeUrl(value);
  if (url || typeof value !== 'string') return url;
  const link = value.trim();
  return SITE_PATH.test(link) || ANCHOR.test(link) ? link : '';
}

/** Where a marker stands in the HTML around it, to refuse the places escaping doesn't protect. */
function markerContext(source: string, index: number): { attr: string; prefix: string } | null {
  const before = source.slice(0, index).replace(MARKER_PATTERN, 'x');
  const lower = before.toLowerCase();
  for (const raw of ['script', 'style']) {
    if (lower.lastIndexOf(`<${raw}`) > lower.lastIndexOf(`</${raw}`)) {
      throw new TemplateError(`Marker inside <${raw}> at ${index}`);
    }
  }
  // A small HTML scanner: text, comment, inside a tag, inside a quoted attribute value.
  let state: 'text' | 'comment' | 'tag' | 'value' = 'text';
  let quote = '';
  let attr = '';
  let valueStart = 0;
  let tagStart = 0;
  for (let i = 0; i < before.length; i++) {
    const c = before[i];
    if (state === 'text') {
      if (before.startsWith('<!--', i)) {
        state = 'comment';
        i += 3;
      } else if (c === '<' && /[A-Za-z/]/.test(before[i + 1] ?? '')) {
        state = 'tag';
        tagStart = i;
      }
    } else if (state === 'comment') {
      if (before.startsWith('-->', i)) {
        state = 'text';
        i += 2;
      }
    } else if (state === 'tag') {
      if (c === '"' || c === "'") {
        const name = /([^\s"'<>/=]+)\s*=\s*$/.exec(before.slice(tagStart, i));
        if (!name) throw new TemplateError(`Stray quote in a tag before ${index}`);
        state = 'value';
        quote = c;
        attr = name[1].toLowerCase();
        valueStart = i + 1;
      } else if (c === '>') {
        state = 'text';
      }
    } else if (c === quote) {
      state = 'tag';
    }
  }
  if (state === 'text') return null;
  if (state === 'value') return { attr, prefix: before.slice(valueStart) };
  throw new TemplateError(
    state === 'comment'
      ? `Marker inside an HTML comment at ${index}`
      : `Marker outside a quoted attribute value at ${index}`,
  );
}

/** Checks a marker's place; returns the attribute it stands in ('' in text). */
function checkPlacement(source: string, index: number, url: boolean): string {
  const context = markerContext(source, index);
  if (!context) {
    if (url) throw new TemplateError(`{{url}} outside an attribute at ${index}`);
    return '';
  }
  const { attr, prefix } = context;
  if (attr.startsWith('on') || attr === 'style') {
    throw new TemplateError(`Marker in the "${attr}" attribute at ${index}`);
  }
  if (URL_ATTRIBUTES.has(attr)) {
    if (url ? prefix !== '' : !SAFE_URL_PREFIXES.some((start) => prefix.startsWith(start))) {
      throw new TemplateError(
        url
          ? `{{url}} must start the "${attr}" value at ${index}`
          : `Use {{url …}} in the "${attr}" attribute at ${index}`,
      );
    }
  } else if (url) {
    throw new TemplateError(`{{url}} in the non-URL attribute "${attr}" at ${index}`);
  }
  return attr;
}

function parsePath(text: string, index: number): string[] {
  if (!PATH_PATTERN.test(text)) throw new TemplateError(`Unknown marker {{${text}}} at ${index}`);
  return text.split('.');
}

interface OpenBlock {
  kind: 'root' | 'if' | 'each' | 'define' | 'variant';
  nodes: TemplateNode[];
  node?: TemplateNode;
  name?: string;
  index: number;
}

/** Parses a template; throws `TemplateError` on any unknown or misplaced marker. */
export function parseTemplate(source: string): ParsedTemplate {
  const root: OpenBlock = { kind: 'root', nodes: [], index: 0 };
  const stack: OpenBlock[] = [root];
  const defines = new Map<string, TemplateNode[]>();
  const partials = new Set<string>();
  const top = () => stack[stack.length - 1];
  const inDefine = () => stack.some((block) => block.kind === 'define');
  let last = 0;

  for (const match of source.matchAll(MARKER_PATTERN)) {
    const index = match.index;
    if (index > last) top().nodes.push({ kind: 'text', value: source.slice(last, index) });
    last = index + match[0].length;
    const tag = match[1].trim();
    if (tag.startsWith('!')) continue;
    if (tag.includes('{{')) throw new TemplateError(`Unclosed marker at ${index}`);

    const [head, ...rest] = tag.split(/\s+/);
    if (head === '#if' || head === '#each') {
      if (rest.length !== 1) throw new TemplateError(`{{${head}}} takes one path at ${index}`);
      const path = parsePath(rest[0], index);
      checkPlacement(source, index, false);
      const node: TemplateNode =
        head === '#if'
          ? { kind: 'if', path, then: [], otherwise: [] }
          : { kind: 'each', path, body: [] };
      top().nodes.push(node);
      stack.push({
        kind: head === '#if' ? 'if' : 'each',
        nodes: node.kind === 'if' ? node.then : node.kind === 'each' ? node.body : [],
        node,
        index,
      });
    } else if (head === 'else') {
      const block = top();
      if (rest.length || block.kind !== 'if' || block.node?.kind !== 'if') {
        throw new TemplateError(`{{else}} outside {{#if}} at ${index}`);
      }
      if (block.nodes === block.node.otherwise)
        throw new TemplateError(`Second {{else}} at ${index}`);
      block.nodes = block.node.otherwise;
    } else if (head === '#define') {
      if (stack.length !== 1)
        throw new TemplateError(`{{#define}} must be at the top level at ${index}`);
      const name = rest[0] ?? '';
      if (rest.length !== 1 || !NAME_PATTERN.test(name)) {
        throw new TemplateError(`{{#define}} takes one name at ${index}`);
      }
      if (defines.has(name)) throw new TemplateError(`Second {{#define ${name}}} at ${index}`);
      const nodes: TemplateNode[] = [];
      defines.set(name, nodes);
      stack.push({ kind: 'define', nodes, name, index });
    } else if (head === '#variant') {
      if (!inDefine()) throw new TemplateError(`{{#variant}} outside {{#define}} at ${index}`);
      if (!rest.length || !rest.every((name) => NAME_PATTERN.test(name))) {
        throw new TemplateError(`{{#variant}} takes variant names at ${index}`);
      }
      const node: TemplateNode = { kind: 'variant', names: rest, body: [] };
      top().nodes.push(node);
      stack.push({ kind: 'variant', nodes: node.body, node, index });
    } else if (head.startsWith('/')) {
      const kind = head.slice(1);
      const block = top();
      if (rest.length || block.kind !== kind) {
        throw new TemplateError(`Unexpected {{${tag}}} at ${index}`);
      }
      stack.pop();
    } else if (head.startsWith('>')) {
      const name = (head.length > 1 ? head.slice(1) : (rest.shift() ?? '')).trim();
      if (rest.length || !NAME_PATTERN.test(name)) {
        throw new TemplateError(`Invalid part {{${tag}}} at ${index}`);
      }
      if (markerContext(source, index))
        throw new TemplateError(`{{> ${name}}} inside a tag at ${index}`);
      partials.add(name);
      top().nodes.push({ kind: 'partial', name });
    } else if (head === 'url') {
      if (rest.length !== 1) throw new TemplateError(`{{url}} takes one path at ${index}`);
      const path = parsePath(rest[0], index);
      const attr = checkPlacement(source, index, true);
      top().nodes.push({ kind: 'value', path, url: true, link: LINK_ATTRIBUTES.has(attr) });
    } else {
      if (rest.length) throw new TemplateError(`Unknown marker {{${tag}}} at ${index}`);
      const path = parsePath(head, index);
      checkPlacement(source, index, false);
      top().nodes.push({ kind: 'value', path, url: false });
    }
  }
  if (last < source.length) top().nodes.push({ kind: 'text', value: source.slice(last) });
  if (stack.length > 1) {
    const open = top();
    throw new TemplateError(`Unclosed {{#${open.kind}}} at ${open.index}`);
  }
  // A template's own `{{` without `}}` (a typo) would otherwise pass as text.
  const stray = source.replace(MARKER_PATTERN, '').indexOf('{{');
  if (stray !== -1) throw new TemplateError('Unclosed marker');
  return { body: root.nodes, defines, partials };
}

interface Frame {
  item: unknown;
  index: number;
  count: number;
}

interface RenderState {
  root: Record<string, unknown>;
  section?: Record<string, unknown>;
  variant?: string;
  frames: Frame[];
  template: ParsedTemplate;
  partials: Record<string, (scope: TemplateScope) => string>;
  /** The fragments being rendered, to refuse one that calls itself. */
  fragments?: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lookup(state: RenderState, path: string[]): unknown {
  const frame = state.frames[state.frames.length - 1];
  const [head, ...rest] = path;
  if (head.startsWith('@')) {
    if (!frame) throw new TemplateError(`{{${head}}} outside {{#each}}`);
    if (head === '@index') return frame.index;
    if (head === '@number') return String(frame.index + 1).padStart(2, '0');
    if (head === '@first') return frame.index === 0;
    return frame.index === frame.count - 1;
  }
  let value: unknown;
  if (head === 'this') {
    if (!frame) throw new TemplateError('{{this}} outside {{#each}}');
    value = frame.item;
  } else if (head === 'section') {
    value = state.section;
  } else {
    value = state.root[head];
  }
  for (const key of rest) {
    value = isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
  }
  return value;
}

function truthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  return Boolean(value);
}

function renderNodes(nodes: TemplateNode[], state: RenderState): string {
  let out = '';
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        out += node.value;
        break;
      case 'value': {
        const value = lookup(state, node.path);
        if (node.url) {
          out += escapeHtml(node.link ? safeLink(value) : safeUrl(value));
        } else if (typeof value === 'string' || typeof value === 'number') {
          out += escapeHtml(String(value));
        } else if (value !== undefined && value !== null && typeof value !== 'boolean') {
          throw new TemplateError(`{{${node.path.join('.')}}} is not text`);
        }
        break;
      }
      case 'if':
        out += renderNodes(truthy(lookup(state, node.path)) ? node.then : node.otherwise, state);
        break;
      case 'each': {
        const list = lookup(state, node.path);
        if (list === undefined || list === null) break;
        if (!Array.isArray(list))
          throw new TemplateError(`{{#each ${node.path.join('.')}}} is not a list`);
        list.forEach((item, index) => {
          state.frames.push({ item, index, count: list.length });
          out += renderNodes(node.body, state);
          state.frames.pop();
        });
        break;
      }
      case 'variant':
        if (state.variant !== undefined && node.names.includes(state.variant)) {
          out += renderNodes(node.body, state);
        }
        break;
      case 'partial':
        out += renderPartial(node.name, state);
        break;
    }
  }
  return out;
}

/** The variant names the `{{#variant}}` blocks of a define and of the fragments it calls name. */
const blockNames = new WeakMap<TemplateNode[], string[]>();
function variantBlockNames(template: ParsedTemplate, define: TemplateNode[]): string[] {
  const cached = blockNames.get(define);
  if (cached) return cached;
  const names: string[] = [];
  const seen = new Set<string>();
  const walk = (nodes: TemplateNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'variant') {
        for (const name of node.names) if (!names.includes(name)) names.push(name);
        walk(node.body);
      } else if (node.kind === 'if') {
        walk(node.then);
        walk(node.otherwise);
      } else if (node.kind === 'each') {
        walk(node.body);
      } else if (node.kind === 'partial' && !seen.has(node.name)) {
        seen.add(node.name);
        const fragment = template.defines.get(node.name);
        if (fragment) walk(fragment);
      }
    }
  };
  walk(define);
  blockNames.set(define, names);
  return names;
}

/**
 * The variant a section renders in: its own, unless the define has `{{#variant}}` blocks and none
 * for it (a custom design of step 37 written before a type got new layouts, step 51): then the
 * first one its blocks name, so the section still shows instead of an empty block.
 */
function blockVariant(
  template: ParsedTemplate,
  define: TemplateNode[],
  variant: string | undefined,
): string | undefined {
  const names = variantBlockNames(template, define);
  if (!names.length || (variant !== undefined && names.includes(variant))) return variant;
  return names[0];
}

function renderPartial(name: string, state: RenderState): string {
  if (SECTION_LISTS.includes(name)) {
    if (state.section) throw new TemplateError(`{{> ${name}}} inside a section`);
    const sections = state.root[name];
    if (!Array.isArray(sections)) return '';
    return sections
      .map((section: unknown) => {
        if (!isRecord(section) || typeof section.type !== 'string') {
          throw new TemplateError('A section without a type');
        }
        const define = state.template.defines.get(section.type);
        if (!define) throw new TemplateError(`No {{#define ${section.type}}} in the template`);
        const named = typeof section.variant === 'string' ? section.variant : undefined;
        const variant = blockVariant(state.template, define, named);
        return renderNodes(define, { ...state, section, variant, frames: [] });
      })
      .join('');
  }
  const part = Object.hasOwn(state.partials, name) ? state.partials[name] : undefined;
  if (!part) {
    // A fragment: the template's own define, in the scope of the call (section, #each item).
    const fragment = state.template.defines.get(name);
    if (!fragment) throw new TemplateError(`Unknown part {{> ${name}}}`);
    const fragments = state.fragments ?? [];
    if (fragments.includes(name)) throw new TemplateError(`{{> ${name}}} calls itself`);
    return renderNodes(fragment, { ...state, fragments: [...fragments, name] });
  }
  return part({
    root: state.root,
    section: state.section,
    item: state.frames[state.frames.length - 1]?.item,
  });
}

/**
 * Fills a parsed template with `view`. Values are escaped, URLs filtered, platform parts called;
 * `{{> sections}}` renders `view.sections` in order (`{{> footer}}` the same with `view.footer`), each with the `define` of its `type` and its
 * `variant`. Throws `TemplateError` on a template mistake.
 */
export function renderTemplate(
  template: ParsedTemplate,
  view: Record<string, unknown>,
  options: RenderOptions = {},
): string {
  return renderNodes(template.body, {
    root: view,
    frames: [],
    template,
    partials: options.partials ?? {},
  });
}

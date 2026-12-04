import DOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

/** Decision `logo-max-size`: same limit as the prototype (`MAX_IMAGE_BYTES`). */
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Same wording as the prototype's `readUploadedImageFile` (frontend `src/lib/storage.ts`). */
export const LOGO_MESSAGES = {
  unsupportedType: 'Format non pris en charge. Formats acceptés : PNG, JPG ou SVG.',
  tooLarge: 'Le fichier dépasse la taille maximale autorisée de 2 Mo.',
  missingFile: 'Veuillez sélectionner un fichier à téléverser.',
  invalidSvg: 'Le fichier SVG est invalide ou ne contient aucune image.',
} as const;

/** Every stored image format; WebP only for product images (decision `product-image-limits`). */
export type ImageKind = 'png' | 'jpg' | 'svg' | 'webp';
export type LogoKind = Exclude<ImageKind, 'webp'>;

export const IMAGE_CONTENT_TYPES: Record<ImageKind, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

/** A WebP file is a RIFF container: « RIFF », 4 size bytes, then « WEBP ». */
function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  );
}

/**
 * The file's real type from its first bytes, never from its name or the client's MIME header.
 * SVG has no magic number: it must be UTF-8 text whose first element is `<svg`, after an optional
 * BOM, XML declaration and comments. A DOCTYPE is refused (entity tricks), and so is anything else.
 */
export function detectLogoKind(buffer: Buffer): LogoKind | null {
  const kind = detectImageKind(buffer);
  return kind === 'webp' ? null : kind;
}

/** `detectLogoKind()` plus WebP (by its RIFF header). */
export function detectImageKind(buffer: Buffer): ImageKind | null {
  if (buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return 'png';
  if (buffer.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) return 'jpg';
  if (isWebp(buffer)) return 'webp';

  // Only the head is needed to find the root element.
  const head = buffer.subarray(0, 4096).toString('utf8');
  if (head.includes('\uFFFD')) return null; // not valid UTF-8 (truncation at 4096 aside: rare)
  const rest = head
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml[^>]*\?>/i, '')
    .replace(/^(\s*<!--[\s\S]*?-->)*/, '')
    .trimStart();
  return /^<svg[\s>/]/i.test(rest) ? 'svg' : null;
}

// One DOM window for DOMPurify, reused by every call (sanitize() is synchronous).
const purify = DOMPurify(new JSDOM('').window);

/** Only same-document references survive (`#gradient`); http(s), data: and file URLs go. */
const isLocalRef = (value: string) => value.trim().startsWith('#');
/** CSS that could fetch something: @import, or url() pointing anywhere but `#id`. */
const EXTERNAL_CSS = /@import|url\(\s*['"]?\s*(?!#)/i;

purify.addHook('afterSanitizeAttributes', (node) => {
  for (const attr of ['href', 'xlink:href']) {
    const value = node.getAttribute(attr);
    if (value !== null && !isLocalRef(value)) node.removeAttribute(attr);
  }
  const style = node.getAttribute('style');
  if (style !== null && EXTERNAL_CSS.test(style)) node.removeAttribute('style');
  // Presentation attributes can carry url() too: fill="url(https://…)".
  for (const attr of Array.from(node.attributes ?? [])) {
    if (/url\(/i.test(attr.value) && EXTERNAL_CSS.test(attr.value)) node.removeAttribute(attr.name);
  }
});
purify.addHook('uponSanitizeElement', (node, data) => {
  if (data.tagName === 'style' && EXTERNAL_CSS.test(node.textContent ?? '')) {
    node.parentNode?.removeChild(node);
  }
});

/**
 * Decision `svg-policy`: keeps the drawing, removes scripts, event handlers, foreignObject and every
 * external reference. Returns null when nothing usable is left. The file is also served with a
 * `default-src 'none'` CSP, so this is one of two layers.
 */
export function sanitizeSvg(input: Buffer): Buffer | null {
  const clean = purify.sanitize(input.toString('utf8'), {
    USE_PROFILES: { svg: true, svgFilters: true },
    // Never needed by a logo, and a way to smuggle HTML or reach outside.
    FORBID_TAGS: ['foreignObject', 'script', 'iframe', 'a'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick'],
  });
  let svg = clean.trim();
  if (!/^<svg[\s>]/i.test(svg)) return null;
  // DOMPurify serialises as HTML: make it a standalone XML document again.
  if (!/^<svg[^>]*\sxmlns=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  svg = svg.replace(/&nbsp;/g, '&#160;');
  return Buffer.from(svg, 'utf8');
}

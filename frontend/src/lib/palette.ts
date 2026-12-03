import type { SitePalette } from '../types/builder';

/**
 * Palette proposal from the logo (step 08, T013, decision `palette-extraction`): the logo is drawn
 * on a small canvas in the browser and its pixels are quantized. The three most frequent
 * non-neutral colors become primary, secondary and accent; whatever is missing comes from the
 * style preset. Every color is then adjusted for contrast against white (see `ensureContrast`).
 */

/** Side of the square the logo is scaled into before counting pixels. */
const SAMPLE_SIZE = 64;
/** Bits kept per channel when grouping pixels (4 → 16 levels, 4096 buckets). */
const QUANT_BITS = 4;
/** Minimum RGB distance between two picked colors, so they don't look the same. */
const MIN_COLOR_DISTANCE = 70;

/** Contrast that each role needs against a white background (WCAG 2.x). */
export const PALETTE_MIN_CONTRAST: Record<keyof SitePalette, number> = {
  // White text on primary buttons, and primary links on white: normal text → 4.5:1.
  primary: 4.5,
  // Headings and brand name on white.
  secondary: 4.5,
  // Decorative bars and shapes: non-text UI → 3:1.
  accent: 3,
};

export interface PaletteProposal {
  palette: SitePalette;
  /** How many of the three colors come from the logo (0 = the style preset only). */
  colorsFromLogo: number;
}

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two hex colors (1 to 21); 1 if either is invalid. */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 1;
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Returns `hex` darkened (or lightened, if `background` is dark) by the smallest step that reaches
 * `minRatio` against `background`, keeping its hue. Invalid input is returned unchanged.
 */
export function ensureContrast(hex: string, minRatio: number, background = '#ffffff'): string {
  const rgb = hexToRgb(hex);
  const bg = hexToRgb(background);
  if (!rgb || !bg) return hex;
  const normalized = rgbToHex(rgb);
  if (contrastRatio(normalized, background) >= minRatio) return normalized;
  const target: Rgb = relativeLuminance(bg) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  // Mix towards black (or white) in 2 % steps: 50 steps at most, always reaches 21:1 at the end.
  for (let step = 1; step <= 50; step += 1) {
    const t = step / 50;
    const mixed = rgbToHex([
      rgb[0] + (target[0] - rgb[0]) * t,
      rgb[1] + (target[1] - rgb[1]) * t,
      rgb[2] + (target[2] - rgb[2]) * t,
    ]);
    if (contrastRatio(mixed, background) >= minRatio) return mixed;
  }
  return rgbToHex(target);
}

/** Applies `PALETTE_MIN_CONTRAST` to each color of the palette. */
export function makePaletteAccessible(palette: SitePalette): SitePalette {
  return {
    primary: ensureContrast(palette.primary, PALETTE_MIN_CONTRAST.primary),
    secondary: ensureContrast(palette.secondary, PALETTE_MIN_CONTRAST.secondary),
    accent: ensureContrast(palette.accent, PALETTE_MIN_CONTRAST.accent),
  };
}

/**
 * Lightest tinted background the site renderer puts palette-colored text on (Tailwind `slate-50`).
 * A color with 4.5:1 against it also has at least 4.5:1 against white, in both directions (colored
 * text on white, white text on a colored button).
 */
export const SITE_LIGHT_BACKGROUND = '#f8fafc';

/** Colors the renderer uses when the plan has none, or an invalid one. */
export const DEFAULT_SITE_PALETTE: SitePalette = {
  primary: '#1d4ed8',
  secondary: '#0f172a',
  accent: '#0f766e',
};

/**
 * The palette as the generated site draws it (step 18, T025): whatever the owner picked in Step 6,
 * text colors are darkened just enough to reach `PALETTE_MIN_CONTRAST` against
 * `SITE_LIGHT_BACKGROUND`, and the decorative accent 3:1 against white. Invalid colors fall back.
 * Since step 35 the site passes its theme's darker surface as `background` (tinted themes): a
 * color with 4.5:1 against it also reads on the lighter surface and on white.
 */
export function renderablePalette(
  palette: Partial<SitePalette> | undefined,
  fallback: SitePalette = DEFAULT_SITE_PALETTE,
  background: string = SITE_LIGHT_BACKGROUND,
): SitePalette {
  const pick = (key: keyof SitePalette) => {
    const raw = palette?.[key]?.trim();
    return raw && /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback[key];
  };
  return {
    primary: ensureContrast(pick('primary'), PALETTE_MIN_CONTRAST.primary, background),
    secondary: ensureContrast(pick('secondary'), PALETTE_MIN_CONTRAST.secondary, background),
    accent: ensureContrast(pick('accent'), PALETTE_MIN_CONTRAST.accent, background),
  };
}

function rgbDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** True for greys, near-black and near-white pixels, which say nothing about the brand. */
function isNeutral([r, g, b]: Rgb): boolean {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const lightness = (max + min) / 2;
  if (lightness < 0.08 || lightness > 0.95) return true;
  const chroma = max - min;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  return saturation < 0.2 || chroma < 0.1;
}

/**
 * The dominant non-neutral colors of RGBA pixel data, most frequent first, at most `max`, each at
 * least `MIN_COLOR_DISTANCE` from the others. Transparent pixels are ignored.
 */
export function dominantColors(data: Uint8ClampedArray, max = 3): string[] {
  const shift = 8 - QUANT_BITS;
  const buckets = new Map<number, { count: number; sum: Rgb }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const px: Rgb = [data[i], data[i + 1], data[i + 2]];
    if (isNeutral(px)) continue;
    const key =
      ((px[0] >> shift) << (2 * QUANT_BITS)) | ((px[1] >> shift) << QUANT_BITS) | (px[2] >> shift);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.sum[0] += px[0];
      bucket.sum[1] += px[1];
      bucket.sum[2] += px[2];
    } else {
      buckets.set(key, { count: 1, sum: [...px] });
    }
  }

  const candidates = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ count, sum }): Rgb => [sum[0] / count, sum[1] / count, sum[2] / count]);

  const picked: Rgb[] = [];
  for (const color of candidates) {
    if (picked.every((p) => rgbDistance(p, color) >= MIN_COLOR_DISTANCE)) picked.push(color);
    if (picked.length === max) break;
  }
  return picked.map(rgbToHex);
}

/**
 * Maps up to three logo colors onto the palette roles. The darkest of them becomes the secondary
 * color (headings), the most frequent of the others the primary one; missing roles keep the
 * preset's color. The result passes `makePaletteAccessible`.
 */
export function paletteFromColors(colors: string[], fallback: SitePalette): PaletteProposal {
  if (colors.length === 0) return { palette: makePaletteAccessible(fallback), colorsFromLogo: 0 };
  const [first, ...rest] = colors;
  let primary = first;
  let secondary = fallback.secondary;
  let accent = fallback.accent;

  if (rest.length > 0) {
    const lum = (hex: string) => relativeLuminance(hexToRgb(hex) ?? [0, 0, 0]);
    // Of the other colors, the darkest suits headings; the remaining one becomes the accent.
    const darkest = rest.reduce((a, b) => (lum(b) < lum(a) ? b : a));
    // Keep the most frequent color as primary unless it is clearly the darkest of all.
    if (lum(first) < lum(darkest) * 0.6) {
      secondary = first;
      primary = darkest;
    } else {
      secondary = darkest;
    }
    const other = rest.find((c) => c !== darkest);
    if (other) accent = other;
  }

  return {
    palette: makePaletteAccessible({ primary, secondary, accent }),
    colorsFromLogo: colors.length,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Logos are served by our own API (same origin through the Vite proxy) or are data URLs;
    // `anonymous` keeps the canvas readable if they ever move to another origin with CORS.
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Logo illisible.'));
    img.src = src;
  });
}

const proposalCache = new Map<string, Promise<string[]>>();

async function readLogoColors(imageUrl: string): Promise<string[]> {
  const img = await loadImage(imageUrl);
  // An SVG without width/height has no natural size: draw it on the whole square.
  const w = img.naturalWidth || SAMPLE_SIZE;
  const h = img.naturalHeight || SAMPLE_SIZE;
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, cw, ch);
  return dominantColors(ctx.getImageData(0, 0, cw, ch).data);
}

/**
 * Proposes a palette from the logo at `imageUrl` (API URL or data URL, SVG included). Falls back to
 * `fallback` (the style preset) for any role the logo can't fill, and entirely when there is no
 * logo, it can't be read, or it has only neutral colors (black, white, greys).
 */
export async function extractPalette(
  imageUrl: string | undefined,
  fallback: SitePalette,
): Promise<PaletteProposal> {
  if (!imageUrl) return paletteFromColors([], fallback);
  let pending = proposalCache.get(imageUrl);
  if (!pending) {
    pending = readLogoColors(imageUrl).catch(() => []);
    proposalCache.set(imageUrl, pending);
  }
  return paletteFromColors(await pending, fallback);
}

/** True when both palettes hold the same three colors (case-insensitive). */
export function samePalette(a: SitePalette, b: SitePalette): boolean {
  return (
    a.primary.toLowerCase() === b.primary.toLowerCase() &&
    a.secondary.toLowerCase() === b.secondary.toLowerCase() &&
    a.accent.toLowerCase() === b.accent.toLowerCase()
  );
}

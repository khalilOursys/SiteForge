import {
  hexToRgb,
  makePaletteAccessible,
  relativeLuminance,
  rgbToHex,
  type Rgb,
} from '@siteforge/shared';
import type { SitePalette } from '../types/builder';

// The contrast rule moved to `shared/src/palette.ts` in step 38 (the server renders the sites
// too); re-exported here for the builder's existing imports.
export {
  contrastRatio,
  DEFAULT_SITE_PALETTE,
  ensureContrast,
  hexToRgb,
  makePaletteAccessible,
  PALETTE_MIN_CONTRAST,
  relativeLuminance,
  renderablePalette,
  rgbToHex,
  SITE_LIGHT_BACKGROUND,
} from '@siteforge/shared';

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

export interface PaletteProposal {
  palette: SitePalette;
  /** How many of the three colors come from the logo (0 = the style preset only). */
  colorsFromLogo: number;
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

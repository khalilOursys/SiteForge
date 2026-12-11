// The palette's contrast rule (step 18, T025), shared since step 38 so the Step 6 preview and the
// server-rendered published page draw the same colors. Pure functions, no DOM.
import type { SitePalette } from './plan.js';

/** Contrast that each role needs against the site's background (WCAG 2.x). */
export const PALETTE_MIN_CONTRAST: Record<keyof SitePalette, number> = {
  // White text on primary buttons, and primary links on the page: normal text → 4.5:1.
  primary: 4.5,
  // Headings and brand name.
  secondary: 4.5,
  // Decorative bars and shapes: non-text UI → 3:1.
  accent: 3,
};

export type Rgb = [number, number, number];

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

/** Applies `PALETTE_MIN_CONTRAST` to each color of the palette, against white. */
export function makePaletteAccessible(palette: SitePalette): SitePalette {
  return {
    primary: ensureContrast(palette.primary, PALETTE_MIN_CONTRAST.primary),
    secondary: ensureContrast(palette.secondary, PALETTE_MIN_CONTRAST.secondary),
    accent: ensureContrast(palette.accent, PALETTE_MIN_CONTRAST.accent),
  };
}

/**
 * Lightest tinted background the step 35 renderer put palette-colored text on (Tailwind
 * `slate-50`). A color with 4.5:1 against it also has at least 4.5:1 against white, both ways.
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
 * text colors are darkened just enough to reach `PALETTE_MIN_CONTRAST` against `background`, and
 * the decorative accent 3:1. Invalid colors fall back. The site passes its theme's darkest surface
 * as `background` (`themeContrastSurface()`): a color with 4.5:1 against it also reads on the
 * lighter surfaces and on white.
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

/** Whether a `#rrggbb` colour is light (relative luminance above 0.5, as `ensureContrast()`). */
export function isLightColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  return !rgb || relativeLuminance(rgb) > 0.5;
}

/** The darkest of some light colors (invalid ones skipped); white when none is valid. */
export function darkestColor(colors: readonly string[]): string {
  let best = '#ffffff';
  let bestLuminance = 1;
  for (const color of colors) {
    const rgb = hexToRgb(color);
    if (!rgb) continue;
    const luminance = relativeLuminance(rgb);
    if (luminance < bestLuminance) {
      best = rgbToHex(rgb);
      bestLuminance = luminance;
    }
  }
  return best;
}

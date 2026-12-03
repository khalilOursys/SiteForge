// Site themes (step 35, T070): one token set per business sector, on top of the palette. The plan
// stores only the theme id (`plan.theme`, else the sector's own); the look lives here. See
// `docs/steps/site-design-plan.md` for the design direction.
//
// The tokens become CSS variables on the generated site's root (`siteThemeStyle`), never on
// `:root`, so the builder UI is untouched; `src/index.css` (`.site-root …`) maps them to fonts,
// corners, spacing and surfaces. Fonts are self-hosted (`@fontsource`, decision `site-fonts`) and
// loaded on demand: a site downloads only its own theme's two fonts.
import type { CSSProperties } from 'react';
import type { SitePalette, SiteTheme } from '@siteforge/shared';

/** Header layout: logo left and navigation right, or logo centered above the navigation. */
export type HeaderLayout = 'bar' | 'centered';
/** Shape of the pictures (and of the placeholder illustration). */
export type ImageShape = 'rounded' | 'square' | 'arch' | 'cut';
/** Motif of the abstract illustration shown when a section has no picture. */
export type IllustrationMotif =
  | 'blobs'
  | 'lines'
  | 'blocks'
  | 'arches'
  | 'grid'
  | 'circles'
  | 'stripes'
  | 'horizon'
  | 'angles'
  | 'shapes';

export interface SiteThemeTokens {
  /** CSS font stacks: the self-hosted font, then a system fallback of the same kind. */
  fontHeading: string;
  fontBody: string;
  headingWeight: number;
  headingTracking: string;
  headingCase: 'none' | 'uppercase';
  /** Cards, inputs, panels. */
  radius: string;
  /** Buttons (`999px` = pill). */
  radiusButton: string;
  /** Pictures (an `arch` shape overrides the top corners). */
  radiusImage: string;
  imageShape: ImageShape;
  /** Vertical padding of a section on wide screens, in px (2/3 of it on narrow ones). */
  space: number;
  shadow: string;
  /** Page background and the alternate section background (light, see `darkerSurface`). */
  surface: string;
  surfaceAlt: string;
  /** Background of cards and forms. */
  card: string;
  border: string;
  /** Body text and secondary text: ≥ 7:1 and ≥ 4.5:1 on both surfaces. */
  ink: string;
  inkMuted: string;
  /** Dark band (footer, `centered` hero without picture) and the text on it (≥ 7:1). */
  band: string;
  onBand: string;
  /** The footer sits on the band (sport, auto) rather than on the alternate surface. */
  bandFooter: boolean;
  header: HeaderLayout;
  /** CSS `aspect-ratio` of shop product pictures. */
  productRatio: string;
  motif: IllustrationMotif;
  /** Loads the theme's fonts (CSS chunk split by Vite). */
  loadFonts: () => Promise<unknown>;
}

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const SITE_THEME_TOKENS: Record<SiteTheme, SiteThemeTokens> = {
  food: {
    fontHeading: `'Fraunces Variable', ${SERIF}`,
    fontBody: `'Source Sans 3 Variable', ${SANS}`,
    headingWeight: 600,
    headingTracking: '-0.015em',
    headingCase: 'none',
    radius: '16px',
    radiusButton: '999px',
    radiusImage: '20px',
    imageShape: 'rounded',
    space: 112,
    shadow: '0 10px 30px -12px rgba(120, 72, 30, 0.22)',
    surface: '#fffbf5',
    surfaceAlt: '#fdf3e6',
    card: '#ffffff',
    border: 'rgba(92, 64, 40, 0.14)',
    ink: '#2b1d14',
    inkMuted: '#5c4a3d',
    band: '#2b1d14',
    onBand: '#fdf3e6',
    bandFooter: false,
    header: 'bar',
    productRatio: '1 / 1',
    motif: 'blobs',
    loadFonts: () =>
      Promise.all([
        import('@fontsource-variable/fraunces'),
        import('@fontsource-variable/source-sans-3'),
      ]),
  },
  fashion: {
    fontHeading: `'Bodoni Moda Variable', ${SERIF}`,
    fontBody: `'Jost Variable', ${SANS}`,
    headingWeight: 500,
    headingTracking: '0.04em',
    headingCase: 'uppercase',
    radius: '0px',
    radiusButton: '0px',
    radiusImage: '0px',
    imageShape: 'square',
    space: 128,
    shadow: 'none',
    surface: '#ffffff',
    surfaceAlt: '#f5f4f1',
    card: '#ffffff',
    border: 'rgba(17, 17, 17, 0.14)',
    ink: '#111111',
    inkMuted: '#4a4a4a',
    band: '#111111',
    onBand: '#f5f4f1',
    bandFooter: false,
    header: 'centered',
    productRatio: '3 / 4',
    motif: 'lines',
    loadFonts: () =>
      Promise.all([
        import('@fontsource-variable/bodoni-moda'),
        import('@fontsource-variable/jost'),
      ]),
  },
  craft: {
    fontHeading: `'Archivo Variable', ${SANS}`,
    fontBody: `'Inter Variable', ${SANS}`,
    headingWeight: 750,
    headingTracking: '-0.02em',
    headingCase: 'none',
    radius: '4px',
    radiusButton: '4px',
    radiusImage: '4px',
    imageShape: 'square',
    space: 96,
    shadow: 'none',
    surface: '#ffffff',
    surfaceAlt: '#f6f5f2',
    card: '#ffffff',
    border: 'rgba(41, 37, 36, 0.18)',
    ink: '#1c1917',
    inkMuted: '#57534e',
    band: '#1c1917',
    onBand: '#f6f5f2',
    bandFooter: false,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'blocks',
    loadFonts: () =>
      Promise.all([import('@fontsource-variable/archivo'), import('@fontsource-variable/inter')]),
  },
  beauty: {
    fontHeading: `'DM Serif Display', ${SERIF}`,
    fontBody: `'DM Sans Variable', ${SANS}`,
    headingWeight: 400,
    headingTracking: '-0.01em',
    headingCase: 'none',
    radius: '24px',
    radiusButton: '999px',
    radiusImage: '28px',
    imageShape: 'arch',
    space: 112,
    shadow: '0 12px 32px -16px rgba(120, 60, 70, 0.2)',
    surface: '#fefaf8',
    surfaceAlt: '#fbf1ee',
    card: '#ffffff',
    border: 'rgba(95, 60, 70, 0.14)',
    ink: '#2d2226',
    inkMuted: '#5f4f55',
    band: '#2d2226',
    onBand: '#fbf1ee',
    bandFooter: false,
    header: 'centered',
    productRatio: '4 / 5',
    motif: 'arches',
    loadFonts: () =>
      Promise.all([import('@fontsource/dm-serif-display'), import('@fontsource-variable/dm-sans')]),
  },
  advisory: {
    fontHeading: `'Manrope Variable', ${SANS}`,
    fontBody: `'Inter Variable', ${SANS}`,
    headingWeight: 700,
    headingTracking: '-0.025em',
    headingCase: 'none',
    radius: '8px',
    radiusButton: '8px',
    radiusImage: '8px',
    imageShape: 'rounded',
    space: 96,
    shadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
    surface: '#ffffff',
    surfaceAlt: '#f5f7fa',
    card: '#ffffff',
    border: 'rgba(15, 23, 42, 0.12)',
    ink: '#0f172a',
    inkMuted: '#475569',
    band: '#0f172a',
    onBand: '#f1f5f9',
    bandFooter: false,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'grid',
    loadFonts: () =>
      Promise.all([import('@fontsource-variable/manrope'), import('@fontsource-variable/inter')]),
  },
  health: {
    fontHeading: `'Lexend Variable', ${SANS}`,
    fontBody: `'Atkinson Hyperlegible', ${SANS}`,
    headingWeight: 600,
    headingTracking: '-0.02em',
    headingCase: 'none',
    radius: '16px',
    radiusButton: '12px',
    radiusImage: '16px',
    imageShape: 'rounded',
    space: 104,
    shadow: '0 8px 24px -14px rgba(15, 60, 70, 0.2)',
    surface: '#ffffff',
    surfaceAlt: '#f2f8f7',
    card: '#ffffff',
    border: 'rgba(18, 49, 47, 0.12)',
    ink: '#12312f',
    inkMuted: '#46605d',
    band: '#12312f',
    onBand: '#f2f8f7',
    bandFooter: false,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'circles',
    loadFonts: () =>
      Promise.all([
        import('@fontsource-variable/lexend'),
        import('@fontsource/atkinson-hyperlegible/400.css'),
        import('@fontsource/atkinson-hyperlegible/700.css'),
      ]),
  },
  sport: {
    fontHeading: `'Oswald Variable', 'Arial Narrow', ${SANS}`,
    fontBody: `'Inter Variable', ${SANS}`,
    headingWeight: 600,
    headingTracking: '0.01em',
    headingCase: 'uppercase',
    radius: '6px',
    radiusButton: '6px',
    radiusImage: '6px',
    imageShape: 'cut',
    space: 96,
    shadow: '0 10px 24px -12px rgba(17, 24, 39, 0.3)',
    surface: '#ffffff',
    surfaceAlt: '#f3f4f6',
    card: '#ffffff',
    border: 'rgba(17, 24, 39, 0.12)',
    ink: '#111827',
    inkMuted: '#4b5563',
    band: '#111827',
    onBand: '#f9fafb',
    bandFooter: true,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'stripes',
    loadFonts: () =>
      Promise.all([import('@fontsource-variable/oswald'), import('@fontsource-variable/inter')]),
  },
  tourism: {
    fontHeading: `'Playfair Display Variable', ${SERIF}`,
    fontBody: `'Mulish Variable', ${SANS}`,
    headingWeight: 600,
    headingTracking: '-0.01em',
    headingCase: 'none',
    radius: '20px',
    radiusButton: '999px',
    radiusImage: '24px',
    imageShape: 'rounded',
    space: 120,
    shadow: '0 18px 40px -20px rgba(31, 42, 44, 0.3)',
    surface: '#ffffff',
    surfaceAlt: '#f8f5ef',
    card: '#ffffff',
    border: 'rgba(31, 42, 44, 0.12)',
    ink: '#1f2a2c',
    inkMuted: '#4f5d60',
    band: '#1f2a2c',
    onBand: '#f8f5ef',
    bandFooter: false,
    header: 'centered',
    productRatio: '16 / 10',
    motif: 'horizon',
    loadFonts: () =>
      Promise.all([
        import('@fontsource-variable/playfair-display'),
        import('@fontsource-variable/mulish'),
      ]),
  },
  auto: {
    fontHeading: `'Barlow Condensed', 'Arial Narrow', ${SANS}`,
    fontBody: `'Barlow', ${SANS}`,
    headingWeight: 700,
    headingTracking: '0.01em',
    headingCase: 'uppercase',
    radius: '4px',
    radiusButton: '4px',
    radiusImage: '4px',
    imageShape: 'cut',
    space: 96,
    shadow: '0 10px 24px -12px rgba(15, 23, 42, 0.3)',
    surface: '#ffffff',
    surfaceAlt: '#f3f5f7',
    card: '#ffffff',
    border: 'rgba(15, 23, 42, 0.14)',
    ink: '#0f172a',
    inkMuted: '#475569',
    band: '#0f172a',
    onBand: '#f1f5f9',
    bandFooter: true,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'angles',
    loadFonts: () =>
      Promise.all([
        import('@fontsource/barlow-condensed/700.css'),
        import('@fontsource/barlow/400.css'),
        import('@fontsource/barlow/600.css'),
      ]),
  },
  general: {
    fontHeading: `'Plus Jakarta Sans Variable', ${SANS}`,
    fontBody: `'Inter Variable', ${SANS}`,
    headingWeight: 700,
    headingTracking: '-0.025em',
    headingCase: 'none',
    radius: '12px',
    radiusButton: '10px',
    radiusImage: '16px',
    imageShape: 'rounded',
    space: 104,
    shadow: '0 6px 20px -12px rgba(15, 23, 42, 0.2)',
    surface: '#ffffff',
    surfaceAlt: '#f4f6f9',
    card: '#ffffff',
    border: 'rgba(15, 23, 42, 0.1)',
    ink: '#0f172a',
    inkMuted: '#475569',
    band: '#0f172a',
    onBand: '#f1f5f9',
    bandFooter: false,
    header: 'bar',
    productRatio: '4 / 3',
    motif: 'shapes',
    loadFonts: () =>
      Promise.all([
        import('@fontsource-variable/plus-jakarta-sans'),
        import('@fontsource-variable/inter'),
      ]),
  },
};

export function themeTokens(theme: SiteTheme | undefined): SiteThemeTokens {
  return SITE_THEME_TOKENS[theme ?? 'general'] ?? SITE_THEME_TOKENS.general;
}

/**
 * The darker of the theme's two light surfaces: palette text colors are darkened against it
 * (`renderablePalette(…, background)`), so they also read on the lighter one and on white.
 */
export function darkerSurface(tokens: SiteThemeTokens): string {
  return luminanceOf(tokens.surface) <= luminanceOf(tokens.surfaceAlt)
    ? tokens.surface
    : tokens.surfaceAlt;
}

function luminanceOf(hex: string): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const fontLoads = new Map<SiteTheme, Promise<unknown>>();

/** Loads a theme's fonts once (failures are ignored: the system fallback stays). */
export function loadThemeFonts(theme: SiteTheme): Promise<unknown> {
  let load = fontLoads.get(theme);
  if (!load) {
    load = themeTokens(theme)
      .loadFonts()
      .catch(() => undefined);
    fontLoads.set(theme, load);
  }
  return load;
}

/** Inline style of the site root: the theme tokens and the palette as CSS variables. */
export function siteThemeStyle(tokens: SiteThemeTokens, palette: SitePalette): CSSProperties {
  return {
    '--site-font-heading': tokens.fontHeading,
    '--site-font-body': tokens.fontBody,
    '--site-heading-weight': String(tokens.headingWeight),
    '--site-heading-tracking': tokens.headingTracking,
    '--site-heading-case': tokens.headingCase,
    '--site-radius': tokens.radius,
    '--site-radius-button': tokens.radiusButton,
    '--site-radius-image': tokens.radiusImage,
    '--site-space': `${tokens.space}px`,
    '--site-shadow': tokens.shadow,
    '--site-surface': tokens.surface,
    '--site-surface-alt': tokens.surfaceAlt,
    '--site-card': tokens.card,
    '--site-border': tokens.border,
    '--site-ink': tokens.ink,
    '--site-ink-muted': tokens.inkMuted,
    '--site-band': tokens.band,
    '--site-on-band': tokens.onBand,
    '--site-product-ratio': tokens.productRatio,
    '--site-primary': palette.primary,
    '--site-secondary': palette.secondary,
    '--site-accent': palette.accent,
  } as CSSProperties;
}

// The picture drawn where a section has none (step 35's motifs, decision `site-placeholder`, moved
// to a string function in step 38 so the server and the Step 6 preview draw the same): the theme's
// motif, in the palette through CSS classes (`sf-ph__bg`, `sf-ph__p`, `sf-ph__a`, set by the
// template's CSS from `--sf-surface-alt`, `--sf-primary`, `--sf-accent`), so no inline style.
// Decorative only (`aria-hidden`); it fills its box (`slice`), whatever the ratio.
import type { SiteTheme } from './sector.js';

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

/** Each theme's motif (as in step 35). */
export const THEME_MOTIFS: Record<SiteTheme, IllustrationMotif> = {
  food: 'blobs',
  fashion: 'lines',
  craft: 'blocks',
  beauty: 'arches',
  advisory: 'grid',
  health: 'circles',
  sport: 'stripes',
  tourism: 'horizon',
  auto: 'angles',
  general: 'shapes',
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const P = 'class="sf-ph__p"';
const A = 'class="sf-ph__a"';
const PS = 'class="sf-ph__ps"';
const AS = 'class="sf-ph__as"';

const SHAPES: Record<IllustrationMotif, string> = {
  blobs:
    `<path ${P} opacity="0.16" d="M120 300 C 40 220 90 90 220 80 C 350 70 380 170 330 250 C 280 330 200 380 120 300 Z"/>` +
    `<path ${A} opacity="0.3" d="M360 120 C 430 40 560 60 580 160 C 600 260 520 330 430 310 C 340 290 300 190 360 120 Z"/>` +
    `<circle ${A} opacity="0.85" cx="250" cy="200" r="54"/><circle ${P} opacity="0.55" cx="470" cy="210" r="26"/>`,
  lines:
    `<g fill="none" stroke-width="1.5"><circle ${PS} opacity="0.35" cx="320" cy="420" r="300"/>` +
    `<circle ${PS} opacity="0.3" cx="320" cy="420" r="240"/>` +
    `<circle ${AS} stroke-width="2.5" opacity="0.8" cx="320" cy="420" r="180"/>` +
    `<line ${PS} opacity="0.3" x1="120" y1="40" x2="120" y2="360"/><line ${PS} opacity="0.3" x1="520" y1="40" x2="520" y2="360"/></g>`,
  blocks:
    `<rect ${P} opacity="0.2" x="120" y="230" width="180" height="110"/><rect ${P} opacity="0.12" x="300" y="230" width="220" height="110"/>` +
    `<rect ${A} opacity="0.8" x="190" y="120" width="200" height="110"/><rect ${P} opacity="0.35" x="390" y="150" width="90" height="80"/>` +
    `<rect ${P} opacity="0.5" x="100" y="340" width="440" height="6"/>`,
  arches:
    `<path ${P} opacity="0.16" d="M150 360 V 200 A 90 90 0 0 1 330 200 V 360 Z"/>` +
    `<path ${A} opacity="0.32" d="M300 360 V 170 A 110 110 0 0 1 520 170 V 360 Z"/>` +
    `<circle ${A} opacity="0.85" cx="240" cy="120" r="34"/><path ${P} opacity="0.45" d="M360 360 V 230 A 50 50 0 0 1 460 230 V 360 Z"/>`,
  grid:
    `<g stroke-width="1" opacity="0.18">${[80, 140, 200, 260, 320].map((y) => `<line ${PS} x1="80" y1="${y}" x2="560" y2="${y}"/>`).join('')}</g>` +
    [
      [130, 180],
      [210, 120],
      [290, 200],
      [370, 90],
      [450, 150],
    ]
      .map(
        ([x, top], i) =>
          `<rect ${i === 3 ? A : P} opacity="${i === 3 ? 0.9 : 0.22}" x="${x}" y="${top}" width="44" height="${320 - top}" rx="4"/>`,
      )
      .join(''),
  circles:
    `<circle ${P} opacity="0.14" cx="250" cy="200" r="120"/><circle ${A} opacity="0.22" cx="390" cy="200" r="120"/>` +
    `<circle ${A} opacity="0.75" cx="320" cy="200" r="52"/>`,
  stripes:
    `<g transform="skewX(-20)"><rect ${P} opacity="0.16" x="200" y="0" width="60" height="400"/>` +
    `<rect ${A} opacity="0.8" x="300" y="0" width="110" height="400"/><rect ${P} opacity="0.4" x="450" y="0" width="34" height="400"/></g>`,
  horizon:
    `<circle ${A} opacity="0.75" cx="400" cy="190" r="70"/>` +
    `<path ${P} opacity="0.22" d="M0 250 Q 160 200 320 250 T 640 250 V 400 H 0 Z"/>` +
    `<path ${P} opacity="0.32" d="M0 300 Q 160 260 320 300 T 640 300 V 400 H 0 Z"/>` +
    `<path ${AS} fill="none" stroke-width="3" opacity="0.7" d="M0 340 Q 160 310 320 340 T 640 340"/>`,
  angles:
    `<polygon ${P} opacity="0.18" points="80,360 300,80 380,80 160,360"/><polygon ${A} opacity="0.8" points="240,360 460,80 560,80 340,360"/>` +
    `<polygon ${P} opacity="0.4" points="420,360 520,232 560,232 460,360"/>`,
  shapes:
    `<circle ${P} opacity="0.16" cx="220" cy="190" r="80"/><rect ${A} opacity="0.75" x="300" y="130" width="140" height="140" rx="28"/>` +
    `<polygon ${P} opacity="0.3" points="440,310 520,170 600,310"/>`,
};

/**
 * The placeholder picture of a theme, as SVG markup (platform code: only numbers and fixed class
 * names, nothing from the plan). `seed` (a section or product id) moves the shapes a little, the
 * same on every render.
 */
export function siteIllustrationSvg(theme: SiteTheme, seed = ''): string {
  const motif = THEME_MOTIFS[theme] ?? 'shapes';
  const h = hash(seed + motif);
  const dx = (h % 81) - 40;
  const dy = ((h >> 8) % 41) - 20;
  const flip = (h >> 16) % 2 === 1 ? ' translate(640 0) scale(-1 1)' : '';
  return (
    '<svg class="sf-ph" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' +
    '<rect class="sf-ph__bg" width="640" height="400"/>' +
    `<g transform="translate(${dx} ${dy})${flip}">${SHAPES[motif]}</g></svg>`
  );
}

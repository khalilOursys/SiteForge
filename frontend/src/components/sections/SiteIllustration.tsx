import type { ReactNode } from 'react';
import type { IllustrationMotif } from './themes';

interface SiteIllustrationProps {
  motif: IllustrationMotif;
  primary: string;
  accent: string;
  /** Varies the drawing a little per section or product, the same on every render. */
  seed?: string;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Abstract illustration in the palette (step 35, decision `site-placeholder`), shown where a
 * section or product has no picture: the theme's motif on its alternate surface. Decorative only
 * (`aria-hidden`); it fills its box (`slice`), whatever the ratio.
 */
export function SiteIllustration({ motif, primary, accent, seed = '' }: SiteIllustrationProps) {
  const h = hash(seed + motif);
  /** Shift in [-40, 40] that moves the shapes a little per seed. */
  const dx = (h % 81) - 40;
  const dy = ((h >> 8) % 41) - 20;
  const flip = (h >> 16) % 2 === 1;

  const shapes: Record<IllustrationMotif, ReactNode> = {
    blobs: (
      <>
        <path
          d="M120 300 C 40 220 90 90 220 80 C 350 70 380 170 330 250 C 280 330 200 380 120 300 Z"
          fill={primary}
          opacity="0.16"
        />
        <path
          d="M360 120 C 430 40 560 60 580 160 C 600 260 520 330 430 310 C 340 290 300 190 360 120 Z"
          fill={accent}
          opacity="0.3"
        />
        <circle cx="250" cy="200" r="54" fill={accent} opacity="0.85" />
        <circle cx="470" cy="210" r="26" fill={primary} opacity="0.55" />
      </>
    ),
    lines: (
      <g fill="none" stroke={primary} strokeWidth="1.5">
        <circle cx="320" cy="420" r="300" opacity="0.35" />
        <circle cx="320" cy="420" r="240" opacity="0.3" />
        <circle cx="320" cy="420" r="180" stroke={accent} strokeWidth="2.5" opacity="0.8" />
        <line x1="120" y1="40" x2="120" y2="360" opacity="0.3" />
        <line x1="520" y1="40" x2="520" y2="360" opacity="0.3" />
      </g>
    ),
    blocks: (
      <>
        <rect x="120" y="230" width="180" height="110" fill={primary} opacity="0.2" />
        <rect x="300" y="230" width="220" height="110" fill={primary} opacity="0.12" />
        <rect x="190" y="120" width="200" height="110" fill={accent} opacity="0.8" />
        <rect x="390" y="150" width="90" height="80" fill={primary} opacity="0.35" />
        <rect x="100" y="340" width="440" height="6" fill={primary} opacity="0.5" />
      </>
    ),
    arches: (
      <>
        <path d="M150 360 V 200 A 90 90 0 0 1 330 200 V 360 Z" fill={primary} opacity="0.16" />
        <path d="M300 360 V 170 A 110 110 0 0 1 520 170 V 360 Z" fill={accent} opacity="0.32" />
        <circle cx="240" cy="120" r="34" fill={accent} opacity="0.85" />
        <path d="M360 360 V 230 A 50 50 0 0 1 460 230 V 360 Z" fill={primary} opacity="0.45" />
      </>
    ),
    grid: (
      <>
        <g stroke={primary} strokeWidth="1" opacity="0.18">
          {[80, 140, 200, 260, 320].map((y) => (
            <line key={y} x1="80" y1={y} x2="560" y2={y} />
          ))}
        </g>
        {[
          [130, 180],
          [210, 120],
          [290, 200],
          [370, 90],
          [450, 150],
        ].map(([x, top], i) => (
          <rect
            key={x}
            x={x}
            y={top}
            width="44"
            height={320 - top}
            rx="4"
            fill={i === 3 ? accent : primary}
            opacity={i === 3 ? 0.9 : 0.22}
          />
        ))}
      </>
    ),
    circles: (
      <>
        <circle cx="250" cy="200" r="120" fill={primary} opacity="0.14" />
        <circle cx="390" cy="200" r="120" fill={accent} opacity="0.22" />
        <circle cx="320" cy="200" r="52" fill={accent} opacity="0.75" />
      </>
    ),
    stripes: (
      <>
        <g transform="skewX(-20)">
          <rect x="200" y="0" width="60" height="400" fill={primary} opacity="0.16" />
          <rect x="300" y="0" width="110" height="400" fill={accent} opacity="0.8" />
          <rect x="450" y="0" width="34" height="400" fill={primary} opacity="0.4" />
        </g>
      </>
    ),
    horizon: (
      <>
        <circle cx="400" cy="190" r="70" fill={accent} opacity="0.75" />
        <path d="M0 250 Q 160 200 320 250 T 640 250 V 400 H 0 Z" fill={primary} opacity="0.22" />
        <path d="M0 300 Q 160 260 320 300 T 640 300 V 400 H 0 Z" fill={primary} opacity="0.32" />
        <path
          d="M0 340 Q 160 310 320 340 T 640 340"
          fill="none"
          stroke={accent}
          strokeWidth="3"
          opacity="0.7"
        />
      </>
    ),
    angles: (
      <>
        <polygon points="80,360 300,80 380,80 160,360" fill={primary} opacity="0.18" />
        <polygon points="240,360 460,80 560,80 340,360" fill={accent} opacity="0.8" />
        <polygon points="420,360 520,232 560,232 460,360" fill={primary} opacity="0.4" />
      </>
    ),
    shapes: (
      <>
        <circle cx="220" cy="190" r="80" fill={primary} opacity="0.16" />
        <rect x="300" y="130" width="140" height="140" rx="28" fill={accent} opacity="0.75" />
        <polygon points="440,310 520,170 600,310" fill={primary} opacity="0.3" />
      </>
    ),
  };

  return (
    <svg
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className="block h-full w-full"
    >
      <rect width="640" height="400" style={{ fill: 'var(--site-surface-alt, #f4f6f9)' }} />
      <g transform={`translate(${dx} ${dy})${flip ? ' translate(640 0) scale(-1 1)' : ''}`}>
        {shapes[motif]}
      </g>
    </svg>
  );
}

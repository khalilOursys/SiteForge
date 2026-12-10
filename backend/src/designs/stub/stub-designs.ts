import { cleanDesignCss, type SiteDesignFiles } from '@siteforge/shared';
import { BLOC } from './design-bloc';
import { KIOSQUE } from './design-kiosque';
import { NUIT } from './design-nuit';
import { STUB_PARTS_CSS } from './stub-parts';

// The stub's custom designs (step 37, T071, part H, decisions `design-model`, `design-full`):
// used when `GEMINI_API_KEY` is unset or `SITE_GENERATOR=stub` (dev, the e2e tests). Three
// hand-made complete designs, every block of both packs in their own markup and classes, unlike
// the standard template (Lina) and unlike each other:
// - « kiosque » (`design-kiosque.ts`): editorial, warm paper, serif, two-row header, price list;
// - « nuit » (`design-nuit.ts`): dark, rounded, a floating header bar, a full-bleed hero card;
// - « bloc » (`design-bloc.ts`): poster, thick borders and hard shadows, uppercase, black footer.
// Each design's style.css is its `:root` variables, then the platform parts' sheet they share
// (`stub-parts.ts`), then its own rules. Nothing of the standard template is under them: only the
// platform's behaviour CSS (`platform.css`).

/** One hand-made design: its page, its `:root` variables and its own CSS rules. */
export interface StubDesignSource {
  id: string;
  html: string;
  /** The declarations of its `:root` (colours, fonts, shapes; never the palette's). */
  root: string;
  css: string;
}

export const STUB_DESIGNS: readonly StubDesignSource[] = [KIOSQUE, NUIT, BLOC];

/** FNV-1a, enough to spread names over the designs. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text.trim().toLowerCase()) {
    value ^= char.codePointAt(0) ?? 0;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/** A design's two files: `style.css` is its `:root`, the parts' sheet, then its own rules. */
export function stubDesignFiles(design: StubDesignSource): SiteDesignFiles {
  return {
    html: design.html,
    // The cleaner's own layout (one rule per line), so cleaning the files again changes nothing;
    // the stub's tests check it removes nothing.
    css: cleanDesignCss(`:root{${design.root}}\n${STUB_PARTS_CSS}\n${design.css}`).text,
  };
}

/**
 * The stub's design number `index` (0 for the site's first) for a business: the designs in turn,
 * from a start set by the name, so each new request gives another one until they all came.
 */
export function stubDesign(businessName: string, index: number): SiteDesignFiles & { id: string } {
  const design = STUB_DESIGNS[(hash(businessName) + index) % STUB_DESIGNS.length];
  return { id: design.id, ...stubDesignFiles(design) };
}

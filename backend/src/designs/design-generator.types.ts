import type { PackType, Sector, SiteDesignFiles, SitePalette, SiteTheme } from '@siteforge/shared';

/** What a design generator gets (step 37, T071), built by `DesignsService` from the site row. */
export interface DesignInput {
  siteId: string;
  businessName: string;
  activity: string;
  description: string;
  pack: PackType;
  sector: Sector;
  /** The theme in effect (the client's choice, else the sector's): its fonts come first in the prompt. */
  theme: SiteTheme;
  palette: SitePalette;
  /** The client's optional wish (« Votre souhait »), already trimmed; null when none. */
  brief: string | null;
  /** The site's successful designs so far: the stub moves on to another design with it. */
  previousDesigns: number;
  /**
   * The design requests already made on the platform for sites of the same sector: it picks the
   * layout direction (`designDirection()`), so consecutive requests in a sector rotate through them
   * (step 43: a hash of the site id gave 3 of 4 test sites the same one).
   */
  directionIndex: number;
}

/**
 * The previous attempt's problems, for the retry (English: the cleaning's removals and
 * `checkDesignTemplate()`'s messages, later the browser checks of part D).
 */
export interface DesignRetry {
  problems: string[];
  /**
   * The previous attempt's cleaned files when they passed `checkDesignTemplate()` and failed only
   * in the browser: Gemini then repairs them in one call instead of writing a new design.
   */
  files?: SiteDesignFiles;
  /**
   * The calls the previous attempt finished before one failed (`DesignCallError`, step 37 part J:
   * Gemini overloaded midway): the retry goes on from there instead of writing them again.
   */
  partial?: DesignPartial;
}

/** A design written in several calls, stopped midway: what is merged so far. */
export interface DesignPartial {
  files: SiteDesignFiles;
  /** How many of `designCalls(pack)` are in `files`, in order. */
  callsDone: number;
}

/**
 * A custom design generator. `generate()` returns the raw output (expected `{ html, css }`, but an
 * AI can answer anything); `DesignsService` cleans and checks it and never trusts it before that.
 * Errors thrown must not carry secrets (`GeneratorError`).
 */
export interface DesignGenerator {
  /** `gemini` or `stub`, saved as the design's `source`. */
  readonly name: 'gemini' | 'stub';
  /** The model saved on the design (`gemini-4-hydrogen`, `stub`). */
  readonly model: string;
  generate(input: DesignInput, retry?: DesignRetry): Promise<unknown>;
}

/** Nest injection token of the active `DesignGenerator` (`design-generator.provider.ts`). */
export const DESIGN_GENERATOR = Symbol('DESIGN_GENERATOR');

/** Attempts per request: the first one and a single retry with the problems (`site-design-files`). */
export const MAX_DESIGN_ATTEMPTS = 2;

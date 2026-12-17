import type {
  DesignRecipe,
  PackType,
  Sector,
  SiteDesignFiles,
  SitePalette,
  SiteTheme,
  StylePreset,
} from '@siteforge/shared';

/** What a design generator gets (step 37, T071), built by `DesignsService` from the site row. */
export interface DesignInput {
  siteId: string;
  businessName: string;
  activity: string;
  description: string;
  pack: PackType;
  sector: Sector;
  /** The step 4 style: with the sector and pack, which section models suit the site (step 51). */
  style: StylePreset;
  /** The theme in effect (the client's choice, else the sector's): its fonts come first in the prompt. */
  theme: SiteTheme;
  palette: SitePalette;
  /** The client's optional wish (« Votre souhait »), already trimmed; null when none. */
  brief: string | null;
  /** The site's successful designs so far: the stub moves on to another design with it. */
  previousDesigns: number;
  /**
   * The layout recipe (step 44, T088: header, hero, cards, rhythm, shapes, mood), picked by
   * `pickDesignRecipe()` as far as possible from the ready designs of the same sector and pack and
   * saved on the design's row. The Gemini prompt gives it as lines; the stub ignores it.
   */
  recipe: DesignRecipe;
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
  /**
   * The section models of the hero and services (step 51, decision `section-models-design`):
   * the raw answer (expected `{ hero, services }`, each one of `models`), checked by
   * `DesignsService`, which picks by style, sector and site id for any part missing or unknown.
   * Absent (the stub), or throwing: the server's pick only. Never blocks a design.
   */
  pickModels?(
    input: DesignInput,
    models: { hero: readonly string[]; services: readonly string[] },
  ): Promise<unknown>;
}

/** Nest injection token of the active `DesignGenerator` (`design-generator.provider.ts`). */
export const DESIGN_GENERATOR = Symbol('DESIGN_GENERATOR');

/** Attempts per request: the first one and a single retry with the problems (`site-design-files`). */
export const MAX_DESIGN_ATTEMPTS = 2;

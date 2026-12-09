import type { PackType, SitePalette, StylePreset } from '@siteforge/shared';

/**
 * What a generator gets to write a site plan (T008), built from the site record by
 * `GenerationService` (`toGenerationInput()`). Business info is complete by then (decision
 * `business-required-fields`): name, activity, description, and an email or a phone.
 */
export interface GenerationInput {
  businessName: string;
  activity: string;
  description: string;
  pack: PackType;
  style: StylePreset;
  /** The site's current palette (style preset, or the logo palette from step 08). */
  palette: SitePalette;
  hasLogo: boolean;
  contact: {
    email: string;
    phone: string;
    address: string;
    city: string;
    postalCode: string;
  };
}

/**
 * A site plan generator. `generate()` returns the raw output: anything at all, since an AI can
 * answer with broken JSON or a wrong shape. `GenerationService` validates it with the shared
 * `sitePlanSchema` and never trusts it before that. Errors thrown must not carry secrets.
 */
export interface SiteGenerator {
  /** Short name for logs and `meta.source` (`stub`, `gemini`). */
  readonly name: string;
  generate(input: GenerationInput): Promise<unknown>;
  /**
   * A FAQ draft alone (step 38, T081), for a site generated without one: raw output too, expected
   * `{ faq: [...] }`, cleaned and checked by `GenerationService.draftFaq()`.
   */
  generateFaq(input: GenerationInput): Promise<unknown>;
}

/** Nest injection token of the active `SiteGenerator` (picked in `generation.provider.ts`). */
export const SITE_GENERATOR = Symbol('SITE_GENERATOR');

/**
 * Dev-only simulation of invalid AI output (decision `generation-sim`), ignored in production:
 * `invalid-once` breaks the first attempt only (the retry succeeds), `invalid-always` breaks both.
 */
export const GENERATION_SIMULATIONS = ['invalid-once', 'invalid-always'] as const;
export type GenerationSimulation = (typeof GENERATION_SIMULATIONS)[number];

/** The message of the 502 after the retry also failed (T010). */
export const GENERATION_FAILED_MESSAGE =
  'La génération n’a pas abouti. Veuillez réessayer dans quelques instants.';

/** Attempts per request: the first one and a single retry (T010). */
export const MAX_GENERATION_ATTEMPTS = 2;

// The custom designs written by the AI for one site (step 37, T071, decisions `site-design-files`,
// `custom-design-access`, `design-storage`, `design-full`, `design-tab`). A design is a whole
// independent design: one `index.html` with markers (the page skeleton and every block of both
// packs) and one `style.css`, loaded over the platform's behaviour-only CSS alone (no standard
// template under it). The files live under `DATA_DIR/designs/<siteId>/<designId>/`, the rows in
// `site_design`. This file holds the limits, the request schemas, the response types and the
// French messages, for both sides.
import { z } from 'zod';
import { TEMPLATE_DEFINES, TEMPLATE_FRAGMENTS } from './site-template.js';

/** Size limits of a design's files, in UTF-8 bytes (decision `design-storage`). */
export const DESIGN_HTML_MAX_BYTES = 200 * 1024;
export const DESIGN_CSS_MAX_BYTES = 100 * 1024;

/**
 * The client's optional description of the design they want, sent to the AI as quoted data
 * (decision `design-tab`; 300 characters until step 44, then a real prompt, decision
 * `design-long-brief`). It changes the look, never the rules: the prompt quotes it, the cleaning
 * and the browser checks still apply.
 */
export const DESIGN_BRIEF_MAX_LENGTH = 2000;

/**
 * Example descriptions to start from (decision `design-at-creation-mockup`), shown as buttons
 * under the field in the wizard's « Design sur mesure » choice and in the Design tab.
 */
export const DESIGN_BRIEF_EXAMPLES: readonly string[] = [
  'Un site sombre et élégant : fond presque noir, titres fins en majuscules, beaucoup d’espace et de grandes photos.',
  'Chaleureux et artisanal : tons crème et terre cuite, coins arrondis, l’ambiance d’une boutique de village.',
  'Moderne et coloré : grands aplats de couleur vive, très gros titres, des prix bien visibles sur les produits.',
  'Minimaliste et lumineux : beaucoup de blanc, une seule couleur d’accent, une mise en page en colonnes comme un magazine.',
];

/** Successful designs per site before each new one needs a confirmation (`custom-design-access`). */
export const FREE_CUSTOM_DESIGNS = 3;

/** Design generations per site per day, whatever their outcome (`custom-design-access`). */
export const DESIGNS_PER_DAY = 10;

/**
 * The blocks (`{{#define …}}`) a custom design writes (decision `design-full`): every block of a
 * standard template (`TEMPLATE_DEFINES`: both packs' sections, shop, account, legal, FAQ and
 * not-found pages, all required) and its fragments (`TEMPLATE_FRAGMENTS`: product card, social
 * links, legal text, hero slide, each required once the design calls it).
 */
export const DESIGN_DEFINES: readonly string[] = [...TEMPLATE_DEFINES, ...TEMPLATE_FRAGMENTS];

export const DESIGN_STATUSES = ['generating', 'ready', 'failed'] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

/** Who wrote the design: Gemini, or the stub (no API key, or `SITE_GENERATOR=stub`). */
export const DESIGN_SOURCES = ['gemini', 'stub'] as const;
export type DesignSource = (typeof DESIGN_SOURCES)[number];

/** `free` (one of the first 3), `confirmed` (from the 4th, after the modal), `paid` (step 27). */
export const DESIGN_BILLING = ['free', 'confirmed', 'paid'] as const;
export type DesignBilling = (typeof DESIGN_BILLING)[number];

/** `POST /api/sites/:id/designs`: generate a new design. */
export const designRequestSchema = z.object({
  brief: z
    .string()
    .trim()
    .max(DESIGN_BRIEF_MAX_LENGTH, {
      error: `Votre description fait ${DESIGN_BRIEF_MAX_LENGTH.toLocaleString('fr-FR')} caractères au plus.`,
    })
    .nullish()
    .transform((brief) => brief || null),
  /** Required from the 4th successful design (the confirmation modal's « Confirmer »). */
  confirm: z.boolean().optional().default(false),
});
export type DesignRequest = z.input<typeof designRequestSchema>;

/** `POST /api/sites/:id/designs/active`: the design to use, or null for the standard template. */
export const designActivateSchema = z.object({
  designId: z.uuid({ error: 'Design introuvable.' }).nullable(),
});
export type DesignActivateRequest = z.infer<typeof designActivateSchema>;

/** One successful design of a site, as the Step 6 « Design » tab lists it. */
export interface SiteDesignSummary {
  id: string;
  /** 1, 2, 3… among the site's successful designs (« Design IA n° 1 »). */
  number: number;
  source: DesignSource;
  brief: string | null;
  billing: DesignBilling;
  /** ISO date the design became ready. */
  readyAt: string;
}

/** One generation request of a site, as `SiteDesignsResponse.lastAttempt` gives it. */
export interface SiteDesignAttempt {
  id: string;
  status: DesignStatus;
  /** ISO date the request was made. */
  createdAt: string;
  /**
   * Set on a `failed` attempt when only the AI service's overload stopped it (Gemini 5xx): the
   * Design tab shows `DESIGN_MESSAGES.busy` instead of `failed`.
   */
  busy?: true;
}

/** `GET /api/sites/:id/designs`. */
export interface SiteDesignsResponse {
  /** The design in use in the draft; null: the sector's standard template. */
  activeDesignId: string | null;
  /** The design the published snapshot uses; null: the standard template, or not published. */
  publishedDesignId: string | null;
  /** Every successful design, in order of `number`. */
  designs: SiteDesignSummary[];
  /** True while a generation runs for the site (one at a time). */
  generating: boolean;
  /**
   * The site's newest generation, whatever its outcome (null: never asked): the Design tab polls
   * `GET` after `POST` (which answers 202 at once) and shows `DESIGN_MESSAGES.failed` when it is
   * `failed`.
   */
  lastAttempt: SiteDesignAttempt | null;
  /** Successful designs ever made for the site (never decremented). */
  usedCount: number;
  freeCount: typeof FREE_CUSTOM_DESIGNS;
  /** Generations started today (every outcome), against `DESIGNS_PER_DAY`. */
  todayCount: number;
  dailyLimit: typeof DESIGNS_PER_DAY;
  /** True when the next generation needs `confirm: true` (the free ones are used). */
  needsConfirmation: boolean;
}

/** `GET /api/sites/:id/designs/:designId/source` (owner only): the files, for the Step 6 frame. */
export interface SiteDesignSource {
  id: string;
  html: string;
  css: string;
}

/**
 * The UTF-8 size of a text, in bytes (by hand: `shared` has neither the DOM's nor Node's types).
 * A lone surrogate counts 3 bytes, as the replacement character it is encoded as.
 */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** What is wrong with a design's sizes, in English (server checks and tests; never shown to clients). */
export function designSizeProblems(html: string, css: string): string[] {
  const problems: string[] = [];
  if (!html.trim()) problems.push('Empty index.html');
  if (utf8Bytes(html) > DESIGN_HTML_MAX_BYTES) {
    problems.push(`index.html is over ${DESIGN_HTML_MAX_BYTES} bytes`);
  }
  if (utf8Bytes(css) > DESIGN_CSS_MAX_BYTES) {
    problems.push(`style.css is over ${DESIGN_CSS_MAX_BYTES} bytes`);
  }
  return problems;
}

/** Whether the next generation needs the confirmation modal, from the site's successful count. */
export function designNeedsConfirmation(usedCount: number): boolean {
  return usedCount >= FREE_CUSTOM_DESIGNS;
}

/** « Design IA n° 2 » (a no-break space after « n° », French typography). */
export function designLabel(number: number): string {
  return `Design IA n°\u00a0${number}`;
}

/** The first entry of the Design tab's list: the sector's standard template. */
export const STANDARD_DESIGN_LABEL = 'Design standard du secteur';

/** « 2 designs gratuits utilisés sur 3 » (French: 0 and 1 take the singular). */
export function freeDesignsUsedLabel(usedCount: number): string {
  const used = Math.min(Math.max(usedCount, 0), FREE_CUSTOM_DESIGNS);
  const plural = used > 1;
  return `${used} design${plural ? 's' : ''} gratuit${plural ? 's' : ''} utilisé${plural ? 's' : ''} sur ${FREE_CUSTOM_DESIGNS}`;
}

export const DESIGN_MESSAGES = {
  notFound: 'Design introuvable.',
  confirmRequired: `Vos ${FREE_CUSTOM_DESIGNS} designs gratuits sont utilisés. Confirmez pour générer un nouveau design.`,
  dailyLimit: `Vous avez atteint la limite de ${DESIGNS_PER_DAY} designs par jour pour ce site. Réessayez demain.`,
  alreadyGenerating:
    'Un design est déjà en cours de création pour ce site. Patientez quelques instants.',
  failed:
    'Le design n’a pas pu être créé. Votre site garde son design actuel, et cet essai n’est pas compté. Veuillez réessayer.',
  busy: 'Le service de création de designs est très sollicité en ce moment. Votre site garde son design actuel, et cet essai n’est pas compté. Réessayez dans quelques minutes.',
  generating:
    'Création de votre design en cours… Cela peut prendre quelques minutes. Vous pouvez continuer à modifier votre site.',
  ready: 'Votre nouveau design est prêt et appliqué à l’aperçu.',
  confirmTitle: 'Générer un design supplémentaire ?',
  confirmText: `Vous avez utilisé vos ${FREE_CUSTOM_DESIGNS} designs gratuits pour ce site. Ce nouveau design est offert pendant la bêta.`,
  inUse:
    'Ce design est utilisé par votre site ou sa version publiée : il ne peut pas être supprimé.',
  /** The wizard's waiting panel, after the plan (step 44, decision `design-at-creation`). */
  creating:
    'Création de votre design sur mesure… (quelques minutes). Vous pouvez ouvrir l’aperçu dès maintenant : votre site y garde le design standard, puis le nouveau design s’applique tout seul dès qu’il est prêt. Vous le retrouverez dans l’onglet « Design ».',
  /** The wizard's fallback title when the design at creation could not be made. */
  standardFallback: 'Votre site utilise le design standard',
  retryInDesignTab:
    'Vous pourrez demander un design sur mesure dans l’onglet « Design » de l’aperçu.',
} as const;

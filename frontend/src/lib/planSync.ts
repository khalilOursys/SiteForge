import {
  BRAND_MESSAGES,
  brandsSchema,
  FAQ_MESSAGES,
  faqSchema,
  LEGAL_FIELD_LABELS,
  LEGAL_FORMS,
  LEGAL_MESSAGES,
  LEGAL_TEXT_FIELDS,
  legalFieldError,
  paletteSchema,
  reassuranceSchema,
  sectionContentSchemas,
  type FaqItem,
  type PlanSection,
  type ReassuranceItem,
  type SiteBrand,
  type SiteLegalInfo,
  type SitePalette,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';

/**
 * What the Step 6 editor still has to send to the API (step 08, T015/T016): the differences
 * between the plan last saved on the server and the local one. Framework-free; the React side is
 * `usePlanAutosave` in `components/usePlanAutosave.ts`.
 */

/** Same bound as the API's site name (`NAME_MAX_LENGTH` in `backend/src/sites/dto.ts`). */
const NAME_MAX_LENGTH = 100;
const TAGLINE_MAX_LENGTH = 200;

export interface PlanChanges {
  palette?: SitePalette;
  /** Plan header fields, saved on the site (`businessName` is the site's `name`). */
  header?: { name?: string; tagline?: string };
  /** Site theme chosen in Step 6 (step 35). */
  theme?: SiteTheme;
  /** The reassurance strip (step 38); null goes back to the sector's set. Absent: unchanged. */
  reassurance?: ReassuranceItem[] | null;
  /** The FAQ (step 38, T081); null removes it. Absent: unchanged. */
  faq?: FaqItem[] | null;
  /** The legal page's company details (step 38, T081), as typed; null clears them. */
  legal?: SiteLegalInfo | null;
  /** The partner brands of a shop's home page (step 38); null removes them. Absent: unchanged. */
  brands?: SiteBrand[] | null;
  /** Sections whose content, layout (`variant`, step 35) or section model (`model`, step 51) changed. */
  sections: PlanSection[];
}

export function hasChanges(changes: PlanChanges): boolean {
  return Boolean(
    changes.palette ||
    changes.header ||
    changes.theme ||
    changes.reassurance !== undefined ||
    changes.faq !== undefined ||
    changes.legal !== undefined ||
    changes.brands !== undefined ||
    changes.sections.length > 0,
  );
}

const LEGAL_FORMS_SET = new Set<string>(LEGAL_FORMS);

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function allSections(plan: SitePlanV2): PlanSection[] {
  return plan.pages.flatMap((page) => page.sections);
}

/** True when both plans hold the same sections (same ids, in the same order). */
export function sameStructure(a: SitePlanV2, b: SitePlanV2): boolean {
  return sameJson(
    allSections(a).map((s) => s.id),
    allSections(b).map((s) => s.id),
  );
}

/** The changes from `saved` (the server's copy) to `local`. Both must have the same structure. */
export function diffPlans(saved: SitePlanV2, local: SitePlanV2): PlanChanges {
  const changes: PlanChanges = { sections: [] };
  if (!sameJson(saved.palette, local.palette)) changes.palette = { ...local.palette };

  const header: NonNullable<PlanChanges['header']> = {};
  if (saved.businessName !== local.businessName) header.name = local.businessName;
  if (saved.tagline !== local.tagline) header.tagline = local.tagline;
  if (Object.keys(header).length > 0) changes.header = header;
  if (local.theme && saved.theme !== local.theme) changes.theme = local.theme;
  if (!sameJson(saved.reassurance ?? null, local.reassurance ?? null)) {
    changes.reassurance = local.reassurance ? structuredClone(local.reassurance) : null;
  }
  if (!sameJson(saved.faq ?? null, local.faq ?? null)) {
    changes.faq = local.faq ? structuredClone(local.faq) : null;
  }
  if (!sameJson(saved.legal ?? null, local.legal ?? null)) {
    changes.legal = local.legal ? { ...local.legal } : null;
  }
  if (!sameJson(saved.brands ?? null, local.brands ?? null)) {
    changes.brands = local.brands?.length ? structuredClone(local.brands) : null;
  }

  const savedById = new Map(allSections(saved).map((s) => [s.id, s]));
  for (const section of allSections(local)) {
    const before = savedById.get(section.id);
    if (
      !before ||
      !sameJson(before.content, section.content) ||
      (before.variant ?? null) !== (section.variant ?? null) ||
      modelOf(before) !== modelOf(section)
    ) {
      changes.sections.push(section);
    }
  }
  return changes;
}

/**
 * The French reason the changes can't be saved yet (a field being typed may be briefly invalid),
 * or null. The API checks the same rules again.
 */
export function localValidationError(changes: PlanChanges): string | null {
  if (changes.palette && !paletteSchema.safeParse(changes.palette).success) {
    return 'Couleur invalide : utilisez le format #rrggbb (par exemple #1d4ed8).';
  }
  if (changes.header?.name !== undefined) {
    const name = changes.header.name.trim();
    if (!name) return 'Le nom de l’entreprise est obligatoire.';
    if (name.length > NAME_MAX_LENGTH) {
      return `Le nom de l’entreprise ne doit pas dépasser ${NAME_MAX_LENGTH} caractères.`;
    }
  }
  if ((changes.header?.tagline?.trim().length ?? 0) > TAGLINE_MAX_LENGTH) {
    return `Le slogan ne doit pas dépasser ${TAGLINE_MAX_LENGTH} caractères.`;
  }
  if (changes.reassurance && !reassuranceSchema.safeParse(changes.reassurance).success) {
    return 'Bandeau de réassurance : chaque argument a besoin d’un titre (et de 3 à 4 arguments).';
  }
  if (changes.faq && !faqSchema.safeParse(changes.faq).success) {
    return FAQ_MESSAGES.incomplete;
  }
  if (changes.legal) {
    if (changes.legal.legalForm !== undefined && !LEGAL_FORMS_SET.has(changes.legal.legalForm)) {
      return LEGAL_MESSAGES.legalForm;
    }
    for (const field of LEGAL_TEXT_FIELDS) {
      const error = legalFieldError(field, changes.legal[field] ?? '');
      if (error) return `${LEGAL_FIELD_LABELS[field]} : ${error}`;
    }
  }
  if (changes.brands && !brandsSchema.safeParse(changes.brands).success) {
    return changes.brands.some((brand) => !brand.name.trim())
      ? BRAND_MESSAGES.incomplete
      : BRAND_MESSAGES.invalid;
  }
  for (const section of changes.sections) {
    if (!sectionContentSchemas[section.type].safeParse(section.content).success) {
      return 'Un champ obligatoire de la section est vide ou un texte est trop long.';
    }
  }
  return null;
}

/** `saved` with the changes the API accepted applied, to diff the next edits against. */
export function applySaved(
  saved: SitePlanV2,
  done: {
    palette?: SitePalette;
    name?: string;
    tagline?: string;
    theme?: SiteTheme;
    reassurance?: ReassuranceItem[] | null;
    faq?: FaqItem[] | null;
    legal?: SiteLegalInfo | null;
    brands?: SiteBrand[] | null;
    sections?: PlanSection[];
  },
): SitePlanV2 {
  const next = structuredClone(saved);
  if (done.palette) next.palette = { ...done.palette };
  if (done.theme) next.theme = done.theme;
  if (done.reassurance === null) delete next.reassurance;
  else if (done.reassurance) next.reassurance = structuredClone(done.reassurance);
  if (done.faq === null) delete next.faq;
  else if (done.faq) next.faq = structuredClone(done.faq);
  if (done.legal === null) delete next.legal;
  else if (done.legal) next.legal = { ...done.legal };
  if (done.brands === null) delete next.brands;
  else if (done.brands) next.brands = structuredClone(done.brands);
  if (done.name !== undefined) next.businessName = done.name;
  if (done.tagline !== undefined) next.tagline = done.tagline;
  if (done.sections?.length) {
    const byId = new Map(done.sections.map((s) => [s.id, s]));
    for (const page of next.pages) {
      page.sections = page.sections.map((s) => byId.get(s.id) ?? s);
    }
  }
  return next;
}

/** A hero's or services' section model (step 51), null for the others or when unset. */
function modelOf(section: PlanSection): string | null {
  return ('model' in section ? section.model : undefined) ?? null;
}

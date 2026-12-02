import {
  paletteSchema,
  sectionContentSchemas,
  type PlanSection,
  type SitePalette,
  type SitePlanV2,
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
  /** Sections whose content changed, in the form the API stores (see `toServerSection`). */
  sections: PlanSection[];
}

export function hasChanges(changes: PlanChanges): boolean {
  return Boolean(changes.palette || changes.header || changes.sections.length > 0);
}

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

/**
 * The section as the API should store it. Since step 12 Step 6 uploads images to the API and
 * puts their URL in the section; a data-URL image (a plan edited before that) is never sent: the
 * image the server already has is kept instead.
 */
export function toServerSection(section: PlanSection, saved?: PlanSection): PlanSection {
  if (section.type !== 'hero' && section.type !== 'about') return section;
  if (!section.content.image.startsWith('data:')) return section;
  const savedImage =
    saved && (saved.type === 'hero' || saved.type === 'about') ? saved.content.image : '';
  const image = savedImage.startsWith('data:') ? '' : savedImage;
  return { ...section, content: { ...section.content, image } } as PlanSection;
}

/** The changes from `saved` (the server's copy) to `local`. Both must have the same structure. */
export function diffPlans(saved: SitePlanV2, local: SitePlanV2): PlanChanges {
  const changes: PlanChanges = { sections: [] };
  if (!sameJson(saved.palette, local.palette)) changes.palette = { ...local.palette };

  const header: NonNullable<PlanChanges['header']> = {};
  if (saved.businessName !== local.businessName) header.name = local.businessName;
  if (saved.tagline !== local.tagline) header.tagline = local.tagline;
  if (Object.keys(header).length > 0) changes.header = header;

  const savedById = new Map(allSections(saved).map((s) => [s.id, s]));
  for (const section of allSections(local)) {
    const before = savedById.get(section.id);
    const next = toServerSection(section, before);
    if (!before || !sameJson(before.content, next.content)) changes.sections.push(next);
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
  done: { palette?: SitePalette; name?: string; tagline?: string; sections?: PlanSection[] },
): SitePlanV2 {
  const next = structuredClone(saved);
  if (done.palette) next.palette = { ...done.palette };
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

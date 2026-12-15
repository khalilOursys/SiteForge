// Managing a site's sections from Step 6 (step 21, T043): add, delete, reorder. The rules are
// here so that the API and the editor agree: one section of each type (decision
// `section-one-per-type`), the footer always last, never moved nor deleted (decision
// `section-order`), at least one section besides the footer.
import {
  defaultVariant,
  type HoursDay,
  SECTION_TYPES,
  type PlanSection,
  type SectionContent,
  type SectionType,
  type SectionVariant,
} from './plan.js';

/** The French name of each section type, in the Step 6 list and its « Ajouter » picker. */
export const SECTION_TYPE_LABELS: Record<SectionType, string> = {
  hero: 'Accueil',
  about: 'À propos',
  services: 'Services',
  gallery: 'Galerie photos',
  hours: 'Horaires d’ouverture',
  map: 'Plan d’accès',
  contact: 'Contact',
  footer: 'Pied de page',
};

/** The client's error messages of the section routes, in French. */
export const SECTION_MESSAGES = {
  unknownType: 'Ce type de section n’existe pas.',
  duplicate: 'Le site a déjà une section de ce type.',
  footerFixed:
    'Le pied de page reste toujours en bas du site : il ne peut être ni déplacé ni supprimé.',
  lastSection: 'Le site doit garder au moins une section en plus du pied de page.',
  badOrder:
    'L’ordre envoyé ne correspond pas aux sections du site : rechargez la page puis réessayez.',
  noPlan: 'Générez d’abord le site avant de modifier ses sections.',
} as const;

/** A section type the client may add from Step 6: every type but the footer, which is fixed. */
export function isAddableSectionType(type: string): type is Exclude<SectionType, 'footer'> {
  return type !== 'footer' && (SECTION_TYPES as readonly string[]).includes(type);
}

/** The types the « Ajouter une section » picker offers: those the page doesn't have yet. */
export function addableSectionTypes(
  sections: readonly Pick<PlanSection, 'type'>[],
): Exclude<SectionType, 'footer'>[] {
  const present = new Set(sections.map((section) => section.type));
  return SECTION_TYPES.filter(isAddableSectionType).filter((type) => !present.has(type));
}

/** What the new section is filled with: the business it is for. */
export interface SectionDefaultsInput {
  businessName: string;
  tagline?: string;
  /** The contact section's address, if any: the map link starts from it. */
  address?: string;
}

/** A usual shop week: Monday to Saturday 09:00–12:30 and 14:00–19:00, closed on Sunday. */
export function defaultWeek(): HoursDay[] {
  return Array.from({ length: 7 }, (_, index) =>
    index === 6
      ? { closed: true, ranges: [] }
      : {
          closed: false,
          ranges: [
            { open: '09:00', close: '12:30' },
            { open: '14:00', close: '19:00' },
          ],
        },
  );
}

/**
 * The starting content of a section the client adds in Step 6: valid against its type's schema,
 * in French, for the client to rewrite. No image (the editor offers the upload).
 */
export function defaultSectionContent<T extends SectionType>(
  type: T,
  input: SectionDefaultsInput,
): SectionContent<T> {
  const name = input.businessName.trim() || 'Notre entreprise';
  const tagline = input.tagline?.trim() ?? '';
  const contents: { [S in SectionType]: SectionContent<S> } = {
    hero: {
      title: name,
      subtitle: tagline,
      ctaLabel: 'Nous contacter',
      image: '',
      imageAlt: '',
      highlights: [
        { title: 'Un accueil attentif', text: 'Nous prenons le temps de vous écouter.' },
        { title: 'Un travail soigné', text: 'Chaque détail compte pour nous.' },
      ],
    },
    about: {
      title: 'Notre histoire',
      story: 'Racontez ici vos débuts, votre savoir-faire et ce qui fait votre différence.',
      image: '',
      imageAlt: '',
      values: [],
    },
    services: {
      title: 'Nos prestations',
      intro: '',
      items: [
        {
          title: 'Votre première prestation',
          description: 'Décrivez-la en quelques mots.',
          priceHint: '',
        },
      ],
    },
    gallery: {
      title: 'Nos réalisations en images',
      intro: 'Découvrez en photos notre travail et notre lieu.',
      images: [],
    },
    hours: {
      title: 'Nos horaires',
      days: defaultWeek(),
      note: '',
    },
    map: {
      title: 'Venir nous voir',
      address: input.address?.trim() || 'Adresse à compléter',
      label: '',
    },
    contact: {
      title: 'Nous contacter',
      intro: 'Une question ? Écrivez-nous, nous vous répondons rapidement.',
      address: '',
      phone: '',
      email: '',
      hours: '',
    },
    footer: { text: tagline },
  };
  return contents[type] as SectionContent<T>;
}

/** A new section of `type` with its default variant and content (its id comes from the server). */
export function newSection<T extends SectionType>(
  type: T,
  id: string,
  input: SectionDefaultsInput,
): { id: string; type: T; variant: SectionVariant<T>; content: SectionContent<T> } {
  return { id, type, variant: defaultVariant(type), content: defaultSectionContent(type, input) };
}

/**
 * Where a new section goes: at the end, before the footer (the index to insert at).
 */
export function insertIndexOf(sections: readonly Pick<PlanSection, 'type'>[]): number {
  const footer = sections.findIndex((section) => section.type === 'footer');
  return footer === -1 ? sections.length : footer;
}

/**
 * Why the page's sections can't take `order` (the full list of their ids, the footer last),
 * or null when they can. `order` must hold each id once and the footer, if any, last.
 */
export function sectionOrderError(
  sections: readonly Pick<PlanSection, 'id' | 'type'>[],
  order: readonly string[],
): string | null {
  const ids = new Set(sections.map((section) => section.id));
  if (order.length !== ids.size || new Set(order).size !== order.length) {
    return SECTION_MESSAGES.badOrder;
  }
  if (order.some((id) => !ids.has(id))) return SECTION_MESSAGES.badOrder;
  const footer = sections.find((section) => section.type === 'footer');
  if (footer && order[order.length - 1] !== footer.id) return SECTION_MESSAGES.footerFixed;
  return null;
}

/**
 * Why the section `id` can't be deleted from the page, or null when it can: never the footer,
 * never the last section besides it.
 */
export function sectionDeleteError(
  sections: readonly Pick<PlanSection, 'id' | 'type'>[],
  id: string,
): string | null {
  const section = sections.find((s) => s.id === id);
  if (section?.type === 'footer') return SECTION_MESSAGES.footerFixed;
  const others = sections.filter((s) => s.type !== 'footer' && s.id !== id);
  return others.length === 0 ? SECTION_MESSAGES.lastSection : null;
}

/**
 * The page's sections with the section at `index` moved one place up (`-1`) or down (`1`), or
 * null when it can't move there (the first one up, the last before the footer down, the footer).
 */
export function moveSection<S extends Pick<PlanSection, 'type'>>(
  sections: readonly S[],
  index: number,
  direction: -1 | 1,
): S[] | null {
  const target = index + direction;
  const last = insertIndexOf(sections) - 1;
  if (index < 0 || index > last || target < 0 || target > last) return null;
  const next = [...sections];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

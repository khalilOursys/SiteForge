// The partner brands of a shop site (step 38, T072, decision `lina-home-blocks`): Boutique Lina's
// « Nos maisons partenaires » carousel on the home page of a Pack 2 site. The owner enters them in
// Step 6 (name, one short line, a place, an optional photo); the AI never writes them. No brand
// (`plan.brands` absent): no carousel, the home page keeps its call-to-action band. `brandSchema` /
// `brandsSchema` in `plan.ts` check them.

export const BRAND_LIMITS = {
  maxItems: 10,
  name: 60,
  text: 80,
  place: 40,
  image: 2048,
  imageAlt: 250,
} as const;

/** One partner brand. A type, not an interface: Prisma's JSON input needs the index signature. */
export type SiteBrand = {
  name: string;
  /** One short line (« Maroquinerie cuir pleine fleur »); may be empty. */
  text: string;
  /** City or place, shown as a pill; may be empty. */
  place: string;
  /** The photo's URL (`/api/files/…`, uploaded through `POST /api/sites/:id/images`); '' for none. */
  image: string;
  /** The photo's text alternative; empty: the brand's name. */
  imageAlt: string;
};

export const BRAND_MESSAGES = {
  invalid: `Les marques partenaires sont ${BRAND_LIMITS.maxItems} au plus, chacune avec un nom (${BRAND_LIMITS.name} caractères au plus), une phrase (${BRAND_LIMITS.text} caractères au plus), un lieu (${BRAND_LIMITS.place} caractères au plus) et une photo facultative avec sa description.`,
  incomplete: 'Marques partenaires : chaque marque a besoin d’un nom.',
} as const;

/** A blank brand, as Step 6's « Ajouter une marque » adds it. */
export function emptyBrand(): SiteBrand {
  return { name: '', text: '', place: '', image: '', imageAlt: '' };
}

/**
 * The initials of a brand's round badge: the first letter of its first two words (`Maison
 * Carthage` → `MC`), or its first two letters for one word (`Sahel` → `SA`), upper case.
 */
export function brandInitials(name: string): string {
  const words = name
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const letters =
    words.length >= 2
      ? [...words[0]][0] + [...words[1]][0]
      : [...(words[0] ?? '')].slice(0, 2).join('');
  return letters.toLocaleUpperCase('fr');
}

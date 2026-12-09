// The FAQ of a generated site (step 38, T081, decisions `lina-extra-pages`, `shop-faq-source`):
// questions grouped by topic, shown on `/faq` as Boutique Lina's `faq.html` (numbered groups of
// accordions). The AI drafts 4–6 of them from the business info at generation (existing sites ask
// for a draft in Step 6); the owner edits, adds and removes them. No questions (`plan.faq` absent):
// no FAQ page, and no link to it. `faqItemSchema` / `faqSchema` in `plan.ts` check them.

export const FAQ_LIMITS = {
  minItems: 1,
  maxItems: 12,
  /** What the AI writes (the prompt asks for this many; the schema accepts up to `maxItems`). */
  draftMin: 4,
  draftMax: 6,
  topic: 40,
  question: 140,
  answer: 600,
} as const;

/** One question of the FAQ. A type, not an interface: Prisma's JSON input needs the index signature. */
export type FaqItem = {
  /** The group it belongs to, e.g. « Commandes et livraison ». Questions of one topic show together. */
  topic: string;
  question: string;
  /** Plain text; blank lines separate paragraphs. */
  answer: string;
};

export interface FaqGroup {
  title: string;
  items: FaqItem[];
}

/**
 * The questions grouped by topic, the groups in the order their first question appears, the
 * questions in their own order. Topics match case- and space-insensitively; a blank topic joins
 * « Questions générales ».
 */
export function faqGroups(items: readonly FaqItem[]): FaqGroup[] {
  const groups = new Map<string, FaqGroup>();
  for (const item of items) {
    const title = item.topic.trim().replace(/\s+/g, ' ') || FAQ_DEFAULT_TOPIC;
    const key = title.toLocaleLowerCase('fr');
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { title, items: [item] });
  }
  return [...groups.values()];
}

export const FAQ_DEFAULT_TOPIC = 'Questions générales';

export const FAQ_MESSAGES = {
  invalid: `La FAQ compte de ${FAQ_LIMITS.minItems} à ${FAQ_LIMITS.maxItems} questions, chacune avec un thème (${FAQ_LIMITS.topic} caractères au plus), une question (${FAQ_LIMITS.question} caractères au plus) et une réponse (${FAQ_LIMITS.answer} caractères au plus).`,
  incomplete: 'FAQ : chaque question a besoin d’un thème, de son texte et d’une réponse.',
  draftFailed:
    'Les questions n’ont pas pu être proposées. Veuillez réessayer dans quelques instants.',
} as const;

/** The FAQ page's path on a generated site. */
export const FAQ_PAGE_PATH = '/faq';

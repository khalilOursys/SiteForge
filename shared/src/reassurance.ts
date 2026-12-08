// The reassurance strip of a generated site (step 38, T082, decision `lina-reassurance-socials`):
// 3 or 4 short items, each a platform icon from a fixed list, a short title and one line, shown
// before the footer as Boutique Lina's « Livraison 24-48h / Paiement à la livraison… » strip.
// The AI writes them for the sector (`plan.reassurance`); a plan without them (old sites) gets the
// sector's fixed French set below. The texts make no promise a business might not keep (no
// delivery time, no legal right): the owner edits them in Step 6.
import type { Sector } from './sector.js';

/** The icons an item may use; the SVGs are in `site-icons.ts`. */
export const REASSURANCE_ICONS = [
  'truck',
  'card',
  'refresh',
  'phone',
  'chat',
  'star',
  'heart',
  'leaf',
  'shield',
  'clock',
  'calendar',
  'pin',
  'award',
  'tool',
  'users',
  'sparkle',
  'gift',
  'package',
  'check',
  'home',
] as const;
export type ReassuranceIcon = (typeof REASSURANCE_ICONS)[number];

/** French labels of the icons, for the Step 6 picker. */
export const REASSURANCE_ICON_LABELS: Record<ReassuranceIcon, string> = {
  truck: 'Livraison',
  card: 'Paiement',
  refresh: 'Échange',
  phone: 'Téléphone',
  chat: 'Conseil',
  star: 'Qualité',
  heart: 'Passion',
  leaf: 'Naturel',
  shield: 'Garantie',
  clock: 'Horaires',
  calendar: 'Rendez-vous',
  pin: 'Proximité',
  award: 'Savoir-faire',
  tool: 'Intervention',
  users: 'Équipe',
  sparkle: 'Soin',
  gift: 'Cadeau',
  package: 'Colis',
  check: 'Validé',
  home: 'À domicile',
};

export const REASSURANCE_LIMITS = {
  minItems: 3,
  maxItems: 4,
  title: 40,
  text: 80,
} as const;

/** One item of the strip; `reassuranceItemSchema` in `plan.ts` checks it. */
// A type, not an interface: Prisma's JSON input type needs an implicit index signature.
export type ReassuranceItem = {
  icon: ReassuranceIcon;
  title: string;
  /** One short line; may be empty. */
  text: string;
};

export function isReassuranceIcon(value: unknown): value is ReassuranceIcon {
  return typeof value === 'string' && (REASSURANCE_ICONS as readonly string[]).includes(value);
}

const item = (icon: ReassuranceIcon, title: string, text: string): ReassuranceItem => ({
  icon,
  title,
  text,
});

/** The strip of a plan that has none, by sector. */
export const DEFAULT_REASSURANCE: Record<Sector, readonly ReassuranceItem[]> = {
  food: [
    item('leaf', 'Produits frais', 'Des ingrédients choisis avec soin'),
    item('heart', 'Fait maison', 'Préparé sur place'),
    item('pin', 'Commerce de quartier', 'Tout près de chez vous'),
    item('chat', 'À votre écoute', 'Une question ? Contactez-nous'),
  ],
  fashion: [
    item('star', 'Sélection soignée', 'Des pièces choisies une à une'),
    item('chat', 'Conseils personnalisés', 'Nous vous aidons à choisir'),
    item('pin', 'Boutique locale', 'Une adresse près de chez vous'),
    item('phone', 'Service client', 'Joignable par téléphone ou e-mail'),
  ],
  craft: [
    item('award', 'Savoir-faire', 'Un travail soigné dans les règles'),
    item('chat', 'Devis sur demande', 'Décrivez-nous votre projet'),
    item('pin', 'Entreprise locale', 'Intervention dans votre secteur'),
    item('phone', 'Joignable', 'Par téléphone ou par e-mail'),
  ],
  beauty: [
    item('sparkle', 'Soins attentionnés', 'Un moment rien que pour vous'),
    item('leaf', 'Produits choisis', 'Sélectionnés pour leur qualité'),
    item('calendar', 'Sur rendez-vous', 'À l’heure qui vous convient'),
    item('chat', 'Conseils personnalisés', 'Adaptés à vos envies'),
  ],
  advisory: [
    item('users', 'Accompagnement', 'Un interlocuteur dédié'),
    item('award', 'Expertise', 'Des conseils fondés sur l’expérience'),
    item('calendar', 'Premier échange', 'Prenons rendez-vous'),
    item('shield', 'Confidentialité', 'Vos informations restent privées'),
  ],
  health: [
    item('heart', 'À l’écoute', 'Une prise en charge attentive'),
    item('calendar', 'Sur rendez-vous', 'Des créneaux adaptés'),
    item('pin', 'Proximité', 'Un cabinet près de chez vous'),
    item('phone', 'Joignable', 'Par téléphone ou par e-mail'),
  ],
  sport: [
    item('users', 'Encadrement', 'Une équipe pour vous accompagner'),
    item('star', 'Tous niveaux', 'Du débutant au confirmé'),
    item('calendar', 'Horaires variés', 'Pour trouver votre créneau'),
    item('heart', 'Bonne ambiance', 'Progresser dans la bonne humeur'),
  ],
  tourism: [
    item('home', 'Accueil chaleureux', 'Comme à la maison'),
    item('pin', 'Bien situé', 'Pour découvrir la région'),
    item('calendar', 'Réservation simple', 'Contactez-nous pour vos dates'),
    item('star', 'Séjour soigné', 'Une attention à chaque détail'),
  ],
  auto: [
    item('tool', 'Atelier équipé', 'Entretien et réparations'),
    item('chat', 'Devis sur demande', 'Avant toute intervention'),
    item('phone', 'Joignable', 'Par téléphone ou par e-mail'),
    item('shield', 'Travail soigné', 'Des pièces de qualité'),
  ],
  general: [
    item('star', 'Qualité', 'Un service soigné'),
    item('pin', 'Proximité', 'Une entreprise près de chez vous'),
    item('chat', 'À votre écoute', 'Des conseils adaptés'),
    item('phone', 'Joignable', 'Par téléphone ou par e-mail'),
  ],
};

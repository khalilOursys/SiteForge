// Business sectors and site themes (step 35, T070, decision `site-sectors`). The AI (or the stub,
// with `detectSector`) picks the sector from the activity; each sector has its own site theme, which
// the client can change in Step 6. The theme's look (fonts, corners, spacing…) lives in the frontend.

/** The 10 sectors, in the order the Step 6 theme picker lists them; `general` is the fallback. */
export const SECTORS = [
  'food',
  'fashion',
  'craft',
  'beauty',
  'advisory',
  'health',
  'sport',
  'tourism',
  'auto',
  'general',
] as const;
export type Sector = (typeof SECTORS)[number];

/** French labels, for the UI and the AI prompt. */
export const SECTOR_LABELS: Record<Sector, string> = {
  food: 'Alimentation et restauration',
  fashion: 'Mode et accessoires',
  craft: 'Artisanat et bâtiment',
  beauty: 'Beauté et bien-être',
  advisory: 'Conseil et services aux entreprises',
  health: 'Santé',
  sport: 'Sport et forme',
  tourism: 'Tourisme et hébergement',
  auto: 'Automobile',
  general: 'Commerce et services de proximité',
};

/** Site themes: one per sector, with the same ids. */
export const SITE_THEMES = SECTORS;
export type SiteTheme = Sector;

export function isSector(value: unknown): value is Sector {
  return typeof value === 'string' && (SECTORS as readonly string[]).includes(value);
}

export function isSiteTheme(value: unknown): value is SiteTheme {
  return isSector(value);
}

/** The theme a sector gets by default (and the one Step 6 marks « Recommandé »). */
export function themeForSector(sector: Sector): SiteTheme {
  return sector;
}

/**
 * Keyword rules, checked in this order on the lowercased text without accents; the first match
 * wins, else `general`. The order settles overlaps: « hôtel-restaurant » is tourism, « soins
 * dentaires » health rather than beauty, « studio de yoga » sport rather than advisory, « peinture
 * de carrosserie » auto rather than craft. `boutique` alone is a weak hint for fashion, last.
 */
const SECTOR_RULES: readonly (readonly [Exclude<Sector, 'general'>, RegExp])[] = [
  [
    'tourism',
    /\b(hotel|hotellerie|gites?\b|chambres? d.hotes?|voyages?\b|camping|auberge|residence de tourisme|location saisonniere|locations? de vacances|tourisme|office de tourisme|visites? guidees?|sejours?\b|hebergement)/,
  ],
  [
    'health',
    /\b(kine|kinesitherap|physiotherap|osteopath|dentist|dentaire|orthodont|medecin|medical|cabinet de sante|sante\b|infirmi|pharmac|orthophon|podolog|pedicure|psycholog|psychotherap|sage-femme|sages-femmes|ergotherap|dieteticien|nutritionniste|opticien|audioprothes|veterinaire)/,
  ],
  [
    'sport',
    /\b(salles? de sport|sport|fitness|musculation|crossfit|yoga|pilates|coach(ing)? sporti|preparat(eur|ion) physique|arts? martiau|boxe|karate|judo|escalade|natation|tennis|golf|danse|equitation)/,
  ],
  [
    'auto',
    /\b(garage|garagiste|carrosseri|carrossier|auto-ecole|auto ecole|automobile|mecanique auto|mecanicien|pneu|controle technique|vidange|depannage auto|moto\b|motos\b|scooter|vehicules?)/,
  ],
  [
    'food',
    /\b(boulanger|patiss|pains?\b|viennois|gateau|cafe\b|cafes\b|salon de the|restaurant|restauration|traiteur|bistro|brasserie|pizz|creperie|boucher|charcut|fromag|epicerie|chocolat|glacier|primeur|caviste|cave a vin|food ?truck|cuisine)/,
  ],
  [
    'fashion',
    /\b(vetement|mode\b|robes?\b|t-shirt|pret-a-porter|accessoire|sacs?\b|bijou|bijoux|bijouterie|joaill|montres?\b|chaussure|lingerie|maroquin|friperie)/,
  ],
  [
    'craft',
    /\b(artisan|plomb|menuis|electricien|electricite|renovation|chauffag|climatisation|peintr|peinture en batiment|batiment|macon|charpent|couvreur|toiture|carrel|serrur|ebenist|paysagiste|multi-?services|travaux)/,
  ],
  [
    'beauty',
    /\b(beaute|coiff|esthet|bien-etre|massage|soins? du visage|soins? du corps|manucure|ongle|onglerie|barbier|spa\b|cosmet|maquill|epilation)/,
  ],
  [
    'advisory',
    /\b(conseil|consultant|cabinet|agence|architect|comptab|expert-comptable|avocat|notaire|juridique|formation|studio|digital|informatique|assurance|immobili|graphis|communication|marketing|developpeur|web\b)/,
  ],
  ['fashion', /\bboutique/],
];

/** Lowercase, without accents, with plain apostrophes. */
function foldText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'");
}

/** The sector of a business, from its activity and description; `general` when nothing matches. */
export function detectSector(text: string): Sector {
  const folded = foldText(text);
  return SECTOR_RULES.find(([, pattern]) => pattern.test(folded))?.[0] ?? 'general';
}

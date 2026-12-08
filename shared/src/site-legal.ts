// The company details of a generated site's legal page (step 38, T081, decision
// `shop-legal-fields`): the owner enters them in Step 6's « Mentions légales » tab; the page shows
// « à compléter » for each one still missing. Written for France (decision `lina-extra-pages`).
// Stored as `plan.legal` (checked by `legalInfoSchema` in `plan.ts`), never written by the AI.
// No zod here: the Step 6 form checks each field as it is typed with the same rules.

export const LEGAL_FORMS = [
  'ei',
  'micro',
  'eurl',
  'sarl',
  'sasu',
  'sas',
  'sa',
  'snc',
  'association',
  'other',
] as const;
export type LegalForm = (typeof LEGAL_FORMS)[number];

export const LEGAL_FORM_LABELS: Record<LegalForm, string> = {
  ei: 'Entreprise individuelle (EI)',
  micro: 'Micro-entreprise',
  eurl: 'EURL',
  sarl: 'SARL',
  sasu: 'SASU',
  sas: 'SAS',
  sa: 'SA',
  snc: 'SNC',
  association: 'Association loi 1901',
  other: 'Autre forme',
};

/** The text fields, in the form's order (`legalForm` is a select before them). */
export const LEGAL_TEXT_FIELDS = [
  'siret',
  'registration',
  'vatNumber',
  'director',
  'registeredAddress',
] as const;
export type LegalTextField = (typeof LEGAL_TEXT_FIELDS)[number];

export const LEGAL_FIELD_LABELS: Record<'legalForm' | LegalTextField, string> = {
  legalForm: 'Forme juridique',
  siret: 'Numéro SIRET',
  registration: 'Immatriculation (RCS ou RM)',
  vatNumber: 'Numéro de TVA intracommunautaire',
  director: 'Directeur ou directrice de la publication',
  registeredAddress: 'Adresse du siège social',
};

export const LEGAL_FIELD_HINTS: Record<LegalTextField, string> = {
  siret: '14 chiffres, sur votre avis de situation Insee ou votre extrait Kbis.',
  registration:
    'Par exemple « RCS Lyon 123 456 789 » ou « RM 123 456 789 ». Vide si vous n’êtes pas immatriculé.',
  vatNumber: 'Facultatif : seulement si vous êtes assujetti à la TVA.',
  director: 'En général le ou la gérante, ou vous-même pour une entreprise individuelle.',
  registeredAddress: 'Seulement s’il est différent de l’adresse de l’entreprise.',
};

export const LEGAL_LIMITS = {
  registration: 80,
  director: 80,
  registeredAddress: 200,
} as const;

/** A type, not an interface: Prisma's JSON input needs the implicit index signature. */
export type SiteLegalInfo = {
  legalForm?: LegalForm;
  /** 14 digits, no spaces. */
  siret?: string;
  registration?: string;
  /** Upper case, no spaces, e.g. `FR12123456789`. */
  vatNumber?: string;
  director?: string;
  registeredAddress?: string;
};

export const LEGAL_MESSAGES = {
  invalid: 'Les informations légales sont invalides.',
  legalForm: 'Choisissez une forme juridique de la liste.',
  siretFormat: 'Le numéro SIRET compte 14 chiffres (par exemple 123 456 789 00012).',
  siretChecksum: 'Ce numéro SIRET n’est pas valide : vérifiez les chiffres.',
  vatNumber:
    'Le numéro de TVA intracommunautaire commence par FR suivi de 11 caractères (par exemple FR 12 123456789).',
  tooLong: (max: number) => `${max} caractères au plus.`,
} as const;

export function isLegalForm(value: unknown): value is LegalForm {
  return typeof value === 'string' && (LEGAL_FORMS as readonly string[]).includes(value);
}

/** Spaces, dots and dashes removed (« 123 456 789 00012 » → `12345678900012`). */
export function normalizeSiret(value: string): string {
  return value.replace(/[\s.-]/g, '');
}

/** Spaces, dots and dashes removed, upper case (« fr 12 123 456 789 » → `FR12123456789`). */
export function normalizeVatNumber(value: string): string {
  return value.replace(/[\s.-]/g, '').toUpperCase();
}

/**
 * The Luhn check every SIRET passes, except La Poste's establishments (SIREN 356000000), whose
 * digits add up to a multiple of 5 instead.
 */
export function isValidSiret(siret: string): boolean {
  if (!/^\d{14}$/.test(siret)) return false;
  if (siret.startsWith('356000000')) {
    return [...siret].reduce((sum, digit) => sum + Number(digit), 0) % 5 === 0;
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = Number(siret[13 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export const VAT_NUMBER_PATTERN = /^FR[0-9A-Z]{2}\d{9}$/;

/** The French message for one field as typed (normalised first), or null when it is fine or empty. */
export function legalFieldError(field: LegalTextField, raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  switch (field) {
    case 'siret': {
      const siret = normalizeSiret(value);
      if (!/^\d{14}$/.test(siret)) return LEGAL_MESSAGES.siretFormat;
      return isValidSiret(siret) ? null : LEGAL_MESSAGES.siretChecksum;
    }
    case 'vatNumber':
      return VAT_NUMBER_PATTERN.test(normalizeVatNumber(value)) ? null : LEGAL_MESSAGES.vatNumber;
    default:
      return value.length > LEGAL_LIMITS[field]
        ? LEGAL_MESSAGES.tooLong(LEGAL_LIMITS[field])
        : null;
  }
}

/**
 * The fields as stored: trimmed, SIRET and VAT number normalised, empty ones left out. Doesn't
 * check them (`legalInfoSchema` does). Returns null when nothing is left.
 */
export function normalizeLegalInfo(
  input: Partial<Record<'legalForm' | LegalTextField, string | undefined>>,
): SiteLegalInfo | null {
  const info: SiteLegalInfo = {};
  const legalForm = input.legalForm?.trim();
  if (legalForm) info.legalForm = legalForm as LegalForm;
  for (const field of LEGAL_TEXT_FIELDS) {
    let value = (input[field] ?? '').trim().replace(/[ \t]+/g, ' ');
    if (field === 'siret') value = normalizeSiret(value);
    if (field === 'vatNumber') value = normalizeVatNumber(value);
    if (value) info[field] = value;
  }
  return Object.keys(info).length > 0 ? info : null;
}

/** « 123 456 789 00012 » for display; anything else unchanged. */
export function formatSiret(siret: string): string {
  return /^\d{14}$/.test(siret)
    ? `${siret.slice(0, 3)} ${siret.slice(3, 6)} ${siret.slice(6, 9)} ${siret.slice(9)}`
    : siret;
}

/** The legal page's path on a generated site; its sections have anchors (`#confidentialite`…). */
export const LEGAL_PAGE_PATH = '/mentions-legales';

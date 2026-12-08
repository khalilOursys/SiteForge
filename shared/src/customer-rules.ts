// Shop customer accounts (step 38, T080, decisions `shop-customer-accounts`,
// `customer-password-reset`, `customer-account-optional`): the limits, the French rules (phone
// numbers, postcodes) and the French messages, without zod, so the site runtime can check a form
// before sending it (subpath export `@siteforge/shared/customer-rules`). The Zod schemas the API
// parses with are in `customer.ts`.

/**
 * Version of the shop's privacy policy a customer accepts at sign-up (the « Politique de
 * confidentialité » section of the generated legal page, `site-legal-text.ts`). The sign-up form
 * sends it and the API stores it with the date. Bump it when that text changes.
 */
export const SHOP_PRIVACY_VERSION = '2026-12-08';

/** Where the sign-up form's consent checkbox links to (part J's legal page). */
export const SHOP_PRIVACY_PATH = '/mentions-legales#confidentialite';

export const CUSTOMER_LIMITS = {
  nameMax: 60,
  emailMax: 254,
  phoneMax: 30,
  /** Same rule as the builder's accounts (decision `password-min-length`). */
  passwordMin: 8,
  /** Caps the work Argon2 does on a hostile input. */
  passwordMax: 128,
  addressMax: 200,
  cityMax: 100,
  /** Characters typed in the postcode field (spaces included). */
  postalCodeMax: 10,
  /** Length of the temporary password the owner gets (decision `customer-password-reset`). */
  temporaryPasswordLength: 12,
} as const;

/** A customer's session lasts 30 days, pushed back while it is used (like the builder's). */
export const CUSTOMER_SESSION_DAYS = 30;

export const CUSTOMER_MESSAGES = {
  firstNameRequired: 'Le prénom est obligatoire.',
  lastNameRequired: 'Le nom est obligatoire.',
  emailInvalid: 'Veuillez saisir une adresse e-mail valide.',
  phoneInvalid:
    'Numéro de téléphone invalide : indiquez un numéro français (ex. : 06 12 34 56 78).',
  passwordRequired: 'Le mot de passe est obligatoire.',
  passwordTooShort: `Le mot de passe doit contenir au moins ${CUSTOMER_LIMITS.passwordMin} caractères.`,
  passwordTooLong: `Le mot de passe ne doit pas dépasser ${CUSTOMER_LIMITS.passwordMax} caractères.`,
  newPasswordSame: 'Le nouveau mot de passe doit être différent de l’actuel.',
  currentPasswordRequired: 'Saisissez votre mot de passe actuel pour changer d’adresse e-mail.',
  addressRequired: 'L’adresse est obligatoire.',
  postalCodeInvalid: 'Code postal invalide : indiquez les 5 chiffres (ex. : 75011).',
  cityRequired: 'La ville est obligatoire.',
  fieldTooLong: 'Ce champ est trop long.',
  privacyRequired:
    'Vous devez accepter la politique de confidentialité de la boutique pour créer un compte.',
  privacyOutdated:
    'La politique de confidentialité a changé. Rechargez la page, relisez-la puis acceptez-la.',
  duplicateEmail: 'Un compte existe déjà avec cette adresse e-mail sur cette boutique.',
  /** Same message whether the e-mail is unknown or the password wrong. */
  invalidCredentials: 'Adresse e-mail ou mot de passe incorrect.',
  notLoggedIn: 'Vous devez être connecté à votre compte client.',
  wrongPassword: 'Mot de passe incorrect.',
  passwordChangeRequired:
    'Votre mot de passe est temporaire : choisissez-en un nouveau avant de continuer.',
  orderNotFound: 'Commande introuvable.',
  customerNotFound: 'Client introuvable.',
  tooManyAttempts: 'Trop de tentatives. Veuillez patienter une minute avant de réessayer.',
  /** « Mot de passe oublié ? » until step 28 sends e-mails (decision `customer-password-reset`). */
  forgotPassword:
    'Contactez la boutique : elle peut vous donner un mot de passe temporaire, que vous changerez à la connexion.',
} as const;

/**
 * A French phone number as stored and shown: « 06 12 34 56 78 ». Accepts spaces, dots, dashes,
 * `+33`, `0033` and `+33 (0)…`; null when it isn't a French number (0 then 1–9, then 8 digits).
 */
export function normalizeFrenchPhone(raw: string): string | null {
  const compact = raw
    .trim()
    .replace(/\(0\)/g, '')
    .replace(/[\s.\-/()]/g, '');
  const match = /^(?:0|(?:\+|00)33)([1-9]\d{8})$/.exec(compact);
  if (!match) return null;
  return `0${match[1]}`.replace(/(\d{2})(?=\d)/g, '$1 ');
}

/** The postcode without spaces (« 75 011 » → « 75011 »). Not checked: see `isFrenchPostalCode()`. */
export function normalizePostalCode(raw: string): string {
  return raw.replace(/\s/g, '');
}

/** Five digits, from 01… to 98… (mainland, Corsica 20…, overseas 97… and 98…). */
export function isFrenchPostalCode(raw: string): boolean {
  return /^(?:0[1-9]|[1-8]\d|9[0-8])\d{3}$/.test(normalizePostalCode(raw));
}

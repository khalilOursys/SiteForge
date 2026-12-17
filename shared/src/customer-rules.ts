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
  /** How long a « Mot de passe oublié ? » link works (step 28). */
  resetLinkMinutes: 60,
  /** The reset token's length in the link (32 random bytes, base64url). */
  resetTokenLength: 43,
} as const;

/**
 * The fragment of the reset link: `/connexion#reinitialiser=<token>`. A fragment never reaches a
 * server log or a `Referer`; the runtime reads it and removes it from the address bar.
 */
export const RESET_FRAGMENT_KEY = 'reinitialiser';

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
  /** « Mot de passe oublié ? » (step 28: a link by e-mail; the owner's temporary password stays). */
  forgotPassword:
    'Saisissez l’adresse e-mail de votre compte : nous vous envoyons un lien pour choisir un nouveau mot de passe.',
  forgotPasswordFallback:
    'Pas d’e-mail reçu ? Vérifiez vos courriers indésirables, ou contactez la boutique : elle peut vous donner un mot de passe temporaire.',
  /** The same answer whether an account uses the address or not. */
  resetSent:
    'Si un compte existe avec cette adresse, vous allez recevoir un e-mail avec un lien valable une heure.',
  resetInvalid:
    'Ce lien n’est plus valable. Demandez-en un nouveau depuis « Mot de passe oublié ? ».',
  resetDone: 'Votre mot de passe a été changé. Connectez-vous avec le nouveau.',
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

// ---------------------------------------------------------------------------------------------
// The account pages of a shop site (part L): their paths, and the checks the runtime makes before
// sending a form (the Zod schemas of `customer.ts` stay the authority on the server).

/** The login and sign-up page (Boutique Lina's `login.html`). */
export const LOGIN_PATH = '/connexion';
/** « Mon compte » (Boutique Lina's `account.html`). */
export const ACCOUNT_PATH = '/compte';
/** The query parameter of `/connexion` naming the page to go back to (`?retour=/commande`). */
export const RETURN_PARAM = 'retour';

/** The French texts of the account pages, besides the API's messages above. */
export const ACCOUNT_TEXTS = {
  preview: 'Aperçu : les comptes clients fonctionnent sur le site publié.',
  loginFailed: 'La connexion a échoué. Réessayez dans un instant.',
  saveFailed: 'L’enregistrement a échoué. Réessayez dans un instant.',
  loadFailed: 'Votre compte n’a pas pu être chargé. Réessayez dans un instant.',
  signedUp: 'Votre compte est créé.',
  passwordChanged: 'Votre mot de passe a été changé.',
  signedOut: 'Vous êtes déconnecté.',
  noScript:
    'Les comptes clients ont besoin de JavaScript : activez-le dans votre navigateur pour vous connecter.',
  loading: 'Chargement de votre compte…',
  addressSaved: 'Votre adresse de livraison est enregistrée.',
  detailsSaved: 'Vos coordonnées sont enregistrées.',
  accountDeleted:
    'Votre compte est supprimé. Vos commandes restent chez la boutique, sans lien avec un compte.',
  noOrders: 'Vous n’avez pas encore passé de commande avec ce compte.',
  noAddress: 'Aucune adresse enregistrée.',
} as const;

/**
 * What « Mes commandes » shows for an order's status (step 49, decision `order-statuses`; the
 * owner sees « nouvelle » for `new`). Kept here, without zod, for the site runtime.
 */
export const CUSTOMER_ORDER_STATUS_LABELS: Readonly<Record<string, string>> = {
  new: 'Reçue',
  confirmed: 'Confirmée',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

/** The tabs of « Mon compte », with their address (`/compte#commandes`). */
export const ACCOUNT_TABS = [
  { id: 'tableau-de-bord', label: 'Tableau de bord' },
  { id: 'commandes', label: 'Mes commandes' },
  { id: 'adresse', label: 'Adresses de livraison' },
  { id: 'details', label: 'Détails du compte' },
] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number]['id'];

/** `/compte#commandes`: « Mes commandes », the link of the order confirmation. */
export const ACCOUNT_ORDERS_PATH = `${ACCOUNT_PATH}#commandes`;

/** A path of the site to go back to after login (`/commande`), else `fallback`; never another site. */
export function safeReturnPath(raw: string | null | undefined, fallback = ACCOUNT_PATH): string {
  const value = raw?.trim() ?? '';
  if (!/^\/(?![/\\])[A-Za-z0-9\-._~/%?=&]*$/.test(value) || value.length > 200) return fallback;
  if (value === LOGIN_PATH || value.startsWith(`${LOGIN_PATH}?`)) return fallback;
  return value;
}

export type CustomerField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'password'
  | 'acceptPrivacy'
  | 'currentPassword'
  | 'newPassword'
  | 'address'
  | 'postalCode'
  | 'city';

export interface CustomerFieldError {
  field: CustomerField;
  message: string;
}

/** A plain e-mail check for the browser (the server's zod check is stricter). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

function textError(
  errors: CustomerFieldError[],
  field: CustomerField,
  value: string,
  max: number,
  required: string,
): void {
  if (!value.trim()) errors.push({ field, message: required });
  else if (value.trim().length > max)
    errors.push({ field, message: CUSTOMER_MESSAGES.fieldTooLong });
}

function emailError(errors: CustomerFieldError[], email: string): void {
  const value = email.trim();
  if (value.length > CUSTOMER_LIMITS.emailMax || !EMAIL_PATTERN.test(value)) {
    errors.push({ field: 'email', message: CUSTOMER_MESSAGES.emailInvalid });
  }
}

function newPasswordError(
  errors: CustomerFieldError[],
  field: CustomerField,
  password: string,
): void {
  if (!password) errors.push({ field, message: CUSTOMER_MESSAGES.passwordRequired });
  else if (password.length < CUSTOMER_LIMITS.passwordMin) {
    errors.push({ field, message: CUSTOMER_MESSAGES.passwordTooShort });
  } else if (password.length > CUSTOMER_LIMITS.passwordMax) {
    errors.push({ field, message: CUSTOMER_MESSAGES.passwordTooLong });
  }
}

function givenPasswordError(
  errors: CustomerFieldError[],
  field: CustomerField,
  password: string,
): void {
  if (!password) errors.push({ field, message: CUSTOMER_MESSAGES.passwordRequired });
  else if (password.length > CUSTOMER_LIMITS.passwordMax) {
    errors.push({ field, message: CUSTOMER_MESSAGES.passwordTooLong });
  }
}

function phoneError(errors: CustomerFieldError[], phone: string): void {
  if (phone.length > CUSTOMER_LIMITS.phoneMax || !normalizeFrenchPhone(phone)) {
    errors.push({ field: 'phone', message: CUSTOMER_MESSAGES.phoneInvalid });
  }
}

/** The login form's problems, in the form's order; empty when it can be sent. */
export function customerLoginErrors(input: {
  email: string;
  password: string;
}): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  emailError(errors, input.email);
  givenPasswordError(errors, 'password', input.password);
  return errors;
}

/** The sign-up form's problems. */
export function customerSignupErrors(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  acceptPrivacy: boolean;
}): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  textError(
    errors,
    'firstName',
    input.firstName,
    CUSTOMER_LIMITS.nameMax,
    CUSTOMER_MESSAGES.firstNameRequired,
  );
  textError(
    errors,
    'lastName',
    input.lastName,
    CUSTOMER_LIMITS.nameMax,
    CUSTOMER_MESSAGES.lastNameRequired,
  );
  emailError(errors, input.email);
  phoneError(errors, input.phone);
  newPasswordError(errors, 'password', input.password);
  if (!input.acceptPrivacy) {
    errors.push({ field: 'acceptPrivacy', message: CUSTOMER_MESSAGES.privacyRequired });
  }
  return errors;
}

/** The password change form's problems (the forced one after a temporary password too). */
export function customerPasswordErrors(input: {
  currentPassword: string;
  newPassword: string;
}): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  givenPasswordError(errors, 'currentPassword', input.currentPassword);
  newPasswordError(errors, 'newPassword', input.newPassword);
  if (!errors.length && input.newPassword === input.currentPassword) {
    errors.push({ field: 'newPassword', message: CUSTOMER_MESSAGES.newPasswordSame });
  }
  return errors;
}

/** « Mot de passe oublié ? »: the address the link goes to (step 28). */
export function customerResetRequestErrors(input: { email: string }): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  emailError(errors, input.email);
  return errors;
}

/** The new password chosen from the e-mailed link (step 28). */
export function customerResetErrors(input: { newPassword: string }): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  newPasswordError(errors, 'newPassword', input.newPassword);
  return errors;
}

/** The saved address form's problems. */
export function customerAddressErrors(input: {
  address: string;
  postalCode: string;
  city: string;
}): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  textError(
    errors,
    'address',
    input.address,
    CUSTOMER_LIMITS.addressMax,
    CUSTOMER_MESSAGES.addressRequired,
  );
  if (
    input.postalCode.length > CUSTOMER_LIMITS.postalCodeMax ||
    !isFrenchPostalCode(input.postalCode)
  ) {
    errors.push({ field: 'postalCode', message: CUSTOMER_MESSAGES.postalCodeInvalid });
  }
  textError(errors, 'city', input.city, CUSTOMER_LIMITS.cityMax, CUSTOMER_MESSAGES.cityRequired);
  return errors;
}

/** The details form's problems; `currentPassword` only matters when the e-mail changes. */
export function customerDetailsErrors(
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    currentPassword: string;
  },
  previousEmail: string,
): CustomerFieldError[] {
  const errors: CustomerFieldError[] = [];
  textError(
    errors,
    'firstName',
    input.firstName,
    CUSTOMER_LIMITS.nameMax,
    CUSTOMER_MESSAGES.firstNameRequired,
  );
  textError(
    errors,
    'lastName',
    input.lastName,
    CUSTOMER_LIMITS.nameMax,
    CUSTOMER_MESSAGES.lastNameRequired,
  );
  emailError(errors, input.email);
  phoneError(errors, input.phone);
  if (input.email.trim().toLowerCase() !== previousEmail.trim().toLowerCase()) {
    if (!input.currentPassword) {
      errors.push({ field: 'currentPassword', message: CUSTOMER_MESSAGES.currentPasswordRequired });
    } else givenPasswordError(errors, 'currentPassword', input.currentPassword);
  }
  return errors;
}

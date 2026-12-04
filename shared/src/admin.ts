// Platform admin panel (step 40, T075; decisions `admin-panel`, `admin-accounts`, `admin-2fa`,
// `admin-actions`, `admin-ui`, `admin-ui-design`). Admins are a separate table from clients, with
// their own session cookie scoped to /api/admin. Every action and every client page opened is
// written to the `admin_action` log, which the purge of a client leaves alone.

/** Minimum admin password length: for the first admin from `backend/.env` and for a new password. */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
/** Caps the work Argon2 does on a hostile input (same cap as client passwords). */
export const ADMIN_PASSWORD_MAX_LENGTH = 128;
/** Admin sessions last 8 hours from login, without sliding (decision `admin-2fa`). */
export const ADMIN_SESSION_HOURS = 8;
/** The optional « Motif » of an unpublish or a restore, saved in the log entry's details. */
export const ADMIN_REASON_MAX_LENGTH = 500;

/** What an `admin_action` row records. Stored as these strings. */
export const ADMIN_ACTIONS = [
  'admin.login',
  'admin.password',
  'client.view',
  'client.export',
  'client.restore',
  'site.unpublish',
  'site.restore',
] as const;
export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

/** French badge labels of the log (« Journal des actions »). */
export const ADMIN_ACTION_LABELS: Record<AdminActionKind, string> = {
  'admin.login': 'Connexion',
  'admin.password': 'Mot de passe changé',
  'client.view': 'Fiche consultée',
  'client.export': 'Export RGPD',
  'client.restore': 'Restauration du compte',
  'site.unpublish': 'Site dépublié',
  'site.restore': 'Restauration du site',
};

export function isAdminActionKind(value: unknown): value is AdminActionKind {
  return typeof value === 'string' && (ADMIN_ACTIONS as readonly string[]).includes(value);
}

/** The logged-in admin as the API returns it: never the password hash. */
export interface AdminAccount {
  id: string;
  email: string;
  createdAt: string;
  /** Null until the admin changes the password set from `backend/.env`. */
  passwordChangedAt: string | null;
  /** When the current session ends (8 hours after login). */
  sessionExpiresAt: string;
}

export const ADMIN_MESSAGES = {
  notLoggedIn: 'Connectez-vous à l’espace administrateur pour accéder à cette page.',
  invalidCredentials: 'Adresse e-mail ou mot de passe incorrect.',
  tooManyAttempts: 'Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.',
  emailInvalid: 'Veuillez saisir une adresse e-mail valide.',
  passwordRequired: 'Le mot de passe est obligatoire.',
  currentPasswordRequired: 'Saisissez votre mot de passe actuel.',
  currentPasswordWrong: 'Mot de passe actuel incorrect.',
  newPasswordTooShort: `Le nouveau mot de passe doit contenir au moins ${ADMIN_PASSWORD_MIN_LENGTH} caractères.`,
  newPasswordTooLong: `Le nouveau mot de passe ne doit pas dépasser ${ADMIN_PASSWORD_MAX_LENGTH} caractères.`,
  newPasswordSame: 'Le nouveau mot de passe doit être différent de l’actuel.',
  reasonTooLong: `Le motif ne doit pas dépasser ${ADMIN_REASON_MAX_LENGTH} caractères.`,
} as const;

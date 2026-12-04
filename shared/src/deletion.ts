// Deletion with a recovery window (step 22, T047; decisions `recovery-days`,
// `account-deletion-effect`).

/** Days during which a deleted site or account can be restored, before the daily purge erases it. */
export const RECOVERY_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a site or account deleted at `deletedAt` is erased for good. */
export function purgeDateOf(deletedAt: Date | string): Date {
  return new Date(new Date(deletedAt).getTime() + RECOVERY_DAYS * DAY_MS);
}

/** Whether something deleted at `deletedAt` can still be restored at `now`. */
export function isRestorable(deletedAt: Date | string, now: Date = new Date()): boolean {
  return now.getTime() < purgeDateOf(deletedAt).getTime();
}

/** Deleted before this date at `now`: past the recovery window, to purge. */
export function purgeCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - RECOVERY_DAYS * DAY_MS);
}

/** `code` of the 403 a deleted account's login gets, with its `purgeAt`. */
export const ACCOUNT_DELETED_CODE = 'account-deleted';

export const DELETION_MESSAGES = {
  accountDeleted: `Ce compte a été supprimé. Vous pouvez le restaurer avec ses sites pendant ${RECOVERY_DAYS} jours après la suppression.`,
  passwordRequired: 'Saisissez votre mot de passe pour confirmer la suppression.',
  wrongPassword: 'Mot de passe incorrect.',
  restoreExpired:
    'Le délai de récupération de ce site est dépassé : il ne peut plus être restauré.',
  accountRestoreExpired:
    'Le délai de récupération de ce compte est dépassé : il ne peut plus être restauré.',
} as const;

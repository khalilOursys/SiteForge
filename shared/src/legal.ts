// Legal documents (step 18, T026): the version of the CGU and privacy policy a new client accepts.

/**
 * Version of the CGU and the privacy policy shown at sign-up. The sign-up form sends it and the
 * API stores it with the acceptance date, so we know which text each client accepted. The current
 * texts are drafts awaiting the lawyer's review (T066, decision `lawyer-review`): bump this when
 * the reviewed texts replace them, or whenever their content changes.
 */
export const TERMS_VERSION = '2026-12-03-projet';

export const TERMS_MESSAGES = {
  required: 'Vous devez accepter les CGU et la Politique de confidentialité pour créer un compte.',
  outdated:
    'Les CGU ou la Politique de confidentialité ont changé. Rechargez la page, relisez-les puis acceptez-les.',
} as const;

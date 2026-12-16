// The contact form's rules without zod (step 38, T072): the generated sites' platform script
// (`frontend/src/site-runtime/`) checks the form in the visitor's browser with them, and stays
// small. `contactMessageSchema` (`contact.ts`) uses the same limits and French messages and remains
// the authority on the server. Exported alone as `@siteforge/shared/contact-rules`.

export const CONTACT_LIMITS = {
  nameMax: 100,
  emailMax: 254,
  messageMin: 10,
  messageMax: 2000,
} as const;

/** The French messages visitors see. */
export const CONTACT_MESSAGES = {
  nameRequired: 'Indiquez votre nom.',
  nameTooLong: `Votre nom ne doit pas dépasser ${CONTACT_LIMITS.nameMax} caractères.`,
  emailTooLong: 'Adresse e-mail trop longue.',
  emailInvalid: 'Adresse e-mail invalide.',
  messageTooShort: `Votre message doit contenir au moins ${CONTACT_LIMITS.messageMin} caractères.`,
  messageTooLong: `Votre message ne doit pas dépasser ${CONTACT_LIMITS.messageMax} caractères.`,
  sent: 'Merci, votre message a bien été envoyé.',
  sendFailed: 'L’envoi a échoué. Réessayez dans un instant.',
  preview: 'Aperçu : le formulaire est valide, mais aucun message n’est envoyé depuis l’éditeur.',
  /** A copy of the site exported from SiteForge (step 31): no server to send to. */
  mailApp: 'Votre messagerie s’ouvre avec votre message : il ne vous reste qu’à l’envoyer.',
  noEmail: 'Ce site n’indique pas d’adresse e-mail : contactez-nous par téléphone.',
  mailSubject: 'Message depuis le site',
} as const;

/** A plain e-mail check for the browser (the server's zod check is stricter). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export type ContactField = 'name' | 'email' | 'message';

/** The problems of a contact message, by field, in the form's order; empty when it can be sent. */
export function contactMessageErrors(input: {
  name: string;
  email: string;
  message: string;
}): { field: ContactField; message: string }[] {
  const errors: { field: ContactField; message: string }[] = [];
  if (!input.name.trim()) errors.push({ field: 'name', message: CONTACT_MESSAGES.nameRequired });
  else if (input.name.length > CONTACT_LIMITS.nameMax) {
    errors.push({ field: 'name', message: CONTACT_MESSAGES.nameTooLong });
  }
  if (input.email.length > CONTACT_LIMITS.emailMax) {
    errors.push({ field: 'email', message: CONTACT_MESSAGES.emailTooLong });
  } else if (!EMAIL_PATTERN.test(input.email)) {
    errors.push({ field: 'email', message: CONTACT_MESSAGES.emailInvalid });
  }
  if (input.message.trim().length < CONTACT_LIMITS.messageMin) {
    errors.push({ field: 'message', message: CONTACT_MESSAGES.messageTooShort });
  } else if (input.message.length > CONTACT_LIMITS.messageMax) {
    errors.push({ field: 'message', message: CONTACT_MESSAGES.messageTooLong });
  }
  return errors;
}

// Contact form of a generated site (step 06, decision `contact-form-action`): a visitor's message
// is saved for the site owner. The frontend form and the public API endpoint share this schema.
// Messages are French because visitors see them.
import { z } from 'zod';

export const CONTACT_LIMITS = {
  nameMax: 100,
  emailMax: 254,
  messageMin: 10,
  messageMax: 2000,
} as const;

export const contactMessageSchema = z.object({
  name: z
    .string()
    .max(
      CONTACT_LIMITS.nameMax,
      `Votre nom ne doit pas dépasser ${CONTACT_LIMITS.nameMax} caractères.`,
    )
    .refine((value) => value.trim().length > 0, { message: 'Indiquez votre nom.' }),
  email: z
    .string()
    .max(CONTACT_LIMITS.emailMax, 'Adresse e-mail trop longue.')
    .pipe(z.email('Adresse e-mail invalide.')),
  message: z
    .string()
    .max(
      CONTACT_LIMITS.messageMax,
      `Votre message ne doit pas dépasser ${CONTACT_LIMITS.messageMax} caractères.`,
    )
    .refine((value) => value.trim().length >= CONTACT_LIMITS.messageMin, {
      message: `Votre message doit contenir au moins ${CONTACT_LIMITS.messageMin} caractères.`,
    }),
  /**
   * Honeypot: a field hidden from people. A bot that fills it gets a normal answer, but the
   * server drops the message.
   */
  website: z.string().max(200).optional(),
});

export type ContactMessageInput = z.infer<typeof contactMessageSchema>;

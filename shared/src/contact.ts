// Contact form of a generated site (step 06, decision `contact-form-action`): a visitor's message
// is saved for the site owner. The frontend form and the public API endpoint share this schema.
// Messages are French because visitors see them.
import { z } from 'zod';
import { CONTACT_LIMITS, CONTACT_MESSAGES } from './contact-rules.js';

export { CONTACT_LIMITS, CONTACT_MESSAGES } from './contact-rules.js';

export const contactMessageSchema = z.object({
  name: z
    .string()
    .max(CONTACT_LIMITS.nameMax, CONTACT_MESSAGES.nameTooLong)
    .refine((value) => value.trim().length > 0, { message: CONTACT_MESSAGES.nameRequired }),
  email: z
    .string()
    .max(CONTACT_LIMITS.emailMax, CONTACT_MESSAGES.emailTooLong)
    .pipe(z.email(CONTACT_MESSAGES.emailInvalid)),
  message: z
    .string()
    .max(CONTACT_LIMITS.messageMax, CONTACT_MESSAGES.messageTooLong)
    .refine((value) => value.trim().length >= CONTACT_LIMITS.messageMin, {
      message: CONTACT_MESSAGES.messageTooShort,
    }),
  /**
   * Honeypot: a field hidden from people. A bot that fills it gets a normal answer, but the
   * server drops the message.
   */
  website: z.string().max(200).optional(),
});

export type ContactMessageInput = z.infer<typeof contactMessageSchema>;

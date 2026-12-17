// Shop customer accounts (step 38, T080): the Zod schemas of the account routes
// (`/api/public/sites/:id/account/…`) and the response types. The rules and the French messages
// are in the zod-free `customer-rules.ts`.
import { z } from 'zod';
import {
  CUSTOMER_LIMITS,
  CUSTOMER_MESSAGES,
  SHOP_PRIVACY_VERSION,
  isFrenchPostalCode,
  normalizeFrenchPhone,
  normalizePostalCode,
} from './customer-rules.js';

const requiredText = (max: number, message: string) =>
  z.string({ error: message }).trim().min(1, message).max(max, CUSTOMER_MESSAGES.fieldTooLong);

const emailSchema = z
  .string({ error: CUSTOMER_MESSAGES.emailInvalid })
  .trim()
  .toLowerCase()
  .max(CUSTOMER_LIMITS.emailMax, CUSTOMER_MESSAGES.emailInvalid)
  .pipe(z.email(CUSTOMER_MESSAGES.emailInvalid));

/** Stored as « 06 12 34 56 78 ». */
const phoneSchema = z
  .string({ error: CUSTOMER_MESSAGES.phoneInvalid })
  .max(CUSTOMER_LIMITS.phoneMax, CUSTOMER_MESSAGES.phoneInvalid)
  .transform((value, ctx) => {
    const phone = normalizeFrenchPhone(value);
    if (phone) return phone;
    ctx.addIssue({ code: 'custom', message: CUSTOMER_MESSAGES.phoneInvalid });
    return z.NEVER;
  });

/** A new password (sign-up, password change). */
const newPasswordSchema = z
  .string({ error: CUSTOMER_MESSAGES.passwordRequired })
  .min(CUSTOMER_LIMITS.passwordMin, CUSTOMER_MESSAGES.passwordTooShort)
  .max(CUSTOMER_LIMITS.passwordMax, CUSTOMER_MESSAGES.passwordTooLong);

/** A password to check (login, current password): never trimmed, only bounded. */
const givenPasswordSchema = z
  .string({ error: CUSTOMER_MESSAGES.passwordRequired })
  .min(1, CUSTOMER_MESSAGES.passwordRequired)
  .max(CUSTOMER_LIMITS.passwordMax, CUSTOMER_MESSAGES.passwordTooLong);

const nameFields = {
  firstName: requiredText(CUSTOMER_LIMITS.nameMax, CUSTOMER_MESSAGES.firstNameRequired),
  lastName: requiredText(CUSTOMER_LIMITS.nameMax, CUSTOMER_MESSAGES.lastNameRequired),
};

/** `POST …/account/signup`. */
export const customerSignupSchema = z.object({
  ...nameFields,
  email: emailSchema,
  phone: phoneSchema,
  password: newPasswordSchema,
  /** The « J’accepte la politique de confidentialité » checkbox. */
  acceptPrivacy: z.literal(true, { error: CUSTOMER_MESSAGES.privacyRequired }),
  /** The version the form showed; an older one means the text changed since the page loaded. */
  privacyVersion: z.literal(SHOP_PRIVACY_VERSION, { error: CUSTOMER_MESSAGES.privacyOutdated }),
});
export type CustomerSignup = z.output<typeof customerSignupSchema>;

/** `POST …/account/login`. */
export const customerLoginSchema = z.object({
  email: emailSchema,
  password: givenPasswordSchema,
});
export type CustomerLogin = z.output<typeof customerLoginSchema>;

/** `PUT …/account/address`: the saved delivery address, the three fields together. */
export const customerAddressSchema = z.object({
  address: requiredText(CUSTOMER_LIMITS.addressMax, CUSTOMER_MESSAGES.addressRequired),
  postalCode: z
    .string({ error: CUSTOMER_MESSAGES.postalCodeInvalid })
    .max(CUSTOMER_LIMITS.postalCodeMax, CUSTOMER_MESSAGES.postalCodeInvalid)
    .refine(isFrenchPostalCode, CUSTOMER_MESSAGES.postalCodeInvalid)
    .transform(normalizePostalCode),
  city: requiredText(CUSTOMER_LIMITS.cityMax, CUSTOMER_MESSAGES.cityRequired),
});
export type CustomerAddress = z.output<typeof customerAddressSchema>;

/**
 * `PATCH …/account/details`: every field is sent. Changing the e-mail needs the current password
 * (the API answers 400 `currentPasswordRequired` without it, 403 `wrongPassword` when wrong).
 */
export const customerDetailsSchema = z.object({
  ...nameFields,
  email: emailSchema,
  phone: phoneSchema,
  currentPassword: givenPasswordSchema.optional(),
});
export type CustomerDetails = z.output<typeof customerDetailsSchema>;

/** `PUT …/account/password`. With a temporary password, the current one is that password. */
export const customerPasswordSchema = z
  .object({
    currentPassword: givenPasswordSchema,
    newPassword: newPasswordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: CUSTOMER_MESSAGES.newPasswordSame,
    path: ['newPassword'],
  });
export type CustomerPasswordChange = z.output<typeof customerPasswordSchema>;

/** `POST …/account/password-reset` (« Mot de passe oublié ? », step 28). */
export const customerResetRequestSchema = z.object({ email: emailSchema });

/** `POST …/account/password-reset/confirm`: the token of the e-mailed link and the new password. */
export const customerResetSchema = z.object({
  token: z
    .string({ error: CUSTOMER_MESSAGES.resetInvalid })
    .regex(/^[A-Za-z0-9_-]{43}$/, CUSTOMER_MESSAGES.resetInvalid),
  password: newPasswordSchema,
});
export type CustomerReset = z.output<typeof customerResetSchema>;

/** `DELETE …/account` (« Supprimer mon compte »). */
export const customerDeleteSchema = z.object({ password: givenPasswordSchema });

// ---------------------------------------------------------------------------------------------
// Responses

export interface ShopCustomerAddress {
  address: string;
  postalCode: string;
  city: string;
}

/** The logged-in customer, as « Mon compte » shows it. Never the password hash. */
export interface ShopCustomerAccount {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  /** null until the customer saves one. */
  address: ShopCustomerAddress | null;
  /** True after the owner's temporary password: only the password change is open. */
  mustChangePassword: boolean;
  /** Orders placed while logged in (« Mes commandes (N) »). */
  orderCount: number;
  createdAt: string;
}

/** `POST /api/sites/:id/customers/:customerId/temporary-password`: shown once to the owner. */
export interface ShopCustomerTemporaryPassword {
  temporaryPassword: string;
}

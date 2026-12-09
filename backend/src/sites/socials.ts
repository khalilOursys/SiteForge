import { normalizeSocialUrl, socialFieldError, type SocialField } from '@siteforge/shared';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * A social field of the business info (step 38, T082): empty is fine (no link); otherwise the
 * shared rule (`socialFieldError()`: a profile address on the network's own domain, or a French
 * mobile for WhatsApp) with its French message.
 */
export function IsSocial(field: SocialField, options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isSocial',
      target: target.constructor,
      propertyName,
      options: {
        message: ({ value }) =>
          socialFieldError(field, typeof value === 'string' ? value : '') ??
          socialFieldError(field, '-') ??
          '',
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && socialFieldError(field, value) === null,
      },
    });
}

/** Transform of a profile address: trimmed and normalised (`https://`, host lowercased); '' → null. */
export const socialUrlOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const normalized = normalizeSocialUrl(value);
  return normalized === '' ? null : normalized;
};

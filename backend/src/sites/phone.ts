import { registerDecorator, type ValidationOptions } from 'class-validator';

export const INVALID_PHONE_MESSAGE =
  'Veuillez saisir un numéro de téléphone valide (ex. : 06 12 34 56 78).';

/**
 * Lenient phone check: French numbers (`06 12 34 56 78`, `+33 6 12 34 56 78`, `+33 (0)6…`,
 * `0033…`) with spaces, dots, dashes or slashes, plus any international number in `+`/`00` form
 * (overseas departments, Belgium, Switzerland…). The number is stored as typed, only trimmed.
 */
export function isValidPhone(raw: string): boolean {
  const compact = raw
    .trim()
    .replace(/\(0\)/g, '')
    .replace(/[\s.\-/()]/g, '');
  return (
    /^0[1-9]\d{8}$/.test(compact) ||
    /^(?:\+|00)33[1-9]\d{8}$/.test(compact) ||
    /^(?:\+|00)(?!33)[1-9]\d{6,14}$/.test(compact)
  );
}

export function IsPhone(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isPhone',
      target: target.constructor,
      propertyName,
      options: { message: INVALID_PHONE_MESSAGE, ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isValidPhone(value),
      },
    });
}

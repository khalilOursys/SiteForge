/**
 * Business info form rules (wizard step 4). A copy of the API's checks (backend `src/sites/dto.ts`,
 * `phone.ts` and `missingBusinessInfo()`), with the same French messages, so the form can answer
 * before the request. The API stays the authority. Moves to `shared` once it exists (step 06).
 */
import { SOCIAL_FIELDS, socialFieldError } from '@siteforge/shared';
import type { SiteProject } from '../types/builder';
import { type ApiSitePatch, toApiPack } from './api';

export const DEFAULT_SITE_NAME = 'Nouveau site';
export const NAME_MAX_LENGTH = 100;
export const ACTIVITY_MAX_LENGTH = 120;
export const DESCRIPTION_MIN_LENGTH = 20;
export const DESCRIPTION_MAX_LENGTH = 1500;
export const ADDRESS_MAX_LENGTH = 200;
export const CITY_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 30;
export const LOGO_ALT_MAX_LENGTH = 200;

/** Lenient: French numbers with separators, or any international number in +/00 form. */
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

/** French messages for every problem in the form; empty when it can be saved. */
export function validateBusinessInfo(site: SiteProject): string[] {
  const errors: string[] = [];
  const name = site.name.trim();
  const description = site.description.trim();
  const { activity, email, phone, postalCode } = site.business;

  if (!name || name === DEFAULT_SITE_NAME) errors.push('Le nom de l’entreprise est obligatoire.');
  if (!activity.trim()) errors.push('L’activité de l’entreprise est obligatoire.');
  if (!description) {
    errors.push('La description de l’entreprise est obligatoire.');
  } else if (description.length < DESCRIPTION_MIN_LENGTH) {
    errors.push(`La description doit contenir au moins ${DESCRIPTION_MIN_LENGTH} caractères.`);
  }
  if (!email.trim() && !phone.trim()) {
    errors.push('Indiquez au moins une adresse e-mail ou un numéro de téléphone.');
  }
  if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    errors.push('Veuillez saisir une adresse e-mail valide.');
  }
  if (phone.trim() && !isValidPhone(phone)) {
    errors.push('Veuillez saisir un numéro de téléphone valide (ex. : 06 12 34 56 78).');
  }
  if (postalCode.trim() && !/^\d{5}$/.test(postalCode.trim())) {
    errors.push('Le code postal doit contenir 5 chiffres.');
  }
  // Social links (step 38, T082): optional, the API's rule and messages (shared `socials.ts`).
  for (const field of SOCIAL_FIELDS) {
    const error = socialFieldError(field, site.business[field]);
    if (error) errors.push(error);
  }
  // T025: a logo needs a text alternative (read by screen readers on the published site).
  if (site.logo.url && !site.logo.alt.trim()) {
    errors.push(
      'Le texte alternatif du logo est obligatoire (ex. : « Logo de la Boulangerie Martin »).',
    );
  }
  return errors;
}

/** The whole step 4 form as a PATCH body. */
export function businessInfoPatch(site: SiteProject): ApiSitePatch {
  return {
    name: site.name.trim(),
    pack: toApiPack(site.pack),
    style: site.style,
    activity: site.business.activity.trim(),
    description: site.description.trim(),
    email: site.business.email.trim(),
    phone: site.business.phone.trim(),
    address: site.business.address.trim(),
    city: site.business.city.trim(),
    postalCode: site.business.postalCode.trim(),
    facebook: site.business.facebook.trim(),
    instagram: site.business.instagram.trim(),
    tiktok: site.business.tiktok.trim(),
    linkedin: site.business.linkedin.trim(),
    whatsapp: site.business.whatsapp.trim(),
    logoAlt: site.logo.alt.trim(),
  };
}

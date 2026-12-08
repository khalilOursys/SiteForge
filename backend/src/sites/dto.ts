import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { DOMAIN_MESSAGES } from '../domains/dto';
import type { PackType } from '../generated/prisma/client';
import { INVALID_PHONE_MESSAGE, IsPhone } from './phone';
import { IsSocial, socialUrlOrNull } from './socials';
import { PACK_TYPES, STYLE_PRESETS, type StylePreset } from './sites.types';

export const NAME_MAX_LENGTH = 100;
export const ACTIVITY_MAX_LENGTH = 120;
/** Same bounds as the wizard's description field (step 4). */
export const DESCRIPTION_MIN_LENGTH = 20;
export const DESCRIPTION_MAX_LENGTH = 1500;
export const ADDRESS_MAX_LENGTH = 200;
export const CITY_MAX_LENGTH = 100;
export const LOGO_ALT_MAX_LENGTH = 200;
/** Same bound as the plan's `tagline` in the shared schema. */
export const TAGLINE_MAX_LENGTH = 200;

export const MESSAGES = {
  nameRequired: 'Le nom de l’entreprise est obligatoire.',
  nameTooLong: `Le nom de l’entreprise ne doit pas dépasser ${NAME_MAX_LENGTH} caractères.`,
  activityRequired: 'L’activité de l’entreprise est obligatoire.',
  activityTooLong: `L’activité ne doit pas dépasser ${ACTIVITY_MAX_LENGTH} caractères.`,
  descriptionRequired: 'La description de l’entreprise est obligatoire.',
  descriptionTooShort: `La description doit contenir au moins ${DESCRIPTION_MIN_LENGTH} caractères.`,
  descriptionTooLong: `La description ne doit pas dépasser ${DESCRIPTION_MAX_LENGTH} caractères.`,
  contactRequired: 'Indiquez au moins une adresse e-mail ou un numéro de téléphone.',
  invalidEmail: 'Veuillez saisir une adresse e-mail valide.',
  addressTooLong: `L’adresse ne doit pas dépasser ${ADDRESS_MAX_LENGTH} caractères.`,
  cityTooLong: `La ville ne doit pas dépasser ${CITY_MAX_LENGTH} caractères.`,
  invalidPostalCode: 'Le code postal doit contenir 5 chiffres.',
  logoAltTooLong: `Le texte alternatif du logo ne doit pas dépasser ${LOGO_ALT_MAX_LENGTH} caractères.`,
  invalidPack: 'Pack invalide : choisissez le site vitrine ou le site e-commerce.',
  invalidStyle: 'Style visuel invalide.',
  taglineTooLong: `Le slogan ne doit pas dépasser ${TAGLINE_MAX_LENGTH} caractères.`,
  invalidColor: 'Couleur invalide : utilisez le format #rrggbb (par exemple #1d4ed8).',
  invalidAfnic: 'La confirmation des règles AFNIC doit valoir true ou false.',
} as const;

/** Trims strings; leaves anything else to the validators. */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Optional text: trimmed, and an empty string clears the field (null). */
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const trimLowerOrNull = ({ value }: { value: unknown }) => {
  const trimmed = trimOrNull({ value });
  return typeof trimmed === 'string' ? trimmed.toLowerCase() : trimmed;
};
/** Validates a required field only when the request sends it (PATCH is partial), null included. */
const sent = (_object: object, value: unknown) => value !== undefined;

/** Text fields sent with the logo file (multipart). */
export class LogoUploadDto {
  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: MESSAGES.logoAltTooLong })
  @MaxLength(LOGO_ALT_MAX_LENGTH, { message: MESSAGES.logoAltTooLong })
  alt?: string | null;
}

export class CreateSiteDto {
  @Transform(trim)
  @IsOptional()
  @IsString({ message: MESSAGES.nameRequired })
  @IsNotEmpty({ message: MESSAGES.nameRequired })
  @MaxLength(NAME_MAX_LENGTH, { message: MESSAGES.nameTooLong })
  name?: string;

  @IsIn(PACK_TYPES, { message: MESSAGES.invalidPack })
  pack: PackType;

  @IsOptional()
  @IsIn(STYLE_PRESETS, { message: MESSAGES.invalidStyle })
  style?: StylePreset;
}

/**
 * Partial update. A field left out is unchanged. Business info rules (decision
 * `business-required-fields`) are also checked on the merged site by `SitesService.update()`.
 */
export class UpdateSiteDto {
  @Transform(trim)
  @ValidateIf(sent)
  @IsString({ message: MESSAGES.nameRequired })
  @IsNotEmpty({ message: MESSAGES.nameRequired })
  @MaxLength(NAME_MAX_LENGTH, { message: MESSAGES.nameTooLong })
  name?: string;

  @IsOptional()
  @IsIn(PACK_TYPES, { message: MESSAGES.invalidPack })
  pack?: PackType;

  @IsOptional()
  @IsIn(STYLE_PRESETS, { message: MESSAGES.invalidStyle })
  style?: StylePreset;

  @Transform(trim)
  @ValidateIf(sent)
  @IsString({ message: MESSAGES.activityRequired })
  @IsNotEmpty({ message: MESSAGES.activityRequired })
  @MaxLength(ACTIVITY_MAX_LENGTH, { message: MESSAGES.activityTooLong })
  activity?: string;

  @Transform(trim)
  @ValidateIf(sent)
  @IsString({ message: MESSAGES.descriptionRequired })
  @IsNotEmpty({ message: MESSAGES.descriptionRequired })
  @MinLength(DESCRIPTION_MIN_LENGTH, { message: MESSAGES.descriptionTooShort })
  @MaxLength(DESCRIPTION_MAX_LENGTH, { message: MESSAGES.descriptionTooLong })
  description?: string;

  @Transform(trimLowerOrNull)
  @IsOptional()
  @IsEmail({}, { message: MESSAGES.invalidEmail })
  @MaxLength(254, { message: MESSAGES.invalidEmail })
  email?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsPhone()
  @MaxLength(30, { message: INVALID_PHONE_MESSAGE })
  phone?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: MESSAGES.addressTooLong })
  @MaxLength(ADDRESS_MAX_LENGTH, { message: MESSAGES.addressTooLong })
  address?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: MESSAGES.cityTooLong })
  @MaxLength(CITY_MAX_LENGTH, { message: MESSAGES.cityTooLong })
  city?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^\d{5}$/, { message: MESSAGES.invalidPostalCode })
  postalCode?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: MESSAGES.logoAltTooLong })
  @MaxLength(LOGO_ALT_MAX_LENGTH, { message: MESSAGES.logoAltTooLong })
  logoAlt?: string | null;

  // Social links (step 38, T082): an empty string clears the field.
  @Transform(socialUrlOrNull)
  @IsOptional()
  @IsSocial('facebook')
  facebook?: string | null;

  @Transform(socialUrlOrNull)
  @IsOptional()
  @IsSocial('instagram')
  instagram?: string | null;

  @Transform(socialUrlOrNull)
  @IsOptional()
  @IsSocial('tiktok')
  tiktok?: string | null;

  @Transform(socialUrlOrNull)
  @IsOptional()
  @IsSocial('linkedin')
  linkedin?: string | null;

  @Transform(trimOrNull)
  @IsOptional()
  @IsSocial('whatsapp')
  whatsapp?: string | null;

  /** The plan's tagline (Step 6 text editor, step 08). An empty string clears it. */
  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: MESSAGES.taglineTooLong })
  @MaxLength(TAGLINE_MAX_LENGTH, { message: MESSAGES.taglineTooLong })
  tagline?: string | null;

  /**
   * The domain chosen in wizard step 3 (step 09), e.g. `boulangerie-martin.fr`; `''` or null
   * clears it. Its status is not sent: the API copies the newest check from `verification_domaine`.
   */
  @Transform(trimLowerOrNull)
  @IsOptional()
  @IsString({ message: DOMAIN_MESSAGES.invalidDomain })
  @MaxLength(80, { message: DOMAIN_MESSAGES.invalidDomain })
  domain?: string | null;

  /** The AFNIC eligibility acknowledgement (only kept for a .fr domain). */
  @IsOptional()
  @IsBoolean({ message: MESSAGES.invalidAfnic })
  afnicAcknowledged?: boolean;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** `PATCH /api/sites/:id/palette` (T016): the three colors, all required, as `#rrggbb`. */
export class UpdatePaletteDto {
  @Transform(lower)
  @IsString({ message: MESSAGES.invalidColor })
  @Matches(HEX_COLOR, { message: MESSAGES.invalidColor })
  primary: string;

  @Transform(lower)
  @IsString({ message: MESSAGES.invalidColor })
  @Matches(HEX_COLOR, { message: MESSAGES.invalidColor })
  secondary: string;

  @Transform(lower)
  @IsString({ message: MESSAGES.invalidColor })
  @Matches(HEX_COLOR, { message: MESSAGES.invalidColor })
  accent: string;
}

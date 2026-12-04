import { Transform } from 'class-transformer';
import { DELETION_MESSAGES, TERMS_MESSAGES, TERMS_VERSION } from '@siteforge/shared';
import { Equals, IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/** Decision `password-min-length`. */
export const PASSWORD_MIN_LENGTH = 8;
/** Caps the work Argon2 does on a hostile input. */
export const PASSWORD_MAX_LENGTH = 128;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Emails are stored and looked up trimmed and lowercased (schema comment on `Client.email`). */
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(trim)
  @IsString({ message: 'Le nom est obligatoire.' })
  @IsNotEmpty({ message: 'Le nom est obligatoire.' })
  @MaxLength(100, { message: 'Le nom ne doit pas dépasser 100 caractères.' })
  name: string;

  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Veuillez saisir une adresse e-mail valide.' })
  @MaxLength(254, { message: 'Veuillez saisir une adresse e-mail valide.' })
  email: string;

  @IsString({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  })
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: `Le mot de passe ne doit pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`,
  })
  password: string;

  /** The « J'accepte les CGU et la Politique de confidentialité » checkbox (step 18, T026). */
  @Equals(true, { message: TERMS_MESSAGES.required })
  acceptTerms: boolean;

  /** The version the form showed; an older one means the texts changed since the page loaded. */
  @Equals(TERMS_VERSION, { message: TERMS_MESSAGES.outdated })
  termsVersion: string;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Veuillez saisir une adresse e-mail valide.' })
  @MaxLength(254, { message: 'Veuillez saisir une adresse e-mail valide.' })
  email: string;

  @IsString({ message: 'Le mot de passe est obligatoire.' })
  @IsNotEmpty({ message: 'Le mot de passe est obligatoire.' })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: 'Adresse e-mail ou mot de passe incorrect.' })
  password: string;
}

/** « Supprimer mon compte » (step 22): the password confirms it. */
export class DeleteAccountDto {
  @IsString({ message: DELETION_MESSAGES.passwordRequired })
  @IsNotEmpty({ message: DELETION_MESSAGES.passwordRequired })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: DELETION_MESSAGES.wrongPassword })
  password: string;
}

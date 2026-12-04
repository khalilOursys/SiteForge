import { Transform } from 'class-transformer';
import {
  ADMIN_MESSAGES,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '@siteforge/shared';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class AdminLoginDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: ADMIN_MESSAGES.emailInvalid })
  @MaxLength(254, { message: ADMIN_MESSAGES.emailInvalid })
  email: string;

  @IsString({ message: ADMIN_MESSAGES.passwordRequired })
  @IsNotEmpty({ message: ADMIN_MESSAGES.passwordRequired })
  @MaxLength(ADMIN_PASSWORD_MAX_LENGTH, { message: ADMIN_MESSAGES.invalidCredentials })
  password: string;
}

/** « Changer mon mot de passe » (decision `admin-accounts`): the current password is required. */
export class AdminPasswordDto {
  @IsString({ message: ADMIN_MESSAGES.currentPasswordRequired })
  @IsNotEmpty({ message: ADMIN_MESSAGES.currentPasswordRequired })
  @MaxLength(ADMIN_PASSWORD_MAX_LENGTH, { message: ADMIN_MESSAGES.currentPasswordWrong })
  currentPassword: string;

  @IsString({ message: ADMIN_MESSAGES.newPasswordTooShort })
  @MinLength(ADMIN_PASSWORD_MIN_LENGTH, { message: ADMIN_MESSAGES.newPasswordTooShort })
  @MaxLength(ADMIN_PASSWORD_MAX_LENGTH, { message: ADMIN_MESSAGES.newPasswordTooLong })
  newPassword: string;
}

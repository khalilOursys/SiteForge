import { Transform } from 'class-transformer';
import {
  ADMIN_ACTION_MESSAGES,
  ADMIN_ACTIONS,
  ADMIN_CLIENT_FILTERS,
  ADMIN_ORDER_FILTERS,
  ADMIN_MESSAGES,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_SEARCH_MAX_LENGTH,
  ADMIN_SITE_FILTERS,
  SITE_EXPORT_SOURCES,
  TRIAL_EXTENSION_MAX_DAYS,
  type AdminActionKind,
  type AdminClientFilter,
  type AdminOrderFilter,
  type AdminSiteFilter,
  type SiteExportSource,
} from '@siteforge/shared';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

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

/** A blank optional text counts as absent. */
const trimOrDrop = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};
/** `?page=2` arrives as a string; anything that isn't a whole number fails `@IsInt`. */
const toPage = ({ value }: { value: unknown }) =>
  value === undefined || value === ''
    ? undefined
    : /^\d+$/.test(String(value))
      ? Number(value)
      : value;

/** `?page=` of every admin list (1-based, `ADMIN_PAGE_SIZE` rows). */
export class AdminPageQuery {
  @IsOptional()
  @Transform(toPage)
  @IsInt({ message: ADMIN_ACTION_MESSAGES.invalidPage })
  @Min(1, { message: ADMIN_ACTION_MESSAGES.invalidPage })
  @Max(100_000, { message: ADMIN_ACTION_MESSAGES.invalidPage })
  page?: number;
}

/** The client page's orders: `?page=&status=all|<order status>` (step 49). */
export class AdminOrdersQuery extends AdminPageQuery {
  @IsOptional()
  @IsIn(ADMIN_ORDER_FILTERS, { message: ADMIN_ACTION_MESSAGES.invalidFilter })
  status?: AdminOrderFilter;
}

/** `?q=&page=`: a list with a search box. */
export class AdminSearchQuery extends AdminPageQuery {
  @IsOptional()
  @Transform(trimOrDrop)
  @IsString({ message: ADMIN_ACTION_MESSAGES.searchTooLong })
  @MaxLength(ADMIN_SEARCH_MAX_LENGTH, { message: ADMIN_ACTION_MESSAGES.searchTooLong })
  q?: string;
}

/** « Clients »: `?q=&state=all|active|deleted&page=`. */
export class AdminClientsQuery extends AdminSearchQuery {
  @IsOptional()
  @IsIn(ADMIN_CLIENT_FILTERS, { message: ADMIN_ACTION_MESSAGES.invalidFilter })
  state?: AdminClientFilter;
}

/** « Sites »: `?q=&status=all|published|draft|deleted&page=`. */
export class AdminSitesQuery extends AdminSearchQuery {
  @IsOptional()
  @IsIn(ADMIN_SITE_FILTERS, { message: ADMIN_ACTION_MESSAGES.invalidFilter })
  status?: AdminSiteFilter;
}

/** « Journal des actions »: `?action=&adminId=&target=&page=`. */
export class AdminActionsQuery extends AdminPageQuery {
  @IsOptional()
  @IsIn(ADMIN_ACTIONS, { message: ADMIN_ACTION_MESSAGES.invalidFilter })
  action?: AdminActionKind;

  @IsOptional()
  @IsUUID('all', { message: ADMIN_ACTION_MESSAGES.invalidFilter })
  adminId?: string;

  /** A client's email or name, a site's name or subdomain, or an id (or its first characters). */
  @IsOptional()
  @Transform(trimOrDrop)
  @IsString({ message: ADMIN_ACTION_MESSAGES.searchTooLong })
  @MaxLength(ADMIN_SEARCH_MAX_LENGTH, { message: ADMIN_ACTION_MESSAGES.searchTooLong })
  target?: string;
}

/** Body of unpublish, restore and export: the optional « Motif », saved in the log entry. */
export class AdminReasonDto {
  @IsOptional()
  @Transform(trimOrDrop)
  @IsString({ message: ADMIN_MESSAGES.reasonTooLong })
  @MaxLength(ADMIN_REASON_MAX_LENGTH, { message: ADMIN_MESSAGES.reasonTooLong })
  reason?: string;
}

/**
 * « Exporter » `{ reason?, source? }` (step 31): `published` (default) or `draft`, the version of a
 * showcase site to export; a shop is always exported from its published version.
 */
export class AdminSiteExportDto extends AdminReasonDto {
  @IsOptional()
  @IsIn(SITE_EXPORT_SOURCES, { message: ADMIN_ACTION_MESSAGES.exportSourceInvalid })
  source?: SiteExportSource;
}

/** « Prolonger l'essai » `{ days: 1–30, reason }`: the reason is required here. */
export class AdminExtendTrialDto {
  @IsInt({ message: ADMIN_MESSAGES.extensionDaysInvalid })
  @Min(1, { message: ADMIN_MESSAGES.extensionDaysInvalid })
  @Max(TRIAL_EXTENSION_MAX_DAYS, { message: ADMIN_MESSAGES.extensionDaysInvalid })
  days: number;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: ADMIN_MESSAGES.reasonRequired })
  @IsNotEmpty({ message: ADMIN_MESSAGES.reasonRequired })
  @MaxLength(ADMIN_REASON_MAX_LENGTH, { message: ADMIN_MESSAGES.reasonTooLong })
  reason: string;
}

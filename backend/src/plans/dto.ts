import { IsIn, IsObject, IsOptional, IsString, ValidateIf } from 'class-validator';
import { SITE_THEMES } from '@siteforge/shared';
import {
  INVALID_SECTION_MESSAGE,
  INVALID_THEME_MESSAGE,
  INVALID_VARIANT_MESSAGE,
} from './plan.service';

/**
 * `PATCH /api/sites/:id/sections/:sectionId`: the new content and/or layout variant (step 35); at
 * least one of them. The content is checked with Zod, the variant against its section type.
 */
export class UpdateSectionDto {
  @IsOptional()
  @IsObject({ message: INVALID_SECTION_MESSAGE })
  content?: Record<string, unknown>;

  @IsOptional()
  @IsString({ message: INVALID_VARIANT_MESSAGE })
  variant?: string;
}

/** `PATCH /api/sites/:id/theme` (step 35): a theme id, or null for the sector's own theme. */
export class UpdateThemeDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsIn(SITE_THEMES, { message: INVALID_THEME_MESSAGE })
  theme: string | null;
}

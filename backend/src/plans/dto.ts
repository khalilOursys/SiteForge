import { IsArray, IsIn, IsObject, IsOptional, IsString, ValidateIf } from 'class-validator';
import {
  BRAND_MESSAGES,
  FAQ_MESSAGES,
  LEGAL_MESSAGES,
  SECTION_MESSAGES,
  SITE_THEMES,
} from '@siteforge/shared';
import {
  INVALID_REASSURANCE_MESSAGE,
  INVALID_SECTION_MESSAGE,
  INVALID_MODEL_MESSAGE,
  INVALID_THEME_MESSAGE,
  INVALID_VARIANT_MESSAGE,
} from './plan.service';

/**
 * `PATCH /api/sites/:id/sections/:sectionId`: the new content, layout variant (step 35) and/or
 * section model (step 51, hero and services); at least one of them. The content is checked with
 * Zod, the variant and the model against the section's type.
 */
export class UpdateSectionDto {
  @IsOptional()
  @IsObject({ message: INVALID_SECTION_MESSAGE })
  content?: Record<string, unknown>;

  @IsOptional()
  @IsString({ message: INVALID_VARIANT_MESSAGE })
  variant?: string;

  @IsOptional()
  @IsString({ message: INVALID_MODEL_MESSAGE })
  model?: string;
}

/** `PATCH /api/sites/:id/theme` (step 35): a theme id, or null for the sector's own theme. */
export class UpdateThemeDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsIn(SITE_THEMES, { message: INVALID_THEME_MESSAGE })
  theme: string | null;
}

/**
 * `PATCH /api/sites/:id/reassurance` (step 38): the strip's 3–4 items, or null for the sector's
 * set. The items are checked with the shared Zod schema in `PlanService.updateReassurance()`.
 */
export class UpdateReassuranceDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsArray({ message: INVALID_REASSURANCE_MESSAGE })
  reassurance: unknown[] | null;
}

/**
 * `PATCH /api/sites/:id/faq` (step 38, T081): 1–12 questions, or null to remove the FAQ. Checked
 * with the shared Zod schema in `PlanService.updateFaq()`.
 */
export class UpdateFaqDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsArray({ message: FAQ_MESSAGES.invalid })
  faq: unknown[] | null;
}

/**
 * `PATCH /api/sites/:id/legal` (step 38, T081): the company details (strings, empty for « à
 * compléter »), or null to clear them. Checked field by field in `PlanService.updateLegal()`.
 */
export class UpdateLegalDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: LEGAL_MESSAGES.invalid })
  legal: Record<string, unknown> | null;
}

/**
 * `PATCH /api/sites/:id/brands` (step 38, decision `lina-home-blocks`): 1–10 partner brands, or
 * null for none. Checked with the shared Zod schema in `PlanService.updateBrands()`.
 */
export class UpdateBrandsDto {
  @ValidateIf((_dto, value) => value !== null)
  @IsArray({ message: BRAND_MESSAGES.invalid })
  brands: unknown[] | null;
}

/**
 * `POST /api/sites/:id/sections` (step 21, T043): the type of the section to add. Checked in
 * `PlanService.addSection()` (unknown, footer, already on the page).
 */
export class AddSectionDto {
  @IsString({ message: SECTION_MESSAGES.unknownType })
  type: string;
}

/**
 * `PUT /api/sites/:id/sections/order` (step 21, T043): every section id of the page once, in the
 * new order, the footer last. Checked in `PlanService.reorderSections()`.
 */
export class ReorderSectionsDto {
  @IsArray({ message: SECTION_MESSAGES.badOrder })
  @IsString({ each: true, message: SECTION_MESSAGES.badOrder })
  order: string[];
}

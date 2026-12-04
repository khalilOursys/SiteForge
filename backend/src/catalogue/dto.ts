import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CATALOGUE_LIMITS, CATALOGUE_MESSAGES } from '@siteforge/shared';

const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/**
 * Text field sent with a category or product image (multipart). Empty or missing: a default alt
 * text for a category image, 400 for a product image (decision `product-image-limits`).
 */
export class ImageUploadDto {
  @Transform(trimOrNull)
  @IsOptional()
  @IsString({ message: CATALOGUE_MESSAGES.imageAltTooLong })
  @MaxLength(CATALOGUE_LIMITS.imageAltMax, { message: CATALOGUE_MESSAGES.imageAltTooLong })
  alt?: string | null;
}

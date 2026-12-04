import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { CATALOGUE_MESSAGES } from '@siteforge/shared';
import {
  detectImageKind,
  LOGO_MAX_BYTES,
  LOGO_MESSAGES,
  sanitizeSvg,
  type ImageKind,
} from './logo-file';

/**
 * Multer limits of every image upload route (logo, category image, product image): one file of at
 * most 2 MiB (decision `logo-max-size`, also used for catalogue images per `product-images`) and a
 * few short text fields such as `alt`.
 */
export const IMAGE_UPLOAD_LIMITS = {
  fileSize: LOGO_MAX_BYTES,
  files: 1,
  fields: 5,
  fieldSize: 1024,
  parts: 6,
} as const;

/** Which formats an upload route takes, and the French message for the others. */
export interface ImageRules {
  kinds: readonly ImageKind[];
  unsupportedType: string;
}

/** Logo, category and section images: PNG, JPEG or SVG (decision `svg-policy`). */
export const DEFAULT_IMAGE_RULES: ImageRules = {
  kinds: ['png', 'jpg', 'svg'],
  unsupportedType: LOGO_MESSAGES.unsupportedType,
};

/** Product images (decision `product-image-limits`, step 23): PNG, JPEG or WebP, no SVG. */
export const PRODUCT_IMAGE_RULES: ImageRules = {
  kinds: ['png', 'jpg', 'webp'],
  unsupportedType: CATALOGUE_MESSAGES.productImageType,
};

export interface CheckedImage {
  kind: ImageKind;
  /** The bytes to store: the upload itself, or the sanitized SVG. */
  data: Buffer;
}

/**
 * The checks every uploaded image goes through before it is written: present, at most 2 MiB, one
 * of `rules.kinds` by its bytes (`detectImageKind()`), and an SVG sanitized (decision
 * `svg-policy`). Throws 400, 413 or 415 with the prototype's French messages.
 */
export function checkUploadedImage(
  file: Express.Multer.File | undefined,
  rules: ImageRules = DEFAULT_IMAGE_RULES,
): CheckedImage {
  if (!file?.buffer?.length) throw new BadRequestException(LOGO_MESSAGES.missingFile);
  // Multer already stops at the limit; this guards any other path in.
  if (file.buffer.length > LOGO_MAX_BYTES) {
    throw new PayloadTooLargeException(LOGO_MESSAGES.tooLarge);
  }
  const kind = detectImageKind(file.buffer);
  if (!kind || !rules.kinds.includes(kind)) {
    throw new UnsupportedMediaTypeException(rules.unsupportedType);
  }
  const data = kind === 'svg' ? sanitizeSvg(file.buffer) : file.buffer;
  if (!data) throw new BadRequestException(LOGO_MESSAGES.invalidSvg);
  return { kind, data };
}

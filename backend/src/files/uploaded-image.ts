import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  detectLogoKind,
  LOGO_MAX_BYTES,
  LOGO_MESSAGES,
  sanitizeSvg,
  type LogoKind,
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

export interface CheckedImage {
  kind: LogoKind;
  /** The bytes to store: the upload itself, or the sanitized SVG. */
  data: Buffer;
}

/**
 * The checks every uploaded image goes through before it is written: present, at most 2 MiB, a
 * PNG, JPEG or SVG by its bytes (`detectLogoKind()`), and an SVG sanitized (decision
 * `svg-policy`). Throws 400, 413 or 415 with the prototype's French messages.
 */
export function checkUploadedImage(file: Express.Multer.File | undefined): CheckedImage {
  if (!file?.buffer?.length) throw new BadRequestException(LOGO_MESSAGES.missingFile);
  // Multer already stops at the limit; this guards any other path in.
  if (file.buffer.length > LOGO_MAX_BYTES) {
    throw new PayloadTooLargeException(LOGO_MESSAGES.tooLarge);
  }
  const kind = detectLogoKind(file.buffer);
  if (!kind) throw new UnsupportedMediaTypeException(LOGO_MESSAGES.unsupportedType);
  const data = kind === 'svg' ? sanitizeSvg(file.buffer) : file.buffer;
  if (!data) throw new BadRequestException(LOGO_MESSAGES.invalidSvg);
  return { kind, data };
}

import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import { LOGO_MESSAGES } from './logo-file';

export const INVALID_UPLOAD_MESSAGE =
  'Envoi du fichier invalide. Réessayez avec un seul fichier PNG, JPG ou SVG.';

/**
 * Errors raised by multer (through Nest's FileInterceptor) or by busboy while reading the
 * multipart body. They are English; everything else from the route is already French.
 */
const MULTIPART_ERRORS = [
  /^Too many (parts|files|fields)$/,
  /^Field (name|value) too long$/,
  /^Field name missing$/,
  // Nest appends the field: « Unexpected file field - image ».
  /^Unexpected (file )?field/,
  /^Multipart: /,
  /^Unexpected end of form$/,
  /^Malformed part header$/,
];

/**
 * Gives the image upload routes (logo, category and product images) French messages for the
 * errors multer raises in English.
 */
@Catch(HttpException)
export class ImageUploadFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let error = exception;
    if (exception instanceof PayloadTooLargeException) {
      error = new PayloadTooLargeException(LOGO_MESSAGES.tooLarge);
    } else if (exception instanceof BadRequestException) {
      const message = (exception.getResponse() as { message?: unknown }).message;
      if (typeof message === 'string' && MULTIPART_ERRORS.some((re) => re.test(message))) {
        error = new BadRequestException(INVALID_UPLOAD_MESSAGE);
      }
    }
    res.status(error.getStatus()).json(error.getResponse());
  }
}

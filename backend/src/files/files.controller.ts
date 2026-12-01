import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { FilesService } from './files.service';

/**
 * Locked down for every file, and what makes a served SVG inert even if it were opened directly:
 * no script, no fetch, no form, no plugin (sandbox), only inline styles for the drawing.
 */
export const FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";

/**
 * Public: logos appear on published sites. Names are random UUIDs and a new upload gets a new
 * name, so a file never changes and can be cached for a year.
 */
@Public()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get('*path')
  async serve(
    // Express 5 gives the wildcard as an array of segments.
    @Param('path') path: string | string[],
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const relative = Array.isArray(path) ? path.join('/') : path;
    const file = await this.files.open(relative);
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': FILE_CSP,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    return new StreamableFile(file.stream, {
      type: file.contentType,
      length: file.size,
      disposition: 'inline',
    });
  }
}

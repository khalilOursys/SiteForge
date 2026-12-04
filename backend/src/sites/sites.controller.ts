import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { ImageUploadFilter } from '../files/image-upload.filter';
import { IMAGE_UPLOAD_LIMITS } from '../files/uploaded-image';
import { CreateSiteDto, LogoUploadDto, UpdatePaletteDto, UpdateSiteDto } from './dto';
import { SitesService } from './sites.service';
import type { SiteResponse } from './sites.types';

/** The logged-in client's sites. Another client's site answers 404, as if it didn't exist. */
@Controller('sites')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  /** 201 with a new draft site. */
  @Post()
  create(@CurrentClient() client: AuthClient, @Body() dto: CreateSiteDto): Promise<SiteResponse> {
    return this.sites.create(client.id, dto);
  }

  /** The client's sites, most recently updated first. */
  @Get()
  list(@CurrentClient() client: AuthClient): Promise<SiteResponse[]> {
    return this.sites.list(client.id);
  }

  @Get(':id')
  get(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.sites.get(client.id, id);
  }

  /**
   * Partial update: business info, name, pack, style, logo alt text, plan tagline, chosen domain
   * and AFNIC acknowledgement (step 09; the domain's status comes from the API's own checks).
   * 400 with French messages.
   */
  @Patch(':id')
  update(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateSiteDto,
  ): Promise<SiteResponse> {
    return this.sites.update(client.id, id, dto);
  }

  /** `{ primary, secondary, accent }` as `#rrggbb` (T016). 200 with the site; 400 « Couleur invalide… ». */
  @Patch(':id/palette')
  updatePalette(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdatePaletteDto,
  ): Promise<SiteResponse> {
    return this.sites.updatePalette(client.id, id, dto);
  }

  /**
   * Multipart: the file in `file` (PNG, JPG or SVG, at most 2 MB), optional `alt`. Kept in memory,
   * checked, then written under DATA_DIR. 200 with the site and its `logoUrl`; 413 too large,
   * 415 wrong type, 400 broken SVG or upload, all in French.
   */
  @Post(':id/logo')
  @HttpCode(HttpStatus.OK)
  @UseFilters(ImageUploadFilter)
  @UseInterceptors(FileInterceptor('file', { limits: IMAGE_UPLOAD_LIMITS }))
  uploadLogo(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: LogoUploadDto,
  ): Promise<SiteResponse> {
    return this.sites.setLogo(client.id, id, file, dto.alt ?? undefined);
  }

  /**
   * 204. Deletes the site with a recovery window (step 22): offline at once, restorable for
   * `RECOVERY_DAYS`, then erased with its files by the daily purge. 404 afterwards.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<void> {
    return this.sites.remove(client.id, id);
  }

  /**
   * « Restaurer » a deleted site within the recovery window (step 22): 200 with the site, back as
   * a draft; 404 « Le délai de récupération… » past the window, « Site introuvable. » otherwise.
   */
  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.sites.restore(client.id, id);
  }

  /**
   * An image for a section of the plan (multipart `file`, PNG, JPG or SVG, ≤ 2 MB). 201
   * `{ url }`; the Step 6 editor then saves it in the section's content.
   */
  @Post(':id/images')
  @UseFilters(ImageUploadFilter)
  @UseInterceptors(FileInterceptor('file', { limits: IMAGE_UPLOAD_LIMITS }))
  uploadImage(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.sites.uploadImage(client.id, id, file);
  }

  @Delete(':id/logo')
  removeLogo(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.sites.removeLogo(client.id, id);
  }
}

import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { SiteDesignSource, SiteDesignsResponse } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { DesignsService } from './designs.service';

/** A site's custom designs (step 37, T071), for its owner. Bodies are parsed with shared Zod. */
@Controller('sites/:id/designs')
export class DesignsController {
  constructor(private readonly designs: DesignsService) {}

  /** `GET /api/sites/:id/designs` → 200 `SiteDesignsResponse` (the Design tab polls it). 401; 404. */
  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteDesignsResponse> {
    return this.designs.list(client.id, id);
  }

  /**
   * `POST /api/sites/:id/designs` `{ brief?, confirm? }` → 202 `SiteDesignsResponse` with
   * `generating: true`; the design is written in the background. 400 brief too long; 401; 404;
   * 409 one is already running, or `confirm` needed from the 4th; 429 ten today.
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  request(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SiteDesignsResponse> {
    return this.designs.request(client.id, id, body);
  }

  /**
   * `POST /api/sites/:id/designs/active` `{ designId: uuid | null }` → 200 `SiteDesignsResponse`
   * (null: the sector's standard template). 400; 401; 404 not a ready design of this site.
   */
  @Post('active')
  @HttpCode(HttpStatus.OK)
  activate(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<SiteDesignsResponse> {
    return this.designs.activate(client.id, id, body);
  }

  /**
   * `GET /api/sites/:id/designs/:designId/source`: the design's `index.html` and `style.css` as
   * JSON, for the Step 6 preview frame (filled by `renderSitePage()` there). 200; 401; 404.
   */
  @Get(':designId/source')
  @Header('Cache-Control', 'private, no-store')
  source(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('designId') designId: string,
  ): Promise<SiteDesignSource> {
    return this.designs.source(client.id, id, designId);
  }
}

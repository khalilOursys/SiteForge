import { Controller, Get, Header, Param } from '@nestjs/common';
import type { SiteDesignSource } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { DesignsService } from './designs.service';

/** A site's custom designs (step 37, T071), for its owner. */
@Controller('sites/:id/designs')
export class DesignsController {
  constructor(private readonly designs: DesignsService) {}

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

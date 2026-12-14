import { Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import type { PublicSite } from '@siteforge/shared';
import type { Request } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient, Public } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import type { SiteResponse } from '../sites/sites.types';
import type { DashboardResponse } from './dashboard.types';
import { PublicSiteResolver } from './public-site.resolver';
import { PublishingService } from './publishing.service';

/** Publish and unpublish the logged-in client's site (step 13). */
@Controller('sites/:id')
export class PublishingController {
  constructor(private readonly publishing: PublishingService) {}

  /**
   * `POST /api/sites/:id/publish`: publishes the draft, or republishes (new snapshot). 200 with the
   * site (`status: 'published'`, `subdomain`, `publicUrl`); 400 when it has no plan yet; 404.
   */
  @Post('publish')
  @HttpCode(HttpStatus.OK)
  publish(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.publishing.publish(client.id, id);
  }

  /**
   * `POST /api/sites/:id/unpublish`: back to draft, offline at once; the subdomain stays reserved.
   * 200 with the site; 404.
   */
  @Post('unpublish')
  @HttpCode(HttpStatus.OK)
  unpublish(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.publishing.unpublish(client.id, id);
  }
}

/** The client dashboard (step 22, T046). */
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly publishing: PublishingService) {}

  /**
   * `GET /api/dashboard`: the client's sites, most recently updated first, each with
   * `unpublishedChanges` (published, and the draft differs from the public site). 200; 401.
   */
  @Get()
  dashboard(@CurrentClient() client: AuthClient): Promise<DashboardResponse> {
    return this.publishing.dashboard(client.id);
  }
}

/** What a published site's visitors load, found from the request's host (step 13). */
@Public()
@Controller('public')
export class PublicSiteController {
  constructor(private readonly resolver: PublicSiteResolver) {}

  /**
   * `GET /api/public/site` on `<sub>.<base>`: the published snapshot and, for a shop, its public
   * catalogue. 404 « Site introuvable. » for a draft, an unpublished site or an unknown host;
   * 503 with `code: 'site-unavailable'` and `ownerUrl` for a site blocked unpaid (T093);
   * 429 `public-site`. `req.hostname` honors X-Forwarded-Host from a trusted proxy (TRUST_PROXY).
   */
  @RateLimit('public-site')
  @Get('site')
  @Header('Cache-Control', 'no-store')
  getSite(@Req() req: Request): Promise<PublicSite> {
    return this.resolver.publicSite(req.hostname);
  }
}

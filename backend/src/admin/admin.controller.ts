import { Body, Get, HttpCode, HttpStatus, Param, Post, Query, Req, Res } from '@nestjs/common';
import type {
  AdminActionList,
  AdminClientList,
  AdminClientPage,
  AdminClientSite,
  AdminOrderDetail,
  AdminOrderRow,
  AdminOverview,
  AdminPage,
  AdminSiteList,
} from '@siteforge/shared';
import type { Response } from 'express';
import type { AccountExport } from '../account/account.service';
import { RateLimit } from '../rate-limit/rate-limit';
import { writeZip } from '../site-export/zip';
import { AdminActionsService, type AdminActor } from './admin-actions.service';
import { AdminReadService } from './admin-read.service';
import { AdminController, CurrentAdmin } from './admin.decorators';
import type { AdminRequest, AuthAdmin } from './admin.types';
import {
  AdminActionsQuery,
  AdminClientsQuery,
  AdminExtendTrialDto,
  AdminOrdersQuery,
  AdminReasonDto,
  AdminSiteExportDto,
  AdminSitesQuery,
} from './dto';

/**
 * The admin panel's screens and actions (step 40, T075), under /api/admin, admin session only.
 * Shapes in `shared/src/admin.ts`; what each screen shows in `docs/steps/admin-panel-design.md`.
 */
@AdminController()
export class AdminPanelController {
  constructor(
    private readonly read: AdminReadService,
    private readonly actions: AdminActionsService,
  ) {}

  /** « Vue d'ensemble »: the four figures, soonest purges, latest log, sign-ups, publications. */
  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.read.overview();
  }

  /** « Clients »: `?q=&state=all|active|deleted&page=`. 400 on a bad filter or page. */
  @Get('clients')
  clients(@Query() query: AdminClientsQuery): Promise<AdminClientList> {
    return this.read.listClients(query);
  }

  /** « Fiche client »: writes `client.view`, then answers. 404 « Client introuvable. ». */
  @Get('clients/:id')
  client(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Req() req: AdminRequest,
  ): Promise<AdminClientPage> {
    return this.read.clientPage(admin.id, id, req.ip);
  }

  /**
   * The client's orders, 25 per page (« Afficher les N autres »), `?status=` one status (step 49);
   * each page logged as a view.
   */
  @Get('clients/:id/orders')
  clientOrders(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Query() query: AdminOrdersQuery,
    @Req() req: AdminRequest,
  ): Promise<AdminPage<AdminOrderRow>> {
    return this.read.clientOrders(admin.id, id, query.page, query.status ?? 'all', req.ip);
  }

  /** One order of the client's sites, read-only (step 49); logged as a view before it is read. */
  @Get('clients/:id/orders/:orderId')
  clientOrder(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Param('orderId') orderId: string,
    @Req() req: AdminRequest,
  ): Promise<AdminOrderDetail> {
    return this.read.clientOrder(admin.id, id, orderId, req.ip);
  }

  /**
   * « Restaurer le compte » `{ reason? }` → 200 the client header. 409 not deleted, 404 unknown or
   * past the recovery window. Logged as `client.restore`.
   */
  @Post('clients/:id/restore')
  @HttpCode(HttpStatus.OK)
  restoreClient(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: AdminRequest,
  ): Promise<AdminClientPage['client']> {
    return this.actions.restoreClient(actorOf(admin, req, dto), id);
  }

  /**
   * « Export RGPD » `{ reason? }` → 200 the client's GDPR export as a JSON download (the same
   * document as `GET /api/me/export`). Logged as `client.export` before it is built.
   */
  @Post('clients/:id/export')
  @HttpCode(HttpStatus.OK)
  async exportClient(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccountExport> {
    const document = await this.actions.exportClient(actorOf(admin, req, dto), id);
    const day = new Date().toISOString().slice(0, 10);
    res.set(
      'Content-Disposition',
      `attachment; filename="siteforge-export-${id.slice(0, 8)}-${day}.json"`,
    );
    return document;
  }

  /** « Sites »: `?q=&status=all|published|draft|deleted&page=`. */
  @Get('sites')
  sites(@Query() query: AdminSitesQuery): Promise<AdminSiteList> {
    return this.read.listSites(query);
  }

  /**
   * « Dépublier » `{ reason? }` → 200 the site card, offline at once (subdomain kept). 409 when it
   * isn't published, 404 unknown. Logged as `site.unpublish`.
   */
  @Post('sites/:id/unpublish')
  @HttpCode(HttpStatus.OK)
  unpublishSite(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: AdminRequest,
  ): Promise<AdminClientSite> {
    return this.actions.unpublishSite(actorOf(admin, req, dto), id);
  }

  /**
   * « Restaurer le site » `{ reason? }` → 200 the site card, as a draft. 409 not deleted or its
   * account deleted, 404 unknown or past the recovery window. Logged as `site.restore`.
   */
  @Post('sites/:id/restore')
  @HttpCode(HttpStatus.OK)
  restoreSite(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminReasonDto,
    @Req() req: AdminRequest,
  ): Promise<AdminClientSite> {
    return this.actions.restoreSite(actorOf(admin, req, dto), id);
  }

  /**
   * « Prolonger l'essai » `{ days: 1–30, reason }` → 200 the site card: the trial ends `days` from
   * now, or from its current end if later (a blocked site is back at once). 400 days or reason; 409
   * no trial to extend (never published, subscription running) or site deleted; 404. Logged as
   * `site.extend-trial` (step 45, decision `billing-admin-extend`).
   */
  @Post('sites/:id/extend-trial')
  @HttpCode(HttpStatus.OK)
  extendTrial(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminExtendTrialDto,
    @Req() req: AdminRequest,
  ): Promise<AdminClientSite> {
    return this.actions.extendTrial(actorOf(admin, req, dto), id, dto.days);
  }

  /**
   * « Exporter en projet React » (Pack 1) / « Exporter la boutique » (Pack 2) `{ reason?, source? }`
   * (step 31, T061–T062, decision `export-admin-only`) → 200 a zip download,
   * `<subdomain>-site-react.zip` or `<subdomain>-boutique.zip`, one project folder inside. A
   * showcase site from its published version (`source` `published`, default) or its draft; a shop
   * from its published version only. 404 unknown site; 409 deleted, not published (shop, or
   * `published` asked), no content yet (draft); 400 bad `source` or reason; 429 after 20 an hour.
   * Logged as `site.export` `{ pack, source, reason? }` before the files are read.
   */
  @Post('sites/:id/export')
  @HttpCode(HttpStatus.OK)
  @RateLimit('admin-export')
  async exportSite(
    @CurrentAdmin() admin: AuthAdmin,
    @Param('id') id: string,
    @Body() dto: AdminSiteExportDto,
    @Req() req: AdminRequest,
    @Res() res: Response,
  ): Promise<void> {
    const prepared = await this.actions.exportSite(
      actorOf(admin, req, dto),
      id,
      dto.source ?? 'published',
    );
    // Built in memory first (a few MB), so a failure still answers a JSON error.
    const files = await prepared.build();
    res
      .status(HttpStatus.OK)
      .type('application/zip')
      .set('Content-Disposition', `attachment; filename="${prepared.fileName}"`);
    await writeZip(res, prepared.folder, files);
  }

  /** « Journal des actions »: `?action=&adminId=&target=&page=`, newest first. */
  @Get('actions')
  log(@Query() query: AdminActionsQuery): Promise<AdminActionList> {
    return this.read.listActions(query);
  }
}

function actorOf(admin: AuthAdmin, req: AdminRequest, dto: AdminReasonDto): AdminActor {
  return { adminId: admin.id, ip: req.ip, reason: dto.reason };
}

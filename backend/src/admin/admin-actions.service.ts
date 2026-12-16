import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ADMIN_ACTION_MESSAGES,
  type AdminActionDetails,
  type AdminActionKind,
  type AdminClientPage,
  type AdminClientSite,
  type SiteExportSource,
} from '@siteforge/shared';
import { AccountService, type AccountExport } from '../account/account.service';
import { AuthService } from '../auth/auth.service';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../prisma/prisma.service';
import { PublishingService } from '../publishing/publishing.service';
import { SiteExportService, type PreparedExport } from '../site-export/site-export.service';
import { SitesService } from '../sites/sites.service';
import { AdminAuditService } from './admin-audit.service';
import { AdminReadService } from './admin-read.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who acts, from where, and why (the optional « Motif »). */
export interface AdminActor {
  adminId: string;
  ip?: string;
  reason?: string;
}

/**
 * The admin panel's actions (decision `admin-actions`), each through the service a client's own
 * action uses, so the same rules hold (recovery window, offline snapshot files…), then written to
 * the log. An export is a read of the client's data, so it is logged before it runs.
 */
@Injectable()
export class AdminActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AdminAuditService,
    private readonly read: AdminReadService,
    private readonly publishing: PublishingService,
    private readonly sites: SitesService,
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly billing: BillingService,
    private readonly siteExport: SiteExportService,
  ) {}

  /** « Dépublier »: `PublishingService.unpublish()`. 409 when the site isn't online. */
  async unpublishSite(actor: AdminActor, siteId: string): Promise<AdminClientSite> {
    const site = await this.findSite(siteId);
    if (site.status !== 'published' || site.deletedAt) {
      throw new ConflictException(ADMIN_ACTION_MESSAGES.notPublished);
    }
    await this.publishing.unpublish(site.clientId, site.id);
    await this.log(actor, 'site.unpublish', site.clientId, site.id);
    return this.read.clientSite(site.id);
  }

  /**
   * « Restaurer le site »: `SitesService.restore()` (back as a draft; 404 `restoreExpired` past
   * the window). 409 when it isn't deleted, or when its account is deleted (restore that first).
   */
  async restoreSite(actor: AdminActor, siteId: string): Promise<AdminClientSite> {
    const site = await this.findSite(siteId);
    if (!site.deletedAt) throw new ConflictException(ADMIN_ACTION_MESSAGES.siteNotDeleted);
    if (site.client.deletedAt) {
      throw new ConflictException(ADMIN_ACTION_MESSAGES.accountDeletedFirst);
    }
    await this.sites.restore(site.clientId, site.id);
    await this.log(actor, 'site.restore', site.clientId, site.id);
    return this.read.clientSite(site.id);
  }

  /**
   * « Prolonger l'essai » (step 45): `BillingService.extendTrial()`. 409 when the site is deleted,
   * or has no trial to extend (never published, or a subscription runs).
   */
  async extendTrial(actor: AdminActor, siteId: string, days: number): Promise<AdminClientSite> {
    const site = await this.findSite(siteId);
    if (site.deletedAt) throw new ConflictException(ADMIN_ACTION_MESSAGES.siteDeleted);
    const trialEndsAt = await this.billing.extendTrial(site.id, days);
    if (!trialEndsAt) throw new ConflictException(ADMIN_ACTION_MESSAGES.noTrialToExtend);
    await this.log(actor, 'site.extend-trial', site.clientId, site.id, {
      days,
      trialEndsAt: trialEndsAt.toISOString(),
    });
    return this.read.clientSite(site.id);
  }

  /**
   * « Restaurer le compte »: `AuthService.restoreById()` (sites stay drafts; 404
   * `accountRestoreExpired` past the window). 409 when the account isn't deleted.
   */
  async restoreClient(actor: AdminActor, clientId: string): Promise<AdminClientPage['client']> {
    await this.read.assertClient(clientId);
    const client = await this.prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: { deletedAt: true },
    });
    if (!client.deletedAt) throw new ConflictException(ADMIN_ACTION_MESSAGES.accountNotDeleted);
    await this.auth.restoreById(clientId);
    await this.log(actor, 'client.restore', clientId, null);
    return this.read.clientSummary(clientId);
  }

  /** « Export RGPD »: the client's own export (`AccountService.export()`), logged first. */
  async exportClient(actor: AdminActor, clientId: string): Promise<AccountExport> {
    await this.read.assertClient(clientId);
    const sites = await this.prisma.site.count({ where: { clientId, deletedAt: null } });
    await this.log(actor, 'client.export', clientId, null, { sites });
    return this.account.export(clientId);
  }

  /**
   * « Exporter en projet React » / « Exporter la boutique » (step 31, T061–T062): every check of
   * `SiteExportService.prepare()` (404, 409), then `site.export` is logged with the pack and the
   * version, **before** the files are read, like the GDPR export. The caller builds and sends the zip.
   */
  async exportSite(
    actor: AdminActor,
    siteId: string,
    source: SiteExportSource,
  ): Promise<PreparedExport> {
    const { id } = await this.findSite(siteId);
    const site = await this.prisma.site.findUniqueOrThrow({ where: { id } });
    const prepared = await this.siteExport.prepare(site, source);
    await this.log(actor, 'site.export', site.clientId, site.id, {
      pack: prepared.pack,
      source: prepared.source,
    });
    return prepared;
  }

  /** A site with its owner's deletion date; 404 « Site introuvable. » (also a malformed id). */
  private async findSite(siteId: string) {
    const site = UUID_PATTERN.test(siteId)
      ? await this.prisma.site.findUnique({
          where: { id: siteId },
          select: {
            id: true,
            clientId: true,
            status: true,
            deletedAt: true,
            client: { select: { deletedAt: true } },
          },
        })
      : null;
    if (!site) throw new NotFoundException(ADMIN_ACTION_MESSAGES.siteNotFound);
    return site;
  }

  private async log(
    actor: AdminActor,
    action: Exclude<AdminActionKind, 'admin.login' | 'admin.password' | 'client.view'>,
    clientId: string,
    siteId: string | null,
    extra: Pick<AdminActionDetails, 'sites' | 'days' | 'trialEndsAt' | 'pack' | 'source'> = {},
  ): Promise<void> {
    const details = { ...(actor.reason ? { reason: actor.reason } : {}), ...extra };
    await this.audit.log({
      adminId: actor.adminId,
      action,
      clientId,
      siteId,
      details: Object.keys(details).length > 0 ? details : undefined,
      ip: actor.ip,
    });
  }
}

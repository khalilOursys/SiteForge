import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { purgeCutoff } from '@siteforge/shared';
import { BillingDeletionService } from '../billing/billing-deletion.service';
import { ExtraDesignsService } from '../billing/extra-designs.service';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';

export interface PurgeResult {
  /** Sites erased on their own (deleted with « Supprimer »). */
  sites: number;
  /** Accounts erased, with all their sites. */
  accounts: number;
  /** Sites erased with those accounts. */
  accountSites: number;
}

/**
 * The end of the recovery window (step 22, T047, decision `recovery-days`): once a day, erases the
 * sites and accounts deleted more than `RECOVERY_DAYS` ago. Rows go by cascade (pages, sections,
 * catalogue, orders, contact messages, sessions), then each site's folders under DATA_DIR (logo,
 * section, category and product images). Logs counts only, never names, emails or ids.
 * A subscription still running at Stripe is ended first (step 45); when Stripe doesn't answer and it
 * would renew, that site or account waits for the next day.
 * Backups keep the data until they rotate out (decision `backup-erasure`).
 */
@Injectable()
export class DeletionPurgeService {
  private readonly logger = new Logger(DeletionPurgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly billing: BillingDeletionService,
    private readonly extra: ExtraDesignsService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'deletion-purge' })
  async runDaily(): Promise<void> {
    try {
      const missed = await this.billing.cancelMissed();
      if (missed > 0) this.logger.log(`${missed} subscription(s) of deleted sites cancelled`);
      // Extra AI designs Stripe didn't take yet go on their subscription's next invoice (step 47).
      await this.extra.pushAllPending();
      await this.purge();
    } catch (error) {
      this.logger.error(
        `Purge failed: ${error instanceof Error ? error.constructor.name : 'unknown error'}`,
      );
    }
  }

  /** Erases what was deleted before `now - RECOVERY_DAYS`. `now` lets tests move the clock. */
  async purge(now: Date = new Date()): Promise<PurgeResult> {
    const cutoff = purgeCutoff(now);

    const sites = await this.prisma.site.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true },
    });
    let purgedSites = 0;
    for (const { id } of sites) {
      if (!(await this.billing.beforePurge({ siteId: id }))) continue;
      // deleteMany: a site removed meanwhile (with its account) isn't an error.
      await this.prisma.site.deleteMany({ where: { id } });
      await this.files.removeSiteFiles(id);
      purgedSites += 1;
    }

    const accounts = await this.prisma.client.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true, sites: { select: { id: true } } },
    });
    let purgedAccounts = 0;
    let accountSites = 0;
    for (const account of accounts) {
      if (!(await this.billing.beforePurge({ clientId: account.id }))) continue;
      await this.prisma.client.deleteMany({ where: { id: account.id } });
      for (const site of account.sites) await this.files.removeSiteFiles(site.id);
      purgedAccounts += 1;
      accountSites += account.sites.length;
    }

    const result = { sites: purgedSites, accounts: purgedAccounts, accountSites };
    this.logger.log(
      `Purge: ${result.sites} site(s), ${result.accounts} account(s) with ${result.accountSites} site(s) erased`,
    );
    return result;
  }
}

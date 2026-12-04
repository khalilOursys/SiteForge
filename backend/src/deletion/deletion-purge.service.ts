import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { purgeCutoff } from '@siteforge/shared';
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
 * Backups keep the data until they rotate out (decision `backup-erasure`).
 */
@Injectable()
export class DeletionPurgeService {
  private readonly logger = new Logger(DeletionPurgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'deletion-purge' })
  async runDaily(): Promise<void> {
    try {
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
    for (const { id } of sites) {
      // deleteMany: a site removed meanwhile (with its account) isn't an error.
      await this.prisma.site.deleteMany({ where: { id } });
      await this.files.removeSiteFiles(id);
    }

    const accounts = await this.prisma.client.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true, sites: { select: { id: true } } },
    });
    let accountSites = 0;
    for (const account of accounts) {
      await this.prisma.client.deleteMany({ where: { id: account.id } });
      for (const site of account.sites) await this.files.removeSiteFiles(site.id);
      accountSites += account.sites.length;
    }

    const result = { sites: sites.length, accounts: accounts.length, accountSites };
    this.logger.log(
      `Purge: ${result.sites} site(s), ${result.accounts} account(s) with ${result.accountSites} site(s) erased`,
    );
    return result;
  }
}

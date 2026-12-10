import { createHash } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DESIGN_MESSAGES, type SiteDesignFiles, type SiteDesignSource } from '@siteforge/shared';
import type { Site } from '../generated/prisma/client';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { readSnapshotDesign, type SnapshotDesign } from '../publishing/published-snapshot';
import { SitesService } from '../sites/sites.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Designs whose files stay in memory: they never change once written (decision `design-storage`). */
const FILES_CACHE_SIZE = 64;

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * The custom designs of a site (step 37, T071, decisions `site-design-files`, `design-storage`):
 * the active design of a draft, the files of a design (for the published page and the Step 6
 * preview), and in part C their generation.
 */
@Injectable()
export class DesignsService {
  private readonly logger = new Logger(DesignsService.name);
  private readonly cache = new Map<string, SiteDesignFiles>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly sites: SitesService,
  ) {}

  /**
   * The draft's design (`site.active_design_id`), as a snapshot points to it; null for the
   * standard template, or a design that isn't ready (never set active that way).
   */
  async activeDesign(site: Pick<Site, 'id' | 'activeDesignId'>): Promise<SnapshotDesign | null> {
    if (!site.activeDesignId) return null;
    const row = await this.prisma.siteDesign.findFirst({
      where: { id: site.activeDesignId, siteId: site.id, status: 'ready' },
    });
    return row ? readSnapshotDesign(row) : null;
  }

  /**
   * A design's two files, read once and kept in memory. Null when they are missing or their hash
   * isn't the one saved (logged): the page then shows the standard template rather than nothing.
   */
  async filesOf(design: SnapshotDesign): Promise<SiteDesignFiles | null> {
    const cached = this.cache.get(design.id);
    if (cached) return cached;
    let files: SiteDesignFiles;
    try {
      files = await this.files.readDesign(design);
    } catch {
      this.logger.error(`Files of the design ${design.id} are missing`);
      return null;
    }
    if (sha256(files.html) !== design.htmlHash || sha256(files.css) !== design.cssHash) {
      this.logger.error(`Files of the design ${design.id} do not match their hashes`);
      return null;
    }
    this.cache.set(design.id, files);
    if (this.cache.size > FILES_CACHE_SIZE) {
      this.cache.delete(this.cache.keys().next().value as string);
    }
    return files;
  }

  /**
   * `GET /api/sites/:id/designs/:designId/source`: a ready design's files for the owner's Step 6
   * preview frame (never served raw, decision `design-storage`). 404 for another client's site, an
   * unknown, failed or running design, or missing files.
   */
  async source(clientId: string, siteId: string, designId: string): Promise<SiteDesignSource> {
    const site = await this.sites.findOwned(clientId, siteId);
    if (!UUID.test(designId)) throw new NotFoundException(DESIGN_MESSAGES.notFound);
    const row = await this.prisma.siteDesign.findFirst({
      where: { id: designId.toLowerCase(), siteId: site.id, status: 'ready' },
    });
    const design = row && readSnapshotDesign(row);
    const files = design && (await this.filesOf(design));
    if (!files) throw new NotFoundException(DESIGN_MESSAGES.notFound);
    return { id: row.id, html: files.html, css: files.css };
  }
}

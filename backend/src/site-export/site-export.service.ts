import { resolve } from 'node:path';
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ADMIN_ACTION_MESSAGES,
  DEFAULT_TEMPLATE,
  readSocials,
  resolvePlanDesign,
  type SiteExportPack,
  type SiteExportSource,
} from '@siteforge/shared';
import { DesignsService } from '../designs/designs.service';
import type { Site } from '../generated/prisma/client';
import { FILES_URL_PREFIX, FilesService } from '../files/files.service';
import { PlanService } from '../plans/plan.service';
import { PrismaService } from '../prisma/prisma.service';
import { readSnapshot, type PublishedSnapshot } from '../publishing/published-snapshot';
import { DEFAULT_EXPORT_SOURCE_DIR, type ExportFile } from './export-sources';
import { exportPackageName, pack1ExportFiles, type Pack1ExportSite } from './pack1-export';
import { pack2ExportFiles } from './pack2-export';
import { collectSiteData } from './site-data';

/** An export whose checks passed: what the log records, then `build()` makes the files. */
export interface PreparedExport {
  pack: SiteExportPack;
  source: SiteExportSource;
  /** The zip's name (`<subdomain>-site-react.zip`, `<subdomain>-boutique.zip`). */
  fileName: string;
  /** The folder the zip unpacks into: the file name without `.zip`. */
  folder: string;
  build: () => Promise<ExportFile[]>;
}

/** `Les Blés d'Or` → `les-bles-d-or`: the subdomain, or the name of a site never published. */
export function exportSlug(name: string): string {
  return exportPackageName(name.normalize('NFD').replace(/[̀-ͯ]/g, '')).replace(/-site$/, '');
}

/**
 * The platform admin's site export (step 31, T061–T062, decision `export-admin-only`). A showcase
 * site (Pack 1) becomes the React project of `pack1ExportFiles()`, from its published version or,
 * if the admin chooses, its draft (as Step 6 shows it). A shop (Pack 2) becomes the whole
 * application locked to it (`pack2ExportFiles()`), which serves the published version: it must be
 * published. `prepare()` makes every check first, so the admin action is logged only for an export
 * that will be built.
 */
@Injectable()
export class SiteExportService {
  private readonly logger = new Logger(SiteExportService.name);
  private readonly sourceDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanService,
    private readonly designs: DesignsService,
    private readonly files: FilesService,
    config: ConfigService,
  ) {
    this.sourceDir = resolve(
      config.get<string>('EXPORT_SOURCE_DIR')?.trim() || DEFAULT_EXPORT_SOURCE_DIR,
    );
  }

  /**
   * 409 for a deleted site, a shop or `published` source that isn't online, a draft never
   * generated. `source` is the Pack 1 choice; a shop is always exported from its published version.
   */
  async prepare(site: Site, source: SiteExportSource): Promise<PreparedExport> {
    if (site.deletedAt) throw new ConflictException(ADMIN_ACTION_MESSAGES.siteDeleted);
    const readFile = (path: string) => this.files.readStored(path);

    if (site.pack === 'ecommerce') {
      const snapshot = this.publishedSnapshot(site);
      if (!snapshot || !site.subdomain) {
        throw new ConflictException(ADMIN_ACTION_MESSAGES.exportShopNotPublished);
      }
      const subdomain = site.subdomain;
      const folder = `${exportSlug(subdomain)}-boutique`;
      return {
        pack: 'pack2',
        source: 'published',
        fileName: `${folder}.zip`,
        folder,
        build: async () =>
          pack2ExportFiles(
            this.sourceDir,
            { subdomain, data: await collectSiteData(this.prisma, site.id) },
            readFile,
          ),
      };
    }

    const content =
      source === 'published' ? await this.publishedContent(site) : await this.draftContent(site);
    const folder = `${exportSlug(site.subdomain ?? site.name)}-site-react`;
    return {
      pack: 'pack1',
      source,
      fileName: `${folder}.zip`,
      folder,
      build: () => pack1ExportFiles(this.sourceDir, content, readFile),
    };
  }

  /** The published snapshot; null when the site isn't online. 500 when it can't be read. */
  private publishedSnapshot(site: Site): PublishedSnapshot | null {
    if (site.status !== 'published' || !site.publishedSnapshot) return null;
    const snapshot = readSnapshot(site.publishedSnapshot);
    if (!snapshot) {
      this.logger.error(`Published snapshot of site ${site.id} is unreadable`);
      throw new InternalServerErrorException();
    }
    return snapshot;
  }

  /** What the published site shows (as `publishedContent()` of the public pages). */
  private async publishedContent(site: Site): Promise<Pack1ExportSite> {
    const snapshot = this.publishedSnapshot(site);
    if (!snapshot) throw new ConflictException(ADMIN_ACTION_MESSAGES.exportNotPublished);
    const plan = resolvePlanDesign(snapshot.plan, site);
    return {
      name: exportSlug(site.subdomain ?? site.name),
      plan,
      logoUrl: snapshot.logoPath ? `${FILES_URL_PREFIX}${snapshot.logoPath}` : null,
      logoAlt: snapshot.logoPath ? snapshot.logoAlt || `Logo de ${plan.businessName}` : null,
      domain: snapshot.domain,
      ...(snapshot.socials ? { socials: snapshot.socials } : {}),
      templateId: DEFAULT_TEMPLATE,
      design: snapshot.design ? await this.designs.filesOf(snapshot.design) : null,
      origin: originOf(snapshot.domain),
    };
  }

  /** The draft as Step 6 shows it: the plan's rows, the logo, the active custom design. */
  private async draftContent(site: Site): Promise<Pack1ExportSite> {
    const stored = await this.plans.loadPlan(site.id);
    if (!stored) throw new ConflictException(ADMIN_ACTION_MESSAGES.exportNoContent);
    const plan = resolvePlanDesign(stored, site);
    const design = await this.designs.activeDesign(site);
    const socials = readSocials(site);
    return {
      name: exportSlug(site.subdomain ?? site.name),
      plan,
      logoUrl: site.logoPath ? `${FILES_URL_PREFIX}${site.logoPath}` : null,
      logoAlt: site.logoPath ? site.logoAlt || `Logo de ${plan.businessName}` : null,
      domain: site.fullDomain,
      ...(socials && Object.keys(socials).length > 0 ? { socials } : {}),
      templateId: DEFAULT_TEMPLATE,
      design: design ? await this.designs.filesOf(design) : null,
      origin: originOf(site.fullDomain),
    };
  }
}

/**
 * The exported site's address for Open Graph: the domain the client chose (where they will most
 * likely host it), else none. Never the platform's subdomain, which the export leaves.
 */
function originOf(domain: string | null): string | null {
  return domain ? `https://${domain}` : null;
}

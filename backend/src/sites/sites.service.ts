import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { domainPolicyError, parseDomain } from '@siteforge/shared';
import { DOMAIN_MESSAGES } from '../domains/dto';
import type { Prisma, Site } from '../generated/prisma/client';
import { FilesService } from '../files/files.service';
import { detectLogoKind, LOGO_MAX_BYTES, LOGO_MESSAGES, sanitizeSvg } from '../files/logo-file';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSiteDto, MESSAGES, UpdatePaletteDto, UpdateSiteDto } from './dto';
import {
  DEFAULT_SITE_NAME,
  STYLE_PALETTES,
  type SitePalette,
  type SiteResponse,
  type StylePreset,
} from './sites.types';

export const SITE_NOT_FOUND_MESSAGE = 'Site introuvable.';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fields of the business info form. Sending any of them triggers the whole-form check. */
const BUSINESS_FIELDS = [
  'activity',
  'description',
  'email',
  'phone',
  'address',
  'city',
  'postalCode',
] as const;

/**
 * Decision `business-required-fields`: name, activity and description, plus at least one of
 * email or phone. Returns the French messages of what's missing (empty when complete).
 * Step 07 can reuse it to refuse generation on an incomplete site.
 */
export function missingBusinessInfo(
  site: Pick<Site, 'name' | 'activity' | 'description' | 'email' | 'phone'>,
): string[] {
  const missing: string[] = [];
  if (!site.name?.trim()) missing.push(MESSAGES.nameRequired);
  if (!site.activity?.trim()) missing.push(MESSAGES.activityRequired);
  if (!site.description?.trim()) missing.push(MESSAGES.descriptionRequired);
  if (!site.email?.trim() && !site.phone?.trim()) missing.push(MESSAGES.contactRequired);
  return missing;
}

export function toSiteResponse(site: Site): SiteResponse {
  return {
    id: site.id,
    name: site.name,
    pack: site.pack,
    status: site.status,
    style: site.style,
    palette: site.palette as unknown as SitePalette,
    activity: site.activity,
    description: site.description,
    phone: site.phone,
    email: site.email,
    address: site.address,
    city: site.city,
    postalCode: site.postalCode,
    logoAlt: site.logoAlt,
    logoUrl: site.logoPath ? `/api/files/${site.logoPath}` : null,
    domain: site.fullDomain,
    domainStatus: site.domainStatus,
    domainCheckedAt: site.domainCheckedAt,
    afnicAcknowledged: site.afnicAcknowledged,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  };
}

@Injectable()
export class SitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async create(clientId: string, dto: CreateSiteDto): Promise<SiteResponse> {
    const style: StylePreset = dto.style ?? 'moderne';
    const site = await this.prisma.site.create({
      data: {
        clientId,
        name: dto.name ?? DEFAULT_SITE_NAME,
        pack: dto.pack,
        style,
        palette: { ...STYLE_PALETTES[style] },
      },
    });
    return toSiteResponse(site);
  }

  async list(clientId: string): Promise<SiteResponse[]> {
    const sites = await this.prisma.site.findMany({
      where: { clientId },
      orderBy: { updatedAt: 'desc' },
    });
    return sites.map(toSiteResponse);
  }

  async get(clientId: string, siteId: string): Promise<SiteResponse> {
    return toSiteResponse(await this.findOwned(clientId, siteId));
  }

  async update(clientId: string, siteId: string, dto: UpdateSiteDto): Promise<SiteResponse> {
    const current = await this.findOwned(clientId, siteId);

    // Only the fields the request sent (undefined = unchanged; null = cleared).
    const changes = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as UpdateSiteDto;

    // The business info form is saved as a whole: once any of its fields is sent, the merged site
    // must be complete. Name, style or pack alone can still change on a draft without it.
    if (BUSINESS_FIELDS.some((field) => field in changes)) {
      const missing = missingBusinessInfo({ ...current, ...changes });
      if (missing.length > 0) throw new BadRequestException(missing);
    }

    const { domain, ...columns } = changes;
    const data: Prisma.SiteUpdateInput = { ...columns };
    // The style's palette until the logo palette replaces it (step 08).
    if (changes.style && changes.style !== current.style) {
      data.palette = { ...STYLE_PALETTES[changes.style] };
    }
    if (domain !== undefined) Object.assign(data, await this.domainColumns(domain));
    // The AFNIC acknowledgement only means something for a .fr domain.
    const tld = domain !== undefined ? (data.domainTld as string | null) : current.domainTld;
    if (tld !== '.fr' && (domain !== undefined || 'afnicAcknowledged' in changes)) {
      data.afnicAcknowledged = false;
    }

    const site = await this.prisma.site.update({ where: { id: current.id }, data });
    return toSiteResponse(site);
  }

  /**
   * Columns for the chosen domain (step 09). The status is never taken from the client: it's the
   * newest `verification_domaine` row of that domain (live checks only; null when there is none,
   * e.g. after a simulated check). 400 « Nom de domaine invalide… », or the AFNIC message for a
   * forbidden .fr name, like the check route.
   */
  private async domainColumns(domain: string | null) {
    if (domain === null) {
      return {
        domainLabel: null,
        domainTld: null,
        fullDomain: null,
        domainStatus: null,
        domainCheckedAt: null,
      };
    }
    const parsed = parseDomain(domain);
    if (!parsed) throw new BadRequestException([DOMAIN_MESSAGES.invalidDomain]);
    const policyError = domainPolicyError(parsed.label, parsed.tld);
    if (policyError) throw new BadRequestException([policyError]);
    const latest = await this.prisma.domainCheck.findFirst({
      where: { domain: parsed.domain },
      orderBy: { checkedAt: 'desc' },
      select: { status: true, checkedAt: true },
    });
    return {
      domainLabel: parsed.label,
      domainTld: parsed.tld,
      fullDomain: parsed.domain,
      domainStatus: latest?.status ?? null,
      domainCheckedAt: latest?.checkedAt ?? null,
    };
  }

  /**
   * Replaces the site's palette (T016; also the logo palette accepted in Step 6, T013). The DTO
   * already checked the three `#rrggbb` colors. The plan reads its palette from the site, so the
   * preview and the next generation both use it.
   */
  async updatePalette(
    clientId: string,
    siteId: string,
    dto: UpdatePaletteDto,
  ): Promise<SiteResponse> {
    const current = await this.findOwned(clientId, siteId);
    const palette = {
      primary: dto.primary,
      secondary: dto.secondary,
      accent: dto.accent,
    } satisfies SitePalette;
    const site = await this.prisma.site.update({ where: { id: current.id }, data: { palette } });
    return toSiteResponse(site);
  }

  /**
   * Stores a new logo (T006): type from the magic bytes, SVG sanitized (decision `svg-policy`),
   * then the database points to it and the previous file is deleted.
   */
  async setLogo(
    clientId: string,
    siteId: string,
    file: Express.Multer.File | undefined,
    alt: string | undefined,
  ): Promise<SiteResponse> {
    if (!file?.buffer?.length) throw new BadRequestException(LOGO_MESSAGES.missingFile);
    const current = await this.findOwned(clientId, siteId);
    // Multer already stops at the limit; this guards any other path in.
    if (file.buffer.length > LOGO_MAX_BYTES) {
      throw new PayloadTooLargeException(LOGO_MESSAGES.tooLarge);
    }
    const kind = detectLogoKind(file.buffer);
    if (!kind) throw new UnsupportedMediaTypeException(LOGO_MESSAGES.unsupportedType);
    const data = kind === 'svg' ? sanitizeSvg(file.buffer) : file.buffer;
    if (!data) throw new BadRequestException(LOGO_MESSAGES.invalidSvg);

    const logoPath = await this.files.saveLogo(current.id, kind, data);
    let site: Site;
    try {
      site = await this.prisma.site.update({
        where: { id: current.id },
        data: { logoPath, logoAlt: alt || current.logoAlt || `Logo de ${current.name}` },
      });
    } catch (error) {
      await this.files.remove(logoPath);
      throw error;
    }
    if (current.logoPath && current.logoPath !== logoPath)
      await this.files.remove(current.logoPath);
    return toSiteResponse(site);
  }

  /** Removes the logo and its file. */
  async removeLogo(clientId: string, siteId: string): Promise<SiteResponse> {
    const current = await this.findOwned(clientId, siteId);
    const site = await this.prisma.site.update({
      where: { id: current.id },
      data: { logoPath: null, logoAlt: null },
    });
    if (current.logoPath) await this.files.remove(current.logoPath);
    return toSiteResponse(site);
  }

  /** The client's site, or 404 (also for another client's site and a malformed id). */
  async findOwned(clientId: string, siteId: string): Promise<Site> {
    if (!UUID_PATTERN.test(siteId)) throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);
    const site = await this.prisma.site.findFirst({ where: { id: siteId, clientId } });
    if (!site) throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);
    return site;
  }
}

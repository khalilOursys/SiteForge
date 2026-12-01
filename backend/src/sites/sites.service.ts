import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Site } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSiteDto, MESSAGES, UpdateSiteDto } from './dto';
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
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  };
}

@Injectable()
export class SitesService {
  constructor(private readonly prisma: PrismaService) {}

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

    const data: Prisma.SiteUpdateInput = { ...changes };
    // The style's palette until the logo palette replaces it (step 08).
    if (changes.style && changes.style !== current.style) {
      data.palette = { ...STYLE_PALETTES[changes.style] };
    }

    const site = await this.prisma.site.update({ where: { id: current.id }, data });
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

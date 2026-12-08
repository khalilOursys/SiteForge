import type { DomainStatus, PackType, SiteStatus } from '../generated/prisma/client';

/** Style presets of the wizard (`StylePreset` in `frontend/src/types/builder.ts`). */
export const STYLE_PRESETS = ['moderne', 'editorial', 'chaleureux', 'minimaliste'] as const;
export type StylePreset = (typeof STYLE_PRESETS)[number];

export const PACK_TYPES = ['showcase', 'ecommerce'] as const satisfies readonly PackType[];
export const SITE_STATUSES = ['draft', 'published'] as const satisfies readonly SiteStatus[];

export interface SitePalette {
  primary: string;
  secondary: string;
  accent: string;
}

/**
 * Default palette of each style (copy of `STYLE_PALETTES` in `frontend/src/lib/storage.ts`).
 * The palette computed from the logo replaces it in step 08.
 */
export const STYLE_PALETTES: Record<StylePreset, SitePalette> = {
  moderne: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#0f766e' },
  editorial: { primary: '#1e293b', secondary: '#09090b', accent: '#9f1239' },
  chaleureux: { primary: '#9a3412', secondary: '#292524', accent: '#15803d' },
  minimaliste: { primary: '#0f172a', secondary: '#334155', accent: '#2563eb' },
};

export const DEFAULT_SITE_NAME = 'Nouveau site';

/** A site as the API returns it. Moves to `shared` once that package exists (step 06). */
export interface SiteResponse {
  id: string;
  name: string;
  pack: PackType;
  status: SiteStatus;
  style: string;
  palette: SitePalette;
  activity: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  /** Social links (step 38, T082): profile addresses, and a French mobile for WhatsApp. */
  facebook: string | null;
  instagram: string | null;
  tiktok: string | null;
  linkedin: string | null;
  whatsapp: string | null;
  logoAlt: string | null;
  /** Where the logo is served (`/api/files/logos/…`), or null. */
  logoUrl: string | null;
  /** The chosen domain (`label.tld`), or null (step 09). */
  domain: string | null;
  /** Newest check of `domain` when it was saved; null when never checked live. */
  domainStatus: DomainStatus | null;
  domainCheckedAt: Date | null;
  afnicAcknowledged: boolean;
  /** Successful generations of the plan (step 07). */
  generationCount: number;
  /** Start of the current online period (first publication since the last unpublish); null for a draft. */
  publishedAt: Date | null;
  /** Latest publish or republish, i.e. the date of what the public site shows; null for a draft. */
  lastPublishedAt: Date | null;
  /** Subdomain given at the first publication (step 13), kept while unpublished; null before. */
  subdomain: string | null;
  /** `http(s)://<subdomain>.<base>` (SITES_BASE_URL), or null without a subdomain. */
  publicUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

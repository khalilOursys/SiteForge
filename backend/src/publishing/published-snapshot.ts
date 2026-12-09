import {
  readSocials,
  sitePlanSchema,
  type SitePlanV2,
  type SiteSocials,
  type SocialField,
} from '@siteforge/shared';
import type { Site } from '../generated/prisma/client';

/**
 * `site.published_snapshot` (step 13, decision `publish-model`): what the public site shows,
 * copied from the draft at each publication. Later edits stay in the draft until « Republier ».
 * Products, prices and stock are not in it: the storefront and orders always use live data.
 */
export interface PublishedSnapshot {
  version: 1;
  /** The plan with its header (name, slogan, palette, meta). */
  plan: SitePlanV2;
  /** Logo path relative to DATA_DIR, as in `site.logo_path`. */
  logoPath: string | null;
  logoAlt: string | null;
  /** The domain chosen in the builder (`label.tld`). */
  domain: string | null;
  /**
   * The business's social links (step 38, T082). Left out when there are none, so the snapshots
   * taken before them still equal the draft (no « modifications non publiées »).
   */
  socials?: SiteSocials;
}

/**
 * The content's pictures: its `image` (hero and about sections) and its hero slides' (step 38,
 * decision `lina-hero-slides`), skipping empty values and bad items.
 */
export function sectionImagesOf(content: unknown): string[] {
  const record = content as { image?: unknown; extraSlides?: unknown } | null;
  const slides = Array.isArray(record?.extraSlides) ? (record.extraSlides as unknown[]) : [];
  return [
    record?.image,
    ...slides.map((slide) => (slide as { image?: unknown } | null)?.image),
  ].filter((image): image is string => typeof image === 'string' && image !== '');
}

/** The photo URLs of stored partner brands (`site.brands` or `plan.brands`), skipping bad items. */
export function brandImagesOf(brands: unknown): string[] {
  if (!Array.isArray(brands)) return [];
  return brands
    .map((brand) => (brand as { image?: unknown } | null)?.image)
    .filter((image): image is string => typeof image === 'string' && image !== '');
}

/** A stored snapshot, re-validated; null when absent or unreadable. */
export function readSnapshot(value: unknown): PublishedSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<Record<keyof PublishedSnapshot, unknown>>;
  if (candidate.version !== 1) return null;
  const plan = sitePlanSchema.safeParse(candidate.plan);
  if (!plan.success) return null;
  const text = (field: unknown) => (typeof field === 'string' && field ? field : null);
  return {
    version: 1,
    plan: plan.data,
    logoPath: text(candidate.logoPath),
    logoAlt: text(candidate.logoAlt),
    domain: text(candidate.domain),
    ...socialsField(readSocials(candidate.socials)),
  };
}

/** `{ socials }` when there are some, else nothing (see `PublishedSnapshot.socials`). */
function socialsField(socials: SiteSocials | null): { socials?: SiteSocials } {
  return socials && Object.keys(socials).length ? { socials } : {};
}

/** The snapshot of `site` with `plan` (the draft as it is now). */
export function takeSnapshot(
  site: Pick<Site, 'logoPath' | 'logoAlt' | 'fullDomain'> & Partial<Pick<Site, SocialField>>,
  plan: SitePlanV2,
): PublishedSnapshot {
  return {
    version: 1,
    plan,
    logoPath: site.logoPath,
    logoAlt: site.logoAlt,
    domain: site.fullDomain,
    ...socialsField(readSocials(site)),
  };
}

/**
 * Stored files a snapshot shows: its logo, its sections' images and its partner brands' photos, as
 * paths relative to DATA_DIR.
 * `pathFromUrl` is `FilesService.pathFromUrl` (foreign URLs give null and are skipped).
 */
export function snapshotFiles(
  snapshot: PublishedSnapshot | null,
  pathFromUrl: (url: string | null) => string | null,
): Set<string> {
  const paths = new Set<string>();
  if (!snapshot) return paths;
  if (snapshot.logoPath) paths.add(snapshot.logoPath);
  for (const page of snapshot.plan.pages) {
    for (const section of page.sections) {
      for (const url of sectionImagesOf(section.content)) {
        const path = pathFromUrl(url);
        if (path) paths.add(path);
      }
    }
  }
  for (const url of brandImagesOf(snapshot.plan.brands)) {
    const path = pathFromUrl(url);
    if (path) paths.add(path);
  }
  return paths;
}

/**
 * Whether a stored file is still shown by the site's published snapshot, so a draft edit that
 * replaces or removes it must leave it on disk until the next publication.
 */
export function isPublishedFile(
  site: Pick<Site, 'publishedSnapshot'>,
  path: string,
  pathFromUrl: (url: string | null) => string | null,
): boolean {
  return snapshotFiles(readSnapshot(site.publishedSnapshot), pathFromUrl).has(path);
}

/**
 * The public routes of a generated site by id (contact form, catalogue, orders) answer only for a
 * published site (T022, T023), or for its owner, who tests them in the builder's preview of a
 * draft. Everyone else gets the same 404 as for an unknown site.
 */
export function isPubliclyReachable(
  site: Pick<Site, 'status' | 'clientId'>,
  viewerClientId: string | null | undefined,
): boolean {
  return site.status === 'published' || (!!viewerClientId && site.clientId === viewerClientId);
}

/** `value` as JSON with object keys sorted, so key order (jsonb reorders keys) doesn't count. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) =>
    field && typeof field === 'object' && !Array.isArray(field)
      ? Object.fromEntries(
          Object.entries(field as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : field,
  );
}

/**
 * Whether the draft (`draft`, from `takeSnapshot` on the site as it is now) differs from what the
 * public site shows (`published`), i.e. « modifications non publiées » on the dashboard (step 22).
 */
export function snapshotsDiffer(
  published: PublishedSnapshot | null,
  draft: PublishedSnapshot | null,
): boolean {
  if (!published || !draft) return published !== draft;
  return canonicalJson(published) !== canonicalJson(draft);
}

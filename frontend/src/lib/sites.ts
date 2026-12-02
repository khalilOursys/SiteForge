import { parseDomain, type PublicSite } from '@siteforge/shared';
import type { DomainInfo, PackType, SiteProject } from '../types/builder';
import {
  type ApiPack,
  type ApiSite,
  fetchCatalogue,
  fetchPublicSite,
  fetchOrders,
  fetchSitePlan,
  listSites,
} from './api';
import { DOMAIN_STATUS_FR } from './domainCheck';
import { formatDateTimeFr } from './storage';

/**
 * Sites on the API (step 12): the API is the only store of a site. The app loads the client's
 * sites with their plan, catalogue and orders after login, keeps them in memory as
 * `SiteProject`; each step's own API call saves its part.
 */

/** The parts of a site the `GET /api/sites` list doesn't carry. */
export type SiteDetails = Pick<SiteProject, 'plan' | 'categories' | 'products' | 'orders'>;

export const EMPTY_SITE_DETAILS: SiteDetails = {
  plan: null,
  categories: [],
  products: [],
  orders: [],
};

export function fromApiPack(pack: ApiPack): PackType {
  return pack === 'showcase' ? 'vitrine' : 'ecommerce';
}

/** The chosen domain as the wizard holds it; the status is the API's own newest check. */
function domainFromApi(api: ApiSite): DomainInfo {
  const parsed = api.domain ? parseDomain(api.domain) : null;
  const status = api.domainStatus ? DOMAIN_STATUS_FR[api.domainStatus] : null;
  const checkedAt = api.domainCheckedAt ? Date.parse(api.domainCheckedAt) : null;
  return {
    name: parsed?.label ?? '',
    tld: parsed?.tld ?? '.fr',
    fullDomain: parsed?.domain ?? '',
    status,
    checkedAt,
    message:
      status && checkedAt
        ? `Dernière vérification enregistrée le ${formatDateTimeFr(checkedAt)} : « ${status} ». Re-vérifiez avant de publier.`
        : '',
    afnicAcknowledged: api.afnicAcknowledged,
  };
}

/** The file name at the end of a stored file's URL, for display. */
function fileNameOf(url: string | null): string {
  return url ? (url.split('/').pop() ?? '') : '';
}

/**
 * A `SiteProject` from the API's site and its details. Wizard-only display fields (the logo's
 * file size) aren't stored by the API and start empty.
 */
export function siteFromApi(api: ApiSite, details: SiteDetails = EMPTY_SITE_DETAILS): SiteProject {
  return {
    id: api.id,
    name: api.name,
    pack: fromApiPack(api.pack),
    status: api.status,
    domain: domainFromApi(api),
    logo: {
      url: api.logoUrl ?? '',
      alt: api.logoAlt ?? '',
      fileName: fileNameOf(api.logoUrl),
      sizeBytes: 0,
    },
    description: api.description ?? '',
    business: {
      activity: api.activity ?? '',
      email: api.email ?? '',
      phone: api.phone ?? '',
      address: api.address ?? '',
      city: api.city ?? '',
      postalCode: api.postalCode ?? '',
    },
    style: api.style,
    generationCount: api.generationCount,
    ...details,
    createdAt: api.createdAt,
    updatedAt: api.updatedAt,
    publishedAt: api.publishedAt,
    lastPublishedAt: api.lastPublishedAt,
    subdomain: api.subdomain,
    publicUrl: api.publicUrl,
  };
}

/** A site's plan, catalogue and orders. */
export async function loadSiteDetails(siteId: string): Promise<SiteDetails> {
  const [plan, catalogue, orders] = await Promise.all([
    fetchSitePlan(siteId),
    fetchCatalogue(siteId),
    fetchOrders(siteId),
  ]);
  return { plan, categories: catalogue.categories, products: catalogue.products, orders };
}

/** Every site of the logged-in client, most recently updated first, with their details. */
export async function loadClientSites(): Promise<SiteProject[]> {
  const sites = await listSites();
  return Promise.all(sites.map(async (api) => siteFromApi(api, await loadSiteDetails(api.id))));
}

/**
 * A published site as its visitors see it (step 13): the snapshot of `GET /api/public/site` (plan,
 * logo, domain) and, for a shop, its public catalogue, in the `SiteProject` shape that
 * `GeneratedSiteView` renders. Owner-only fields (business info, orders) stay empty.
 */
export function siteFromPublic(site: PublicSite): SiteProject {
  const parsed = site.domain ? parseDomain(site.domain) : null;
  return {
    id: site.id,
    name: site.plan.businessName,
    pack: fromApiPack(site.pack),
    status: 'published',
    domain: {
      name: parsed?.label ?? '',
      tld: parsed?.tld ?? '.fr',
      fullDomain: parsed?.domain ?? '',
      status: null,
      checkedAt: null,
      message: '',
      afnicAcknowledged: false,
    },
    logo: {
      url: site.logo?.url ?? '',
      alt: site.logo?.alt ?? '',
      fileName: '',
      sizeBytes: 0,
    },
    description: '',
    business: { activity: '', email: '', phone: '', address: '', city: '', postalCode: '' },
    style: site.plan.meta?.style ?? 'moderne',
    generationCount: 0,
    plan: site.plan,
    categories: site.catalogue?.categories ?? [],
    products: site.catalogue?.products ?? [],
    orders: [],
    createdAt: site.publishedAt,
    updatedAt: site.publishedAt,
    publishedAt: site.publishedAt,
    lastPublishedAt: site.publishedAt,
    subdomain: site.subdomain,
    publicUrl: null,
  };
}

/** The published site of the current host, as a `SiteProject`. */
export async function loadPublicSite(): Promise<SiteProject> {
  return siteFromPublic(await fetchPublicSite());
}

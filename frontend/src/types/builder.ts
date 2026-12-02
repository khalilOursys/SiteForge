import type { ShopCategory, ShopOrder, ShopProduct, SitePlanV2 } from '@siteforge/shared';

export type PackType = 'vitrine' | 'ecommerce';
/** API values (decision `enum-values`); the UI shows « Brouillon » / « Publié ». */
export type SiteStatus = 'draft' | 'published';
export type DomainStatus = 'pris' | 'libre' | 'inconnu' | null;
export type StylePreset = 'moderne' | 'editorial' | 'chaleureux' | 'minimaliste';
export type DomainSimMode = 'live' | 'sim-404' | 'sim-200' | 'sim-error';
export type AiSimMode = 'normal' | 'invalid-once' | 'invalid-always';

export interface DomainInfo {
  name: string;
  tld: string;
  fullDomain: string;
  status: DomainStatus;
  checkedAt: number | null;
  message: string;
  fromCache?: boolean;
  afnicAcknowledged: boolean;
}

export interface LogoInfo {
  /** Where the API serves the uploaded logo (`/api/files/logos/…`, step 05); empty without one. */
  url: string;
  alt: string;
  fileName: string;
  sizeBytes: number;
}

// The site plan (step 06) is the section-based v2 plan of `@siteforge/shared`: pages of ordered
// sections (hero, about, services, contact, footer). It comes from the API
// (`GET /api/sites/:id/plan`, step 12).
export type {
  SitePalette,
  SiteHighlight,
  SiteServiceItem,
  SitePlanV2 as SitePlan,
} from '@siteforge/shared';

// Pack 2 catalogue and orders (step 12): the API's shapes from `@siteforge/shared`
// (`shared/src/catalogue.ts`). Prices are euros; statuses are English (`active | draft`, `new`)
// and shown with French labels (« actif », « brouillon », « nouvelle »).
export type {
  ProductStatus,
  ShopCategory,
  ShopOrder,
  ShopOrderCustomer,
  ShopProduct,
  ShopProductImage,
} from '@siteforge/shared';

/** The confirmation shown after an order: the API's order and the site it was placed on. */
export type OrderConfirmation = import('@siteforge/shared').ShopOrder & { siteId: string };

export interface CartItem {
  productId: string;
  quantity: number;
}

/**
 * Business info form (wizard step 4), saved on the API's site record since step 05.
 * Empty strings mean "not filled in". Name and description stay on `SiteProject`.
 */
export interface BusinessInfo {
  activity: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

/**
 * A site in the app's memory. Since step 12 the API is its only store: `id` is the API id, the
 * fields come from `GET /api/sites` (+ its plan, catalogue and orders), and nothing is kept in
 * localStorage. Wizard fields typed but not yet saved live only here until their step saves them.
 */
export interface SiteProject {
  id: string;
  name: string;
  pack: PackType;
  status: SiteStatus;
  domain: DomainInfo;
  logo: LogoInfo;
  description: string;
  business: BusinessInfo;
  style: StylePreset;
  generationCount: number;
  plan: SitePlanV2 | null;
  categories: ShopCategory[];
  products: ShopProduct[];
  orders: ShopOrder[];
  createdAt: string;
  updatedAt: string;
  /** Start of the current online period; null for a draft. */
  publishedAt: string | null;
  /** Latest publish or republish: the date of what the public site shows (step 13). */
  lastPublishedAt: string | null;
  /** Given at the first publication and kept while unpublished (step 13); null before. */
  subdomain: string | null;
  /** `http(s)://<subdomain>.<base>` (`http://<sub>.localhost:3000` in dev), or null. */
  publicUrl: string | null;
}

export type GeneratedPageKey =
  | 'accueil'
  | 'apropos'
  | 'services'
  | 'contact'
  | 'boutique'
  | 'categorie'
  | 'sous-categorie'
  | 'produit'
  | 'panier';

export interface GeneratedRoute {
  page: GeneratedPageKey;
  categoryId: string | null;
  subcategoryId: string | null;
  productId: string | null;
  selectedImageIdx: number;
}

export interface StoreFilters {
  search: string;
  sort: 'newest' | 'price-asc' | 'price-desc';
  inStockOnly: boolean;
}

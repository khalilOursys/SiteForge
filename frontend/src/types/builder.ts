import type { SitePlanV2 } from '@siteforge/shared';

export type PackType = 'vitrine' | 'ecommerce';
export type SiteStatus = 'brouillon' | 'publie';
export type DomainStatus = 'pris' | 'libre' | 'inconnu' | null;
export type StylePreset = 'moderne' | 'editorial' | 'chaleureux' | 'minimaliste';
export type ProductStatus = 'actif' | 'brouillon';
export type DomainSimMode = 'live' | 'sim-404' | 'sim-200' | 'sim-error';
export type AiSimMode = 'normal' | 'invalid-once' | 'invalid-always';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface UserSession {
  userId: string;
}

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
  /**
   * Where the API serves the uploaded logo (`/api/files/logos/…`, step 05). Empty or absent for a
   * logo saved before that, which only has `dataUrl`. Read either through `logoSrc()`.
   */
  url?: string;
  /** Data URL of a logo stored in the browser before step 05; empty for an uploaded one. */
  dataUrl: string;
  alt: string;
  fileName: string;
  sizeBytes: number;
}

// The site plan (step 06) is the section-based v2 plan of `@siteforge/shared`: pages of ordered
// sections (hero, about, services, contact, footer). Plans stored in the old fixed four-page shape
// are converted when read (`loadAllSites()` → `upgradeStoredPlan()` in `lib/storage.ts`).
export type {
  SitePalette,
  SiteHighlight,
  SiteServiceItem,
  SitePlanV2 as SitePlan,
} from '@siteforge/shared';

export interface CatalogueCategory {
  id: string;
  name: string;
  description: string;
  image: string;
  imageAlt: string;
  order: number;
  visible: boolean;
  parentId: string | null;
}

export interface ProductImage {
  dataUrl: string;
  alt: string;
}

export interface CatalogueProduct {
  id: string;
  name: string;
  categoryId: string;
  price: number;
  compareAtPrice: number | null;
  images: ProductImage[];
  description: string;
  stock: number;
  status: ProductStatus;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderLineItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface StoreOrder {
  id: string;
  siteId: string;
  createdAt: string;
  status: 'nouvelle';
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    postalCode: string;
    city: string;
    notes: string;
  };
  items: OrderLineItem[];
  total: number;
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

export interface SiteProject {
  id: string;
  /**
   * Id of the same site on the API (step 05), set when the wizard first saves it there.
   * The local copy stays the source of truth for everything else until step 12.
   */
  remoteId?: string;
  userId: string;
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
  categories: CatalogueCategory[];
  products: CatalogueProduct[];
  orders: StoreOrder[];
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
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

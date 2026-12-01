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

export interface SitePalette {
  primary: string;
  secondary: string;
  accent: string;
}

export interface SiteHighlight {
  title: string;
  text: string;
}

export interface SiteServiceItem {
  title: string;
  description: string;
  priceHint: string;
}

export interface SitePlan {
  businessName: string;
  tagline: string;
  palette: SitePalette;
  meta?: {
    generatedAt: string;
    pack: PackType;
    style: StylePreset;
    usedLogo: boolean;
    source: string;
  };
  pages: {
    accueil: {
      title: string;
      subtitle: string;
      ctaLabel: string;
      image: string;
      imageAlt: string;
      highlights: SiteHighlight[];
    };
    apropos: {
      title: string;
      story: string;
      image: string;
      imageAlt: string;
      values: SiteHighlight[];
    };
    services: {
      title: string;
      intro: string;
      items: SiteServiceItem[];
    };
    contact: {
      title: string;
      intro: string;
      address: string;
      phone: string;
      email: string;
      hours: string;
    };
  };
}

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
  plan: SitePlan | null;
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

// The shop pages of a Pack 2 generated site (step 38, T072, decision `shop-rendering`): real URLs
// (`/boutique`, `/categorie/<slug>`, `/produit/<id>`, `/panier`) rendered from the template by the
// server, and by the Step 6 preview with the owner's catalogue. This file turns a path and the
// catalogue into the plain data the template shows; only what the storefront may show
// (`visibleCatalogue()`) ever reaches it. Labels are French; the template engine escapes them.
import {
  visibleCatalogue,
  type ShopCatalogue,
  type ShopCategory,
  type ShopProduct,
} from './catalogue.js';
import { ACCOUNT_PATH, LOGIN_PATH } from './customer-rules.js';
import { FAQ_PAGE_PATH } from './faq.js';
import { formatEuros } from './shop-rules.js';
import { LEGAL_PAGE_PATH } from './site-legal.js';

/**
 * The pages of a generated site's own sections (decision `showcase-pages`, T082): one per about,
 * services, gallery (step 21, decision `section-pages`, once it has a photo) and contact section of
 * the plan, on both packs. The home page has the rest.
 */
export const SHOWCASE_PAGES = ['about', 'services', 'gallery', 'contact'] as const;
export type ShowcasePage = (typeof SHOWCASE_PAGES)[number];

/** The path of each showcase page. */
export const SHOWCASE_PATHS: Record<ShowcasePage, string> = {
  about: '/a-propos',
  services: '/services',
  gallery: '/galerie',
  contact: '/contact',
};

/**
 * The information pages of every generated site (decision `lina-extra-pages`, T081): the legal page
 * (on both packs) and the FAQ (only when the plan has questions).
 */
export const INFO_PAGES = ['legal', 'faq'] as const;
export type InfoPage = (typeof INFO_PAGES)[number];

/** The path of each information page. */
export const INFO_PATHS: Record<InfoPage, string> = {
  legal: LEGAL_PAGE_PATH,
  faq: FAQ_PAGE_PATH,
};

/** The pages of a generated site. The shop's pages (`isShopRoute()`) are Pack 2 only. */
export type SiteRoute =
  | { page: 'home' }
  | { page: ShowcasePage }
  | { page: InfoPage }
  | { page: 'catalogue' }
  | { page: 'category'; slug: string }
  | { page: 'product'; id: string }
  | { page: 'cart' }
  | { page: 'checkout' }
  | { page: AccountPage };

/**
 * A shop customer's pages (step 38, T080, decision `shop-customer-accounts`): `/connexion` (login
 * and sign-up) and `/compte` (« Mon compte »). Pack 2 only; never indexed. Their HTML is a shell
 * the runtime fills from the account routes (`/api/public/sites/:id/account/…`), so the server
 * never reads the customer's cookie to render a page.
 */
export const ACCOUNT_PAGES = ['login', 'account'] as const;
export type AccountPage = (typeof ACCOUNT_PAGES)[number];

export const ACCOUNT_PATHS: Record<AccountPage, string> = {
  login: LOGIN_PATH,
  account: ACCOUNT_PATH,
};

/** True for `/connexion` and `/compte`. */
export function isAccountRoute(route: SiteRoute): route is { page: AccountPage } {
  return (ACCOUNT_PAGES as readonly string[]).includes(route.page);
}

export const SHOP_PATH = '/boutique';
export const CART_PATH = '/panier';
/** The order form (decision `lina-checkout-page`). */
export const CHECKOUT_PATH = '/commande';

export function categoryPath(slug: string): string {
  return `/categorie/${slug}`;
}

export function productPath(id: string): string {
  return `/produit/${id}`;
}

/** True for a showcase page's route (`/a-propos`, `/services`, `/galerie`, `/contact`). */
export function isShowcaseRoute(route: SiteRoute): route is { page: ShowcasePage } {
  return (SHOWCASE_PAGES as readonly string[]).includes(route.page);
}

/** True for an information page's route (`/mentions-legales`, `/faq`). */
export function isInfoRoute(route: SiteRoute): route is { page: InfoPage } {
  return (INFO_PAGES as readonly string[]).includes(route.page);
}

/** A page only a Pack 2 site has. */
export type ShopRoute = Exclude<
  SiteRoute,
  { page: 'home' } | { page: ShowcasePage } | { page: InfoPage }
>;

/** True for a page only a Pack 2 site has (`/boutique`, a category, a product, the cart…). */
export function isShopRoute(route: SiteRoute): route is ShopRoute {
  return route.page !== 'home' && !isShowcaseRoute(route) && !isInfoRoute(route);
}

/** The route of a path (`/produit/<uuid>`…), or null for a page no site has. */
export function parseSitePath(pathname: string): SiteRoute | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (path === '/' || path === '/index.html') return { page: 'home' };
  for (const page of SHOWCASE_PAGES) if (path === SHOWCASE_PATHS[page]) return { page };
  for (const page of INFO_PAGES) if (path === INFO_PATHS[page]) return { page };
  if (path === SHOP_PATH) return { page: 'catalogue' };
  if (path === CART_PATH) return { page: 'cart' };
  if (path === CHECKOUT_PATH) return { page: 'checkout' };
  for (const page of ACCOUNT_PAGES) if (path === ACCOUNT_PATHS[page]) return { page };
  const category = /^\/categorie\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (category && category[1].length <= 80) return { page: 'category', slug: category[1] };
  const product =
    /^\/produit\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(path);
  if (product) return { page: 'product', id: product[1].toLowerCase() };
  return null;
}

// ---------------------------------------------------------------------------------------------
// Filters of a category page: `?q=lin&tri=prix-croissant&stock=1` (a plain GET form, so they work
// without the platform script too).

export const SHOP_SORTS = ['nouveautes', 'prix-croissant', 'prix-decroissant'] as const;
export type ShopSort = (typeof SHOP_SORTS)[number];

export const SHOP_SORT_LABELS: Record<ShopSort, string> = {
  nouveautes: 'Nouveautés',
  'prix-croissant': 'Prix croissant',
  'prix-decroissant': 'Prix décroissant',
};

export interface ShopFilters {
  q: string;
  tri: ShopSort;
  stock: boolean;
}

export const DEFAULT_SHOP_FILTERS: ShopFilters = { q: '', tri: 'nouveautes', stock: false };
export const SEARCH_MAX = 100;

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return '';
  }
}

/** The filters of a query string (`?q=…&tri=…&stock=1`, with or without the `?`). */
export function parseShopFilters(search = ''): ShopFilters {
  const filters = { ...DEFAULT_SHOP_FILTERS };
  for (const pair of search.replace(/^\?/, '').split('&')) {
    if (!pair) continue;
    const [rawKey, ...rest] = pair.split('=');
    const key = decode(rawKey);
    const value = decode(rest.join('='));
    if (key === 'q') filters.q = value.trim().slice(0, SEARCH_MAX);
    else if (key === 'tri' && (SHOP_SORTS as readonly string[]).includes(value)) {
      filters.tri = value as ShopSort;
    } else if (key === 'stock') filters.stock = value === '1';
  }
  return filters;
}

function hasFilters(filters: ShopFilters): boolean {
  return Boolean(filters.q) || filters.tri !== 'nouveautes' || filters.stock;
}

/**
 * The query string of filters (`?q=lin&tri=prix-croissant&stock=1`, '' for the defaults), in the
 * characters a template link accepts (`safeLink`): `!'()*` are percent-encoded too.
 */
export function shopFiltersQuery(filters: ShopFilters): string {
  const encode = (text: string) =>
    encodeURIComponent(text).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const params: string[] = [];
  if (filters.q) params.push(`q=${encode(filters.q)}`);
  if (filters.tri !== 'nouveautes') params.push(`tri=${filters.tri}`);
  if (filters.stock) params.push('stock=1');
  return params.length ? `?${params.join('&')}` : '';
}

/** Lower case without accents, for the search. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** The products a category page lists with these filters, sorted. */
export function filterShopProducts(products: readonly ShopProduct[], filters: ShopFilters) {
  const q = fold(filters.q.trim());
  const list = products.filter(
    (p) =>
      (!filters.stock || p.stock > 0) && (!q || fold(`${p.name} ${p.description}`).includes(q)),
  );
  const newest = (a: ShopProduct, b: ShopProduct) =>
    b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  return list.sort((a, b) =>
    filters.tri === 'prix-croissant'
      ? a.price - b.price || newest(a, b)
      : filters.tri === 'prix-decroissant'
        ? b.price - a.price || newest(a, b)
        : newest(a, b),
  );
}

// ---------------------------------------------------------------------------------------------
// Category addresses: a slug of the name, `-2`, `-3`… when two visible categories share one.

/** `Robes & jupes` → `robes-jupes`; `categorie` when nothing is left. */
export function slugify(text: string): string {
  const slug = fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug || 'categorie';
}

const byPosition = (a: ShopCategory, b: ShopCategory) =>
  a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Category id → slug, for the categories given (the visible ones), level 1 first. */
export function categorySlugs(categories: readonly ShopCategory[]): Map<string, string> {
  const level1 = categories.filter((c) => !c.parentId).sort(byPosition);
  const ordered = [
    ...level1,
    ...level1.flatMap((parent) =>
      categories.filter((c) => c.parentId === parent.id).sort(byPosition),
    ),
  ];
  const used = new Set<string>();
  const slugs = new Map<string, string>();
  for (const category of ordered) {
    const base = slugify(category.name);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    slugs.set(category.id, slug);
  }
  return slugs;
}

// ---------------------------------------------------------------------------------------------
// Views

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** How long a product shows the « Nouveau » badge after it was created (decision `lina-new-badge`). */
export const NEW_PRODUCT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A no-break space, so « -20 % » never wraps. */
const NBSP = String.fromCharCode(0xa0);

/** « -20 % » (rounded, at least 1 %) when the old price is higher, else ''. */
export function discountLabel(price: number, compareAtPrice: number | null): string {
  if (compareAtPrice === null || !(compareAtPrice > price) || compareAtPrice <= 0) return '';
  const percent = Math.max(1, Math.round(((compareAtPrice - price) / compareAtPrice) * 100));
  return `-${percent}${NBSP}%`;
}

/** Whether a product created at `createdAt` is still « Nouveau » at `now`. */
export function isNewProduct(createdAt: string, now: Date = new Date()): boolean {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return false;
  const age = now.getTime() - created;
  return age >= -DAY_MS && age < NEW_PRODUCT_DAYS * DAY_MS;
}

/** How long the quick view's description (« Aperçu », `summary`) is at most, in characters. */
export const QUICK_VIEW_SUMMARY_MAX = 220;

/**
 * A product description shortened for the quick view: spaces collapsed, cut at a word boundary
 * under `max` characters with « … ».
 */
export function shortDescription(text: string, max = QUICK_VIEW_SUMMARY_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

/**
 * What the template shows of a product in a grid (decision `lina-layout-match`): badges
 * « -NN % », « Nouveau » and « Épuisé », the second picture shown on hover, the quick add, and
 * what the « Aperçu » dialog shows (`summary`, decision `lina-quick-view`).
 */
export function productCardView(product: ShopProduct, categoryName = '', now: Date = new Date()) {
  const [image, second] = product.images;
  const promo = product.compareAtPrice !== null && product.compareAtPrice > product.price;
  const stock = Math.max(0, Math.floor(product.stock));
  return {
    id: product.id,
    name: product.name,
    href: productPath(product.id),
    category: categoryName,
    price: formatEuros(product.price),
    compareAt: promo ? formatEuros(product.compareAtPrice as number) : '',
    promo,
    discount: discountLabel(product.price, product.compareAtPrice),
    isNew: isNewProduct(product.createdAt, now),
    inStock: stock > 0,
    stock,
    stockLabel: stock > 0 ? 'En stock' : 'Rupture de stock',
    image: image?.url ?? '',
    imageAlt: image ? image.alt || product.name : '',
    image2: image && second ? second.url : '',
    summary: shortDescription(product.description ?? ''),
  };
}

export type ProductCardView = ReturnType<typeof productCardView>;

/** The storefront's part of a catalogue, with what the pages look up. */
function shopIndex(catalogue: ShopCatalogue, now: Date = new Date()) {
  const visible = visibleCatalogue(catalogue);
  const slugs = categorySlugs(visible.categories);
  const byId = new Map(visible.categories.map((c) => [c.id, c]));
  const level1 = visible.categories.filter((c) => !c.parentId).sort(byPosition);
  const subsOf = (id: string) =>
    visible.categories.filter((c) => c.parentId === id).sort(byPosition);
  const productsIn = (category: ShopCategory) => {
    const ids = new Set([category.id, ...subsOf(category.id).map((s) => s.id)]);
    return visible.products.filter((p) => ids.has(p.categoryId));
  };
  const card = (product: ShopProduct) =>
    productCardView(product, byId.get(product.categoryId)?.name ?? '', now);
  const href = (category: ShopCategory) => categoryPath(slugs.get(category.id) ?? '');
  return { visible, slugs, byId, level1, subsOf, productsIn, card, href };
}

/** How many products the home page's « Nos essentiels » grid shows (two rows of 4 on desktop). */
export const HOME_PRODUCTS = 8;

/** A category of the header's « Boutique » menu and the footer: level 1, with its subcategories. */
export interface ShopMenuItem {
  name: string;
  href: string;
  subs: { name: string; href: string }[];
}

/** The level-1 categories that show, with their subcategories, for the menus (Lina's dropdown). */
export function shopMenuView(catalogue: ShopCatalogue): ShopMenuItem[] {
  const shop = shopIndex(catalogue);
  return shop.level1.map((category) => ({
    name: category.name,
    href: shop.href(category),
    subs: shop.subsOf(category.id).map((sub) => ({ name: sub.name, href: shop.href(sub) })),
  }));
}

/** A card of the home page's « Explorez par catégorie » grid. */
export interface CategoryCardView {
  name: string;
  href: string;
  description: string;
  countLabel: string;
  /** The category's picture, else the newest product's first picture, else '' (placeholder). */
  image: string;
}

/** How many products each tab of « Nouveautés par rayon » shows (Lina's « 10 dernières pièces »). */
export const ARRIVALS_PER_CATEGORY = 10;

/** A tab of the home page's « Nouveautés par rayon » (decision `lina-home-blocks`). */
export interface ArrivalsTabView {
  name: string;
  /** The category's page (« Voir tout le rayon »). */
  href: string;
  /** The tab's and its panel's ids (`sf-arrivals-<slug>-tab` / `-panel`). */
  tabId: string;
  panelId: string;
  /** The count pill: how many products the panel shows. */
  count: number;
  /** « 3 nouveautés Femme ». */
  label: string;
  /** The first tab is open. */
  selected: boolean;
  products: ProductCardView[];
}

/** What `shopHomeView()` gives the home page of a Pack 2 site. */
export interface ShopHomeView {
  categories: CategoryCardView[];
  products: ProductCardView[];
  /** « Nouveautés par rayon »: one tab per level-1 category with visible products; [] for none. */
  arrivals: ArrivalsTabView[];
}

/**
 * The home page's shop blocks of a Pack 2 site, as Lina's `index.html` (decision
 * `lina-layout-match`): « Explorez par catégorie » (the level-1 categories that show),
 * « Nos essentiels » (the newest products, in stock first) and « Nouveautés par rayon » (decision
 * `lina-home-blocks`: per level-1 category, its subcategories included, the newest products).
 */
export function shopHomeView(catalogue: ShopCatalogue, now: Date = new Date()): ShopHomeView {
  const shop = shopIndex(catalogue, now);
  const newest = filterShopProducts(shop.visible.products, DEFAULT_SHOP_FILTERS);
  const categories = shop.level1.map((category) => {
    const inside = new Set(shop.productsIn(category).map((p) => p.id));
    const count = inside.size;
    const pictured = newest.find((p) => inside.has(p.id) && p.images.length > 0);
    // Decorative: the card's title says the same thing (its link covers the card).
    const image = category.imageUrl ?? pictured?.images[0]?.url ?? '';
    return {
      name: category.name,
      href: shop.href(category),
      description: category.description,
      countLabel: plural(count, 'produit', 'produits'),
      image,
    };
  });
  const inStockFirst = [
    ...newest.filter((p) => p.stock > 0),
    ...newest.filter((p) => !(p.stock > 0)),
  ];
  const arrivals = shop.level1.flatMap((category) => {
    const inside = new Set(shop.productsIn(category).map((p) => p.id));
    const products = newest.filter((p) => inside.has(p.id)).slice(0, ARRIVALS_PER_CATEGORY);
    if (!products.length) return [];
    const slug = shop.slugs.get(category.id) ?? category.id;
    return [
      {
        name: category.name,
        href: shop.href(category),
        tabId: `sf-arrivals-${slug}-tab`,
        panelId: `sf-arrivals-${slug}-panel`,
        count: products.length,
        label: `${plural(products.length, 'nouveauté', 'nouveautés')} ${category.name}`,
        selected: false,
        products: products.map(shop.card),
      },
    ];
  });
  if (arrivals[0]) arrivals[0].selected = true;
  return {
    categories,
    products: inStockFirst.slice(0, HOME_PRODUCTS).map(shop.card),
    arrivals,
  };
}

/** One shop page: the section the template renders, and what the page's head says. */
export interface ShopPageView {
  /** 404 for a category or product that doesn't show (any more). */
  status: 200 | 404;
  title: string;
  description: string;
  /** For Open Graph, the product's first picture. */
  image: { url: string; alt: string } | null;
  /** False for the cart (each visitor's own) and the 404s. */
  indexable: boolean;
  /** A pseudo-section whose `type` names the template's define. */
  section: Record<string, unknown>;
}

const HOME_CRUMB = { label: 'Accueil', href: '/' };
const BOUTIQUE_CRUMB = { label: 'Boutique', href: SHOP_PATH };

/**
 * A product listing, as Boutique Lina's `category.html` (decision `lina-layout-match`): `/boutique`
 * (every product), a category (level 1 with its subcategories' products, or a subcategory), or
 * every product under a « introuvable » heading (status 404) for a category or product that
 * doesn't show. The sidebar lists the categories with their counts, the filters keep the query.
 */
function listingPage(
  shop: ReturnType<typeof shopIndex>,
  filters: ShopFilters,
  category?: ShopCategory,
  missing?: { title: string; intro: string },
): ShopPageView {
  const parent = category?.parentId ? shop.byId.get(category.parentId) : undefined;
  const all = category ? shop.productsIn(category) : shop.visible.products;
  const products = filterShopProducts(all, filters).map(shop.card);
  const path = category ? shop.href(category) : SHOP_PATH;
  const query = shopFiltersQuery(filters);
  const filtered = hasFilters(filters);
  const current = (id: string) => (category ? id === category.id : !missing && id === '');
  const link = (c: ShopCategory, sub: boolean) => ({
    id: c.id,
    name: c.name,
    href: `${shop.href(c)}${query}`,
    count: shop.productsIn(c).length,
    current: current(c.id) ? 'page' : 'false',
    sub,
  });
  const categories = [
    {
      id: '',
      name: 'Tous les produits',
      href: `${SHOP_PATH}${query}`,
      count: shop.visible.products.length,
      current: current('') ? 'page' : 'false',
      sub: false,
    },
    ...shop.level1.flatMap((level1) => [
      link(level1, false),
      ...shop.subsOf(level1.id).map((sub) => link(sub, true)),
    ]),
  ];
  const without = (change: Partial<ShopFilters>) =>
    `${path}${shopFiltersQuery({ ...filters, ...change })}`;
  const active = [
    ...(category ? [{ label: `Catégorie : ${category.name}`, href: `${SHOP_PATH}${query}` }] : []),
    ...(filters.q ? [{ label: `Recherche : « ${filters.q} »`, href: without({ q: '' }) }] : []),
    ...(filters.stock ? [{ label: 'En stock uniquement', href: without({ stock: false }) }] : []),
  ];
  // A level-1 category page shows its subcategories first, then its products (T050): the
  // sidebar's list is hidden in the « Filtres » drawer under 992 px, so they get their own row.
  const subcategories =
    category && !category.parentId && !missing
      ? shop.subsOf(category.id).map((sub) => ({
          name: sub.name,
          href: `${shop.href(sub)}${query}`,
          count: shop.productsIn(sub).length,
        }))
      : [];
  const title = missing?.title ?? category?.name ?? 'Boutique';
  const breadcrumbs = [HOME_CRUMB];
  if (category || missing) breadcrumbs.push(BOUTIQUE_CRUMB);
  if (parent) breadcrumbs.push({ label: parent.name, href: shop.href(parent) });
  return {
    status: missing ? 404 : 200,
    title,
    description: category
      ? category.description || `${category.name} : les produits de la boutique.`
      : 'Tous les produits de la boutique.',
    image:
      category?.imageUrl && !missing ? { url: category.imageUrl, alt: category.imageAlt } : null,
    indexable: !missing && !filtered,
    section: {
      id: category ? 'categorie' : 'boutique',
      type: 'listing',
      anchor: category ? 's-categorie' : 's-boutique',
      title,
      intro: missing?.intro ?? (category ? category.description : 'Découvrez tous nos produits.'),
      missing: Boolean(missing),
      breadcrumbs,
      categories,
      subcategories,
      products,
      countLabel: filtered
        ? `${plural(products.length, 'produit', 'produits')} sur ${all.length}`
        : plural(all.length, 'produit', 'produits'),
      filtered,
      activeFilters: active,
      resetHref: SHOP_PATH,
      shopEmpty: shop.visible.products.length === 0,
      empty: products.length === 0,
      filters: { ...filters, action: path },
      path,
    },
  };
}

/** How many products « Vous aimerez aussi » shows under a product. */
export const RELATED_PRODUCTS = 4;

/**
 * A product page's « Vous aimerez aussi » (Boutique Lina's related products): the newest others of
 * its category, then of the rest of its level-1 category, then the newest of the shop; in each
 * group, those in stock first.
 */
function relatedProducts(shop: ReturnType<typeof shopIndex>, product: ShopProduct): ShopProduct[] {
  const others = filterShopProducts(
    shop.visible.products.filter((p) => p.id !== product.id),
    DEFAULT_SHOP_FILTERS,
  );
  const category = shop.byId.get(product.categoryId);
  const top = category?.parentId ? shop.byId.get(category.parentId) : category;
  const family = new Set(top ? shop.productsIn(top).map((p) => p.id) : []);
  const rank = (p: ShopProduct) =>
    (p.categoryId === product.categoryId ? 0 : family.has(p.id) ? 2 : 4) + (p.stock > 0 ? 0 : 1);
  return others
    .map((p, index) => ({ p, index }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.index - b.index)
    .slice(0, RELATED_PRODUCTS)
    .map(({ p }) => p);
}

/**
 * The product page's information accordion after the description (platform texts: delivery,
 * pick-up and returns are agreed with the business; the payment methods show at checkout, step 28).
 */
export const PRODUCT_INFO = [
  {
    title: 'Livraison et retrait',
    text: 'Après votre commande, l’entreprise vous recontacte pour convenir de la livraison ou du retrait, et du règlement.',
  },
  {
    title: 'Paiement',
    text: 'Les modes de paiement proposés par la boutique s’affichent au moment de commander : paiement en ligne sécurisé par carte, ou paiement à la livraison ou au retrait.',
  },
  {
    title: 'Échanges et retours',
    text: 'Une question sur un article reçu ? Contactez l’entreprise : elle vous indique ses conditions d’échange et de retour.',
  },
] as const;

/**
 * The view of a shop page (`route` other than `home`): a product listing (`/boutique` or a
 * category) with its filters, a product, the cart or the order form (both filled in the visitor's
 * browser by the platform script). A category or product that doesn't show gets every product under an
 * « introuvable » heading, with status 404. `now` decides the « Nouveau » badges.
 */
export function shopPageView(
  catalogue: ShopCatalogue,
  route: ShopRoute,
  filters: ShopFilters = DEFAULT_SHOP_FILTERS,
  now: Date = new Date(),
): ShopPageView {
  const shop = shopIndex(catalogue, now);

  if (route.page === 'cart') {
    return {
      status: 200,
      title: 'Votre panier',
      description: 'Votre panier.',
      image: null,
      indexable: false,
      section: {
        id: 'panier',
        type: 'cart',
        anchor: 's-panier',
        title: 'Votre panier',
        breadcrumbs: [HOME_CRUMB],
        shopHref: SHOP_PATH,
        suggestions: filterShopProducts(shop.visible.products, {
          ...DEFAULT_SHOP_FILTERS,
          stock: true,
        })
          .slice(0, RELATED_PRODUCTS)
          .map(shop.card),
      },
    };
  }

  if (route.page === 'login') {
    return {
      status: 200,
      title: 'Connexion',
      description: 'Connectez-vous à votre compte client ou créez-en un.',
      image: null,
      indexable: false,
      section: {
        id: 'connexion',
        type: 'login',
        anchor: 's-connexion',
        title: 'Connexion',
        breadcrumbs: [HOME_CRUMB],
      },
    };
  }

  if (route.page === 'account') {
    return {
      status: 200,
      title: 'Mon compte',
      description: 'Votre espace client : commandes, adresse de livraison et coordonnées.',
      image: null,
      indexable: false,
      section: {
        id: 'compte',
        type: 'account',
        anchor: 's-compte',
        title: 'Mon compte',
        breadcrumbs: [HOME_CRUMB],
      },
    };
  }

  if (route.page === 'checkout') {
    return {
      status: 200,
      title: 'Commande',
      description: 'Le formulaire de commande.',
      image: null,
      indexable: false,
      section: {
        id: 'commande',
        type: 'checkout',
        anchor: 's-commande',
        title: 'Commande',
        breadcrumbs: [HOME_CRUMB, { label: 'Panier', href: CART_PATH }],
      },
    };
  }

  if (route.page === 'category') {
    const category = shop.visible.categories.find((c) => shop.slugs.get(c.id) === route.slug);
    if (!category) {
      return listingPage(shop, filters, undefined, {
        title: 'Catégorie indisponible',
        intro: 'Cette catégorie n’existe plus ou n’a pas de produit en ce moment.',
      });
    }
    return listingPage(shop, filters, category);
  }

  if (route.page === 'product') {
    const product = shop.visible.products.find((p) => p.id === route.id);
    if (!product) {
      return listingPage(shop, DEFAULT_SHOP_FILTERS, undefined, {
        title: 'Produit introuvable',
        intro: 'Ce produit n’est plus en vente. Parcourez la boutique pour découvrir les autres.',
      });
    }
    const category = shop.byId.get(product.categoryId);
    const parent = category?.parentId ? shop.byId.get(category.parentId) : undefined;
    const crumbs = [HOME_CRUMB, BOUTIQUE_CRUMB];
    if (parent) crumbs.push({ label: parent.name, href: shop.href(parent) });
    if (category) crumbs.push({ label: category.name, href: shop.href(category) });
    const images = product.images.map((image, index) => ({
      url: image.url,
      alt: image.alt || product.name,
      label: `Afficher l’image ${index + 1} sur ${product.images.length}`,
    }));
    const stock = Math.max(0, Math.floor(product.stock));
    const saving =
      product.compareAtPrice !== null && product.compareAtPrice > product.price
        ? `Économisez ${formatEuros(product.compareAtPrice - product.price)}`
        : '';
    return {
      status: 200,
      title: product.name,
      description: product.description.trim().replace(/\s+/g, ' ').slice(0, 160) || product.name,
      image: images[0] ? { url: images[0].url, alt: images[0].alt } : null,
      indexable: true,
      section: {
        id: 'produit',
        type: 'product',
        anchor: 's-produit',
        title: product.name,
        breadcrumbs: crumbs,
        product: {
          ...shop.card(product),
          categoryLine: [parent?.name, category?.name].filter(Boolean).join(' · '),
          saving,
          paragraphs: product.description
            .split(/\r?\n\s*\r?\n|\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean),
          images,
          gallery: images.length > 1,
          stock,
          stockLabel:
            stock > 0
              ? `En stock (${plural(stock, 'disponible', 'disponibles')})`
              : 'Rupture de stock',
        },
        info: PRODUCT_INFO,
        related: relatedProducts(shop, product).map(shop.card),
        relatedHref: category ? shop.href(category) : SHOP_PATH,
        relatedLinkLabel: category ? 'Voir toute la catégorie' : 'Voir toute la boutique',
      },
    };
  }

  return listingPage(shop, filters);
}

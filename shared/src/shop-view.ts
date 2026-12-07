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
import { formatEuros } from './shop-rules.js';

/** The pages of a generated site. Showcase sites only have `home`. */
export type SiteRoute =
  | { page: 'home' }
  | { page: 'catalogue' }
  | { page: 'category'; slug: string }
  | { page: 'product'; id: string }
  | { page: 'cart' };

export const SHOP_PATH = '/boutique';
export const CART_PATH = '/panier';

export function categoryPath(slug: string): string {
  return `/categorie/${slug}`;
}

export function productPath(id: string): string {
  return `/produit/${id}`;
}

/** The route of a path (`/produit/<uuid>`…), or null for a page the site doesn't have. */
export function parseSitePath(pathname: string): SiteRoute | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (path === '/' || path === '/index.html') return { page: 'home' };
  if (path === SHOP_PATH) return { page: 'catalogue' };
  if (path === CART_PATH) return { page: 'cart' };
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
const SEARCH_MAX = 100;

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

/** What the template shows of a product in a grid. */
export function productCardView(product: ShopProduct, categoryName = '') {
  const image = product.images[0];
  const promo = product.compareAtPrice !== null && product.compareAtPrice > product.price;
  return {
    id: product.id,
    name: product.name,
    href: productPath(product.id),
    category: categoryName,
    price: formatEuros(product.price),
    compareAt: promo ? formatEuros(product.compareAtPrice as number) : '',
    promo,
    inStock: product.stock > 0,
    stockLabel: product.stock > 0 ? 'En stock' : 'Rupture de stock',
    image: image?.url ?? '',
    imageAlt: image ? image.alt || product.name : '',
  };
}

export type ProductCardView = ReturnType<typeof productCardView>;

/** The storefront's part of a catalogue, with what the pages look up. */
function shopIndex(catalogue: ShopCatalogue) {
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
    productCardView(product, byId.get(product.categoryId)?.name ?? '');
  const href = (category: ShopCategory) => categoryPath(slugs.get(category.id) ?? '');
  return { visible, slugs, byId, level1, subsOf, productsIn, card, href };
}

/** The products of the home page's « Sélection boutique »: the 4 newest that show. */
export function shopSelectionView(catalogue: ShopCatalogue): ProductCardView[] {
  const shop = shopIndex(catalogue);
  return filterShopProducts(shop.visible.products, DEFAULT_SHOP_FILTERS).slice(0, 4).map(shop.card);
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

const BOUTIQUE_CRUMB = { label: 'Boutique', href: SHOP_PATH };

/** The catalogue page, also shown (404) for a category or product that doesn't show. */
function cataloguePage(
  shop: ReturnType<typeof shopIndex>,
  missing?: { title: string; intro: string },
): ShopPageView {
  const categories = shop.level1.map((category) => {
    const count = shop.productsIn(category).length;
    const subs = shop.subsOf(category.id).length;
    return {
      id: category.id,
      name: category.name,
      description: category.description,
      href: shop.href(category),
      image: category.imageUrl ?? '',
      imageAlt: category.imageUrl ? category.imageAlt || category.name : '',
      count: plural(count, 'produit', 'produits'),
      subcount: subs ? plural(subs, 'sous-catégorie', 'sous-catégories') : '',
    };
  });
  return {
    status: missing ? 404 : 200,
    title: missing?.title ?? 'Boutique',
    description: 'Parcourez les catégories de la boutique.',
    image: null,
    indexable: !missing,
    section: {
      id: 'boutique',
      type: 'catalogue',
      anchor: 's-boutique',
      title: missing?.title ?? 'Boutique',
      intro: missing?.intro ?? 'Parcourez nos catégories et découvrez nos produits.',
      missing: Boolean(missing),
      categories,
      empty: categories.length === 0,
    },
  };
}

/**
 * The view of a shop page (`route` other than `home`): the catalogue, a category (level 1 with its
 * subcategories' products, or a subcategory) with its filters, a product, or the cart (filled in
 * the visitor's browser by the platform script). A category or product that doesn't show gets the
 * catalogue with a « introuvable » heading and status 404.
 */
export function shopPageView(
  catalogue: ShopCatalogue,
  route: Exclude<SiteRoute, { page: 'home' }>,
  filters: ShopFilters = DEFAULT_SHOP_FILTERS,
): ShopPageView {
  const shop = shopIndex(catalogue);

  if (route.page === 'cart') {
    return {
      status: 200,
      title: 'Votre panier',
      description: 'Votre panier et le formulaire de commande.',
      image: null,
      indexable: false,
      section: {
        id: 'panier',
        type: 'cart',
        anchor: 's-panier',
        title: 'Votre panier',
        breadcrumbs: [BOUTIQUE_CRUMB],
      },
    };
  }

  if (route.page === 'category') {
    const category = shop.visible.categories.find((c) => shop.slugs.get(c.id) === route.slug);
    if (!category) {
      return cataloguePage(shop, {
        title: 'Catégorie indisponible',
        intro: 'Cette catégorie n’existe plus ou n’a pas de produit en ce moment.',
      });
    }
    const parent = category.parentId ? shop.byId.get(category.parentId) : undefined;
    const all = shop.productsIn(category);
    const products = filterShopProducts(all, filters).map(shop.card);
    const path = shop.href(category);
    const subcategories = parent
      ? []
      : shop.subsOf(category.id).map((sub) => ({
          id: sub.id,
          name: sub.name,
          description: sub.description,
          href: shop.href(sub),
          count: plural(shop.productsIn(sub).length, 'produit', 'produits'),
        }));
    return {
      status: 200,
      title: category.name,
      description: category.description || `${category.name} : les produits de la boutique.`,
      image: category.imageUrl ? { url: category.imageUrl, alt: category.imageAlt } : null,
      indexable: !hasFilters(filters),
      section: {
        id: 'categorie',
        type: 'category',
        anchor: 's-categorie',
        title: category.name,
        description: category.description,
        breadcrumbs: parent
          ? [BOUTIQUE_CRUMB, { label: parent.name, href: shop.href(parent) }]
          : [BOUTIQUE_CRUMB],
        subcategories,
        products,
        countLabel: hasFilters(filters)
          ? `${plural(products.length, 'produit', 'produits')} sur ${all.length}`
          : plural(all.length, 'produit', 'produits'),
        filtered: hasFilters(filters),
        empty: products.length === 0,
        filters: { ...filters, action: path },
        path,
      },
    };
  }

  if (route.page === 'product') {
    const product = shop.visible.products.find((p) => p.id === route.id);
    if (!product) {
      return cataloguePage(shop, {
        title: 'Produit introuvable',
        intro: 'Ce produit n’est plus en vente. Parcourez la boutique pour découvrir les autres.',
      });
    }
    const category = shop.byId.get(product.categoryId);
    const parent = category?.parentId ? shop.byId.get(category.parentId) : undefined;
    const crumbs = [BOUTIQUE_CRUMB];
    if (parent) crumbs.push({ label: parent.name, href: shop.href(parent) });
    if (category) crumbs.push({ label: category.name, href: shop.href(category) });
    const images = product.images.map((image, index) => ({
      url: image.url,
      alt: image.alt || product.name,
      label: `Afficher l’image ${index + 1} sur ${product.images.length}`,
    }));
    const stock = product.stock;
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
      },
    };
  }

  return cataloguePage(shop);
}

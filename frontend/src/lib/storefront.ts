import {
  visibleCatalogueIds,
  type CategoryCreateInput,
  type ProductCreateInput,
} from '@siteforge/shared';
import type {
  CartItem,
  GeneratedRoute,
  ShopCategory,
  ShopOrder,
  ShopProduct,
  SiteProject,
  StoreFilters,
} from '../types/builder';

// Storefront rules on the owner's catalogue (loaded from the API). Visibility is the shared rule
// the API applies to its public routes (`visibleCatalogueIds()` in `shared/src/catalogue.ts`):
// a category shows only if it is visible and holds an active product (a level-1 one also through
// a visible subcategory), and a product only if it is active and its category shows. So what the
// preview offers is what the order route accepts.

export function createDefaultRoute(): GeneratedRoute {
  return {
    page: 'accueil',
    categoryId: null,
    subcategoryId: null,
    productId: null,
    selectedImageIdx: 0,
  };
}

/** French labels of the product statuses (decision `enum-values`). */
export const PRODUCT_STATUS_LABELS: Record<ShopProduct['status'], string> = {
  active: 'Actif',
  draft: 'Brouillon',
};

/** French label of an order status. */
export const ORDER_STATUS_LABELS: Record<string, string> = { new: 'nouvelle' };

const byPosition = (a: ShopCategory, b: ShopCategory) => a.position - b.position;

/*
 * Cart rules (decision `cart-storage`: the cart stays in the browser, one per site), shared by the
 * builder's preview and the published sites (step 13). The order route checks the stock again.
 */

/** The cart with `qty` more of `product` (at least 1), capped at its stock. */
export function cartWithAdded(cart: CartItem[], product: ShopProduct, qty: number): CartItem[] {
  const safeQty = Math.max(1, Math.floor(qty) || 1);
  const existing = cart.find((i) => i.productId === product.id);
  const quantity = Math.min(product.stock, (existing ? existing.quantity : 0) + safeQty);
  return existing
    ? cart.map((i) => (i.productId === product.id ? { ...i, quantity } : i))
    : [...cart, { productId: product.id, quantity }];
}

/** The cart with a line's quantity moved by `delta`, capped at `maxStock`; a line at 0 goes. */
export function cartWithQuantityChange(
  cart: CartItem[],
  productId: string,
  delta: number,
  maxStock: number,
): CartItem[] {
  return cart
    .map((i) =>
      i.productId === productId ? { ...i, quantity: Math.min(maxStock, i.quantity + delta) } : i,
    )
    .filter((i) => i.quantity > 0);
}

export function cartWithout(cart: CartItem[], productId: string): CartItem[] {
  return cart.filter((i) => i.productId !== productId);
}

/** Every required delivery field is filled (the notes are optional). */
export function isDeliveryComplete(customer: ShopOrder['customer']): boolean {
  return Boolean(
    customer.name &&
    customer.email &&
    customer.phone &&
    customer.address &&
    customer.postalCode &&
    customer.city,
  );
}

function visibleIds(site: SiteProject) {
  return visibleCatalogueIds(site.categories || [], site.products || []);
}

/** Products a visitor can see and order: active, in a category that shows. */
export function getActiveProducts(site: SiteProject): ShopProduct[] {
  const { productIds } = visibleIds(site);
  return (site.products || []).filter((p) => productIds.has(p.id));
}

export function getLevel1Categories(site: SiteProject): ShopCategory[] {
  return (site.categories || []).filter((c) => !c.parentId).sort(byPosition);
}

export function getSubcategoriesOf(site: SiteProject, parentId: string): ShopCategory[] {
  return (site.categories || []).filter((c) => c.parentId === parentId).sort(byPosition);
}

/** Hidden or empty subcategories never appear on the storefront. */
export function getVisibleSubcategories(site: SiteProject, parentId: string): ShopCategory[] {
  const { categoryIds } = visibleIds(site);
  return getSubcategoriesOf(site, parentId).filter((sub) => categoryIds.has(sub.id));
}

/** Hidden or empty level-1 categories never appear on the storefront. */
export function getVisibleLevel1Categories(site: SiteProject): ShopCategory[] {
  const { categoryIds } = visibleIds(site);
  return getLevel1Categories(site).filter((cat) => categoryIds.has(cat.id));
}

export function getProductsForCategoryView(site: SiteProject, categoryId: string): ShopProduct[] {
  const visibleSubIds = new Set(getVisibleSubcategories(site, categoryId).map((s) => s.id));
  return getActiveProducts(site).filter(
    (p) => p.categoryId === categoryId || visibleSubIds.has(p.categoryId),
  );
}

export function getProductsForSubcategoryView(
  site: SiteProject,
  subcategoryId: string,
): ShopProduct[] {
  return getActiveProducts(site).filter((p) => p.categoryId === subcategoryId);
}

export function applyStoreFiltersAndSort(
  products: ShopProduct[],
  filters: StoreFilters,
): ShopProduct[] {
  const q = filters.search.trim().toLowerCase();
  const list = products.filter((p) => {
    if (filters.inStockOnly && p.stock <= 0) return false;
    if (q) {
      const hay = `${p.name} ${p.description || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...list];
  if (filters.sort === 'price-asc') {
    sorted.sort((a, b) => a.price - b.price);
  } else if (filters.sort === 'price-desc') {
    sorted.sort((a, b) => b.price - a.price);
  } else {
    sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  return sorted;
}

/** One sample category to create; `parent` names another sample category (level 1). */
export interface SampleCategory {
  key: string;
  parent: string | null;
  input: Omit<CategoryCreateInput, 'parentId'>;
}

/** One sample product to create in the sample category `category`. */
export interface SampleProduct {
  category: string;
  input: Omit<ProductCreateInput, 'categoryId'>;
}

/**
 * « Ajouter des exemples » in Step 7: the categories and products to create through the API, in
 * order (parents first).
 */
export function createSampleCatalogueData(): {
  categories: SampleCategory[];
  products: SampleProduct[];
} {
  return {
    categories: [
      {
        key: 'vetements',
        parent: null,
        input: {
          name: 'Vêtements',
          description: 'Essentiels en coton biologique et coupes soignées.',
          imageAlt: 'Collection de vêtements',
          position: 1,
          visible: true,
        },
      },
      {
        key: 'tshirts',
        parent: 'vetements',
        input: {
          name: 'T-shirts',
          description: 'T-shirts épais fabriqués en séries maîtrisées.',
          imageAlt: 'Sous-catégorie T-shirts',
          position: 1,
          visible: true,
        },
      },
      {
        key: 'robes',
        parent: 'vetements',
        input: {
          name: 'Robes',
          description: 'Robes fluides pensées pour la mi-saison.',
          imageAlt: 'Sous-catégorie Robes',
          position: 2,
          visible: true,
        },
      },
      {
        key: 'accessoires',
        parent: null,
        input: {
          name: 'Accessoires',
          description: 'Pièces de maroquinerie et horlogerie intemporelles.',
          imageAlt: 'Collection d’accessoires',
          position: 2,
          visible: true,
        },
      },
    ],
    products: [
      {
        category: 'tshirts',
        input: {
          name: 'T-shirt coton lourd Écru',
          price: 39,
          compareAtPrice: 49,
          description: 'Jersey 240 g/m² en coton biologique peigné, col rond renforcé.',
          stock: 18,
          status: 'active',
        },
      },
      {
        category: 'robes',
        input: {
          name: 'Robe midi lin naturel',
          price: 115,
          compareAtPrice: null,
          description: 'Lin lavé respirant, coupe droite ceinturée à la taille.',
          stock: 7,
          status: 'active',
        },
      },
      {
        category: 'accessoires',
        input: {
          name: 'Sac cabas toile & cuir',
          price: 89.5,
          compareAtPrice: 109,
          description: 'Toile épaisse déperlante, anses en cuir pleine fleur et poche intérieure.',
          stock: 11,
          status: 'active',
        },
      },
      {
        category: 'accessoires',
        input: {
          name: 'Montre classique cadran ivoire',
          price: 165,
          compareAtPrice: null,
          description: 'Boîtier acier brossé 38 mm, bracelet cuir surpiqué, étanche 5 ATM.',
          stock: 4,
          status: 'active',
        },
      },
    ],
  };
}

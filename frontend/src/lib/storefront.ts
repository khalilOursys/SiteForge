import {
  visibleCatalogueIds,
  type CategoryCreateInput,
  type ProductCreateInput,
} from '@siteforge/shared';
import type { ShopCategory, ShopProduct, SiteProject } from '../types/builder';

// Catalogue rules on the owner's catalogue (loaded from the API), for Step 7 and the wizard. The
// published shop pages apply the same rule on the server (step 38, `shared/src/shop-view.ts`). Visibility is the shared rule
// the API applies to its public routes (`visibleCatalogueIds()` in `shared/src/catalogue.ts`):
// a category shows only if it is visible and holds an active product (a level-1 one also through
// a visible subcategory), and a product only if it is active and its category shows. So what the
// preview offers is what the order route accepts.

/** French labels of the product statuses (decision `enum-values`). */
export const PRODUCT_STATUS_LABELS: Record<ShopProduct['status'], string> = {
  active: 'Actif',
  draft: 'Brouillon',
};

/** French label of an order status. */
export const ORDER_STATUS_LABELS: Record<string, string> = { new: 'nouvelle' };

const byPosition = (a: ShopCategory, b: ShopCategory) => a.position - b.position;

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

/** Hidden or empty level-1 categories never appear on the storefront. */
export function getVisibleLevel1Categories(site: SiteProject): ShopCategory[] {
  const { categoryIds } = visibleIds(site);
  return getLevel1Categories(site).filter((cat) => categoryIds.has(cat.id));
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

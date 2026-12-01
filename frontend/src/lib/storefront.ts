import type {
  CatalogueCategory,
  CatalogueProduct,
  GeneratedRoute,
  SiteProject,
  StoreFilters,
} from '../types/builder';
import { generateId } from './storage';

export function createDefaultRoute(): GeneratedRoute {
  return {
    page: 'accueil',
    categoryId: null,
    subcategoryId: null,
    productId: null,
    selectedImageIdx: 0,
  };
}

export function getActiveProducts(site: SiteProject): CatalogueProduct[] {
  return (site.products || []).filter((p) => p.status === 'actif');
}

export function getLevel1Categories(site: SiteProject): CatalogueCategory[] {
  return (site.categories || [])
    .filter((c) => !c.parentId)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

export function getSubcategoriesOf(site: SiteProject, parentId: string): CatalogueCategory[] {
  return (site.categories || [])
    .filter((c) => c.parentId === parentId)
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

/**
 * Hidden or empty subcategories never appear on the storefront.
 */
export function getVisibleSubcategories(site: SiteProject, parentId: string): CatalogueCategory[] {
  const active = getActiveProducts(site);
  return getSubcategoriesOf(site, parentId).filter(
    (sub) => sub.visible && active.some((p) => p.categoryId === sub.id),
  );
}

/**
 * Hidden or empty level-1 categories never appear on the storefront.
 */
export function getVisibleLevel1Categories(site: SiteProject): CatalogueCategory[] {
  const active = getActiveProducts(site);
  return getLevel1Categories(site).filter((cat) => {
    if (!cat.visible) return false;
    if (active.some((p) => p.categoryId === cat.id)) return true;
    return getVisibleSubcategories(site, cat.id).length > 0;
  });
}

export function getProductsForCategoryView(
  site: SiteProject,
  categoryId: string,
): CatalogueProduct[] {
  const active = getActiveProducts(site);
  const visibleSubIds = new Set(getVisibleSubcategories(site, categoryId).map((s) => s.id));
  return active.filter((p) => p.categoryId === categoryId || visibleSubIds.has(p.categoryId));
}

export function getProductsForSubcategoryView(
  site: SiteProject,
  subcategoryId: string,
): CatalogueProduct[] {
  return getActiveProducts(site).filter((p) => p.categoryId === subcategoryId);
}

export function applyStoreFiltersAndSort(
  products: CatalogueProduct[],
  filters: StoreFilters,
): CatalogueProduct[] {
  const q = filters.search.trim().toLowerCase();
  const list = products.filter((p) => {
    if (filters.inStockOnly && (Number(p.stock) || 0) <= 0) return false;
    if (q) {
      const hay = `${p.name} ${p.description || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...list];
  if (filters.sort === 'price-asc') {
    sorted.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (filters.sort === 'price-desc') {
    sorted.sort((a, b) => Number(b.price) - Number(a.price));
  } else {
    sorted.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
  }
  return sorted;
}

export function createSampleCatalogueData(): {
  categories: CatalogueCategory[];
  products: CatalogueProduct[];
} {
  const now = Date.now();
  const catVetementsId = generateId('cat');
  const subTshirtsId = generateId('cat');
  const subRobesId = generateId('cat');
  const catAccessoiresId = generateId('cat');

  return {
    categories: [
      {
        id: catVetementsId,
        name: 'Vêtements',
        description: 'Essentiels en coton biologique et coupes soignées.',
        image: '',
        imageAlt: 'Collection de vêtements',
        order: 1,
        visible: true,
        parentId: null,
      },
      {
        id: subTshirtsId,
        name: 'T-shirts',
        description: 'T-shirts épais fabriqués en séries maîtrisées.',
        image: '',
        imageAlt: 'Sous-catégorie T-shirts',
        order: 1,
        visible: true,
        parentId: catVetementsId,
      },
      {
        id: subRobesId,
        name: 'Robes',
        description: 'Robes fluides pensées pour la mi-saison.',
        image: '',
        imageAlt: 'Sous-catégorie Robes',
        order: 2,
        visible: true,
        parentId: catVetementsId,
      },
      {
        id: catAccessoiresId,
        name: 'Accessoires',
        description: 'Pièces de maroquinerie et horlogerie intemporelles.',
        image: '',
        imageAlt: 'Collection d’accessoires',
        order: 2,
        visible: true,
        parentId: null,
      },
    ],
    products: [
      {
        id: generateId('prod'),
        name: 'T-shirt coton lourd Écru',
        categoryId: subTshirtsId,
        price: 39.0,
        compareAtPrice: 49.0,
        images: [],
        description: 'Jersey 240 g/m² en coton biologique peigné, col rond renforcé.',
        stock: 18,
        status: 'actif',
        createdAt: new Date(now - 30000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Robe midi lin naturel',
        categoryId: subRobesId,
        price: 115.0,
        compareAtPrice: null,
        images: [],
        description: 'Lin lavé respirant, coupe droite ceinturée à la taille.',
        stock: 7,
        status: 'actif',
        createdAt: new Date(now - 20000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Sac cabas toile & cuir',
        categoryId: catAccessoiresId,
        price: 89.5,
        compareAtPrice: 109.0,
        images: [],
        description: 'Toile épaisse déperlante, anses en cuir pleine fleur et poche intérieure.',
        stock: 11,
        status: 'actif',
        createdAt: new Date(now - 10000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Montre classique cadran ivoire',
        categoryId: catAccessoiresId,
        price: 165.0,
        compareAtPrice: null,
        images: [],
        description: 'Boîtier acier brossé 38 mm, bracelet cuir surpiqué, étanche 5 ATM.',
        stock: 4,
        status: 'actif',
        createdAt: new Date(now).toISOString(),
      },
    ],
  };
}

import type { ShopCatalogue } from '@siteforge/shared';

// The catalogue a Pack 2 design is checked with when the site has no product on sale yet (step 37,
// T071, part H): without it the category and product pages, the cards and the cart lines would go
// unchecked. Fictional, never shown to visitors: two level-1 categories and one subcategory, a
// discounted product, a new one, a sold-out one, no pictures (the platform's placeholder).

const AT = '2026-01-01T00:00:00.000Z';
const C1 = '5a0f1d3e-0001-4c7a-9e11-000000000001';
const C2 = '5a0f1d3e-0002-4c7a-9e11-000000000002';
const C3 = '5a0f1d3e-0003-4c7a-9e11-000000000003';

const category = (id: string, name: string, parentId: string | null, position: number) => ({
  id,
  parentId,
  name,
  description: `Une sélection « ${name} » pour vérifier le design.`,
  imageUrl: null,
  imageAlt: '',
  position,
  visible: true,
  createdAt: AT,
  updatedAt: AT,
});

const product = (
  n: number,
  categoryId: string,
  name: string,
  price: number,
  extra: { compareAtPrice?: number; stock?: number; createdAt?: string } = {},
) => ({
  id: `5a0f1d3e-1000-4c7a-9e11-00000000000${n}`,
  categoryId,
  name,
  description:
    'Un article d’exemple au nom assez long pour passer sur deux lignes dans une carte.\n\nUn second paragraphe pour la description du produit.',
  price,
  compareAtPrice: extra.compareAtPrice ?? null,
  stock: extra.stock ?? 8,
  status: 'active' as const,
  vatRateBp: 2000,
  images: [],
  createdAt: extra.createdAt ?? AT,
  updatedAt: AT,
});

export const SAMPLE_CATALOGUE: ShopCatalogue = {
  categories: [
    category(C1, 'Sélection', null, 0),
    category(C2, 'Nouveautés', null, 1),
    category(C3, 'Coffrets', C2, 0),
  ],
  products: [
    product(1, C1, 'Coffret découverte de la maison', 24.9, { compareAtPrice: 29.9 }),
    product(2, C1, 'Carte cadeau', 30),
    product(3, C2, 'Édition de saison', 12.5, { createdAt: new Date().toISOString() }),
    product(4, C3, 'Grand coffret', 59, { stock: 0 }),
    product(5, C2, 'Petit format', 6.8),
  ],
};

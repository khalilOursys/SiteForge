import {
  CATALOGUE_MESSAGES,
  compareAtPriceError,
  eurosToCents,
  formatEuroInput,
  isEuroAmount,
  parseEuroInput,
  productCreateSchema,
  productImageOrderSchema,
  visibleCatalogue,
  visibleCatalogueIds,
  type ShopCatalogue,
  type ShopCategory,
  type ShopProduct,
} from '@siteforge/shared';
import { newOrderReference } from './orders.service';

// The storefront rule (ported from frontend `src/lib/storefront.ts` into `shared`) and the money
// helpers the API relies on. The database side is in test/catalogue.e2e-spec.ts.

const category = (
  id: string,
  parentId: string | null = null,
  visible = true,
): Pick<ShopCategory, 'id' | 'parentId' | 'visible'> => ({ id, parentId, visible });

const product = (
  id: string,
  categoryId: string,
  status: ShopProduct['status'] = 'active',
): Pick<ShopProduct, 'id' | 'categoryId' | 'status'> => ({ id, categoryId, status });

const ids = (set: Set<string>) => [...set].sort();

describe('visibleCatalogueIds (storefront visibility)', () => {
  it('shows a visible category that holds an active product, and that product', () => {
    const result = visibleCatalogueIds([category('c1')], [product('p1', 'c1')]);
    expect(ids(result.categoryIds)).toEqual(['c1']);
    expect(ids(result.productIds)).toEqual(['p1']);
  });

  it('hides an empty category and one that holds only drafts', () => {
    const result = visibleCatalogueIds(
      [category('empty'), category('drafts')],
      [product('d1', 'drafts', 'draft')],
    );
    expect(result.categoryIds.size).toBe(0);
    expect(result.productIds.size).toBe(0);
  });

  it('hides a hidden category and its products, even active ones', () => {
    const result = visibleCatalogueIds([category('c1', null, false)], [product('p1', 'c1')]);
    expect(result.categoryIds.size).toBe(0);
    expect(result.productIds.size).toBe(0);
  });

  it('shows a level-1 category through a visible subcategory with no product of its own', () => {
    const result = visibleCatalogueIds(
      [category('parent'), category('sub', 'parent')],
      [product('p1', 'sub')],
    );
    expect(ids(result.categoryIds)).toEqual(['parent', 'sub']);
    expect(ids(result.productIds)).toEqual(['p1']);
  });

  it('hides a hidden subcategory and its products but keeps its visible parent', () => {
    const result = visibleCatalogueIds(
      [category('parent'), category('sub', 'parent', false)],
      [product('p1', 'parent'), product('p2', 'sub')],
    );
    expect(ids(result.categoryIds)).toEqual(['parent']);
    expect(ids(result.productIds)).toEqual(['p1']);
  });

  it('hides a subcategory under a hidden parent, and the parent', () => {
    const result = visibleCatalogueIds(
      [category('parent', null, false), category('sub', 'parent')],
      [product('p1', 'sub')],
    );
    expect(result.categoryIds.size).toBe(0);
    expect(result.productIds.size).toBe(0);
  });

  it('hides a subcategory whose parent is missing or is itself a subcategory', () => {
    const result = visibleCatalogueIds(
      [category('a'), category('b', 'a'), category('c', 'b'), category('orphan', 'gone')],
      [product('p1', 'c'), product('p2', 'orphan')],
    );
    expect(result.categoryIds.size).toBe(0);
    expect(result.productIds.size).toBe(0);
  });

  it('keeps drafts out next to active products of the same category', () => {
    const result = visibleCatalogueIds(
      [category('c1')],
      [product('p1', 'c1'), product('p2', 'c1', 'draft')],
    );
    expect(ids(result.productIds)).toEqual(['p1']);
  });

  it('visibleCatalogue() filters the full objects and keeps their order', () => {
    const now = new Date().toISOString();
    const full: ShopCatalogue = {
      categories: [
        {
          ...category('b'),
          name: 'B',
          description: '',
          imageUrl: null,
          imageAlt: '',
          position: 2,
          createdAt: now,
          updatedAt: now,
        },
        {
          ...category('a'),
          name: 'A',
          description: '',
          imageUrl: null,
          imageAlt: '',
          position: 1,
          createdAt: now,
          updatedAt: now,
        },
        {
          ...category('h', null, false),
          name: 'H',
          description: '',
          imageUrl: null,
          imageAlt: '',
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
      products: ['a', 'b', 'h'].map((cat) => ({
        ...product(`p-${cat}`, cat),
        name: cat,
        description: '',
        vatRateBp: 2000,
        price: 1,
        compareAtPrice: null,
        stock: 1,
        images: [],
        createdAt: now,
        updatedAt: now,
      })),
    };
    const visible = visibleCatalogue(full);
    expect(visible.categories.map((c) => c.id)).toEqual(['b', 'a']);
    expect(visible.products.map((p) => p.id)).toEqual(['p-a', 'p-b']);
  });
});

describe('money helpers (decision price-storage)', () => {
  it('accepts euro amounts with at most two decimals', () => {
    expect(isEuroAmount(0)).toBe(true);
    expect(isEuroAmount(12.5)).toBe(true);
    expect(isEuroAmount(19.99)).toBe(true);
    expect(isEuroAmount(0.1 + 0.2)).toBe(true); // float noise is still 0.30 €
    expect(isEuroAmount(12.345)).toBe(false);
    expect(isEuroAmount(-1)).toBe(false);
    expect(isEuroAmount(Number.NaN)).toBe(false);
    expect(isEuroAmount(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isEuroAmount(1_000_001)).toBe(false);
  });

  it('converts euros to integer cents without float drift', () => {
    expect(eurosToCents(19.99)).toBe(1999);
    expect(eurosToCents(0.1 + 0.2)).toBe(30);
    expect(eurosToCents(89.5)).toBe(8950);
    expect(eurosToCents(115)).toBe(11500);
  });

  it('wants a crossed-out price strictly higher than the price', () => {
    expect(compareAtPriceError(3900, 4900)).toBeNull();
    expect(compareAtPriceError(3900, null)).toBeNull();
    expect(compareAtPriceError(3900, 3900)).toMatch(/strictement supérieur/);
    expect(compareAtPriceError(3900, 100)).toMatch(/strictement supérieur/);
  });

  it('productCreateSchema refuses a bad price with the French message', () => {
    const result = productCreateSchema.safeParse({
      name: 'T-shirt',
      categoryId: '11111111-1111-4111-8111-111111111111',
      price: '39',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/^Prix invalide/);
  });

  it('parseEuroInput reads French and English amounts typed in a form (step 23)', () => {
    expect(parseEuroInput('12,50')).toBe(12.5);
    expect(parseEuroInput('12.5')).toBe(12.5);
    expect(parseEuroInput(' 1 200,00 € ')).toBe(1200);
    expect(parseEuroInput('1 200,5')).toBe(1200.5);
    expect(parseEuroInput('0')).toBe(0);
    for (const bad of ['', '12,505', '-3', '12,5,0', 'douze', '1e3', '2000000']) {
      expect(parseEuroInput(bad)).toBeNull();
    }
    expect(formatEuroInput(12.5)).toBe('12,50');
    expect(formatEuroInput(39)).toBe('39,00');
  });

  it('productImageOrderSchema wants each id once, at most 6 (step 23)', () => {
    const id = (n: number) => `11111111-1111-4111-8111-11111111111${n}`;
    expect(productImageOrderSchema.safeParse({ ids: [id(1), id(2)] }).success).toBe(true);
    for (const ids of [[], [id(1), id(1)], [1, 2, 3, 4, 5, 6, 7].map(id), ['x']]) {
      const result = productImageOrderSchema.safeParse({ ids });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe(CATALOGUE_MESSAGES.invalidImageOrder);
    }
  });
});

describe('newOrderReference', () => {
  it('is « CMD- » and 8 unambiguous characters, different each time', () => {
    const refs = new Set(Array.from({ length: 200 }, () => newOrderReference()));
    expect(refs.size).toBe(200);
    for (const ref of refs) expect(ref).toMatch(/^CMD-[2-9A-HJ-NP-Z]{8}$/);
  });
});

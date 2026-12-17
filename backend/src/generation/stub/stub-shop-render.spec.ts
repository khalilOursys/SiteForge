import {
  renderSitePage,
  SECTORS,
  sitePlanSchema,
  type ShopCatalogue,
  type ShopCategory,
  type ShopProduct,
  type SitePlanV2,
  type SiteRoute,
} from '@siteforge/shared';
import type { GenerationInput } from '../generation.types';
import { StubGenerator } from './stub.generator';

/**
 * T055 (step 25, decision `shop-sections`): a plan the generator writes for a Pack 2 site renders
 * as a shop. The shop's blocks aren't plan sections: the home page takes them from the live
 * catalogue (step 38), so a generated plan must render them with products, and render cleanly
 * before the owner has added any.
 */

const ACTIVITIES: Record<(typeof SECTORS)[number], string> = {
  food: 'Épicerie fine',
  fashion: 'Boutique de vêtements',
  craft: 'Atelier de menuiserie',
  beauty: 'Institut de beauté',
  advisory: 'Cabinet comptable',
  health: 'Pharmacie',
  sport: 'Magasin de sport',
  tourism: 'Chambres d’hôtes',
  auto: 'Garage automobile',
  general: 'Location de vélos',
};

function input(activity: string): GenerationInput {
  return {
    businessName: 'Maison Durand',
    activity,
    description: 'Une entreprise locale qui vend ses produits en ligne et en boutique.',
    pack: 'ecommerce',
    style: 'moderne',
    palette: { primary: '#1d4ed8', secondary: '#111827', accent: '#b45309' },
    hasLogo: false,
    contact: {
      email: 'contact@maison-durand.fr',
      phone: '05 56 00 12 34',
      address: '3 place du Marché',
      city: 'Bordeaux',
      postalCode: '33000',
    },
  };
}

const PRODUCT_ID = '0b6f6b3e-6a4e-4c11-9a8e-1f2d3c4b5a69';
const at = '2026-12-01T00:00:00.000Z';

function category(id: string, name: string, extra: Partial<ShopCategory> = {}): ShopCategory {
  return {
    id,
    parentId: null,
    name,
    description: '',
    imageUrl: null,
    imageAlt: '',
    position: 0,
    visible: true,
    createdAt: at,
    updatedAt: at,
    ...extra,
  };
}

function product(id: string, extra: Partial<ShopProduct> = {}): ShopProduct {
  return {
    id,
    categoryId: 'c1',
    name: 'Coffret découverte',
    description: 'Une sélection de nos meilleurs produits.',
    price: 39.9,
    compareAtPrice: null,
    stock: 4,
    vatRateBp: 2000,
    status: 'active',
    images: [],
    createdAt: at,
    updatedAt: at,
    ...extra,
  };
}

const CATALOGUE: ShopCatalogue = {
  categories: [category('c1', 'Coffrets'), category('c2', 'Épicerie', { position: 1 })],
  products: [
    product(PRODUCT_ID),
    product('0b6f6b3e-6a4e-4c11-9a8e-1f2d3c4b5a70', { categoryId: 'c2', name: 'Huile d’olive' }),
  ],
};
const EMPTY: ShopCatalogue = { categories: [], products: [] };

function render(plan: SitePlanV2, catalogue: ShopCatalogue, route: SiteRoute = { page: 'home' }) {
  return renderSitePage({
    plan,
    hasShop: true,
    siteId: 'site-1',
    catalogue,
    route,
    origin: 'https://maison-durand.siteforge.fr',
    now: new Date('2026-12-16T09:00:00.000Z'),
  });
}

/** The page's body: the inlined CSS above it quotes template markers in its comments. */
const bodyOf = (html: string) => html.slice(html.indexOf('<body'));

async function generatedPlans(): Promise<[string, SitePlanV2][]> {
  const generator = new StubGenerator();
  const plans: [string, SitePlanV2][] = [];
  for (const [sector, activity] of Object.entries(ACTIVITIES)) {
    // What GenerationService saves: only output that passes the shared schema.
    plans.push([sector, sitePlanSchema.parse(await generator.generate(input(activity)))]);
  }
  return plans;
}

describe('Generated Pack 2 plans render as a shop (T055)', () => {
  let plans: [string, SitePlanV2][];
  beforeAll(async () => {
    plans = await generatedPlans();
  });

  it('shows the shop blocks, the shop link and the cart on the home page', () => {
    for (const [sector, plan] of plans) {
      const { html, status } = render(plan, CATALOGUE);
      expect([sector, status]).toEqual([sector, 200]);
      const checks = {
        categories: html.includes('>Explorez par catégorie</h2>'),
        essentials: html.includes('>Nos essentiels</h2>'),
        product: html.includes(`href="/produit/${PRODUCT_ID}"`),
        shopLink: html.includes('href="/boutique"'),
        cart: html.includes('href="/panier" data-sf="cart"'),
        miniCart: html.includes('id="sf-minicart"'),
        unfilled: /\{\{|\}\}|undefined|\[object Object\]/.test(bodyOf(html)),
      };
      expect([sector, checks]).toEqual([
        sector,
        {
          categories: true,
          essentials: true,
          product: true,
          shopLink: true,
          cart: true,
          miniCart: true,
          unfilled: false,
        },
      ]);
    }
  });

  it('renders every shop page of a generated plan', () => {
    const routes: SiteRoute[] = [
      { page: 'catalogue' },
      { page: 'category', slug: 'coffrets' },
      { page: 'product', id: PRODUCT_ID },
      { page: 'cart' },
    ];
    for (const [sector, plan] of plans) {
      for (const route of routes) {
        const { html, status } = render(plan, CATALOGUE, route);
        expect([sector, route.page, status]).toEqual([sector, route.page, 200]);
        // The cart is filled by the runtime from the visitor's browser; the others list it.
        if (route.page !== 'cart') expect(html).toContain('Coffret découverte');
        expect(bodyOf(html)).not.toMatch(/\{\{|\}\}|undefined|\[object Object\]/);
      }
    }
  });

  it('renders cleanly before the owner has added any product', () => {
    for (const [sector, plan] of plans) {
      const home = render(plan, EMPTY);
      expect([sector, home.status]).toEqual([sector, 200]);
      // No empty shop block on the home page; the hero, the shop link and the cart stay.
      expect(home.html).not.toContain('>Nos essentiels</h2>');
      expect(home.html).not.toContain('>Explorez par catégorie</h2>');
      expect(home.html).toContain('href="/boutique"');
      expect(home.html).toContain('href="/panier" data-sf="cart"');
      const shop = render(plan, EMPTY, { page: 'catalogue' });
      expect([sector, shop.status]).toEqual([sector, 200]);
      expect(shop.html).toContain('Aucun produit en vente pour le moment');
    }
  });
});

// Unit tests of the shop pages' rules (step 38 part E, decision `shop-rendering`): paths, filters,
// category slugs, links in templates, the visitor's cart and the order form. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ShopCategory, ShopProduct } from '../src/catalogue.js';
import {
  cartCount,
  cartWithAdded,
  cartWithout,
  cartWithQuantity,
  formatEuros,
  lineTotal,
  orderCustomerErrors,
  parseCarts,
} from '../src/shop-rules.js';
import {
  categorySlugs,
  filterShopProducts,
  parseShopFilters,
  parseSitePath,
  slugify,
} from '../src/shop-view.js';
import { parseTemplate, renderTemplate, safeLink } from '../src/template.js';

const ID = '0b6f6b3e-6a4e-4c11-9a8e-1f2d3c4b5a69';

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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
}

function product(id: string, extra: Partial<ShopProduct> = {}): ShopProduct {
  return {
    id,
    categoryId: 'c1',
    name: id,
    description: '',
    price: 10,
    compareAtPrice: null,
    stock: 5,
    status: 'active',
    images: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  };
}

describe('site paths', () => {
  it('knows the shop pages', () => {
    assert.deepEqual(parseSitePath('/'), { page: 'home' });
    assert.deepEqual(parseSitePath('/index.html'), { page: 'home' });
    assert.deepEqual(parseSitePath('/boutique'), { page: 'catalogue' });
    assert.deepEqual(parseSitePath('/boutique/'), { page: 'catalogue' });
    assert.deepEqual(parseSitePath('/panier'), { page: 'cart' });
    assert.deepEqual(parseSitePath('/commande'), { page: 'checkout' });
    assert.deepEqual(parseSitePath('/categorie/robes-ete'), {
      page: 'category',
      slug: 'robes-ete',
    });
    assert.deepEqual(parseSitePath(`/produit/${ID.toUpperCase()}`), { page: 'product', id: ID });
  });

  it('refuses anything else', () => {
    for (const path of [
      '/admin',
      '/categorie/',
      '/categorie/Robes',
      '/categorie/a--b',
      '/categorie/a/b',
      '/produit/12',
      `/produit/${ID}/x`,
      '//boutique',
    ]) {
      assert.equal(parseSitePath(path), null, path);
    }
  });
});

describe('category filters', () => {
  it('reads the query string, ignoring unknown values', () => {
    assert.deepEqual(parseShopFilters('?q=lin+bio&tri=prix-croissant&stock=1'), {
      q: 'lin bio',
      tri: 'prix-croissant',
      stock: true,
    });
    assert.deepEqual(parseShopFilters('tri=cher&stock=oui&q=%E0%A4%A'), {
      q: '',
      tri: 'nouveautes',
      stock: false,
    });
    assert.equal(parseShopFilters(`q=${'a'.repeat(300)}`).q.length, 100);
  });

  it('searches without accents and sorts', () => {
    const list = [
      product('a', { name: 'Crème', price: 30, createdAt: '2026-01-02T00:00:00.000Z' }),
      product('b', { name: 'Pain', description: 'Levain épeautre', price: 5, stock: 0 }),
      product('c', { name: 'Brioche', price: 12, createdAt: '2026-01-03T00:00:00.000Z' }),
    ];
    const ids = (filters: string) =>
      filterShopProducts(list, parseShopFilters(filters)).map((p) => p.id);
    assert.deepEqual(ids(''), ['c', 'a', 'b']);
    assert.deepEqual(ids('tri=prix-croissant'), ['b', 'c', 'a']);
    assert.deepEqual(ids('tri=prix-decroissant'), ['a', 'c', 'b']);
    assert.deepEqual(ids('q=creme'), ['a']);
    assert.deepEqual(ids('q=EPEAUTRE'), ['b']);
    assert.deepEqual(ids('stock=1'), ['c', 'a']);
  });
});

describe('category slugs', () => {
  it('slugifies French names', () => {
    assert.equal(slugify('Robes & jupes d’été'), 'robes-jupes-d-ete');
    assert.equal(slugify('  Œuvres  '), 'uvres');
    assert.equal(slugify('!!!'), 'categorie');
  });

  it('numbers duplicates, level 1 first, by position', () => {
    const slugs = categorySlugs([
      category('sub', 'Robes', { parentId: 'b', position: 0 }),
      category('b', 'Robes', { position: 2 }),
      category('a', 'Robes', { position: 1 }),
    ]);
    assert.equal(slugs.get('a'), 'robes');
    assert.equal(slugs.get('b'), 'robes-2');
    assert.equal(slugs.get('sub'), 'robes-3');
  });
});

describe('links in templates', () => {
  it('lets the site’s own pages and anchors through', () => {
    for (const link of [
      '/',
      '/boutique',
      '/categorie/robes?q=lin&tri=prix-croissant&stock=1',
      '/#s-about',
      '#s-about',
      '/api/files/x.png',
      'https://example.com/a',
    ]) {
      assert.equal(safeLink(link), link, link);
    }
  });

  it('refuses other hosts, scripts and odd characters', () => {
    for (const link of [
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/a b',
      '/a"onmouseover=x',
      'boutique',
      'http://example.com',
      '#',
    ]) {
      assert.equal(safeLink(link), '', link);
    }
  });

  it('applies to href and action only', () => {
    const template = parseTemplate(
      '<a href="{{url a}}">x</a><form action="{{url a}}"></form><img src="{{url a}}" alt="">',
    );
    assert.equal(
      renderTemplate(template, { a: '/panier' }),
      '<a href="/panier">x</a><form action="/panier"></form><img src="" alt="">',
    );
  });
});

describe('the visitor’s cart', () => {
  const p = { id: 'p1', stock: 3 };

  it('adds within the stock', () => {
    let cart = cartWithAdded([], p, 2);
    assert.deepEqual(cart, [{ productId: 'p1', quantity: 2 }]);
    cart = cartWithAdded(cart, p, 5);
    assert.deepEqual(cart, [{ productId: 'p1', quantity: 3 }]);
    assert.deepEqual(cartWithAdded([], { id: 'p2', stock: 0 }, 1), []);
    assert.deepEqual(cartWithAdded([], p, 0), [{ productId: 'p1', quantity: 1 }]);
    assert.equal(cartCount([...cart, { productId: 'p2', quantity: 4 }]), 7);
  });

  it('sets and removes lines', () => {
    const cart = [
      { productId: 'p1', quantity: 2 },
      { productId: 'p2', quantity: 1 },
    ];
    assert.deepEqual(cartWithQuantity(cart, 'p1', 9, 4)[0], { productId: 'p1', quantity: 4 });
    assert.deepEqual(cartWithQuantity(cart, 'p1', 0, 4), [{ productId: 'p2', quantity: 1 }]);
    assert.deepEqual(cartWithout(cart, 'p2'), [{ productId: 'p1', quantity: 2 }]);
  });

  it('reads back only well-formed carts', () => {
    assert.deepEqual(parseCarts(null), {});
    assert.deepEqual(parseCarts('not json'), {});
    assert.deepEqual(parseCarts('[1]'), {});
    assert.deepEqual(
      parseCarts(
        JSON.stringify({
          s1: [
            { productId: 'p1', quantity: 2 },
            { productId: 'p2', quantity: 0 },
            { productId: 3, quantity: 1 },
            { productId: 'p4', quantity: 1.5 },
            { productId: 'p5', quantity: 5000 },
          ],
          s2: 'x',
        }),
      ),
      {
        s1: [
          { productId: 'p1', quantity: 2 },
          { productId: 'p5', quantity: 999 },
        ],
      },
    );
  });
});

describe('the order form', () => {
  const valid = {
    name: 'Claire Bernard',
    email: 'claire@exemple.fr',
    phone: '06 12 34 56 78',
    address: '22 avenue Victor Hugo',
    postalCode: '75016',
    city: 'Paris',
    notes: '',
  };

  it('accepts complete details', () => {
    assert.deepEqual(orderCustomerErrors(valid), []);
  });

  it('lists the problems in the form’s order', () => {
    const errors = orderCustomerErrors({ ...valid, name: ' ', email: 'claire@', city: '' });
    assert.deepEqual(
      errors.map((e) => e.field),
      ['name', 'email', 'city'],
    );
    assert.equal(errors[0].message, 'Indiquez votre nom.');
    assert.equal(orderCustomerErrors({ ...valid, notes: 'x'.repeat(1001) })[0].field, 'notes');
  });
});

describe('money', () => {
  it('formats euros the French way', () => {
    assert.match(formatEuros(39), /^39,00\s€$/u);
    assert.match(formatEuros(1234.5), /^1\s234,50\s€$/u);
    assert.match(formatEuros(Number.NaN), /^0,00\s€$/u);
    assert.equal(lineTotal(19.99, 3), 59.97);
  });
});

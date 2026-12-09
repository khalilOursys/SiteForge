// Step 38 parts G–I (T072, decision `lina-layout-match`): our shop pages next to the reference
// « Boutique Lina ». Renders the template `classic` with a sample catalogue (Unsplash test photos,
// screens only: never part of a template or a plan) through the real `renderSitePage()`, takes
// screens at 375 and 1280 px next to the reference's pages, and checks overflow and axe.
// Throwaway tooling for the approval (the part B prototype script was deleted in part O).
//
// The pages are served from a fake origin (`http://lina.test`, Playwright routes): the catalogue
// route answers with the sample catalogue, the order route with a sample order, the fonts come from
// node_modules; a sample cart is put in localStorage for the cart and order pages.
//
//   npx tsx e2e/lina-38.ts            → e2e/.output/lina-38/ (open index.html there)
//   npx tsx e2e/lina-38.ts --themes   → also /boutique in the 10 themes (overflow and axe)
//   npx tsx e2e/lina-38.ts --pages    → also a showcase site's 4 pages in the 10 themes (part I)
//   npx tsx e2e/lina-38.ts --info     → also /mentions-legales and /faq in the 10 themes, both packs
//                                       (part J)
//   npx tsx e2e/lina-38.ts --only=faq,mentions-legales → only those screens of the main list
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';
import {
  CART_STORAGE_KEY,
  escapeHtml,
  parseSitePath,
  parseShopFilters,
  renderSitePage,
  SITE_THEMES,
  type ShopCatalogue,
  type ShopCategory,
  type ShopCustomerAccount,
  type ShopOrder,
  type ShopProduct,
  type SitePlanV2,
  type SiteRoute,
  type SiteTheme,
} from '@siteforge/shared';
import { buildStubPlan } from '../backend/src/generation/stub/stub.generator';
import { STYLE_PALETTES } from '../frontend/src/lib/storage';
import { SAMPLES } from './flows';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'e2e', '.output', 'lina-38');
const REFERENCE = path.join(ROOT, 'docs', 'reference-sites');
const WIDTHS = [375, 1280] as const;
const NOW = new Date('2026-12-08T10:00:00Z');
const ORIGIN = 'http://lina.test';
const SITE_ID = 'site-sample';
const productId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const photo = (id: string, w = 800) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

function fontStylesheets(theme: SiteTheme): string[] {
  const css = readFileSync(
    path.join(ROOT, 'frontend', 'src', 'site-runtime', 'fonts', `${theme}.css`),
    'utf8',
  );
  return [...css.matchAll(/@import '([^']+)'/g)].map(([, spec]) => {
    const file = /\.css$/.test(spec) ? spec : `${spec}/index.css`;
    return `${ORIGIN}/_nm/${file}`;
  });
}

function runtimeScript(): string {
  return buildSync({
    entryPoints: [path.join(ROOT, 'frontend', 'src', 'site-runtime', 'index.ts')],
    bundle: true,
    format: 'iife',
    minify: true,
    write: false,
    target: 'es2022',
  }).outputFiles[0].text;
}

function shopPlan(theme?: SiteTheme, pack: 'ecommerce' | 'vitrine' = 'ecommerce'): SitePlanV2 {
  const s = SAMPLES[pack];
  const plan = buildStubPlan(
    {
      businessName: s.name,
      activity: s.activity,
      description: s.description,
      pack: pack === 'vitrine' ? 'showcase' : 'ecommerce',
      style: 'editorial',
      palette: STYLE_PALETTES.editorial,
      hasLogo: false,
      contact: {
        email: s.email,
        phone: s.phone,
        address: '8 rue Kervégan',
        city: s.city,
        postalCode: '44000',
      },
    },
    NOW,
  );
  if (theme) plan.theme = theme;
  // Screens only: a photo on the about section, as Lina's about page has.
  for (const section of plan.pages[0].sections) {
    if (section.type === 'about' && pack === 'ecommerce') {
      section.content.image = photo('1490481651871-ab68de25d43d', 1000);
      section.content.imageAlt = 'L’atelier';
    }
  }
  // Part Q: photos on the hero's slides 1 and 2; slide 3 keeps the theme's background.
  for (const section of plan.pages[0].sections) {
    if (section.type !== 'hero') continue;
    section.content.image = photo('1441986300917-64674bd600d8', 1600);
    section.content.imageAlt = 'La boutique';
    const second = section.content.extraSlides?.[0];
    if (second) {
      second.image = photo('1445205170230-053b83016050', 1600);
      second.imageAlt = 'Des pièces en lin';
    }
  }
  // Part J: some company fields, the RCS left out to show « à compléter ».
  plan.legal = { legalForm: 'sarl', siret: '73282932000074', director: 'Claire Morvan' };
  // Part N: partner brands on a shop's home page (one without a photo: the palette placeholder).
  if (pack === 'ecommerce') {
    plan.brands = [
      ['Filature du Nord', 'Lin peigné et filé en France', 'Roubaix', '1558769132-cb1aea458c5e'],
      ['Atelier Kermor', 'Tricots en laine bretonne', 'Quimper', '1520006403909-838d6b92c22e'],
      ['Tissages Morel', 'Toiles de coton biologique', 'Lyon', '1515886657613-9f3515b0c78f'],
      ['Maison Arlo', 'Ceintures et maroquinerie', 'Nantes', ''],
      ['Les Teintures', 'Teintures végétales', 'Angers', '1445205170230-053b83016050'],
    ].map(([name, text, place, id]) => ({
      name,
      text,
      place,
      image: id ? photo(id, 600) : '',
      imageAlt: id ? `L’atelier ${name}` : '',
    }));
  }
  return plan;
}

const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function sampleCatalogue(): ShopCatalogue {
  const category = (id: string, name: string, extra: Partial<ShopCategory> = {}): ShopCategory => ({
    id,
    parentId: null,
    name,
    description: '',
    imageUrl: null,
    imageAlt: '',
    position: 0,
    visible: true,
    createdAt: daysAgo(90),
    updatedAt: daysAgo(90),
    ...extra,
  });
  let n = 0;
  const product = (
    categoryId: string,
    name: string,
    price: number,
    pictures: string[],
    extra: Partial<ShopProduct> = {},
  ): ShopProduct => {
    n += 1;
    return {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      categoryId,
      name,
      description:
        'Pièce confectionnée dans une matière naturelle, coupe droite et finitions soignées.\n\nLavage à 30 °C.',
      price,
      compareAtPrice: null,
      stock: 5,
      status: 'active',
      images: pictures.map((id, i) => ({
        id: `${n}-${i}`,
        url: photo(id),
        alt: `${name}, vue ${i + 1}`,
      })),
      createdAt: daysAgo(60 + n),
      updatedAt: daysAgo(1),
      ...extra,
    };
  };
  return {
    categories: [
      category('vet', 'Vêtements', {
        description: 'Essentiels en coton biologique et coupes soignées.',
      }),
      category('rob', 'Robes', { parentId: 'vet' }),
      category('tsh', 'T-shirts', { parentId: 'vet', position: 1 }),
      category('acc', 'Accessoires', {
        position: 1,
        description: 'Maroquinerie et petits objets.',
      }),
    ],
    products: [
      product(
        'rob',
        'Robe chemise lin sable',
        149,
        ['1515886657613-9f3515b0c78f', '1539109136881-3be0616acf4b'],
        {
          compareAtPrice: 189,
        },
      ),
      product(
        'tsh',
        'Pantalon fluide palazzo',
        119,
        ['1509631179647-0177331693ae', '1485968579580-b6d095142e6e'],
        {
          createdAt: daysAgo(4),
        },
      ),
      product('vet', 'Blazer oversize laine', 249, ['1534528741775-53994a69daeb'], {
        compareAtPrice: 299,
      }),
      product('tsh', 'T-shirt coton bio écru', 59, [
        '1507003211169-0a1dd7228f2d',
        '1503342217505-b0a15ec3261c',
      ]),
      product('rob', 'Robe longue soie sauvage', 219, ['1496747611176-843222e1e57c'], { stock: 0 }),
      product('vet', 'Chemise popeline blanche', 129, ['1485462537746-965f33f7f6a7'], {
        createdAt: daysAgo(10),
      }),
      product('acc', 'Sac bandoulière cuir', 189, [
        '1548036328-c9fa89d128fa',
        '1590874103328-eac38a683ce7',
      ]),
      product('acc', 'Ceinture tressée', 49, [], { compareAtPrice: 65 }),
    ],
  };
}

interface Screen {
  key: string;
  label: string;
  route: SiteRoute;
  search?: string;
  reference?: string;
  drawer?: boolean;
  /** Opens the « Boutique » categories (header dropdown, mobile menu). */
  menu?: boolean;
  /** Puts the sample cart in localStorage first. */
  cart?: boolean;
  /** Fills and sends the order form, then shoots the confirmation. */
  order?: boolean;
  /** Opens a window of the page, shot in the viewport (ours and the reference's). */
  overlay?: 'search' | 'mini-cart' | 'quick-view' | 'quick-add' | 'added' | 'hero';
  /** The account routes answer as a logged-in customer (else 401). */
  loggedIn?: boolean;
}

const SCREENS: Screen[] = [
  {
    key: 'boutique',
    label: 'Boutique (tous les produits)',
    route: { page: 'catalogue' },
    reference: 'category',
    drawer: true,
  },
  {
    key: 'categorie',
    label: 'Catégorie « Vêtements »',
    route: { page: 'category', slug: 'vetements' },
  },
  {
    key: 'categorie-filtres',
    label: 'Catégorie filtrée (recherche, en stock, prix croissant)',
    route: { page: 'category', slug: 'vetements' },
    search: 'q=robe&stock=1&tri=prix-croissant',
  },
  {
    key: 'produit',
    label: 'Produit',
    route: { page: 'product', id: '00000000-0000-4000-8000-000000000001' },
    reference: 'product',
  },
  { key: 'panier', label: 'Panier', route: { page: 'cart' }, reference: 'cart', cart: true },
  { key: 'panier-vide', label: 'Panier vide', route: { page: 'cart' } },
  {
    key: 'commande',
    label: 'Commande',
    route: { page: 'checkout' },
    reference: 'checkout',
    cart: true,
  },
  {
    key: 'confirmation',
    label: 'Confirmation',
    route: { page: 'checkout' },
    reference: 'confirmation',
    cart: true,
    order: true,
  },
  { key: 'accueil', label: 'Accueil', route: { page: 'home' }, reference: 'index', menu: true },
  {
    key: 'hero',
    label: 'Carrousel d’accueil, diapositive 2 (part Q)',
    route: { page: 'home' },
    reference: 'index',
    overlay: 'hero',
  },
  { key: 'a-propos', label: 'À propos', route: { page: 'about' }, reference: 'about' },
  { key: 'services', label: 'Services', route: { page: 'services' } },
  { key: 'contact', label: 'Contact', route: { page: 'contact' }, reference: 'contact' },
  {
    key: 'mentions-legales',
    label: 'Mentions légales',
    route: { page: 'legal' },
    reference: 'legal',
  },
  { key: 'faq', label: 'FAQ', route: { page: 'faq' }, reference: 'faq' },
  {
    key: 'recherche',
    label: 'Fenêtre de recherche (en-tête)',
    route: { page: 'home' },
    reference: 'index',
    overlay: 'search',
  },
  {
    key: 'mini-panier',
    label: 'Mini-panier',
    route: { page: 'catalogue' },
    reference: 'category',
    overlay: 'mini-cart',
    cart: true,
  },
  {
    key: 'apercu',
    label: 'Aperçu rapide d’un produit',
    route: { page: 'catalogue' },
    reference: 'category',
    overlay: 'quick-view',
  },
  {
    key: 'ajout-rapide',
    label: '« + Ajouter » : choix des options',
    route: { page: 'catalogue' },
    reference: 'category',
    overlay: 'quick-add',
  },
  {
    key: 'ajout-mini-panier',
    label: 'Après l’ajout : le mini-panier s’ouvre',
    route: { page: 'catalogue' },
    reference: 'category',
    overlay: 'added',
  },
  {
    key: 'connexion',
    label: 'Connexion / Créer un compte',
    route: { page: 'login' },
    reference: 'login',
  },
  {
    key: 'compte',
    label: 'Mon compte',
    route: { page: 'account' },
    reference: 'account',
    loggedIn: true,
  },
];

const SAMPLE_ACCOUNT: ShopCustomerAccount = {
  id: 'customer-sample',
  firstName: 'Camille',
  lastName: 'Durand',
  email: 'camille@exemple.fr',
  phone: '06 12 34 56 78',
  address: { address: '12 rue des Lilas', postalCode: '44000', city: 'Nantes' },
  mustChangePassword: false,
  orderCount: 1,
  createdAt: '2026-11-02T09:00:00Z',
};

/** Opens a window on the reference page (Bootstrap and jQuery from its CDN). */
async function openReferenceOverlay(page: Page, overlay: NonNullable<Screen['overlay']>) {
  if (overlay === 'search') {
    await page.evaluate(() => {
      const w = window as unknown as {
        bootstrap: { Modal: { getOrCreateInstance(el: Element): { show(): void } } };
      };
      w.bootstrap.Modal.getOrCreateInstance(
        document.getElementById('searchModal') as Element,
      ).show();
    });
  } else if (overlay === 'hero') {
    await page.evaluate(() =>
      (document.querySelector('#heroCarousel .carousel-control-next') as HTMLElement).click(),
    );
  } else if (overlay === 'quick-view') {
    await page.evaluate(() => (document.querySelector('.btn-quick-view') as HTMLElement).click());
  } else if (overlay === 'quick-add') {
    await page.evaluate(() => (document.querySelector('.btn-quick-add') as HTMLElement).click());
  } else {
    // Lina's quick add asks for a size and colour first (« Choix des options »).
    await page.evaluate(() => (document.querySelector('.btn-quick-add') as HTMLElement).click());
    await page.waitForTimeout(800);
    await page.evaluate(() =>
      (
        document.querySelector('#quickAddModal .btn-quick-add-submit') as HTMLElement | null
      )?.click(),
    );
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const el = document.getElementById('miniCartOffcanvas') as Element;
      if (el.classList.contains('show')) return;
      const w = window as unknown as {
        bootstrap: { Offcanvas: { getOrCreateInstance(el: Element): { show(): void } } };
      };
      w.bootstrap.Offcanvas.getOrCreateInstance(el).show();
    });
  }
  await page.waitForTimeout(800);
}

/** Opens the same window on our page, with the platform script. */
async function openOverlay(page: Page, overlay: NonNullable<Screen['overlay']>) {
  if (overlay === 'hero') {
    // The hero carousel (decision `lina-hero-slides`): slide 2, then the frame settles.
    await page.getByRole('button', { name: 'Diapositive suivante' }).click();
    await page.waitForTimeout(900);
    return;
  }
  if (overlay === 'search') {
    await page.getByRole('link', { name: 'Rechercher un article' }).first().click();
  } else if (overlay === 'mini-cart') {
    await page.locator('header a.sf-cart').first().click();
  } else if (overlay === 'quick-add' || overlay === 'added') {
    // The « Choix des options » window (decision `lina-quick-add`); « added » sends it with 2.
    const card = page.locator('ul.sf-products > li.sf-product').first();
    await card.hover();
    await card.getByRole('button', { name: /^Ajouter/ }).click();
    if (overlay === 'added') {
      const window = page.getByRole('dialog', { name: 'Choix des options' });
      await window.getByRole('button', { name: 'Augmenter la quantité' }).click();
      await window.getByRole('button', { name: 'Ajouter au panier' }).click();
      await page.getByRole('dialog', { name: 'Mon panier' }).waitFor();
    }
  } else {
    const card = page.locator('ul.sf-products > li.sf-product').first();
    await card.hover();
    await card.getByRole('button', { name: /^Aperçu de/ }).click();
  }
  await page.getByRole('dialog').filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(500);
}

function render(
  route: SiteRoute,
  runtime: string,
  search = '',
  theme?: SiteTheme,
  showcase = false,
): string {
  const plan = shopPlan(theme, showcase ? 'vitrine' : 'ecommerce');
  return renderSitePage({
    plan,
    hasShop: !showcase,
    domain: 'maille-et-lin.shop',
    // Social links (T082): the footer's round buttons and the contact page's WhatsApp card.
    socials: {
      facebook: 'https://www.facebook.com/mailleetlin',
      instagram: 'https://www.instagram.com/mailleetlin',
      tiktok: 'https://www.tiktok.com/@mailleetlin',
      linkedin: 'https://www.linkedin.com/company/maille-et-lin',
      whatsapp: '06 12 34 56 78',
    },
    siteId: SITE_ID,
    catalogue: sampleCatalogue(),
    route,
    filters: parseShopFilters(search),
    now: NOW,
    assets: { fontStylesheets: fontStylesheets(theme ?? 'fashion'), runtimeCode: runtime },
  }).html;
}

/** Loads the lazy pictures before a full-page shot (they would stay blank below the fold). */
async function loadImages(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const images = Array.from(document.images);
    images.forEach((img) => (img.loading = 'eager'));
    await Promise.all(
      images.map((img) =>
        img.complete
          ? null
          : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true });
              img.addEventListener('error', resolve, { once: true });
            }),
      ),
    );
  });
}

async function audit(page: Page, label: string, failures: string[]): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) {
    const wide = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll('body *'))
        .filter((node) => node.getBoundingClientRect().right > width + 1)
        .slice(0, 4)
        .map((node) => `${node.tagName.toLowerCase()}.${node.className}`);
    });
    failures.push(`${label}: horizontal overflow ${overflow}px (${wide.join(', ')})`);
  }
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  for (const v of axe.violations) {
    const line = `${label}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.nodes
      .slice(0, 3)
      .map((node) => `${node.target.join(' ')} ${node.failureSummary ?? ''}`.replace(/\s+/g, ' '))
      .join(' | ')}`;
    if (v.impact === 'serious' || v.impact === 'critical') failures.push(line);
    else console.log(`  note: ${line}`);
  }
}

const SAMPLE_CART = [
  { productId: productId(1), quantity: 1 },
  { productId: productId(3), quantity: 2 },
];

function sampleOrder(): ShopOrder {
  const products = sampleCatalogue().products;
  const items = SAMPLE_CART.map((line) => {
    const product = products.find((p) => p.id === line.productId) as ShopProduct;
    return {
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity: line.quantity,
      lineTotal: product.price * line.quantity,
    };
  });
  return {
    id: 'order-sample',
    reference: 'CMD-7K2M9QXA',
    status: 'new',
    customer: {
      name: 'Camille Durand',
      email: 'camille@exemple.fr',
      phone: '06 12 34 56 78',
      address: '12 rue des Lilas',
      postalCode: '44000',
      city: 'Nantes',
      notes: 'Merci d’appeler avant de passer.',
    },
    items,
    total: items.reduce((sum, item) => sum + item.lineTotal, 0),
    createdAt: NOW.toISOString(),
  };
}

/** Serves the site at `ORIGIN` in this context: pages, catalogue, order, fonts. */
async function serveSite(
  context: BrowserContext,
  runtime: string,
  theme?: SiteTheme,
  showcase = false,
  loggedIn = false,
) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const account = `/api/public/sites/${SITE_ID}/account`;
    if (url.pathname.startsWith(account)) {
      const sub = url.pathname.slice(account.length);
      if (!loggedIn) await route.fulfill({ status: 401, json: { message: 'Non connecté.' } });
      else if (sub === '/me') await route.fulfill({ json: SAMPLE_ACCOUNT });
      else if (sub === '/orders') await route.fulfill({ json: [sampleOrder()] });
      else await route.fulfill({ status: 204 });
      return;
    }
    if (url.pathname.startsWith('/_nm/')) {
      const file = path.join(ROOT, 'node_modules', decodeURIComponent(url.pathname.slice(5)));
      const type = file.endsWith('.css')
        ? 'text/css'
        : file.endsWith('.woff2')
          ? 'font/woff2'
          : 'font/woff';
      await route.fulfill({ body: readFileSync(file), contentType: type });
      return;
    }
    if (url.pathname === `/api/public/sites/${SITE_ID}/catalogue`) {
      await route.fulfill({ json: sampleCatalogue() });
      return;
    }
    if (url.pathname === `/api/public/sites/${SITE_ID}/orders`) {
      await route.fulfill({ status: 201, json: sampleOrder() });
      return;
    }
    const pageRoute = parseSitePath(url.pathname);
    if (!pageRoute) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: render(pageRoute, runtime, url.search, theme, showcase),
    });
  });
}

function pathOf(route: SiteRoute, search = ''): string {
  const paths: Record<string, string> = {
    home: '/',
    about: '/a-propos',
    services: '/services',
    contact: '/contact',
    legal: '/mentions-legales',
    faq: '/faq',
    catalogue: '/boutique',
    cart: '/panier',
    checkout: '/commande',
    login: '/connexion',
    account: '/compte',
  };
  const base =
    route.page === 'category'
      ? `/categorie/${route.slug}`
      : route.page === 'product'
        ? `/produit/${route.id}`
        : paths[route.page];
  return search ? `${base}?${search}` : base;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const runtime = runtimeScript();
  const browser = await chromium.launch();
  const failures: string[] = [];
  const rows: string[] = [];
  const figure = (shot: string) =>
    `<figure><img src="${shot}" alt=""><figcaption>${shot}</figcaption></figure>`;

  const only = process.argv
    .find((arg) => arg.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',');
  for (const screen of SCREENS.filter((s) => !only || only.includes(s.key))) {
    const file = path.join(OUT, `${screen.key}.html`);
    writeFileSync(file, render(screen.route, runtime, screen.search));
    const shots: string[] = [];
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: width < 600 ? 812 : 900 },
      });
      await serveSite(context, runtime, undefined, false, screen.loggedIn);
      if (screen.cart) {
        await context.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
          CART_STORAGE_KEY,
          JSON.stringify({ [SITE_ID]: SAMPLE_CART }),
        ] as const);
      }
      const page = await context.newPage();
      if (screen.reference) {
        await page.goto(pathToFileURL(path.join(REFERENCE, `${screen.reference}.html`)).href, {
          waitUntil: 'networkidle',
        });
        if (screen.overlay) await openReferenceOverlay(page, screen.overlay);
        const ref = screen.overlay
          ? `ref-${screen.reference}-${screen.overlay}-${width}.png`
          : `ref-${screen.reference}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, ref), fullPage: !screen.overlay });
        shots.push(ref);
      }
      await page.goto(`${ORIGIN}${pathOf(screen.route, screen.search)}`, {
        waitUntil: 'networkidle',
      });
      await page.evaluate(() => document.fonts.ready);
      await loadImages(page);
      if (screen.order) {
        await page.locator('#sf-order-name').fill('Camille Durand');
        await page.locator('#sf-order-phone').fill('06 12 34 56 78');
        await page.locator('#sf-order-email').fill('camille@exemple.fr');
        await page.locator('#sf-order-address').fill('12 rue des Lilas');
        await page.locator('#sf-order-postalCode').fill('44000');
        await page.locator('#sf-order-city').fill('Nantes');
        await page.getByRole('button', { name: 'Valider la commande' }).click();
        await page
          .getByRole('heading', { name: 'Merci, votre commande est enregistrée' })
          .waitFor();
      }
      if (screen.overlay) await openOverlay(page, screen.overlay);
      const shot = `${screen.key}-${width}.png`;
      await page.screenshot({ path: path.join(OUT, shot), fullPage: !screen.overlay });
      shots.push(shot);
      await audit(page, `${screen.key} @${width}`, failures);
      if (screen.drawer && width === 375) {
        await page.getByRole('button', { name: 'Filtres' }).click();
        await page.waitForTimeout(400);
        const drawer = `${screen.key}-375-filtres.png`;
        await page.screenshot({ path: path.join(OUT, drawer) });
        shots.push(drawer);
        await audit(page, `${screen.key} @375 (filtres ouverts)`, failures);
        await page.keyboard.press('Escape');
      }
      if (screen.menu) {
        // The « Boutique » categories: the header dropdown (chevron button) on desktop, the
        // folded list of the mobile menu on a phone. Escape folds the dropdown, focus back.
        const toggle = page.getByRole('button', { name: 'Catégories de la boutique' });
        if (width === 375) {
          await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
          await page.waitForTimeout(400);
        }
        await toggle.filter({ visible: true }).click();
        await page.waitForTimeout(300);
        const open = `${screen.key}-${width}-menu.png`;
        await page.screenshot({ path: path.join(OUT, open) });
        shots.push(open);
        await audit(page, `${screen.key} @${width} (menu Boutique ouvert)`, failures);
        await page.keyboard.press('Escape');
        const expanded = await toggle.filter({ visible: true }).getAttribute('aria-expanded');
        const focused = await page.evaluate(() =>
          document.activeElement?.getAttribute('aria-controls'),
        );
        if (expanded !== 'false' || !focused?.startsWith('sf-shopmenu')) {
          failures.push(`${screen.key} @${width}: Escape ne referme pas le menu Boutique`);
        }
      }
      await context.close();
    }
    rows.push(
      `<section><h2>${escapeHtml(screen.label)}</h2><p><a href="${screen.key}.html">Ouvrir la page</a></p><div class="row">${shots
        .map(figure)
        .join('')}</div></section>`,
    );
  }

  if (process.argv.includes('--themes')) {
    const shots: string[] = [];
    for (const theme of SITE_THEMES) {
      const file = path.join(OUT, `theme-${theme}.html`);
      writeFileSync(file, render({ page: 'catalogue' }, runtime, '', theme));
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 900 } });
        await serveSite(context, runtime, theme);
        const page = await context.newPage();
        await page.goto(`${ORIGIN}/boutique`, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        await loadImages(page);
        const shot = `theme-${theme}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, shot), fullPage: true });
        shots.push(shot);
        await audit(page, `theme ${theme} @${width}`, failures);
        await context.close();
      }
    }
    rows.push(
      `<section><h2>Les 10 thèmes (/boutique)</h2><div class="row">${shots.map(figure).join('')}</div></section>`,
    );
  }
  if (process.argv.includes('--pages')) {
    const shots: string[] = [];
    for (const theme of SITE_THEMES) {
      for (const pagePath of ['/', '/a-propos', '/services', '/contact']) {
        for (const width of WIDTHS) {
          const context = await browser.newContext({ viewport: { width, height: 900 } });
          await serveSite(context, runtime, theme, true);
          const page = await context.newPage();
          await page.goto(`${ORIGIN}${pagePath}`, { waitUntil: 'networkidle' });
          await page.evaluate(() => document.fonts.ready);
          await loadImages(page);
          const name = pagePath === '/' ? 'accueil' : pagePath.slice(1);
          const shot = `vitrine-${theme}-${name}-${width}.png`;
          await page.screenshot({ path: path.join(OUT, shot), fullPage: true });
          shots.push(shot);
          await audit(page, `vitrine ${theme} ${pagePath} @${width}`, failures);
          await context.close();
        }
      }
    }
    rows.push(
      `<section><h2>Site vitrine : les 4 pages dans les 10 thèmes</h2><div class="row">${shots.map(figure).join('')}</div></section>`,
    );
  }
  if (process.argv.includes('--info')) {
    const shots: string[] = [];
    for (const theme of SITE_THEMES) {
      for (const showcase of [false, true]) {
        for (const pagePath of ['/mentions-legales', '/faq']) {
          for (const width of WIDTHS) {
            const context = await browser.newContext({ viewport: { width, height: 900 } });
            await serveSite(context, runtime, theme, showcase);
            const page = await context.newPage();
            await page.goto(`${ORIGIN}${pagePath}`, { waitUntil: 'networkidle' });
            await page.evaluate(() => document.fonts.ready);
            await loadImages(page);
            const shot = `info-${showcase ? 'vitrine' : 'boutique'}-${theme}${pagePath.replace('/', '-')}-${width}.png`;
            // Full pages for one theme, the top of the others (the legal page is long).
            await page.screenshot({ path: path.join(OUT, shot), fullPage: theme === 'fashion' });
            shots.push(shot);
            await audit(
              page,
              `${showcase ? 'vitrine' : 'boutique'} ${theme} ${pagePath} @${width}`,
              failures,
            );
            await context.close();
          }
        }
      }
    }
    rows.push(
      `<section><h2>Mentions légales et FAQ dans les 10 thèmes</h2><div class="row">${shots.map(figure).join('')}</div></section>`,
    );
  }
  await browser.close();

  writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Étape 38 — boutique et référence</title>
<style>body{font-family:system-ui;margin:24px;background:#eee}section{margin-bottom:48px}
.row{display:flex;gap:16px;align-items:flex-start;overflow-x:auto}figure{margin:0;background:#fff;padding:8px}
figure img{display:block;width:420px}figcaption{font-size:12px;color:#555}</style></head>
<body><h1>Étape 38 — la boutique à côté de la référence</h1>${rows.join('')}</body></html>`,
  );
  console.log(`Screens in ${OUT}`);
  if (failures.length) {
    console.log('Problems:');
    failures.forEach((line) => console.log(`  ${line}`));
    process.exitCode = 1;
  } else {
    console.log('No overflow, no serious or critical axe violation.');
  }
}

await main();

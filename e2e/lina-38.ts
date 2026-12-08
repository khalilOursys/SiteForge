// Step 38 parts G–I (T072, decision `lina-layout-match`): our shop pages next to the reference
// « Boutique Lina ». Renders the template `classic` with a sample catalogue (Unsplash test photos,
// screens only: never part of a template or a plan) through the real `renderSitePage()`, takes
// screens at 375 and 1280 px next to the reference's pages, and checks overflow and axe.
// Throwaway tooling for the approval, like `prototype-38.ts`.
//
//   npx tsx e2e/lina-38.ts            → e2e/.output/lina-38/ (open index.html there)
//   npx tsx e2e/lina-38.ts --themes   → also /boutique in the 10 themes (overflow and axe)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';
import {
  escapeHtml,
  parseShopFilters,
  renderSitePage,
  SITE_THEMES,
  type ShopCatalogue,
  type ShopCategory,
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

const photo = (id: string, w = 800) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

function fontStylesheets(theme: SiteTheme): string[] {
  const css = readFileSync(
    path.join(ROOT, 'frontend', 'src', 'site-runtime', 'fonts', `${theme}.css`),
    'utf8',
  );
  return [...css.matchAll(/@import '([^']+)'/g)].map(([, spec]) => {
    const file = /\.css$/.test(spec) ? spec : `${spec}/index.css`;
    return pathToFileURL(path.join(ROOT, 'node_modules', file)).href;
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

function shopPlan(theme?: SiteTheme): SitePlanV2 {
  const s = SAMPLES.ecommerce;
  const plan = buildStubPlan(
    {
      businessName: s.name,
      activity: s.activity,
      description: s.description,
      pack: 'ecommerce',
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
  { key: 'panier', label: 'Panier', route: { page: 'cart' }, reference: 'cart' },
  { key: 'accueil', label: 'Accueil', route: { page: 'home' }, reference: 'index' },
];

function render(route: SiteRoute, runtime: string, search = '', theme?: SiteTheme): string {
  const plan = shopPlan(theme);
  return renderSitePage({
    plan,
    hasShop: true,
    domain: 'maille-et-lin.shop',
    siteId: 'site-sample',
    catalogue: sampleCatalogue(),
    route,
    filters: parseShopFilters(search),
    now: NOW,
    assets: { fontStylesheets: fontStylesheets(theme ?? 'fashion'), runtimeCode: runtime },
  }).html;
}

async function audit(page: Page, label: string, failures: string[]): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) failures.push(`${label}: horizontal overflow ${overflow}px`);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  for (const v of axe.violations) {
    const line = `${label}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.nodes
      .slice(0, 3)
      .map((node) => node.target.join(' '))
      .join(' | ')}`;
    if (v.impact === 'serious' || v.impact === 'critical') failures.push(line);
    else console.log(`  note: ${line}`);
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const runtime = runtimeScript();
  const browser = await chromium.launch();
  const failures: string[] = [];
  const rows: string[] = [];
  const figure = (shot: string) =>
    `<figure><img src="${shot}" alt=""><figcaption>${shot}</figcaption></figure>`;

  for (const screen of SCREENS) {
    const file = path.join(OUT, `${screen.key}.html`);
    writeFileSync(file, render(screen.route, runtime, screen.search));
    const shots: string[] = [];
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: width < 600 ? 812 : 900 },
      });
      const page = await context.newPage();
      if (screen.reference) {
        await page.goto(pathToFileURL(path.join(REFERENCE, `${screen.reference}.html`)).href, {
          waitUntil: 'networkidle',
        });
        const ref = `ref-${screen.reference}-${width}.png`;
        await page.screenshot({ path: path.join(OUT, ref), fullPage: true });
        shots.push(ref);
      }
      await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const shot = `${screen.key}-${width}.png`;
      await page.screenshot({ path: path.join(OUT, shot), fullPage: true });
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
        const page = await context.newPage();
        await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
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

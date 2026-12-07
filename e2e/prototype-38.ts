// Step 38 part B (T072, decision `redesign-review`): the prototype of the new look. Fills the
// template « classic » with the two sample sites' stub plans, screenshots them at 375 and 1280 px
// next to the reference site, and runs axe. Throwaway tooling for the approval: part C replaces the
// inline page assembly with the real `renderSitePage()`.
//
//   npx tsx e2e/prototype-38.ts        → e2e/.output/prototype-38/ (open index.html there)
//
// The « avec photos » screens use a few Unsplash pictures for the look with photos only; they are
// never part of a template or a plan.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { buildSync } from 'esbuild';
import {
  escapeHtml,
  parseTemplate,
  planToTemplateView,
  renderTemplate,
  siteIllustrationSvg,
  sitePartials,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';
import { buildStubPlan } from '../backend/src/generation/stub/stub.generator';
import { renderablePalette } from '../frontend/src/lib/palette';
import { STYLE_PALETTES } from '../frontend/src/lib/storage';
import { SAMPLES } from './flows';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'e2e', '.output', 'prototype-38');
const TEMPLATE_DIR = path.join(ROOT, 'shared', 'templates', 'classic');
const WIDTHS = [375, 1280] as const;

const FONTS: Partial<Record<SiteTheme, string[]>> = {
  food: ['@fontsource-variable/fraunces', '@fontsource-variable/source-sans-3'],
  fashion: ['@fontsource-variable/bodoni-moda', '@fontsource-variable/jost'],
};

/** Darker surface of each theme, for the contrast rule (as `darkerSurface()` does today). */
const DARKER_SURFACE: Partial<Record<SiteTheme, string>> = { food: '#f6ead9', fashion: '#f5f2eb' };

const photo = (id: string, w = 1600) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

interface Prototype {
  key: string;
  label: string;
  plan: SitePlanV2;
  shop: boolean;
  domain: string;
  photos?: { hero: string; about: string; products?: string[] };
}

function samplePlan(pack: 'vitrine' | 'ecommerce', variants: Record<string, string>): SitePlanV2 {
  const s = SAMPLES[pack];
  const style = pack === 'vitrine' ? 'chaleureux' : 'editorial';
  const plan = buildStubPlan(
    {
      businessName: s.name,
      activity: s.activity,
      description: s.description,
      pack: pack === 'vitrine' ? 'showcase' : 'ecommerce',
      style,
      palette: STYLE_PALETTES[style],
      hasLogo: false,
      contact: {
        email: s.email,
        phone: s.phone,
        address: pack === 'vitrine' ? '12 rue de la Charité' : '8 rue Kervégan',
        city: s.city,
        postalCode: pack === 'vitrine' ? '69002' : '44000',
      },
    },
    new Date('2026-12-07T10:00:00Z'),
  );
  for (const section of plan.pages[0].sections) {
    (section as { variant?: string }).variant = variants[section.type];
  }
  return plan;
}

function withPhotos(plan: SitePlanV2, hero: string, about: string): SitePlanV2 {
  const copy = structuredClone(plan);
  for (const section of copy.pages[0].sections) {
    if (section.type === 'hero') section.content.image = hero;
    if (section.type === 'about') section.content.image = about;
  }
  return copy;
}

const PRODUCTS = [
  {
    id: 'p1',
    name: 'Chemise en lin lavé',
    category: 'Chemises',
    price: '59,00 €',
    badge: 'Nouveau',
  },
  { id: 'p2', name: 'Pull en coton biologique', category: 'Mailles', price: '69,00 €' },
  { id: 'p3', name: 'Pantalon large en lin', category: 'Pantalons', price: '75,00 €' },
  { id: 'p4', name: 'Robe chemise en lin', category: 'Robes', price: '89,00 €', badge: 'Nouveau' },
  { id: 'p5', name: 'Écharpe légère', category: 'Accessoires', price: '35,00 €' },
  { id: 'p6', name: 'Cabas en lin épais', category: 'Accessoires', price: '25,00 €' },
];

/** Prototype of the shop's selection (part E makes it real, from the catalogue). */
function shopSelection(theme: SiteTheme, photos?: string[]): string {
  const cards = PRODUCTS.map((p, i) => {
    const media = photos?.[i]
      ? `<img src="${escapeHtml(photos[i])}" alt="${escapeHtml(p.name)}" loading="lazy">`
      : siteIllustrationSvg(theme, p.id);
    return `<li class="sf-product">
  ${p.badge ? `<span class="sf-product__badge">${p.badge}</span>` : ''}
  <div class="sf-product__media sf-media">${media}</div>
  <p class="sf-product__category">${p.category}</p>
  <h3 class="sf-product__name"><a href="#s-boutique">${escapeHtml(p.name)}</a></h3>
  <p class="sf-product__price">${p.price}</p>
</li>`;
  }).join('');
  return `<div class="sf-slider" data-sf="slider">
  <ul class="sf-slider__track" data-sf-track tabindex="0" aria-label="Produits">${cards}</ul>
  <div class="sf-slider__nav">
    <button class="sf-icon-btn sf-slider__btn" type="button" data-sf-prev><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6"/></svg><span class="sf-visually-hidden">Produits précédents</span></button>
    <button class="sf-icon-btn sf-slider__btn" type="button" data-sf-next><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 18 6-6-6-6"/></svg><span class="sf-visually-hidden">Produits suivants</span></button>
  </div>
</div>`;
}

function runtimeScript(): string {
  const result = buildSync({
    entryPoints: [path.join(ROOT, 'frontend', 'src', 'site-runtime', 'index.ts')],
    bundle: true,
    format: 'iife',
    minify: true,
    write: false,
    target: 'es2022',
  });
  return result.outputFiles[0].text;
}

function renderPrototype(p: Prototype, runtime: string): string {
  const template = parseTemplate(readFileSync(path.join(TEMPLATE_DIR, 'site.html'), 'utf8'));
  const view = planToTemplateView({ plan: p.plan, hasShop: p.shop, domain: p.domain, year: 2026 });
  const theme = view.theme;
  const palette = renderablePalette(p.plan.palette, undefined, DARKER_SURFACE[theme]);
  const css =
    readFileSync(path.join(TEMPLATE_DIR, 'base.css'), 'utf8') +
    readFileSync(path.join(TEMPLATE_DIR, 'themes', `${theme}.css`), 'utf8');
  const fonts = (FONTS[theme] ?? [])
    .map((pkg) => {
      const href = pathToFileURL(path.join(ROOT, 'node_modules', pkg, 'index.css')).href;
      return `<link rel="stylesheet" href="${href}">`;
    })
    .join('\n');
  const head = `<title>${escapeHtml(view.site.name)}</title>
<meta name="description" content="${escapeHtml(view.site.tagline ?? '')}">
${fonts}
<style>${css}
:root { --sf-primary: ${palette.primary}; --sf-secondary: ${palette.secondary}; --sf-accent: ${palette.accent}; --sf-on-primary: #ffffff; }</style>
<script defer src="data:text/javascript;base64,${Buffer.from(runtime).toString('base64')}"></script>`;
  return renderTemplate(template, view, {
    partials: {
      ...sitePartials(theme),
      head: () => head,
      'shop-selection': () => shopSelection(theme, p.photos?.products),
    },
  });
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const runtime = runtimeScript();
  const bakery = samplePlan('vitrine', {
    hero: 'split',
    about: 'stacked',
    services: 'list',
    contact: 'stacked',
    footer: 'simple',
  });
  const shop = samplePlan('ecommerce', {
    hero: 'centered',
    about: 'split',
    services: 'cards',
    contact: 'split',
    footer: 'columns',
  });
  const bakeryPhotos = {
    hero: photo('1509440159596-0249088772ff'),
    about: photo('1568254183919-78a4f43a2877'),
  };
  const shopPhotos = {
    hero: photo('1441986300917-64674bd600d8'),
    about: photo('1445205170230-053b83016050'),
    products: [
      '1489987707025-afc232f7ea0f',
      '1523381210434-271e8be1f52b',
      '1445205170230-053b83016050',
      '1441986300917-64674bd600d8',
      '1489987707025-afc232f7ea0f',
      '1523381210434-271e8be1f52b',
    ].map((id) => photo(id, 600)),
  };
  const prototypes: Prototype[] = [
    {
      key: 'boulangerie',
      label: 'Boulangerie (food), tel que généré',
      plan: bakery,
      shop: false,
      domain: 'les-bles-dor.fr',
    },
    {
      key: 'boulangerie-photos',
      label: 'Boulangerie (food), avec photos',
      plan: withPhotos(bakery, bakeryPhotos.hero, bakeryPhotos.about),
      shop: false,
      domain: 'les-bles-dor.fr',
    },
    {
      key: 'boutique',
      label: 'Boutique de vêtements (fashion), tel que généré',
      plan: shop,
      shop: true,
      domain: 'maille-et-lin.shop',
    },
    {
      key: 'boutique-photos',
      label: 'Boutique de vêtements (fashion), avec photos',
      plan: withPhotos(shop, shopPhotos.hero, shopPhotos.about),
      shop: true,
      domain: 'maille-et-lin.shop',
      photos: shopPhotos,
    },
  ];

  const browser = await chromium.launch();
  const rows: string[] = [];
  const failures: string[] = [];
  for (const p of prototypes) {
    const file = path.join(OUT, `${p.key}.html`);
    writeFileSync(file, renderPrototype(p, runtime));
    const shots: string[] = [];
    for (const width of WIDTHS) {
      const page = await (
        await browser.newContext({ viewport: { width, height: width < 600 ? 812 : 900 } })
      ).newPage();
      await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const shot = `${p.key}-${width}.png`;
      await page.screenshot({ path: path.join(OUT, shot), fullPage: true });
      shots.push(shot);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0) failures.push(`${p.key} @${width}: horizontal overflow ${overflow}px`);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      for (const v of axe.violations) {
        const line = `${p.key} @${width}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`;
        if (v.impact === 'serious' || v.impact === 'critical') failures.push(line);
        else console.log(`  note: ${line}`);
      }
      if (width === 375) {
        // The mobile menu, open.
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
        await page.waitForTimeout(400);
        const menuShot = `${p.key}-375-menu.png`;
        await page.screenshot({ path: path.join(OUT, menuShot) });
        shots.push(menuShot);
        await page.keyboard.press('Escape');
      }
      await page.context().close();
    }
    rows.push(
      `<section><h2>${escapeHtml(p.label)}</h2><p><a href="${p.key}.html">Ouvrir la page</a></p><div class="row">${shots
        .map((s) => `<figure><img src="${s}" alt=""><figcaption>${s}</figcaption></figure>`)
        .join('')}</div></section>`,
    );
  }

  // The reference, at the same widths (its first screen and its whole home page).
  const refShots: string[] = [];
  for (const width of WIDTHS) {
    const page = await (
      await browser.newContext({ viewport: { width, height: width < 600 ? 812 : 900 } })
    ).newPage();
    await page.goto(pathToFileURL(path.join(ROOT, 'docs', 'reference-sites', 'index.html')).href, {
      waitUntil: 'networkidle',
    });
    for (const [name, full] of [
      [`reference-${width}-ecran.png`, false],
      [`reference-${width}.png`, true],
    ] as const) {
      await page.screenshot({ path: path.join(OUT, name), fullPage: full });
      refShots.push(name);
    }
    await page.context().close();
  }
  await browser.close();
  rows.unshift(
    `<section><h2>Référence (docs/reference-sites/index.html)</h2><div class="row">${refShots
      .map((s) => `<figure><img src="${s}" alt=""><figcaption>${s}</figcaption></figure>`)
      .join('')}</div></section>`,
  );
  writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Étape 38 — prototype</title>
<style>body{font-family:system-ui;margin:24px;background:#eee}section{margin-bottom:48px}
.row{display:flex;gap:16px;align-items:flex-start;overflow-x:auto}figure{margin:0;background:#fff;padding:8px}
figure img{display:block;width:420px}figcaption{font-size:12px;color:#555}</style></head>
<body><h1>Étape 38 — prototype du nouveau rendu</h1>${rows.join('')}</body></html>`,
  );
  console.log(`Screens in ${OUT}`);
  if (failures.length) {
    console.log('Problems:');
    failures.forEach((f) => console.log(`  ${f}`));
    process.exitCode = 1;
  } else {
    console.log('No overflow, no serious or critical axe violation.');
  }
}

await main();

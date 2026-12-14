// Step 37 part F (T071): real Gemini custom designs for several fictional businesses of the same
// sector (both packs), against the running dev stack (`npm run dev`, GEMINI_API_KEY set; decision
// `gemini-tier`: fictional businesses only). Creates one e2e account and its sites the first time
// (kept in e2e/.output/gemini-37/state.json), generates one design per site through the real API,
// publishes, and screens every page of each site's pack at 375 and 1280 px with the server's check report.
//
//   npx tsx e2e/gemini-designs-37.ts               → new account and sites, one design each
//   npx tsx e2e/gemini-designs-37.ts --regen       → a new design on the same sites (prompt tuning)
//   npx tsx e2e/gemini-designs-37.ts --regen --only=2,4
//   npx tsx e2e/gemini-designs-37.ts --screens     → screens only (no generation)
//   npx tsx e2e/gemini-designs-37.ts --screens --out=before-43b → into e2e/.output/gemini-37/before-43b/
//   npx tsx e2e/gemini-designs-37.ts --cleanup     → delete the account and its sites
//
// Output: e2e/.output/gemini-37/ (open index.html there).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import {
  ACCOUNT_PATH,
  CART_PATH,
  CART_STORAGE_KEY,
  CHECKOUT_PATH,
  FAQ_PAGE_PATH,
  LEGAL_PAGE_PATH,
  LOGIN_PATH,
} from '@siteforge/shared';
import { e2eDatabase } from './db';
import { E2E_EMAIL_DOMAIN, E2E_PASSWORD } from './flows';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = path.join(ROOT, 'e2e', '.output', 'gemini-37');
const STATE = path.join(BASE, 'state.json');
const OUT_ARG = process.argv.find((arg) => arg.startsWith('--out='))?.slice(6);
/** The screens' folder: `--out=<name>` keeps a set (« before » screens) apart from the next run. */
const OUT = OUT_ARG ? path.join(BASE, OUT_ARG.replace(/[^\w-]/g, '')) : BASE;
const API = process.env.API_URL ?? 'http://localhost:3001/api';
const WIDTHS = [375, 1280] as const;

interface Business {
  pack: 'showcase' | 'ecommerce';
  style: 'moderne' | 'editorial' | 'chaleureux' | 'minimaliste';
  info: Record<string, string>;
  brief?: string;
  catalogue?: {
    category: string;
    products: { name: string; price: number; description: string }[];
  }[];
}

/** Fictional food businesses (decision `gemini-tier`): fake names, addresses and numbers. */
const BUSINESSES: Business[] = [
  {
    pack: 'showcase',
    style: 'chaleureux',
    info: {
      name: 'Le Fournil des Pentes',
      activity: 'Boulangerie artisanale',
      description:
        'Boulangerie au levain naturel sur les pentes de la Croix-Rousse : pains de campagne, brioches et viennoiseries pur beurre cuits au feu de bois chaque matin.',
      email: 'bonjour@fournil-des-pentes.test',
      phone: '04 78 00 11 22',
      address: '8 montée de la Grande-Côte',
      city: 'Lyon',
      postalCode: '69001',
      tagline: 'Le levain, le bois et le temps',
    },
  },
  {
    pack: 'showcase',
    style: 'editorial',
    info: {
      name: 'Maison Odette Pâtisserie',
      activity: 'Pâtisserie fine',
      description:
        'Pâtisserie de quartier à Bordeaux : entremets de saison, cannelés, macarons et pièces montées sur commande pour les mariages et les baptêmes.',
      email: 'contact@maison-odette.test',
      phone: '05 56 00 33 44',
      address: '21 rue Notre-Dame',
      city: 'Bordeaux',
      postalCode: '33000',
      tagline: 'La pâtisserie comme un bijou',
    },
  },
  {
    pack: 'showcase',
    style: 'moderne',
    brief: 'élégant et sombre, ambiance bistrot du soir',
    info: {
      name: 'Le Comptoir de Mona',
      activity: 'Restaurant bistronomique',
      description:
        'Bistrot nantais au menu court qui change chaque semaine : produits du marché de Talensac, vins nature et desserts maison, le midi et le soir du mardi au samedi.',
      email: 'resa@comptoir-mona.test',
      phone: '02 40 00 55 66',
      address: '5 rue de Talensac',
      city: 'Nantes',
      postalCode: '44000',
      tagline: 'Cuisine du marché, vins vivants',
    },
  },
  {
    pack: 'ecommerce',
    style: 'minimaliste',
    info: {
      name: "Terres d'Ardèche Épicerie fine",
      activity: 'Épicerie fine en ligne',
      description:
        'Épicerie fine qui vend en ligne les produits de petits producteurs ardéchois : confitures, miels, crème de marrons, charcuterie sèche et huiles, livrés partout en France.',
      email: 'commandes@terres-ardeche.test',
      phone: '04 75 00 77 88',
      address: '3 place du Champ-de-Mars',
      city: 'Privas',
      postalCode: '07000',
      tagline: "Le goût de l'Ardèche chez vous",
    },
    catalogue: [
      {
        category: 'Confitures et miels',
        products: [
          {
            name: 'Confiture de châtaigne',
            price: 6.9,
            description: 'Pot de 350 g, cuite au chaudron.',
          },
          { name: 'Miel de lavande', price: 9.5, description: 'Pot de 500 g, récolte de l’été.' },
          { name: 'Crème de marrons vanillée', price: 5.8, description: 'Pot de 300 g.' },
        ],
      },
      {
        category: 'Épicerie salée',
        products: [
          {
            name: 'Saucisson sec au poivre',
            price: 8.4,
            description: 'Environ 250 g, affiné 6 semaines.',
          },
          {
            name: 'Huile de noix vierge',
            price: 12,
            description: 'Bouteille de 25 cl, première pression.',
          },
        ],
      },
    ],
  },
];

interface SiteState {
  index: number;
  id: string;
  name: string;
  pack: Business['pack'];
  publicUrl?: string;
}
interface State {
  email: string;
  sites: SiteState[];
}

let cookie = '';

async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

const log = (...args: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...args);

/**
 * The plan (step 43): the plan model (`gemini-3.5-flash-lite`) answered 503 now and then, and the
 * API retries once at once before its 502, so the script waits 10 s and asks again (12 tries).
 */
async function generatePlan(siteId: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await api('POST', '/generate-site', { siteId });
      return;
    } catch (error) {
      if (attempt === 12 || !String(error).includes('→ 502')) throw error;
      log(`plan: 502, try ${attempt + 1} in 10 s`);
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  }
}

async function createSites(): Promise<State> {
  // Not `e2e-…`: the Playwright teardown deletes those (it removed this account twice, steps 43 A
  // and B); `--cleanup` removes this one.
  const email = `gemini-designs-${Date.now()}@${E2E_EMAIL_DOMAIN}`;
  await api('POST', '/auth/register', {
    name: 'Test Gemini 37',
    email,
    password: E2E_PASSWORD,
    acceptTerms: true,
    termsVersion: (await import('@siteforge/shared')).TERMS_VERSION,
  });
  const state: State = { email, sites: [] };
  writeFileSync(STATE, JSON.stringify(state, null, 2)); // so --cleanup works after a failure
  for (const [index, business] of BUSINESSES.entries()) {
    const site = await api<{ id: string }>('POST', '/sites', {
      pack: business.pack,
      name: business.info.name,
      style: business.style,
    });
    await api('PATCH', `/sites/${site.id}`, { ...business.info, style: business.style });
    log(`site ${index + 1} ${business.info.name}: plan…`);
    await generatePlan(site.id);
    for (const group of business.catalogue ?? []) {
      const category = await api<{ id: string }>('POST', `/sites/${site.id}/categories`, {
        name: group.category,
        visible: true,
      });
      for (const product of group.products) {
        await api('POST', `/sites/${site.id}/products`, {
          ...product,
          categoryId: category.id,
          stock: 20,
          status: 'active',
        });
      }
    }
    state.sites.push({
      index: index + 1,
      id: site.id,
      name: business.info.name,
      pack: business.pack,
    });
    writeFileSync(STATE, JSON.stringify(state, null, 2));
  }
  return state;
}

interface DesignsResponse {
  generating: boolean;
  activeDesignId: string | null;
  needsConfirmation: boolean;
  lastAttempt: { id: string; status: string } | null;
  designs: { id: string; number: number }[];
}

async function generateDesign(site: SiteState): Promise<string> {
  const business = BUSINESSES[site.index - 1];
  const before = await api<DesignsResponse>('GET', `/sites/${site.id}/designs`);
  const started = Date.now();
  await api('POST', `/sites/${site.id}/designs`, {
    ...(business.brief ? { brief: business.brief } : {}),
    ...(before.needsConfirmation ? { confirm: true } : {}),
  });
  let state: DesignsResponse;
  do {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    state = await api<DesignsResponse>('GET', `/sites/${site.id}/designs`);
  } while (state.generating && Date.now() - started < 25 * 60_000);
  const seconds = Math.round((Date.now() - started) / 1000);
  return `${state.lastAttempt?.status ?? '?'} in ${seconds} s`;
}

async function designRows(db: Awaited<ReturnType<typeof e2eDatabase>>, siteId: string) {
  if (!db) return [];
  const { rows } = await db.query(
    `select id, number, status, attempts, model, brief, failure_reason, checks, created_at
       from site_design where site_id = $1 order by created_at`,
    [siteId],
  );
  return rows as Record<string, unknown>[];
}

let inCart: string | undefined;

/**
 * Every page of the site's pack (as the server's check, `pagesToCheck()`): the shop's first
 * category and product are read from its published shop page; the not-found page is a missing path.
 */
async function sitePages(browser: Browser, site: SiteState): Promise<string[]> {
  const pages = ['/', '/a-propos', '/services', '/contact', LEGAL_PAGE_PATH, FAQ_PAGE_PATH];
  inCart = undefined;
  if (site.pack !== 'ecommerce') return [...pages, '/page-introuvable'];
  const page = await browser.newPage();
  await page.goto(`${site.publicUrl}/boutique`, { waitUntil: 'networkidle' });
  const first = (prefix: string) =>
    page.evaluate(
      (p) => document.querySelector<HTMLAnchorElement>(`a[href^="${p}"]`)?.getAttribute('href'),
      prefix,
    );
  const category = await first('/categorie/');
  const product = await first('/produit/');
  await page.close();
  inCart = product?.split('/').pop();
  return [
    ...pages,
    '/boutique',
    ...(category ? [category] : []),
    ...(product ? [product] : []),
    CART_PATH,
    CHECKOUT_PATH,
    LOGIN_PATH,
    ACCOUNT_PATH,
    '/produit/introuvable',
  ];
}

/**
 * The platform's windows (step 43 part B), opened by clicking their opener as a visitor would and
 * screened at the viewport size: `page` is a path, or `product` for the shop's first product page.
 * The window is the element whose id the opener's `data-sf-open` names (or the quick view's and
 * quick add's fixed ids); `widths` limits a window to the widths where its opener shows.
 */
const WINDOWS: {
  name: string;
  page: string;
  opener: string;
  window?: string;
  widths?: number[];
  ecommerce?: boolean;
}[] = [
  {
    name: 'menu',
    page: '/',
    opener: '[data-sf-open="sf-menu"], header [data-sf-open][aria-controls]',
    widths: [375],
  },
  { name: 'recherche', page: '/', opener: '[data-sf-open="sf-search"]', ecommerce: true },
  {
    name: 'apercu',
    page: '/boutique',
    opener: '[data-sf-quick-view]',
    window: 'sf-quickview',
    ecommerce: true,
  },
  {
    name: 'ajout-rapide',
    page: '/boutique',
    opener: '.sf-quickadd__btn',
    window: 'sf-quickadd',
    ecommerce: true,
  },
  {
    name: 'filtres',
    page: '/boutique',
    opener: '[data-sf-open="sf-filterpanel"]',
    widths: [375],
    ecommerce: true,
  },
  {
    name: 'mini-panier',
    page: 'product',
    opener: 'form.sf-buy[data-sf="add-to-cart"]:not(.sf-quickaddwin__buy) [type="submit"]',
    window: 'sf-minicart',
    ecommerce: true,
  },
];

async function windowShots(
  page: import('@playwright/test').Page,
  site: SiteState,
  width: number,
  product: string | undefined,
): Promise<string[]> {
  const shots: string[] = [];
  for (const win of WINDOWS) {
    if (win.ecommerce && site.pack !== 'ecommerce') continue;
    if (win.widths && !win.widths.includes(width)) continue;
    const pagePath = win.page === 'product' ? product : win.page;
    if (!pagePath) continue;
    await page.goto(`${site.publicUrl}${pagePath}`, { waitUntil: 'networkidle' });
    const opener = page.locator(`:is(${win.opener}) >> visible=true`).first();
    let note: string;
    if ((await opener.count()) === 0) {
      note = 'opener not found';
    } else {
      const target = win.window ?? (await opener.getAttribute('data-sf-open')) ?? '';
      await opener.click();
      await page.waitForTimeout(800);
      const open = target
        ? await page.evaluate((id) => {
            const el = document.getElementById(id);
            return !!el && !el.hidden && el.getBoundingClientRect().height > 0;
          }, target)
        : false;
      note = open ? `#${target} open` : `#${target || '?'} NOT open`;
    }
    const file = `site-${site.index}-${width}-fenetre-${win.name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    shots.push(
      `<figure><figcaption>${width} px window « ${win.name} » on ${pagePath} (${note})</figcaption><img src="${file}" loading="lazy"></figure>`,
    );
  }
  return shots;
}

async function screens(state: State): Promise<void> {
  const browser = await chromium.launch();
  const db = await e2eDatabase();
  const cards: string[] = [];
  for (const site of state.sites) {
    const published = await api<{ publicUrl: string | null }>('POST', `/sites/${site.id}/publish`);
    site.publicUrl = published.publicUrl ?? undefined;
    if (!site.publicUrl) continue;
    const rows = await designRows(db, site.id);
    writeFileSync(path.join(OUT, `site-${site.index}-designs.json`), JSON.stringify(rows, null, 2));
    const pages = await sitePages(browser, site);
    const shots: string[] = [];
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: width === 375 ? 812 : 900 },
      });
      if (inCart) {
        const carts = JSON.stringify({ [site.id]: [{ productId: inCart, quantity: 2 }] });
        await context.addInitScript(
          `try{localStorage.setItem(${JSON.stringify(CART_STORAGE_KEY)},${JSON.stringify(carts)})}catch(e){}`,
        );
      }
      const page = await context.newPage();
      for (const pagePath of pages) {
        const response = await page.goto(`${site.publicUrl}${pagePath}`, {
          waitUntil: 'networkidle',
        });
        // Scroll the whole page once so the entrance effects (`data-sf="reveal"`) play, as a
        // visitor's scrolling would; a full-page screenshot alone never scrolls.
        await page.evaluate(async () => {
          const step = Math.max(200, Math.round(window.innerHeight * 0.6));
          for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
        await page.waitForTimeout(1000);
        const hidden = await page.evaluate(
          () => document.querySelectorAll('.sf-reveal:not(.is-visible)').length,
        );
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        const name =
          pagePath === '/' ? 'accueil' : pagePath.slice(1).replace(/\W+/g, '-').slice(0, 40);
        const file = `site-${site.index}-${width}-${name}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
        shots.push(
          `<figure><figcaption>${width} px ${pagePath} (HTTP ${response?.status()}, overflow ${overflow} px${hidden ? `, ${hidden} entrance(s) never shown` : ''})</figcaption><img src="${file}" loading="lazy"></figure>`,
        );
      }
      const product = pages.find((p) => p.startsWith('/produit/') && p !== '/produit/introuvable');
      shots.push(...(await windowShots(page, site, width, product)));
      await context.close();
    }
    const ready = rows.filter((row) => row.status === 'ready').length;
    const failed = rows.filter((row) => row.status === 'failed');
    cards.push(
      `<section><h2>${site.index}. ${site.name} (${site.pack})</h2><p>${ready} design(s) ready, ${failed.length} failed${
        failed.length
          ? `: ${failed.map((row) => String(row.failure_reason).slice(0, 300)).join(' | ')}`
          : ''
      }</p><div class="row">${shots.join('')}</div></section>`,
    );
  }
  await db?.end();
  await browser.close();
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>Gemini designs, step 43</title><style>body{font:14px system-ui;margin:16px}.row{display:flex;gap:12px;overflow-x:auto;align-items:flex-start}figure{margin:0;flex:none}img{width:320px;border:1px solid #ccc}</style>${cards.join('')}`,
  );
}

async function cleanup(state: State): Promise<void> {
  await api('POST', '/auth/login', { email: state.email, password: E2E_PASSWORD });
  await api('DELETE', '/auth/account', { password: E2E_PASSWORD });
  const db = await e2eDatabase();
  // The account is only soft-deleted (30-day recovery): remove it for good, sites cascade.
  await db?.query('delete from client where email = $1', [state.email]);
  await db?.end();
  log('account deleted', state.email);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(BASE, { recursive: true });
  const args = process.argv.slice(2);
  const only = args
    .find((arg) => arg.startsWith('--only='))
    ?.slice(7)
    .split(',')
    .map(Number);
  let state: State;
  if (
    existsSync(STATE) &&
    (args.includes('--regen') || args.includes('--screens') || args.includes('--cleanup'))
  ) {
    state = JSON.parse(readFileSync(STATE, 'utf8')) as State;
    if (args.includes('--cleanup')) return cleanup(state);
    await api('POST', '/auth/login', { email: state.email, password: E2E_PASSWORD });
  } else {
    state = await createSites();
  }
  if (!args.includes('--screens')) {
    for (const site of state.sites) {
      if (only && !only.includes(site.index)) continue;
      log(`site ${site.index} ${site.name}: design…`);
      log(`site ${site.index}: ${await generateDesign(site)}`);
    }
  }
  await screens(state);
  log(`done → ${path.join(OUT, 'index.html')}`);
}

await main();

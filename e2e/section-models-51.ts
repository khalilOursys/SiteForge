// Step 51 (T102, decisions `section-models-step`, `section-models-design`): the user's section
// models (docs/section-models/, React + Tailwind) next to their rewrite as the platform's section
// models of the custom designs (shared/templates/section-models.html), for the approval. The
// originals are rendered with React's server renderer and a Tailwind build of their classes, their
// `--color-*` / `--font-*` / `--radius` variables mapped to the theme's `--sf-*` ones; ours through
// the real `renderSitePage()` with the section's `model` set, under the bare design (the contract,
// only `--sf-surface` declared) and the stub's 3 designs. Both with the sample sites' texts (bakery
// in the theme « food », clothing shop in « fashion »), screens of the section at 375 and 1280 px,
// overflow, small text and targets, and axe on our pages. Throwaway tooling (like e2e/lina-38.ts).
//
//   npx tsx e2e/section-models-51.ts                       → e2e/.output/section-models-51/index.html
//   npx tsx e2e/section-models-51.ts --only=hero.arch-showcase,features.alternating-rows
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { buildSync } from 'esbuild';
import {
  cleanDesignCss,
  cleanDesignHtml,
  designContractSource,
  designFontThemes,
  escapeHtml,
  parseSitePath,
  parseShopFilters,
  renderSitePage,
  type SiteDesignFiles,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';
import { STUB_DESIGNS, stubDesignFiles } from '../backend/src/designs/stub/stub-designs';
import { buildStubPlan } from '../backend/src/generation/stub/stub.generator';
import { STYLE_PALETTES } from '../frontend/src/lib/storage';
import { SAMPLES } from './flows';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'e2e', '.output', 'section-models-51');
const MODELS_DIR = path.join(ROOT, 'docs', 'section-models');
const WIDTHS = [375, 1280] as const;
const NOW = new Date('2026-12-17T10:00:00Z');
const ORIGIN = 'http://models.test';
const SITE_ID = 'site-sample';

/** The designs ours are drawn under: the bare contract (only its surface), then the stub's 3. */
const DESIGNS: { id: string; label: string; files: SiteDesignFiles }[] = [
  {
    id: 'nu',
    label: 'Design nu',
    files: {
      html: cleanDesignHtml(designContractSource()).text,
      css: cleanDesignCss(':root{--sf-surface:#ffffff;}').text,
    },
  },
  ...STUB_DESIGNS.map((design) => ({
    id: design.id,
    label: `Design « ${design.id} »`,
    files: stubDesignFiles(design),
  })),
];

/** The model → its section type and its variant id in the template. */
const MODELS: Record<string, { type: 'hero' | 'services'; variant: string }> = Object.fromEntries(
  readdirSync(path.join(path.resolve(import.meta.dirname, '..'), 'docs', 'section-models'))
    .filter((name) => /^(hero|features)\./.test(name))
    .map((name) => {
      const [kind, variant] = name.split('.');
      return [name, { type: kind === 'hero' ? 'hero' : 'services', variant }] as const;
    }),
);

const photo = (id: string, w = 800) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

type SampleId = 'bakery' | 'clothing';
const SAMPLE_SITES: Record<
  SampleId,
  { pack: 'vitrine' | 'ecommerce'; theme: SiteTheme; style: 'chaleureux' | 'editorial' }
> = {
  bakery: { pack: 'vitrine', theme: 'food', style: 'chaleureux' },
  clothing: { pack: 'ecommerce', theme: 'fashion', style: 'editorial' },
};
const HERO_PHOTOS: Record<SampleId, [string, string]> = {
  bakery: ['1509440159596-0249088772ff', '1555507036-ab1f4038808a'],
  clothing: ['1441986300917-64674bd600d8', '1445205170230-053b83016050'],
};
const ITEM_PHOTOS = [
  '1509440159596-0249088772ff',
  '1555507036-ab1f4038808a',
  '1517433670267-08bbd4be890f',
  '1486427944299-d1955d23e34d',
  '1558961363-fa8fdf82db35',
  '1483695028939-5bb13f8648b0',
];

function samplePlan(sample: SampleId, theme?: SiteTheme): SitePlanV2 {
  const { pack, theme: own, style } = SAMPLE_SITES[sample];
  const s = SAMPLES[pack];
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
        address: '8 rue Kervégan',
        city: s.city,
        postalCode: '44000',
      },
    },
    NOW,
  );
  plan.theme = theme ?? own;
  for (const section of plan.pages[0].sections) {
    if (section.type !== 'hero') continue;
    section.content.image = photo(HERO_PHOTOS[sample][0], 1400);
    section.content.imageAlt = 'La boutique';
    const second = section.content.extraSlides?.[0];
    if (second) {
      second.image = photo(HERO_PHOTOS[sample][1], 1400);
      second.imageAlt = 'Le savoir-faire';
    }
  }
  return plan;
}

function withVariant(
  plan: SitePlanV2,
  model: string,
  slides: boolean,
  itemPhotos = false,
): SitePlanV2 {
  const { type, variant } = MODELS[model];
  for (const page of plan.pages) {
    for (const section of page.sections) {
      if (section.type === type) (section as { model?: string }).model = variant;
      if (section.type === 'hero' && !slides) section.content.extraSlides = [];
      if (section.type === 'services' && itemPhotos) {
        section.content.items.forEach((item, i) => {
          item.image = photo(ITEM_PHOTOS[i % ITEM_PHOTOS.length], 700);
          item.imageAlt = item.title;
        });
      }
    }
  }
  return plan;
}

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

/** The models' React components, bundled for Node with React's server renderer. */
function modelRenderer(names: string[]): (name: string, props: object) => string {
  const imports = names
    .map(
      (name, i) =>
        `import M${i} from ${JSON.stringify(path.join(MODELS_DIR, name, 'index.tsx').replaceAll('\\', '/'))};`,
    )
    .join('\n');
  const contents = `${imports}
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const MODELS = { ${names.map((name, i) => `${JSON.stringify(name)}: M${i}`).join(', ')} };
export function render(name, props) { return renderToStaticMarkup(createElement(MODELS[name], props)); }
`;
  const file = path.join(OUT, 'models.cjs');
  buildSync({
    stdin: { contents, resolveDir: ROOT, loader: 'tsx' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    outfile: file,
    logLevel: 'error',
  });
  const mod = createRequire(import.meta.url)(file) as {
    render: (name: string, props: object) => string;
  };
  return mod.render;
}

async function tailwindCss(): Promise<string> {
  const compiler = await compile('@import "tailwindcss";', { base: ROOT, onDependency: () => {} });
  const scanner = new Scanner({
    sources: [{ base: MODELS_DIR, pattern: '**/*.tsx', negated: false }],
  });
  return compiler.build(scanner.scan());
}

const MAPPING = `:root{--color-primary:var(--sf-primary);--color-secondary:var(--sf-secondary);--color-accent:var(--sf-accent);--color-background:var(--sf-surface);--color-surface:var(--sf-surface-alt);--color-text:var(--sf-ink);--color-text-muted:var(--sf-ink-muted);--font-heading:var(--sf-font-heading);--font-body:var(--sf-font-body);--radius:var(--sf-radius)}`;

function modelProps(model: string, plan: SitePlanV2, withPhotos: boolean): object {
  const sections = plan.pages.flatMap((page) => page.sections);
  if (MODELS[model].type === 'hero') {
    const hero = sections.find((section) => section.type === 'hero');
    if (hero?.type !== 'hero') throw new Error('No hero');
    return {
      title: hero.content.title,
      subtitle: hero.content.subtitle ?? '',
      ctaLabel: hero.content.ctaLabel || 'Nous contacter',
      ctaTarget: '#contact',
      imageUrl: hero.content.image,
    };
  }
  const services = sections.find((section) => section.type === 'services');
  if (services?.type !== 'services') throw new Error('No services');
  return {
    title: services.content.title,
    subtitle: services.content.intro,
    items: services.content.items.map((item, i) => ({
      title: item.title,
      description: item.description ?? '',
      imageUrl: withPhotos ? photo(ITEM_PHOTOS[i % ITEM_PHOTOS.length], 700) : undefined,
    })),
  };
}

function originalPage(
  render: (name: string, props: object) => string,
  tailwind: string,
  model: string,
  sample: SampleId,
  withPhotos: boolean,
): string {
  const plan = samplePlan(sample);
  const theme = plan.theme as SiteTheme;
  const themeCss = readFileSync(
    path.join(ROOT, 'shared', 'templates', 'classic', 'themes', `${theme}.css`),
    'utf8',
  );
  const palette = `:root{--sf-primary:${plan.palette.primary};--sf-secondary:${plan.palette.secondary};--sf-accent:${plan.palette.accent}}`;
  const fonts = fontStylesheets(theme)
    .map((href) => `<link rel="stylesheet" href="${href}">`)
    .join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${fonts}<style>${tailwind}</style><style>${themeCss}</style><style>${palette}${MAPPING}</style><title>${escapeHtml(model)}</title></head><body><main>${render(model, modelProps(model, plan, withPhotos))}</main></body></html>`;
}

function ourPage(
  model: string,
  sample: SampleId,
  runtime: string,
  slides: boolean,
  design: SiteDesignFiles,
  pathname = '/',
  itemPhotos = false,
) {
  const plan = withVariant(samplePlan(sample), model, slides, itemPhotos);
  const route = parseSitePath(pathname);
  if (!route) throw new Error(`No route ${pathname}`);
  return renderSitePage({
    plan,
    hasShop: SAMPLE_SITES[sample].pack === 'ecommerce',
    domain: 'exemple.fr',
    siteId: SITE_ID,
    catalogue: { categories: [], products: [] } as never,
    route,
    filters: parseShopFilters(''),
    now: NOW,
    design,
    assets: {
      fontStylesheets: designFontThemes(plan.theme as SiteTheme, design.css).flatMap((theme) =>
        fontStylesheets(theme),
      ),
      runtimeCode: runtime,
    },
  }).html;
}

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
  await page.evaluate(() => document.fonts.ready);
}

async function audit(page: Page, label: string, failures: string[], scope: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) failures.push(`${label}: horizontal overflow ${overflow}px`);
  const small = await page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return [];
    const out: string[] = [];
    for (const node of root.querySelectorAll<HTMLElement>('*')) {
      const own = Array.from(node.childNodes).some(
        (child) => child.nodeType === 3 && child.textContent?.trim(),
      );
      if (!own || node.closest('[aria-hidden="true"]')) continue;
      const size = parseFloat(getComputedStyle(node).fontSize);
      if (size < 12) out.push(`${node.tagName.toLowerCase()}.${node.className} ${size}px`);
    }
    for (const node of root.querySelectorAll<HTMLElement>('a, button')) {
      const box = node.getBoundingClientRect();
      if (box.width && (box.width < 44 || box.height < 44))
        out.push(
          `target ${node.tagName.toLowerCase()}.${node.className} ${Math.round(box.width)}×${Math.round(box.height)}`,
        );
    }
    return out;
  }, scope);
  for (const line of small) failures.push(`${label}: ${line}`);
  const axe = await new AxeBuilder({ page })
    .include(scope)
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

async function serve(context: BrowserContext, pages: Map<string, string>): Promise<void> {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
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
    const body = pages.get(url.pathname + url.search);
    if (body === undefined) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
}

interface Shot {
  model: string;
  sample: SampleId;
  label: string;
  width: number;
  file: string;
}

async function main() {
  const only = process.argv
    .find((arg) => arg.startsWith('--only='))
    ?.slice(7)
    .split(',');
  const available = readdirSync(MODELS_DIR).filter((name) => name in MODELS);
  const models = only ? available.filter((name) => only.includes(name)) : available;
  mkdirSync(OUT, { recursive: true });
  const render = modelRenderer(models);
  const tailwind = await tailwindCss();
  const runtime = runtimeScript();

  const pages = new Map<string, string>();
  const jobs: {
    key: string;
    model: string;
    sample: SampleId;
    label: string;
    scope: string;
    ours: boolean;
  }[] = [];
  for (const model of models) {
    const { type } = MODELS[model];
    const scope = type === 'hero' ? '.sf-sm-hero' : '.sf-sm-services';
    const ourPath = type === 'hero' ? '/' : '/services';
    for (const sample of Object.keys(SAMPLE_SITES) as SampleId[]) {
      const add = (key: string, html: string, label: string, sel: string, ours: boolean) => {
        pages.set(key, html);
        jobs.push({ key, model, sample, label, scope: sel, ours });
      };
      add(
        `/orig/${model}/${sample}`,
        originalPage(render, tailwind, model, sample, false),
        'Original',
        'main > section',
        false,
      );
      if (type === 'services')
        add(
          `/orig-photos/${model}/${sample}`,
          originalPage(render, tailwind, model, sample, true),
          'Original, avec photos',
          'main > section',
          false,
        );
      for (const [index, design] of DESIGNS.entries()) {
        const base = `/ours/${design.id}/${model}/${sample}`;
        add(
          `${base}${ourPath}`,
          ourPage(model, sample, runtime, false, design.files, ourPath),
          design.label,
          scope,
          true,
        );
        // Item pictures and the 3 slides under the bare design and one stub design.
        if (index > 1) continue;
        if (type === 'services')
          add(
            `/ours-photos/${design.id}/${model}/${sample}${ourPath}`,
            ourPage(model, sample, runtime, false, design.files, ourPath, true),
            `${design.label}, avec photos`,
            scope,
            true,
          );
        if (type === 'hero')
          add(
            `/ours-slides/${design.id}/${model}/${sample}/`,
            ourPage(model, sample, runtime, true, design.files),
            `${design.label}, 3 diapositives`,
            scope,
            true,
          );
      }
    }
  }

  // Our pages are served under /ours/…: the site's own links stay relative to the fake origin.
  const browser = await chromium.launch();
  const failures: string[] = [];
  const shots: Shot[] = [];
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await serve(context, pages);
    const page = await context.newPage();
    for (const job of jobs) {
      await page.goto(`${ORIGIN}${job.key}`);
      await loadImages(page);
      const file = `${job.key.replace(/^\//, '').replace(/[/]+/g, '_').replace(/_$/, '')}-${width}.png`;
      await page
        .locator(job.scope)
        .first()
        .screenshot({ path: path.join(OUT, file), animations: 'disabled' });
      shots.push({ model: job.model, sample: job.sample, label: job.label, width, file });
      if (job.ours) await audit(page, `${job.key} @${width}`, failures, job.scope);
    }
    await context.close();
  }
  await browser.close();

  const rows = models
    .map((model) => {
      const blocks = (Object.keys(SAMPLE_SITES) as SampleId[])
        .map((sample) =>
          WIDTHS.map((width) => {
            const cells = shots
              .filter((s) => s.model === model && s.sample === sample && s.width === width)
              .map(
                (s) =>
                  `<figure><figcaption>${escapeHtml(s.label)}</figcaption><a href="${s.file}"><img src="${s.file}" alt=""></a></figure>`,
              )
              .join('');
            return `<h3>${sample} · ${width} px</h3><div class="row w${width}">${cells}</div>`;
          }).join(''),
        )
        .join('');
      return `<section><h2>${escapeHtml(model)} → ${MODELS[model].variant}</h2>${blocks}</section>`;
    })
    .join('');
  writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>Étape 51 · modèles de sections</title><style>body{font:14px system-ui;margin:1rem}.row{display:flex;gap:1rem;align-items:flex-start;overflow-x:auto}.row figure{margin:0}.w375 img{width:375px}.w1280 img{width:620px}figcaption{font-weight:600;margin:.25rem 0}img{border:1px solid #ccc}</style><h1>Étape 51 · modèles de sections (original / sous les designs sur mesure)</h1>${rows}<h2>Contrôles</h2><pre>${escapeHtml(failures.join('\n') || 'Aucun problème.')}</pre>`,
  );
  console.log(`${shots.length} screens → ${path.join(OUT, 'index.html')}`);
  if (failures.length) {
    console.log(`${failures.length} problems:\n${failures.join('\n')}`);
    process.exitCode = 1;
  }
}

await main();

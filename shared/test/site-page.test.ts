// Unit tests of the site templates and the page renderer (step 38, T072). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TEMPLATE_FILES } from '../src/generated/templates.js';
import { contrastRatio, PALETTE_MIN_CONTRAST } from '../src/palette.js';
import {
  addHeroSlide,
  heroContentSchema,
  heroSlides,
  missingImageAlts,
  removeHeroSlide,
  updateHeroSlide,
  planJsonSchema,
  defaultSectionModel,
  SECTION_MODEL_LABELS,
  SECTION_MODEL_VARIANTS,
  sectionModel,
  SECTION_TYPES,
  SECTION_VARIANTS,
  sitePlanSchema,
  type SectionType,
  type SitePlanV2,
} from '../src/plan.js';
import { SITE_THEMES, type SiteTheme } from '../src/sector.js';
import type { ShopCatalogue, ShopCategory, ShopProduct } from '../src/catalogue.js';
import { renderSitePage, sitePath } from '../src/site-page.js';
import {
  cleanDesignCss,
  cleanDesignHtml,
  designContractSource,
  type SiteDesignFiles,
} from '../src/design-files.js';
import { brandInitials } from '../src/brands.js';
import {
  isInfoRoute,
  isShopRoute,
  shopHomeView,
  parseShopFilters,
  parseSitePath,
  type SiteRoute,
} from '../src/shop-view.js';
import { legalSections, type LegalSection } from '../src/site-legal-text.js';
import {
  checkSiteTemplate,
  rootSurfaces,
  TEMPLATE_DEFINES,
  siteTemplate,
  siteTemplateIds,
  templateThemeCard,
  themeContrastSurface,
} from '../src/site-template.js';
import { DEFAULT_TEMPLATE, REASSURANCE_ANCHOR, sectionPagePath } from '../src/site-view.js';
import {
  normalizeSocialUrl,
  readSocials,
  socialFieldError,
  socialLinks,
  socialUrlError,
  whatsappError,
  whatsappLink,
} from '../src/socials.js';
import { parseTemplate } from '../src/template.js';

function plan(overrides: Partial<SitePlanV2> = {}): SitePlanV2 {
  return {
    version: 2,
    businessName: 'Les Blés d’Or',
    tagline: 'Boulangerie artisanale à Lyon',
    palette: { primary: '#f5d76e', secondary: '#7a4b2a', accent: '#f0e0c0' },
    sector: 'food',
    theme: 'food',
    pages: [
      {
        slug: 'accueil',
        title: 'Accueil',
        sections: [
          {
            id: 'hero',
            type: 'hero',
            variant: 'split',
            content: {
              title: 'Le bon pain du quartier',
              subtitle: 'Levain naturel, farines locales.',
              ctaLabel: 'Nous contacter',
              image: '/api/files/sites/s1/hero.jpg',
              imageAlt: 'Pains sur une étagère',
              highlights: [{ title: 'Levain', text: 'Depuis 1998' }],
            },
          },
          {
            id: 'about',
            type: 'about',
            variant: 'split',
            content: {
              title: 'Notre histoire',
              story: 'Un four.\n\nDes mains.',
              image: '',
              imageAlt: '',
              values: [],
            },
          },
          {
            id: 'services',
            type: 'services',
            variant: 'cards',
            content: {
              title: 'Nos pains',
              intro: '',
              items: [{ title: 'Baguette', description: 'Croustillante', priceHint: '1,20 €' }],
            },
          },
          {
            id: 'contact',
            type: 'contact',
            variant: 'split',
            content: {
              title: 'Venez nous voir',
              intro: '',
              address: '12 rue de la Charité, 69002 Lyon',
              phone: '04 78 12 34 56',
              email: 'bonjour@lesblesdor.fr',
              hours: 'Mar–Sam 7 h–19 h',
            },
          },
          {
            id: 'footer',
            type: 'footer',
            variant: 'simple',
            content: { text: 'Fait main à Lyon' },
          },
        ],
      },
    ],
    ...overrides,
  };
}

/** The plan with every section set to `variant` index `i` (0 or 1). */
/** The i-th variant of a type, or its last when it has fewer (the hero has one). */
function variantAt(type: SectionType, i: number): string {
  const variants = SECTION_VARIANTS[type];
  return variants[Math.min(i, variants.length - 1)];
}

/**
 * The plan with a gallery (two photos), opening hours (Monday to Saturday, closed on Sunday) and a
 * map link before the contact section (step 21, T044).
 */
function withExtras(base: SitePlanV2 = plan()): SitePlanV2 {
  const copy = structuredClone(base);
  const sections = copy.pages[0].sections;
  const at = sections.findIndex((s) => s.type === 'contact');
  const open = {
    closed: false,
    ranges: [
      { open: '09:00', close: '12:30' },
      { open: '14:00', close: '19:00' },
    ],
  };
  sections.splice(
    at === -1 ? sections.length - 1 : at,
    0,
    {
      id: 'gallery',
      type: 'gallery',
      variant: 'grid',
      content: {
        title: 'Le fournil en images',
        intro: 'Nos pains et notre boutique.',
        images: [
          {
            image: '/api/files/sites/s1/g1.jpg',
            imageAlt: 'Des miches dorées',
            caption: 'Pain de campagne',
          },
          { image: '/api/files/sites/s1/g2.jpg', imageAlt: 'La vitrine', caption: '' },
        ],
      },
    },
    {
      id: 'hours',
      type: 'hours',
      variant: 'table',
      content: {
        title: 'Nos horaires',
        days: [open, open, open, open, open, open, { closed: true, ranges: [] }],
        note: 'Fermé les jours fériés',
      },
    },
    {
      id: 'map',
      type: 'map',
      variant: 'card',
      content: {
        title: 'Venir au fournil',
        address: '12 rue de la Charité, 69002 Lyon',
        label: 'Métro Bellecour',
      },
    },
  );
  return copy;
}

function withVariants(base: SitePlanV2, i: number): SitePlanV2 {
  const copy = structuredClone(base);
  for (const section of copy.pages[0].sections) {
    (section as { variant?: string }).variant = variantAt(section.type as SectionType, i);
  }
  return copy;
}

describe('site templates', () => {
  it('has the default template', () => {
    assert.ok(siteTemplateIds().includes(DEFAULT_TEMPLATE));
  });

  for (const id of Object.keys(TEMPLATE_FILES)) {
    it(`"${id}" parses and has every required part, define and variant`, () => {
      assert.deepEqual(checkSiteTemplate(parseTemplate(TEMPLATE_FILES[id]['site.html'])), []);
      assert.equal(siteTemplate(id).id, id);
    });

    it(`"${id}" has theme files only for known themes`, () => {
      for (const file of Object.keys(TEMPLATE_FILES[id])) {
        const theme = /^themes\/([a-z]+)\.css$/.exec(file)?.[1];
        if (file.startsWith('themes/') && file.endsWith('.css')) {
          assert.ok(SITE_THEMES.includes(theme as SiteTheme), file);
        }
      }
    });
  }

  it('falls back to the default template for an unknown id', () => {
    assert.equal(siteTemplate('nope').id, DEFAULT_TEMPLATE);
  });
});

describe('checkSiteTemplate', () => {
  const sections = SECTION_TYPES.filter((t) => t !== 'footer');
  const body = (t: string) =>
    t === 'product'
      ? '{{> add-to-cart}}'
      : t === 'cart'
        ? '{{> cart-page}}'
        : t === 'checkout'
          ? '{{> checkout-page}}'
          : t === 'login'
            ? '{{> login-page}}'
            : t === 'account'
              ? '{{> account-page}}'
              : '';
  const defines = (extra = '') =>
    TEMPLATE_DEFINES.map((t) => `{{#define ${t}}}<section>${body(t)}</section>{{/define}}`).join(
      '',
    ) + extra;
  const page = (body: string) =>
    `<head>{{> head}}</head><main>{{> sections}}</main>{{> footer}}<div>{{> contact-form}}</div>${body}`;

  it('accepts a minimal page', () => {
    assert.deepEqual(checkSiteTemplate(parseTemplate(page(defines()))), []);
  });

  it('lists missing parts and defines', () => {
    const problems = checkSiteTemplate(parseTemplate('<p>{{> sections}}</p>'));
    for (const expected of ['{{> head}}', '{{> footer}}', '{{> contact-form}}']) {
      assert.ok(
        problems.some((p) => p.includes(expected)),
        expected,
      );
    }
    for (const type of [...sections, 'footer', 'shop', 'listing', 'product', 'cart', 'checkout']) {
      assert.ok(problems.includes(`Missing {{#define ${type}}}`), type);
    }
  });

  it('requires the order parts inside the product, cart and order pages', () => {
    const source = page(
      defines()
        .replace('{{> add-to-cart}}', '')
        .replace('{{> cart-page}}', '')
        .replace('{{> checkout-page}}', ''),
    );
    const problems = checkSiteTemplate(parseTemplate(source));
    assert.ok(problems.includes('Missing {{> add-to-cart}} in "product"'));
    assert.ok(problems.includes('Missing {{> cart-page}} in "cart"'));
    assert.ok(problems.includes('Missing {{> checkout-page}} in "checkout"'));
  });

  it('refuses unknown parts, defines and variants', () => {
    const source = page(
      defines().replace(
        '{{#define hero}}<section></section>',
        '{{#define hero}}{{#variant split}}a{{/variant}}{{#variant wavy}}b{{/variant}}',
      ) + '{{#define blog}}x{{/define}}<p>{{> newsletter}}</p>',
    );
    const problems = checkSiteTemplate(parseTemplate(source));
    assert.ok(problems.includes('Unknown part {{> newsletter}}'));
    assert.ok(problems.includes('Unknown define "blog"'));
    assert.ok(problems.includes('Unknown variant "wavy" in "hero"'));
    assert.ok(problems.includes('No block for the variant "centered" of "hero"'));
  });

  it('accepts a define that reads section.variant instead of blocks', () => {
    const source = page(
      defines().replace(
        '{{#define about}}<section></section>',
        '{{#define about}}<section class="a--{{section.variant}}">{{#variant stacked}}x{{/variant}}</section>',
      ),
    );
    assert.deepEqual(checkSiteTemplate(parseTemplate(source)), []);
  });
});

describe('theme surfaces and contrast', () => {
  it('reads the surfaces of the first :root block', () => {
    assert.deepEqual(
      rootSurfaces(
        ':root { --sf-surface: #FFFFFF; --sf-surface-alt: #faf8f5; --sf-ink: #111111; } .x { --sf-surface: #000000; }',
      ),
      { surface: '#ffffff', 'surface-alt': '#faf8f5' },
    );
  });

  it('has a CSS file and a Design tab card for every theme of the default template', () => {
    const template = siteTemplate(DEFAULT_TEMPLATE);
    for (const theme of SITE_THEMES) {
      assert.ok(template.themeCss[theme], theme);
      const card = templateThemeCard(template, theme);
      assert.ok(card.name, `${theme} name`);
      assert.equal(card.fonts.length, 2, `${theme} fonts`);
      // The card's heading font is the one the CSS sets, with its fallback.
      assert.ok(card.fontHeading.includes(card.fonts[0]), `${theme} heading font`);
      assert.match(card.surfaceAlt, /^#[0-9a-f]{6}$/);
    }
    assert.equal(templateThemeCard(template, 'food').radiusButton, '999px');
  });

  it('keeps each theme’s text readable on its surfaces (AA, and AAA for the ink)', () => {
    const template = siteTemplate(DEFAULT_TEMPLATE);
    const rootVars = (css: string): Record<string, string> => {
      const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
      return Object.fromEntries(
        [...root.matchAll(/--sf-([a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]),
      );
    };
    for (const theme of SITE_THEMES) {
      const vars = { ...rootVars(template.baseCss), ...rootVars(template.themeCss[theme] ?? '') };
      for (const surface of ['surface', 'surface-alt', 'surface-deep']) {
        assert.ok(contrastRatio(vars.ink, vars[surface]) >= 7, `${theme} ink on ${surface}`);
        assert.ok(
          contrastRatio(vars['ink-muted'], vars[surface]) >= 4.5,
          `${theme} ink-muted on ${surface}`,
        );
      }
      assert.ok(contrastRatio(vars['on-band'], vars.band) >= 7, `${theme} on-band`);
    }
  });

  it('checks the palette against the darkest surface of each theme', () => {
    const template = siteTemplate();
    for (const theme of SITE_THEMES) {
      const surface = themeContrastSurface(template, theme);
      const { html } = renderSitePage({ plan: plan({ theme }) });
      const primary = /--sf-primary:(#[0-9a-f]{6})/.exec(html)?.[1] ?? '';
      assert.ok(contrastRatio(primary, surface) >= PALETTE_MIN_CONTRAST.primary, theme);
      assert.ok(contrastRatio(primary, '#ffffff') >= PALETTE_MIN_CONTRAST.primary, theme);
    }
  });
});

describe('renderSitePage', () => {
  it('renders every section variant of the sample plan', () => {
    for (const i of [0, 1]) {
      // The home page and the three showcase pages (decision `showcase-pages`).
      const html = (['home', 'about', 'services', 'gallery', 'contact'] as const)
        .map(
          (page) => renderSitePage({ plan: withVariants(withExtras(), i), route: { page } }).html,
        )
        .join(' ');
      for (const type of SECTION_TYPES) {
        const variant = variantAt(type, i);
        assert.ok(html.includes(`sf-${type}--${variant}`), `${type} ${variant}`);
      }
      // Every section, the footer included, carries its anchor (navigation and the checklist).
      for (const section of withExtras().pages[0].sections) {
        assert.ok(html.includes(`id="s-${section.id}"`), `${section.type} anchor`);
      }
    }
  });

  it('fills the head: title, description, Open Graph, CSS, palette, runtime', () => {
    const { html, inlineStyles, inlineScripts } = renderSitePage({
      plan: plan(),
      siteId: 'site-1',
      origin: 'https://les-bles-dor.siteforge.fr/',
      assets: {
        fontStylesheets: ['/assets/fonts-food.css'],
        siteCssHref: '/_sf/site.css',
        runtimeSrc: '/assets/site-runtime.js',
      },
    });
    assert.match(html, /^<!doctype html>/);
    assert.ok(html.includes('<title>Les Blés d’Or — Boulangerie artisanale à Lyon</title>'));
    assert.ok(html.includes('<meta name="description" content="Boulangerie artisanale à Lyon">'));
    assert.ok(html.includes('<link rel="canonical" href="https://les-bles-dor.siteforge.fr/">'));
    assert.ok(
      html.includes('<meta property="og:url" content="https://les-bles-dor.siteforge.fr/">'),
    );
    assert.ok(
      html.includes(
        '<meta property="og:image" content="https://les-bles-dor.siteforge.fr/api/files/sites/s1/hero.jpg">',
      ),
    );
    assert.ok(html.includes('<link rel="stylesheet" href="/assets/fonts-food.css">'));
    assert.ok(html.includes('<link rel="stylesheet" href="/_sf/site.css">'));
    assert.ok(html.includes('<script type="module" src="/assets/site-runtime.js"></script>'));
    assert.ok(html.includes('data-site="site-1"') === false);
    const contactPage = renderSitePage({
      plan: plan(),
      siteId: 'site-1',
      route: { page: 'contact' },
    });
    assert.ok(contactPage.html.includes('data-site="site-1"'));
    assert.equal(inlineStyles.length, 1);
    assert.match(inlineStyles[0], /^:root\{--sf-primary:#[0-9a-f]{6};/);
    assert.deepEqual(inlineScripts, []);
    assert.ok(!html.includes('{{'));
    assert.ok(!html.includes('noindex'));
  });

  it('inlines the CSS and the runtime when asked, and marks the preview', () => {
    const { html, inlineStyles, inlineScripts } = renderSitePage({
      plan: plan(),
      preview: true,
      origin: 'https://x.siteforge.fr',
      assets: { runtimeCode: 'console.log(1)' },
    });
    assert.equal(inlineStyles.length, 2);
    assert.ok(inlineStyles[0].includes('.sf-header'));
    assert.deepEqual(inlineScripts, ['console.log(1)']);
    assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.ok(html.includes('<meta name="sf-mode" content="preview">'));
    assert.ok(!html.includes('rel="canonical"'));
  });

  it('refuses a runtime that would close its script element', () => {
    assert.throws(() =>
      renderSitePage({ plan: plan(), assets: { runtimeCode: 'a</script><script>b' } }),
    );
  });

  it('ignores a bad origin and an unsafe hero image', () => {
    const p = plan();
    const hero = p.pages[0].sections[0];
    if (hero.type === 'hero') hero.content.image = 'javascript:alert(1)';
    const { html } = renderSitePage({ plan: p, origin: 'javascript:alert(1)' });
    assert.ok(!html.includes('javascript:'));
    assert.ok(!html.includes('og:image'));
    assert.ok(!html.includes('og:url'));
  });

  it('escapes hostile plan text everywhere', () => {
    const hostile = `"><script>alert(1)</script>`;
    const { html } = renderSitePage({
      plan: plan({ businessName: hostile, tagline: hostile }),
    });
    assert.ok(!html.includes('<script>alert(1)'));
  });

  it('renders old plans: no sector, theme or variants (any plan v2)', () => {
    const old = plan();
    delete old.sector;
    delete old.theme;
    for (const section of old.pages[0].sections) delete (section as { variant?: string }).variant;
    assert.ok(sitePlanSchema.safeParse(old).success);
    const { html } = renderSitePage({ plan: old });
    assert.ok(html.includes('sf-hero--centered'));
    assert.ok(html.includes('sf-footer--simple'));
  });

  it('renders a hero saved as « split » as the banner (decision `lina-hero-banner`)', () => {
    const old = plan();
    const hero = old.pages[0].sections.find((section) => section.type === 'hero');
    assert.ok(hero);
    (hero as { variant?: string }).variant = 'split';
    assert.ok(sitePlanSchema.safeParse(old).success, 'a retired variant still parses');
    const { html } = renderSitePage({ plan: old });
    assert.ok(html.includes('sf-hero sf-hero--centered'));
    assert.ok(html.includes('sf-hero__banner'));
    assert.ok(!html.includes('sf-hero--split'));
    // The AI is offered the banner only; « split » stays a valid layout of about and contact.
    const variants = (JSON.stringify(planJsonSchema).match(/"variant":\{[^}]*\}/g) ?? []).map(
      (text) => (JSON.parse(`{${text}}`) as { variant: { enum: string[] } }).variant.enum,
    );
    assert.deepEqual(variants[0], ['centered']);
    assert.ok(variants.slice(1).some((names) => names.includes('split')));
  });

  it('renders every theme with both variant sets', () => {
    for (const theme of SITE_THEMES) {
      for (const i of [0, 1]) {
        const { html } = renderSitePage({ plan: withVariants(plan({ theme }), i), hasShop: true });
        assert.ok(html.includes('</html>'), theme);
      }
    }
  });
});

describe('section models (step 51, T102)', () => {
  /** The bare design (the contract) declaring only its page background. */
  const bare: SiteDesignFiles = {
    html: cleanDesignHtml(designContractSource()).text,
    css: cleanDesignCss(':root { --sf-surface: #ffffff; }').text,
  };
  const withModel = (type: 'hero' | 'services', model: string, photos = false) => {
    const p = plan();
    for (const section of p.pages[0].sections) {
      if (section.type === type) (section as { model?: string }).model = model;
      if (section.type === 'services' && photos) {
        section.content.items.forEach((item, i) => {
          item.image = `/api/files/sites/s1/item-${i}.jpg`;
          item.imageAlt = `Photo ${i}`;
        });
      }
    }
    return p;
  };

  it('has 20 models, and the standard layouts of before step 51', () => {
    assert.equal(SECTION_MODEL_VARIANTS.hero.length, 10);
    assert.equal(SECTION_MODEL_VARIANTS.services.length, 10);
    assert.deepEqual(SECTION_VARIANTS.hero, ['centered']);
    assert.deepEqual(SECTION_VARIANTS.services, ['cards', 'list']);
    for (const type of ['hero', 'services'] as const) {
      assert.deepEqual(Object.keys(SECTION_MODEL_LABELS[type]), [...SECTION_MODEL_VARIANTS[type]]);
    }
  });

  for (const model of SECTION_MODEL_VARIANTS.hero) {
    it(`draws a custom design's hero with « ${model} », one h1, with and without slides`, () => {
      const p = withModel('hero', model);
      assert.ok(sitePlanSchema.safeParse(p).success);
      const page = renderSitePage({ plan: p, design: bare, siteId: 's1' });
      assert.ok(page.html.includes(`sf-sm-hero sf-sm-hero--${model}`), model);
      assert.ok(page.html.includes('class="sf-hm '), model);
      assert.equal(page.html.match(/<h1[ >]/g)?.length, 1, model);
      // Only the CSS of the site's two models.
      assert.ok(page.inlineStyles[0].includes(`.sf-hm--`), model);
      const hero = p.pages[0].sections.find((section) => section.type === 'hero');
      if (hero?.type === 'hero') {
        hero.content.extraSlides = [
          { title: 'Deux', subtitle: '', ctaLabel: '', image: '', imageAlt: '' },
        ];
      }
      const slides = renderSitePage({ plan: p, design: bare, siteId: 's1' }).html;
      assert.ok(slides.includes('data-sf="slider"'), model);
      assert.equal(slides.match(/<h1[ >]/g)?.length, 1, model);
      assert.ok(slides.includes('<h2 class="sf-hm__title'), model);
    });
  }

  for (const model of SECTION_MODEL_VARIANTS.services) {
    it(`draws a custom design's services with « ${model} », with and without item pictures`, () => {
      const without = renderSitePage({
        plan: withModel('services', model),
        design: bare,
        route: { page: 'services' },
      }).html;
      assert.ok(without.includes(`sf-sm-services--${model}`), model);
      assert.ok(without.includes('class="sf-fm-list'), model);
      assert.ok(!without.includes('item-0.jpg'), model);
      const p = withModel('services', model, true);
      assert.ok(sitePlanSchema.safeParse(p).success);
      const photos = renderSitePage({ plan: p, design: bare, route: { page: 'services' } }).html;
      assert.ok(
        photos.includes('src="/api/files/sites/s1/item-0.jpg" alt="Photo 0" loading="lazy"'),
        model,
      );
      // The home page's teaser uses the same model.
      const home = renderSitePage({ plan: p, design: bare }).html;
      assert.ok(home.includes(`sf-sm-services--${model}`), model);
    });
  }

  it('loads only the CSS of the models the site uses', () => {
    const p = withModel('hero', 'arch-showcase');
    const css = renderSitePage({ plan: p, design: bare, siteId: 's1' }).inlineStyles[0];
    assert.ok(css.includes('.sf-hm--arch'));
    assert.ok(!css.includes('.sf-hm--bento'));
    assert.ok(css.includes('.sf-sm-container'));
  });

  it('gives the models readable colours on a design that declares only its surface', () => {
    const light = renderSitePage({ plan: plan(), design: bare }).inlineStyles[1];
    assert.ok(light.includes('--sf-auto-ink:#1a1a1a'), light);
    const dark = renderSitePage({
      plan: plan(),
      design: { ...bare, css: cleanDesignCss(':root { --sf-surface: #111317; }').text },
    }).inlineStyles[1];
    assert.ok(dark.includes('--sf-auto-ink:#f5f5f5'), dark);
    // The standard template has none.
    assert.ok(!renderSitePage({ plan: plan() }).inlineStyles[1].includes('--sf-auto-ink'));
  });

  it('picks a model by site id when the section names none (designs made before step 51)', () => {
    assert.equal(defaultSectionModel('hero', 'site-a'), defaultSectionModel('hero', 'site-a'));
    const picks = new Set(
      Array.from({ length: 40 }, (_, i) => defaultSectionModel('services', `site-${i}`)),
    );
    assert.ok(picks.size >= 5, String(picks.size));
    const model = defaultSectionModel('hero', 'site-a');
    assert.equal(sectionModel({ type: 'hero' }, 'site-a'), model);
    assert.equal(sectionModel({ type: 'hero', model: 'typo-minimal' }, 'site-a'), 'typo-minimal');
    assert.ok(
      renderSitePage({ plan: plan(), design: bare, siteId: 'site-a' }).html.includes(
        `sf-sm-hero--${model}`,
      ),
    );
  });

  it('never shows a model nor item pictures under the standard design', () => {
    const p = withModel('hero', 'arch-showcase');
    const services = p.pages[0].sections.find((section) => section.type === 'services');
    if (services?.type === 'services') {
      services.model = 'cards-grid';
      services.content.items[0].image = '/api/files/sites/s1/item-0.jpg';
    }
    const { html } = renderSitePage({ plan: p, route: { page: 'home' } });
    assert.ok(html.includes('sf-hero sf-hero--centered'));
    assert.ok(!html.includes('sf-sm') && !html.includes('sf-hm') && !html.includes('item-0.jpg'));
  });

  it('reads a section model saved as a variant (part B data) as the default layout', () => {
    const p = plan();
    for (const section of p.pages[0].sections) {
      if (section.type === 'hero') (section as { variant?: string }).variant = 'arch-showcase';
      if (section.type === 'services') (section as { variant?: string }).variant = 'cards-grid';
    }
    assert.ok(sitePlanSchema.safeParse(p).success);
    const { html } = renderSitePage({ plan: p, route: { page: 'home' } });
    assert.ok(html.includes('sf-hero sf-hero--centered'));
    assert.ok(html.includes('sf-services--cards'));
  });

  it('keeps the model and the item pictures out of the AI’s schema', () => {
    const json = JSON.stringify(planJsonSchema);
    assert.ok(!json.includes('"model"'));
    assert.ok(!json.includes('arch-showcase') && !json.includes('cards-grid'));
    const items: Record<string, unknown>[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const props = (node as { properties?: Record<string, unknown> }).properties;
      if (props && 'priceHint' in props) items.push(props);
      Object.values(node).forEach(walk);
    };
    walk(planJsonSchema);
    assert.ok(items.length > 0);
    for (const props of items) assert.ok(!('image' in props) && !('imageAlt' in props));
  });

  it('parses services items saved before step 51 (no picture)', () => {
    const p = plan();
    const services = p.pages[0].sections.find((section) => section.type === 'services');
    assert.ok(services?.type === 'services');
    assert.equal(services.content.items[0].image, undefined);
    assert.ok(sitePlanSchema.safeParse(p).success);
  });
});

/** The sample plan with more about text, highlights and services, for the showcase pages. */
function richPlan(): SitePlanV2 {
  const copy = plan();
  for (const section of copy.pages[0].sections) {
    if (section.type === 'about') {
      section.content.story = 'Premier paragraphe.\n\nDeuxième paragraphe.';
      section.content.values = [
        { title: 'Le goût du vrai', text: 'Le fondateur' },
        { title: 'Levain', text: 'Naturel' },
        { title: 'Farines', text: 'Locales' },
      ];
    }
    if (section.type === 'services') {
      section.content.intro = 'Tout est fait sur place.';
      section.content.items = ['Baguette', 'Campagne', 'Seigle', 'Brioche'].map((title) => ({
        title,
        description: `${title} du jour`,
        priceHint: '',
      }));
    }
  }
  return copy;
}

const bodyOf = (html: string) => html.split('</head>')[1];

describe('showcase pages (T082)', () => {
  it('parses and writes the showcase paths', () => {
    assert.deepEqual(parseSitePath('/a-propos'), { page: 'about' });
    assert.deepEqual(parseSitePath('/services/'), { page: 'services' });
    assert.deepEqual(parseSitePath('/contact'), { page: 'contact' });
    assert.equal(parseSitePath('/apropos'), null);
    for (const page of ['about', 'services', 'contact'] as const) {
      assert.deepEqual(parseSitePath(sitePath({ page })), { page });
    }
  });

  it('builds the home page: hero, teasers, call-to-action band, reassurance strip', () => {
    const { html, status } = renderSitePage({ plan: richPlan(), origin: 'https://a.siteforge.fr' });
    const body = bodyOf(html);
    assert.equal(status, 200);
    assert.ok(body.includes('<a class="sf-btn sf-btn--solid" href="/contact">Nous contacter</a>'));
    assert.ok(body.includes('href="/a-propos">Découvrir</a>'));
    // About teaser: the first paragraph, no highlights, « En savoir plus ».
    assert.ok(body.includes('Premier paragraphe.') && !body.includes('Deuxième paragraphe.'));
    assert.ok(!body.includes('Le goût du vrai'));
    assert.ok(body.includes('href="/a-propos">En savoir plus</a>'));
    // Services teaser: 3 of 4, and the link to the page.
    assert.ok(body.includes('>Seigle<') && !body.includes('>Brioche<'));
    assert.ok(body.includes('href="/services">Voir toutes nos prestations</a>'));
    // No contact form on the home page; the CTA band leads to it.
    assert.ok(!body.includes('data-sf="contact-form"'));
    assert.ok(body.includes('class="sf-cta"'));
    assert.ok(body.includes('<a class="sf-btn sf-btn--light" href="/contact">Nous contacter</a>'));
    assert.ok(body.includes('href="/services">Nos prestations</a>'));
    // The food sector's reassurance strip, before the footer.
    assert.ok(body.includes('class="sf-reassure"'));
    assert.ok(body.includes('>Produits frais</h3>'));
    assert.ok(body.indexOf('class="sf-reassure"') < body.indexOf('<footer'));
    // The menu: pages, not anchors; Accueil is the current page.
    assert.ok(body.includes('<a class="sf-nav__link" href="/" aria-current="page">Accueil</a>'));
    assert.ok(body.includes('<a class="sf-nav__link" href="/contact" aria-current="false">'));
    assert.ok(!body.includes('href="#s-') && !body.includes('href="/#s-'));
    assert.ok(html.includes('<link rel="canonical" href="https://a.siteforge.fr/">'));
  });

  it('shows the plan’s own reassurance strip, escaped, on every page (step 38)', () => {
    const own: SitePlanV2 = {
      ...richPlan(),
      reassurance: [
        { icon: 'gift', title: 'Emballage <offert>', text: 'Sur demande & en boutique' },
        { icon: 'calendar', title: 'Commandes', text: '' },
        { icon: 'home', title: 'Livraison locale', text: 'Dans le village' },
      ],
    };
    for (const route of [undefined, { page: 'about' as const }, { page: 'contact' as const }]) {
      const body = bodyOf(renderSitePage({ plan: own, route }).html);
      assert.ok(body.includes('>Emballage &lt;offert&gt;</h3>'));
      assert.ok(body.includes('Sur demande &amp; en boutique'));
      assert.ok(!body.includes('>Produits frais</h3>'), 'not the sector’s set');
      // An empty line writes no paragraph.
      assert.ok(/>Commandes<\/h3>\s*<\/div>/.test(body));
    }
  });

  it('checks the strip: 3 to 4 items, known icons, short texts (step 38)', () => {
    const item = { icon: 'leaf', title: 'Frais', text: '' };
    const valid = (reassurance: unknown) =>
      sitePlanSchema.safeParse({ ...richPlan(), reassurance }).success;
    assert.ok(valid([item, item, item]));
    assert.ok(valid([item, item, item, item]));
    assert.ok(!valid([item, item]));
    assert.ok(!valid([item, item, item, item, item]));
    assert.ok(!valid([item, item, { ...item, icon: 'rocket' }]));
    assert.ok(!valid([item, item, { ...item, title: ' ' }]));
    assert.ok(!valid([item, item, { ...item, title: 'x'.repeat(41) }]));
    assert.ok(!valid([item, item, { ...item, text: 'x'.repeat(81) }]));
    const required = (planJsonSchema as { required?: string[] }).required ?? [];
    assert.ok(required.includes('reassurance'), 'the AI must write it');
  });

  it('builds the about page as Lina’s: band, story, quote and value cards', () => {
    const { html, status } = renderSitePage({
      plan: richPlan(),
      route: { page: 'about' },
      origin: 'https://a.siteforge.fr',
    });
    const body = bodyOf(html);
    assert.equal(status, 200);
    assert.ok(html.includes('<title>À propos — Les Blés d’Or</title>'));
    assert.ok(html.includes('<meta name="description" content="Premier paragraphe.">'));
    assert.ok(html.includes('<link rel="canonical" href="https://a.siteforge.fr/a-propos">'));
    assert.ok(body.includes('<h1 class="sf-pageband__title">Notre histoire</h1>'));
    assert.ok(body.includes('<li><span aria-current="page">À propos</span></li>'));
    assert.ok(body.includes('href="/a-propos" aria-current="page">À propos</a>'));
    assert.ok(body.includes('Deuxième paragraphe.'));
    assert.ok(body.includes('<p class="sf-quote__text">Le goût du vrai</p>'));
    assert.ok(body.includes('<h3 class="sf-valuecard__title">Levain</h3>'));
    assert.ok(!body.includes('En savoir plus'));
    // The band says « Notre histoire », the section another line; the CTA band closes the page.
    assert.ok(body.includes('<p class="sf-eyebrow">Qui sommes-nous</p>'));
    assert.ok(body.includes('class="sf-cta"'));
    assert.ok(!body.includes('class="sf-hero'));
    assert.equal(body.match(/<h1/g)?.length, 1);
  });

  it('builds the services and contact pages with their whole section', () => {
    const services = bodyOf(renderSitePage({ plan: richPlan(), route: { page: 'services' } }).html);
    assert.ok(services.includes('<h1 class="sf-pageband__title">Nos prestations</h1>'));
    assert.ok(services.includes('>Brioche<'));
    assert.ok(!services.includes('Voir toutes nos prestations'));
    const contact = renderSitePage({ plan: richPlan(), route: { page: 'contact' }, siteId: 's1' });
    const body = bodyOf(contact.html);
    assert.ok(contact.html.includes('<title>Contact — Les Blés d’Or</title>'));
    assert.ok(body.includes('data-sf="contact-form"'));
    assert.ok(body.includes('Envoyez-nous un message'));
    assert.ok(body.includes('href="tel:0478123456"'));
    assert.ok(body.includes('href="/contact" aria-current="page">Contact</a>'));
    assert.ok(!body.includes('class="sf-cta"'));
  });

  it('answers 404 « Page introuvable » for a page the plan has no section for', () => {
    const noServices = plan();
    noServices.pages[0].sections = noServices.pages[0].sections.filter(
      (s) => s.type !== 'services',
    );
    const { html, status } = renderSitePage({
      plan: noServices,
      route: { page: 'services' },
      origin: 'https://a.siteforge.fr',
    });
    assert.equal(status, 404);
    assert.ok(html.includes('<title>Page introuvable — Les Blés d’Or</title>'));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
    assert.ok(!html.includes('rel="canonical"'));
    assert.ok(html.includes('href="/">Retour à l’accueil</a>'));
    assert.ok(!html.includes('href="/services"'));
    const home = renderSitePage({ plan: noServices }).html;
    assert.ok(!home.includes('href="/services"'));
    assert.ok(home.includes('href="/a-propos"'));
  });

  it('renders the pages of an old plan and escapes hostile text in the band', () => {
    const hostile = plan({ businessName: '<script>x</script>', tagline: '"><img src=x>' });
    for (const page of ['home', 'about', 'services', 'contact'] as const) {
      const { html } = renderSitePage({ plan: hostile, route: { page } });
      assert.ok(!bodyOf(html).includes('<script>x') && !html.includes('<img src=x>'), page);
    }
    const old = plan({ sector: undefined, theme: undefined });
    for (const section of old.pages[0].sections) delete (section as { variant?: string }).variant;
    for (const page of ['home', 'about', 'services', 'contact'] as const) {
      assert.equal(renderSitePage({ plan: old, route: { page } }).status, 200, page);
    }
  });
});

describe('information pages: legal page and FAQ (T081)', () => {
  const faq = [
    {
      topic: 'Commandes',
      question: 'Comment commander ?',
      answer: 'En ligne.\n\nOu par téléphone.',
    },
    { topic: 'Pains', question: 'Faites-vous du sans gluten ?', answer: 'Sur commande.' },
    { topic: ' commandes ', question: 'Livrez-vous ?', answer: 'Dans Lyon.' },
  ];
  const text = (sections: LegalSection[]) =>
    JSON.stringify(sections.map((s) => s.articles)).replace(
      /\{"text":"([^"]*)"(,"(strong|todo)":true)?\}/g,
      '$1',
    );

  it('parses and writes the information paths, never shop pages', () => {
    assert.deepEqual(parseSitePath('/mentions-legales'), { page: 'legal' });
    assert.deepEqual(parseSitePath('/faq/'), { page: 'faq' });
    assert.equal(parseSitePath('/mentions-légales'), null);
    for (const page of ['legal', 'faq'] as const) {
      assert.deepEqual(parseSitePath(sitePath({ page })), { page });
      assert.equal(isShopRoute({ page }), false);
      assert.equal(isInfoRoute({ page }), true);
    }
    assert.equal(isInfoRoute({ page: 'contact' }), false);
  });

  it('builds a showcase site’s legal page: mentions and privacy, « à compléter » when missing', () => {
    const { html, status } = renderSitePage({
      plan: plan(),
      route: { page: 'legal' },
      origin: 'https://a.siteforge.fr',
    });
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Informations légales — Les Blés d’Or</title>'));
    assert.ok(
      html.includes('<link rel="canonical" href="https://a.siteforge.fr/mentions-legales">'),
    );
    const body = bodyOf(html);
    assert.ok(body.includes('id="mentions"') && body.includes('id="confidentialite"'));
    assert.ok(!body.includes('id="cgv"') && !body.includes('id="retours"'));
    assert.ok(body.includes('href="#confidentialite">2. Confidentialité</a>'));
    // Legal form, SIRET, registration, publication director and host.
    assert.equal(body.match(/<mark class="sf-legal__todo">à compléter<\/mark>/g)?.length, 5);
    assert.ok(body.includes('12 rue de la Charité, 69002 Lyon'));
    assert.ok(!body.includes('class="sf-cta"'));
    // The footer links to it on every page, the CGV only on Pack 2.
    const home = bodyOf(renderSitePage({ plan: plan() }).html);
    assert.ok(home.includes('href="/mentions-legales">Mentions légales</a>'));
    assert.ok(home.includes('href="/mentions-legales#confidentialite">Confidentialité</a>'));
    assert.ok(!home.includes('#cgv'));
  });

  it('adds the terms of sale, delivery and returns on Pack 2, filled from the company fields', () => {
    const filled = plan({
      legal: {
        legalForm: 'sarl',
        siret: '73282932000074',
        registration: 'RCS Lyon 732 829 320',
        vatNumber: 'FR12732829320',
        director: 'Claire Morvan',
      },
    });
    const body = bodyOf(
      renderSitePage({ plan: filled, hasShop: true, route: { page: 'legal' } }).html,
    );
    for (const id of ['mentions', 'confidentialite', 'cgv', 'livraison', 'retours']) {
      assert.ok(body.includes(`id="${id}"`), id);
    }
    assert.ok(body.includes('732 829 320 00074') && body.includes('FR12732829320'));
    assert.ok(body.includes('<strong>14 jours</strong>'));
    assert.ok(body.includes('href="/mentions-legales#cgv">CGV</a>'));
    // Every shop has customer accounts (part K): the privacy policy covers them.
    assert.ok(body.includes('Compte client') && body.includes('cookie de session'));
    // Only the host and the consumer mediator are left to complete.
    assert.equal(body.match(/sf-legal__todo/g)?.length, 2);
  });

  it('writes the model text from the details it has, and the accounts once they exist', () => {
    const micro = legalSections({ name: 'Atelier', legal: { legalForm: 'micro' } });
    assert.deepEqual(
      micro.map((s) => s.id),
      ['mentions', 'confidentialite'],
    );
    const mentions = text(micro.slice(0, 1));
    // An individual business may have no registration; no e-mail: « à compléter ».
    assert.ok(!mentions.includes('Immatriculation'));
    assert.ok(mentions.includes('"label":"E-mail","parts":[à compléter]'));
    assert.ok(!text(micro).includes('Compte client'));
    const shop = legalSections({ name: 'Atelier', hasShop: true, hasAccounts: true });
    assert.deepEqual(
      shop.map((s) => s.number),
      [1, 2, 3, 4, 5],
    );
    assert.ok(text(shop).includes('Compte client'));
    assert.ok(text(shop).includes('cookie de session'));
    assert.equal(
      legalSections({ name: ' ' })[0].articles[0].facts[0].parts[0].text,
      'l’entreprise',
    );
  });

  it('escapes hostile business and company text on the legal page', () => {
    const hostile = plan({
      businessName: '<script>x</script>',
      legal: { director: '<img src=x onerror=alert(1)>', registeredAddress: '"><b>' },
    });
    const { html } = renderSitePage({ plan: hostile, hasShop: true, route: { page: 'legal' } });
    const body = bodyOf(html);
    assert.ok(
      !body.includes('<script>x') && !body.includes('<img src=x') && !body.includes('"><b>'),
    );
    assert.ok(body.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  it('shows the FAQ page only when the plan has questions, grouped by topic', () => {
    const none = renderSitePage({ plan: plan(), route: { page: 'faq' } });
    assert.equal(none.status, 404);
    assert.ok(!bodyOf(renderSitePage({ plan: plan() }).html).includes('href="/faq"'));

    const withFaq = plan({ faq });
    const { html, status } = renderSitePage({
      plan: withFaq,
      route: { page: 'faq' },
      origin: 'https://a.siteforge.fr',
    });
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Questions fréquentes — Les Blés d’Or</title>'));
    const body = bodyOf(html);
    assert.equal(body.match(/<details class="sf-faq__item">/g)?.length, 3);
    assert.ok(body.includes('data-sf="accordion"'));
    // « Commandes » and « commandes » are one group, before « Pains ».
    assert.equal(body.match(/class="sf-faq__group"/g)?.length, 2);
    assert.ok(body.indexOf('Livrez-vous ?') < body.indexOf('Faites-vous du sans gluten ?'));
    assert.ok(body.includes('<p>En ligne.</p><p>Ou par téléphone.</p>'));
    assert.ok(body.includes('href="#faq-2">Pains</a>'));
    assert.ok(body.includes('Vous ne trouvez pas votre réponse ?'));
    assert.ok(body.includes('href="/contact">Nous écrire</a>'));
    assert.ok(!body.includes('class="sf-cta"'));
    // Linked from the footer of every page.
    assert.ok(bodyOf(renderSitePage({ plan: withFaq }).html).includes('href="/faq">'));
    // One topic: no topic links.
    const one = plan({ faq: faq.slice(0, 1) });
    assert.ok(
      !bodyOf(renderSitePage({ plan: one, route: { page: 'faq' } }).html).includes(
        'sf-faq__topics',
      ),
    );
  });

  it('escapes hostile questions and answers', () => {
    const hostile = plan({
      faq: [{ topic: '<b>x</b>', question: '<img src=x>', answer: '</p><script>y</script>' }],
    });
    const body = bodyOf(renderSitePage({ plan: hostile, route: { page: 'faq' } }).html);
    assert.ok(
      !body.includes('<img src=x>') && !body.includes('<script>y') && !body.includes('<b>x'),
    );
  });

  it('renders both pages in every theme', () => {
    for (const theme of SITE_THEMES) {
      for (const page of ['legal', 'faq'] as const) {
        const result = renderSitePage({
          plan: plan({ theme, faq }),
          hasShop: true,
          route: { page },
        });
        assert.equal(result.status, 200, `${theme} ${page}`);
      }
    }
  });
});

describe('the Step 6 preview page of a section (T082)', () => {
  it('opens the page that shows the section, at its anchor', () => {
    const copy = richPlan();
    const sections = copy.pages[0].sections;
    for (const section of sections) {
      const path = sectionPagePath(copy, section.id);
      const [pathname, anchor] = path.split('#');
      const expected =
        section.type === 'about'
          ? '/a-propos'
          : section.type === 'services'
            ? '/services'
            : section.type === 'contact'
              ? '/contact'
              : '/';
      assert.equal(pathname, expected, section.type);
      assert.equal(anchor, `s-${section.id}`, section.type);
      // The anchor is on that page.
      const route = parseSitePath(pathname) ?? { page: 'home' as const };
      assert.ok(renderSitePage({ plan: copy, route }).html.includes(`id="s-${section.id}"`));
    }
    assert.equal(sectionPagePath(copy, 'inconnu'), '/');
    // A second section of a type has no page of its own.
    const about = sections.find((s) => s.type === 'about');
    assert.ok(about);
    sections.push({ ...structuredClone(about), id: 'about-2' });
    assert.equal(sectionPagePath(copy, 'about-2'), '/');
    // The strip's anchor is on every page.
    for (const page of ['home', 'about', 'services', 'contact'] as const) {
      assert.ok(
        renderSitePage({ plan: copy, route: { page } }).html.includes(`id="${REASSURANCE_ANCHOR}"`),
      );
    }
  });
});

describe('social links (T082)', () => {
  it('accepts profile addresses on the network’s own domain', () => {
    assert.equal(socialUrlError('facebook', 'https://www.facebook.com/lesblesdor'), null);
    assert.equal(socialUrlError('facebook', 'fb.com/lesblesdor'), null);
    assert.equal(socialUrlError('instagram', 'Instagram.com/les_bles'), null);
    assert.equal(socialUrlError('tiktok', 'https://www.tiktok.com/@lesbles'), null);
    assert.equal(socialUrlError('linkedin', 'https://fr.linkedin.com/company/les-bles'), null);
    assert.equal(socialUrlError('facebook', '  '), null, 'empty: no link');
    assert.equal(
      normalizeSocialUrl('WWW.Facebook.com/LesBles'),
      'https://www.facebook.com/LesBles',
    );
    assert.equal(normalizeSocialUrl('http://instagram.com/x'), 'https://instagram.com/x');
  });

  it('refuses other domains, schemes and bare domains with a French message', () => {
    const bad: [Parameters<typeof socialUrlError>[0], string][] = [
      ['facebook', 'https://facebook.com.evil.fr/x'],
      ['facebook', 'https://evilfacebook.com/x'],
      ['facebook', 'https://www.instagram.com/x'],
      ['instagram', 'javascript:alert(1)'],
      ['instagram', 'https://instagram.com'],
      ['instagram', 'https://instagram.com/'],
      ['tiktok', 'https://tiktok.com/@a b'],
      ['linkedin', `https://linkedin.com/${'a'.repeat(200)}`],
      ['linkedin', 'https://user@linkedin.com/in/x'],
      ['facebook', 'https://facebook.com/a"onmouseover="x'],
    ];
    for (const [network, value] of bad) {
      assert.match(socialUrlError(network, value) ?? '', /^Lien .+ invalide/, value);
    }
  });

  it('turns a French mobile into a wa.me link and refuses the rest', () => {
    assert.equal(whatsappLink('06 12 34 56 78'), 'https://wa.me/33612345678');
    assert.equal(whatsappLink('+33 7 12 34 56 78'), 'https://wa.me/33712345678');
    assert.equal(whatsappLink('0033 (0)6.12.34.56.78'), 'https://wa.me/33612345678');
    for (const value of ['04 78 12 34 56', '+32 470 12 34 56', '06 12 34', 'abc']) {
      assert.equal(whatsappLink(value), null, value);
      assert.match(whatsappError(value) ?? '', /^Numéro WhatsApp invalide/, value);
    }
    assert.equal(socialFieldError('whatsapp', ''), null);
  });

  it('keeps only valid fields from stored JSON', () => {
    assert.equal(readSocials(null), null);
    assert.equal(readSocials({ facebook: '', whatsapp: '01 23 45 67 89' }), null);
    assert.deepEqual(readSocials({ instagram: 'instagram.com/x', tiktok: 3, extra: 'y' }), {
      instagram: 'https://instagram.com/x',
    });
    assert.deepEqual(
      socialLinks({ whatsapp: '0612345678', facebook: 'facebook.com/a' }).map((l) => l.network),
      ['facebook', 'whatsapp'],
    );
  });

  it('shows round buttons in the footer and a WhatsApp card on the contact page', () => {
    const socials = {
      facebook: 'https://www.facebook.com/lesbles?ref=1&x=2',
      instagram: 'https://evil.fr/x',
      whatsapp: '06 12 34 56 78',
    };
    for (const page of ['home', 'about', 'services', 'contact'] as const) {
      const body = bodyOf(renderSitePage({ plan: richPlan(), route: { page }, socials }).html);
      const footer = body.slice(body.indexOf('<footer'));
      assert.ok(footer.includes('<ul class="sf-socials" aria-label="Réseaux sociaux">'), page);
      assert.ok(
        footer.includes(
          'href="https://www.facebook.com/lesbles?ref=1&amp;x=2" target="_blank" rel="noopener noreferrer" aria-label="Facebook de Les Blés d’Or (nouvel onglet)"',
        ),
        page,
      );
      assert.ok(footer.includes('href="https://wa.me/33612345678"'), page);
      assert.ok(!footer.includes('evil.fr'), 'an invalid address is left out');
      assert.equal(body.includes('sf-detail--whatsapp'), page === 'contact', page);
    }
    const contact = bodyOf(
      renderSitePage({ plan: richPlan(), route: { page: 'contact' }, socials }).html,
    );
    assert.ok(contact.includes('target="_blank" rel="noopener noreferrer">06 12 34 56 78</a>'));
    // None: no list, no card (old snapshots have no socials).
    for (const none of [undefined, null, {}, { facebook: '' }]) {
      const body = bodyOf(
        renderSitePage({ plan: richPlan(), route: { page: 'contact' }, socials: none }).html,
      );
      assert.ok(!body.includes('sf-socials') && !body.includes('sf-detail--whatsapp'));
    }
  });
});

describe('shop pages (Pack 2)', () => {
  const P1 = '11111111-1111-4111-8111-111111111111';
  const P2 = '22222222-2222-4222-8222-222222222222';
  const DRAFT = '33333333-3333-4333-8333-333333333333';
  const HIDDEN = '44444444-4444-4444-8444-444444444444';
  const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
  const category = (id: string, name: string, extra: Partial<ShopCategory> = {}): ShopCategory => ({
    id,
    parentId: null,
    name,
    description: '',
    imageUrl: null,
    imageAlt: '',
    position: 0,
    visible: true,
    createdAt: at(1),
    updatedAt: at(1),
    ...extra,
  });
  const product = (id: string, extra: Partial<ShopProduct>): ShopProduct => ({
    id,
    categoryId: 'vet',
    name: id,
    description: '',
    price: 10,
    compareAtPrice: null,
    stock: 3,
    status: 'active',
    images: [],
    createdAt: at(1),
    updatedAt: at(1),
    ...extra,
  });
  const catalogue: ShopCatalogue = {
    categories: [
      category('vet', 'Vêtements', { description: 'Coton bio.' }),
      category('rob', 'Robes', { parentId: 'vet' }),
      category('acc', 'Accessoires', { position: 1 }),
      category('cache', 'Cachée', { visible: false, position: 2 }),
    ],
    products: [
      product(P1, {
        categoryId: 'rob',
        name: 'Robe <lin>',
        description: 'Lin lavé.\n\nCoupe droite.',
        price: 115,
        compareAtPrice: 129,
        createdAt: at(3),
        images: [
          { id: 'i1', url: '/api/files/products/a.jpg', alt: 'Robe portée' },
          { id: 'i2', url: '/api/files/products/b.jpg', alt: '' },
        ],
      }),
      product(P2, {
        categoryId: 'acc',
        name: 'Sac cabas',
        price: 89.5,
        stock: 0,
        createdAt: at(2),
      }),
      product(DRAFT, { status: 'draft', name: 'Brouillon' }),
      product(HIDDEN, { categoryId: 'cache', name: 'Caché' }),
    ],
  };
  const shopPage = (route: SiteRoute, extra: Partial<Parameters<typeof renderSitePage>[0]> = {}) =>
    renderSitePage({
      plan: plan({ theme: 'fashion' }),
      hasShop: true,
      siteId: 'site-1',
      catalogue,
      route,
      origin: 'https://boutique.siteforge.fr',
      now: new Date('2026-01-20T00:00:00.000Z'),
      ...extra,
    });

  it('shows the categories, the essentials, the shop link and the cart on the home page', () => {
    const { html, status } = shopPage({ page: 'home' });
    assert.equal(status, 200);
    assert.ok(html.includes('>Explorez par catégorie</h2>'));
    assert.ok(html.includes('>Nos essentiels</h2>'));
    assert.ok(html.indexOf('>Explorez par catégorie<') < html.indexOf('>Nos essentiels<'));
    assert.ok(html.includes(`href="/produit/${P1}"`));
    assert.ok(html.includes('Robe &lt;lin&gt;'));
    assert.ok(!html.includes('Brouillon') && !html.includes('Caché'));
    assert.ok(
      html.includes('<a class="sf-nav__link" href="/boutique" aria-current="false">Boutique'),
    );
    assert.ok(html.includes('<a class="sf-nav__link" href="/a-propos" aria-current="false">'));
    assert.ok(html.includes('<a class="sf-nav__link" href="/" aria-current="page">Accueil'));
    assert.ok(
      html.includes('href="/panier" data-sf="cart" data-sf-open="sf-minicart" data-site="site-1"'),
    );
    assert.ok(html.includes('<link rel="canonical" href="https://boutique.siteforge.fr/">'));
  });

  it('puts the search window and the mini-cart after the header (T081)', () => {
    const { html } = shopPage({ page: 'home' });
    const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    // The search icon: a link to the shop's search field without the script, before the cart.
    assert.ok(header.includes('href="/boutique#sf-filter-q" data-sf-open="sf-search"'));
    assert.ok(header.indexOf('data-sf-open="sf-search"') < header.indexOf('data-sf="cart"'));
    const main = html.indexOf('<main');
    const search = html.indexOf('id="sf-search"');
    const mini = html.indexOf('id="sf-minicart"');
    assert.ok(search > html.indexOf('</header>') && search < main && mini < main);
    // Both are modal dialogs, closed until opened, at every width.
    for (const id of ['sf-search', 'sf-minicart']) {
      assert.ok(html.includes(`id="${id}" data-sf="menu" data-sf-any-width hidden>`), id);
    }
    assert.ok(html.includes('role="dialog" aria-modal="true" aria-labelledby="sf-search-title"'));
    assert.ok(html.includes('role="dialog" aria-modal="true" aria-labelledby="sf-minicart-title"'));
    // The search: a GET form to /boutique?q= with a labelled field.
    assert.ok(html.includes('action="/boutique" method="get" role="search" data-sf="search"'));
    assert.ok(html.includes('<label class="sf-visually-hidden" for="sf-search-q">'));
    assert.ok(html.includes('id="sf-search-q" name="q" type="search" required maxlength="100"'));
    // The mini-cart: drawn by the runtime for this site, with the cart and order pages' links.
    const cart = html.slice(mini, main);
    assert.ok(cart.includes('data-sf="mini-cart" data-site="site-1"'));
    assert.ok(cart.includes('href="/panier">Voir le panier</a>'));
    assert.ok(cart.includes('href="/commande">Commander</a>'));
  });

  it('leaves the shop blocks and the categories menu out when nothing is for sale', () => {
    const { html } = shopPage({ page: 'home' }, { catalogue: { categories: [], products: [] } });
    assert.ok(!html.includes('>Explorez par catégorie</h2>'));
    assert.ok(!html.includes('>Nos essentiels</h2>'));
    assert.ok(!html.includes('class="sf-dropdown" data-sf="dropdown"'));
    assert.ok(!html.includes('id="sf-footer-shop"'));
    assert.ok(html.includes('href="/boutique"'));
  });

  it('draws a card per level-1 category that shows, with its count and a picture', () => {
    const { html } = shopPage({ page: 'home' });
    const start = html.indexOf('class="sf-catgrid"');
    const grid = html.slice(start, html.indexOf('</ul>', start));
    const cards = grid.split('<li class="sf-catcard">').slice(1);
    assert.equal(cards.length, 2);
    // Vêtements: its subcategory's product counts, its picture stands in (decorative).
    assert.ok(cards[0].includes('<a href="/categorie/vetements">Vêtements</a>'));
    assert.ok(cards[0].includes('1 produit<'));
    assert.ok(cards[0].includes('<img src="/api/files/products/a.jpg" alt=""'));
    assert.ok(cards[0].includes('Coton bio.'));
    // Accessoires: no picture anywhere → the placeholder.
    assert.ok(cards[1].includes('Accessoires'));
    assert.ok(cards[1].includes('sf-ph'));
    assert.ok(!grid.includes('Cachée') && !grid.includes('>Robes<'));
  });

  it('puts the products in stock first in « Nos essentiels »', () => {
    const { html } = shopPage({ page: 'home' });
    const block = html.slice(html.indexOf('>Nos essentiels<'));
    assert.ok(block.indexOf(`/produit/${P1}`) < block.indexOf(`/produit/${P2}`));
    assert.ok(block.includes('Voir toute la boutique'));
  });

  it('lists the categories under « Boutique » in the header, the mobile menu and the footer', () => {
    for (const route of [{ page: 'home' }, { page: 'catalogue' }] as SiteRoute[]) {
      const { html } = shopPage(route);
      const start = html.indexOf('id="sf-shopmenu"');
      const desktop = html.slice(start, html.indexOf('sf-dropdown__all', start));
      assert.ok(html.includes('aria-controls="sf-shopmenu" data-sf-toggle'));
      assert.ok(desktop.includes('href="/categorie/vetements">Vêtements</a>'));
      assert.ok(desktop.includes('sf-dropdown__link--sub" href="/categorie/robes">Robes</a>'));
      assert.ok(desktop.includes('href="/categorie/accessoires">Accessoires</a>'));
      assert.ok(!desktop.includes('Cachée'));
      assert.ok(html.includes('aria-controls="sf-shopmenu-m" data-sf-toggle'));
      const footer = html.slice(html.indexOf('id="sf-footer-shop"'));
      assert.ok(footer.indexOf('Vêtements') < footer.indexOf('Accessoires'));
      assert.ok(footer.includes('Tous les produits'));
    }
  });

  it('gives a showcase site no categories menu and no shop column', () => {
    const { html } = renderSitePage({ plan: plan({ theme: 'fashion' }), catalogue });
    assert.ok(!html.includes('class="sf-dropdown" data-sf="dropdown"'));
    assert.ok(!html.includes('id="sf-footer-shop"'));
    assert.ok(html.includes('id="sf-footer-pages"'));
    assert.ok(html.includes('Tous droits réservés.'));
    // No shop: no search, no cart, no mini-cart.
    assert.ok(!html.includes('id="sf-search"') && !html.includes('data-sf-open="sf-search"'));
    assert.ok(!html.includes('id="sf-minicart"') && !html.includes('data-sf="cart"'));
  });

  it('lists every product on /boutique, with the categories in the sidebar', () => {
    const { html, status } = shopPage({ page: 'catalogue' });
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Boutique — Les Blés d’Or</title>'));
    assert.ok(html.includes('<h1 class="sf-pageband__title">Boutique</h1>'));
    assert.ok(html.includes('Affichage de <strong>2 produits</strong>'));
    assert.ok(html.includes(`href="/produit/${P1}"`) && html.includes(`href="/produit/${P2}"`));
    assert.ok(html.includes('href="/boutique" aria-current="page"><span>Tous les produits</span>'));
    assert.ok(html.includes('href="/categorie/vetements" aria-current="false"><span>Vêtements'));
    assert.ok(html.includes('href="/categorie/accessoires"'));
    assert.ok(
      html.includes(
        '<li class="sf-catlist__item is-sub"><a class="sf-catlist__link" href="/categorie/robes"',
      ),
    );
    assert.ok(!html.includes('cachee'));
    assert.ok(html.includes('Tous les produits affichés'));
    assert.ok(html.includes('<li><a href="/">Accueil</a></li>'));
    assert.ok(html.includes('href="/a-propos"'));
    assert.ok(html.includes('aria-current="page">Boutique'));
    assert.ok(
      html.includes('<link rel="canonical" href="https://boutique.siteforge.fr/boutique">'),
    );
    assert.ok(!html.split('</head>')[1].includes('{{'));
  });

  it('shows a category with its subcategories, filters and products', () => {
    const { html } = shopPage({ page: 'category', slug: 'vetements' });
    assert.ok(html.includes('<h1 class="sf-pageband__title">Vêtements</h1>'));
    assert.ok(html.includes('href="/categorie/robes"'));
    assert.ok(html.includes('action="/categorie/vetements"'));
    assert.ok(html.includes('id="sf-filter-sort" name="tri" form="sf-filters"'));
    assert.ok(html.includes(`href="/produit/${P1}"`) && !html.includes(`href="/produit/${P2}"`));
    assert.ok(html.includes('Affichage de <strong>1 produit</strong>'));
    assert.ok(html.includes('href="/categorie/vetements" aria-current="page"><span>Vêtements'));
    assert.ok(html.includes('<a class="sf-chip" href="/boutique"><span>Catégorie : Vêtements'));
  });

  it('shows a category’s subcategories above its products, and a subcategory’s parent (T050)', () => {
    const body = (route: Parameters<typeof shopPage>[0]) =>
      shopPage(route).html.split('</head>')[1];
    const level1 = body({ page: 'category', slug: 'vetements' });
    const row = level1.slice(level1.indexOf('<nav class="sf-subcats"'));
    assert.ok(row.startsWith('<nav class="sf-subcats" aria-labelledby="sf-subcats-title">'));
    assert.ok(row.indexOf('<a class="sf-chip" href="/categorie/robes"><span>Robes</span>') > 0);
    assert.ok(
      row.indexOf('sf-subcats') < row.indexOf('class="sf-products"'),
      'before the products',
    );
    const filtered = shopPage(
      { page: 'category', slug: 'vetements' },
      { filters: parseShopFilters('?tri=prix-croissant') },
    );
    assert.ok(
      filtered.html.includes('<a class="sf-chip" href="/categorie/robes?tri=prix-croissant">'),
    );
    const sub = body({ page: 'category', slug: 'robes' });
    assert.ok(!sub.includes('class="sf-subcats"'));
    assert.ok(sub.includes('<li><a href="/categorie/vetements">Vêtements</a></li>'), 'parent link');
    assert.ok(!body({ page: 'catalogue' }).includes('class="sf-subcats"'));
  });

  it('shows Lina’s product cards: badges, second picture, quick add', () => {
    const { html } = shopPage({ page: 'catalogue' });
    const body = html.split('</head>')[1];
    assert.ok(body.includes('<span class="sf-visually-hidden">Remise </span>-11 %</span>'));
    assert.ok(body.includes('class="sf-product has-alt"'));
    assert.ok(body.includes('src="/api/files/products/b.jpg" alt=""'));
    assert.ok(
      body.includes(
        `data-sf="add-to-cart" data-quick data-site="site-1" data-product="${P1}" data-stock="3"`,
      ),
    );
    assert.ok(
      body.includes('Ajouter<span class="sf-visually-hidden"> « Robe &lt;lin&gt; » au panier'),
    );
    assert.ok(!body.includes(`data-quick data-site="site-1" data-product="${P2}"`), 'sold out');
    assert.ok(body.includes('sf-badge--out">Épuisé'));
    assert.ok(body.includes('sf-badge--new">Nouveau'));
    const later = shopPage({ page: 'catalogue' }, { now: new Date('2026-03-01T00:00:00.000Z') });
    assert.ok(!later.html.split('</head>')[1].includes('sf-badge--new">Nouveau'));
  });

  it('gives every card an « Aperçu » with the quick view’s data, escaped (decision lina-quick-view)', () => {
    const hostile: ShopCatalogue = {
      ...catalogue,
      products: catalogue.products.map((p) =>
        p.id === P1
          ? {
              ...p,
              description: `Lin "lavé" <script>alert(1)</script> & coupe droite. ${'Très doux. '.repeat(40)}`,
              images: [{ id: 'i1', url: '/api/files/products/a.jpg', alt: 'Robe <b>portée</b>' }],
            }
          : p,
      ),
    };
    for (const route of [{ page: 'catalogue' }, { page: 'home' }] as SiteRoute[]) {
      const body = shopPage(route, { catalogue: hostile }).html.split('</head>')[1];
      const view = body.match(
        new RegExp(`<a class="sf-quickview-btn" href="/produit/${P1}"[^>]*>`),
      );
      assert.ok(view, `${route.page}: quick view link`);
      const link = view[0];
      assert.ok(link.includes(' data-sf-quick-view '));
      assert.ok(link.includes('data-qv-name="Robe &lt;lin&gt;"'));
      assert.ok(link.includes('data-qv-category="Robes"'));
      assert.ok(link.includes('data-qv-discount="-11'));
      assert.ok(link.includes('data-qv-new="1"') && link.includes('data-qv-stock="3"'));
      assert.ok(link.includes('data-qv-image="/api/files/products/a.jpg"'));
      assert.ok(link.includes('data-qv-alt="Robe &lt;b&gt;portée&lt;/b&gt;"'));
      assert.ok(link.includes('data-qv-summary="Lin &quot;lavé&quot; &lt;script&gt;'));
      const summary = /data-qv-summary="([^"]*)"/.exec(link)?.[1] ?? '';
      assert.ok(summary.endsWith('…') && summary.length < 260, 'short description');
      assert.ok(!body.includes('<script>alert'));
      assert.ok(
        body.includes('Aperçu</span><span class="sf-visually-hidden"> de « Robe &lt;lin&gt; »'),
      );
    }
    // A sold-out card keeps « Aperçu » (with its stock at 0) and has no quick add.
    const body = shopPage({ page: 'catalogue' }).html.split('</head>')[1];
    const soldOut = body.match(
      new RegExp(`<a class="sf-quickview-btn" href="/produit/${P2}"[^>]*>`),
    );
    assert.ok(soldOut?.[0].includes('data-qv-stock="0"'));
    assert.ok(!body.includes(`data-quick data-site="site-1" data-product="${P2}"`));
    // One empty dialog per page, its form the usual add-to-cart with its own field id.
    assert.equal(body.split('id="sf-quickview"').length, 2);
    assert.ok(body.includes('data-sf="quick-view"') && body.includes('id="sf-qv-qty"'));
    const product = shopPage({ page: 'product', id: P1 }).html;
    assert.equal(product.split('id="sf-quickview"').length, 2);
    assert.equal(
      product.split('id="sf-buy-qty"').length,
      2,
      'the product page keeps its own field',
    );
    // Showcase sites (no shop) have no quick view.
    assert.ok(!renderSitePage({ plan: plan() }).html.split('</head>')[1].includes('sf-quickview'));
  });

  it('gives the cards’ « + Ajouter » the « Choix des options » window’s data (decision lina-quick-add)', () => {
    const hostile: ShopCatalogue = {
      ...catalogue,
      products: catalogue.products.map((p) =>
        p.id === P1
          ? { ...p, images: [{ id: 'i1', url: '/api/files/products/a"b.jpg', alt: 'x' }] }
          : p,
      ),
    };
    for (const route of [{ page: 'catalogue' }, { page: 'home' }] as SiteRoute[]) {
      const body = shopPage(route, { catalogue: hostile }).html.split('</head>')[1];
      const form = body.match(
        new RegExp(`<form class="sf-quickadd"[^>]*data-product="${P1}"[^>]*>`),
      );
      assert.ok(form, `${route.page}: quick add form`);
      assert.ok(form[0].includes('data-qa-name="Robe &lt;lin&gt;"'));
      assert.ok(form[0].includes('data-qa-price="') && form[0].includes('data-qa-compare="'));
      assert.ok(form[0].includes('data-qa-image="/api/files/products/a&quot;b.jpg"'));
      assert.ok(form[0].includes('data-stock="3"'));
    }
    // One empty window per shop page, with its own quantity field; none on showcase sites.
    const body = shopPage({ page: 'catalogue' }).html.split('</head>')[1];
    assert.equal(body.split('id="sf-quickadd"').length, 2);
    assert.ok(body.includes('data-sf="quick-add"') && body.includes('id="sf-qa-qty"'));
    assert.ok(body.includes('id="sf-quickadd-title">Choix des options</p>'));
    const product = shopPage({ page: 'product', id: P1 }).html;
    assert.equal(product.split('id="sf-quickadd"').length, 2);
    assert.ok(!renderSitePage({ plan: plan() }).html.split('</head>')[1].includes('sf-quickadd"'));
  });

  it('lists the active filters, each removable, and keeps them across categories', () => {
    const { html } = shopPage(
      { page: 'category', slug: 'vetements' },
      { filters: parseShopFilters('q=robe%27s&tri=prix-croissant&stock=1') },
    );
    const query = '?q=robe%27s&amp;tri=prix-croissant&amp;stock=1';
    assert.ok(html.includes(`href="/categorie/accessoires${query}"`));
    assert.ok(
      html.includes(`<a class="sf-chip" href="/boutique${query}"><span>Catégorie : Vêtements`),
    );
    assert.ok(
      html.includes(
        '<a class="sf-chip" href="/categorie/vetements?tri=prix-croissant&amp;stock=1"><span>Recherche : « robe&#39;s »',
      ),
    );
    assert.ok(
      html.includes(
        '<a class="sf-chip" href="/categorie/vetements?q=robe%27s&amp;tri=prix-croissant"><span>En stock uniquement',
      ),
    );
    assert.ok(
      html.includes('<a class="sf-activefilters__reset" href="/boutique">Tout effacer</a>'),
    );
    assert.ok(html.includes('<option value="prix-croissant" selected>'));
  });

  it('filters a category from the query string, and keeps it out of search engines', () => {
    const { html } = shopPage(
      { page: 'category', slug: 'accessoires' },
      { filters: parseShopFilters('stock=1') },
    );
    assert.ok(html.includes('Aucun produit ne correspond à vos filtres'));
    assert.ok(html.includes('<input type="checkbox" name="stock" value="1" checked>'));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
    assert.ok(!html.includes('rel="canonical"'));
  });

  it('shows a subcategory under its parent in the breadcrumbs', () => {
    const { html } = shopPage({ page: 'category', slug: 'robes' });
    assert.ok(html.includes('<li><a href="/categorie/vetements">Vêtements</a></li>'));
    assert.ok(!html.split('</head>')[1].includes('sf-subcats'));
  });

  it('shows a product with its gallery, price, stock and add-to-cart form', () => {
    const { html, status } = shopPage({ page: 'product', id: P1 });
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Robe &lt;lin&gt; — Les Blés d’Or</title>'));
    assert.ok(html.includes('data-sf="add-to-cart" data-site="site-1"'));
    assert.ok(html.includes(`data-product="${P1}" data-stock="3"`));
    assert.ok(html.includes('Ajouter au panier'));
    assert.ok(html.includes('En stock (3 disponibles)'));
    assert.ok(/115,00\s€/u.test(html) && /129,00\s€/u.test(html));
    assert.ok(html.includes('aria-label="Afficher l’image 2 sur 2"'));
    assert.ok(html.includes('<p>Coupe droite.</p>'));
    assert.ok(
      html.includes(
        '<meta property="og:image" content="https://boutique.siteforge.fr/api/files/products/a.jpg">',
      ),
    );
    assert.ok(html.includes(`href="https://boutique.siteforge.fr/produit/${P1}"`));
    const body = html.split('</head>')[1];
    assert.ok(body.includes('Vêtements · Robes'));
    assert.ok(/Économisez 14,00\s€/u.test(body));
    assert.ok(body.includes('data-sf-buy-now>Commander maintenant</button>'));
    assert.ok(body.includes('<summary>Livraison et retrait</summary>'));
    assert.ok(body.includes('Vous aimerez aussi'));
    assert.ok(body.includes(`href="/produit/${P2}"`), 'another product below');
    assert.ok(body.includes('Voir toute la catégorie'));
  });

  it('offers nothing to add when a product is out of stock', () => {
    const { html } = shopPage({ page: 'product', id: P2 });
    assert.ok(html.includes('Rupture de stock'));
    assert.ok(html.includes('type="submit" disabled>Indisponible</button>'));
    assert.ok(!html.includes('data-sf-buy-now'));
  });

  it('answers 404 for a draft, hidden or unknown product or category', () => {
    for (const route of [
      { page: 'product', id: DRAFT },
      { page: 'product', id: HIDDEN },
      { page: 'category', slug: 'cachee' },
      { page: 'category', slug: 'inconnue' },
    ] as SiteRoute[]) {
      const { html, status } = shopPage(route);
      assert.equal(status, 404, JSON.stringify(route));
      assert.ok(html.includes('<meta name="robots" content="noindex">'));
      assert.ok(html.includes('href="/categorie/vetements'), 'the listing below');
      assert.ok(html.includes(`href="/produit/${P1}"`), 'every product below');
    }
  });

  it('gives the cart page the platform’s cart and summary, and in-stock suggestions', () => {
    const { html } = shopPage({ page: 'cart' });
    const body = html.split('</head>')[1];
    assert.ok(body.includes('data-sf="cart-page" data-site="site-1"'));
    assert.ok(body.includes('href="/commande">Passer la commande</a>'));
    assert.ok(!body.includes('autocomplete="postal-code"'), 'the order form is on /commande');
    assert.ok(body.includes('Vous pourriez aussi aimer'));
    assert.ok(body.includes(`href="/produit/${P1}"`));
    assert.ok(!body.includes(`href="/produit/${P2}"`), 'sold out');
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
  });

  it('gives the order page the platform’s order form and summary', () => {
    const { html, status } = shopPage({ page: 'checkout' });
    const body = html.split('</head>')[1];
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Commande — Les Blés d’Or</title>'));
    assert.ok(body.includes('data-sf="checkout-page" data-site="site-1"'));
    assert.ok(body.includes('<form class="sf-order" id="sf-order" data-sf-order novalidate>'));
    assert.ok(body.includes('type="submit" form="sf-order">Valider la commande</button>'));
    assert.ok(body.includes('autocomplete="postal-code"'));
    assert.ok(body.includes('<a href="/panier">Panier</a>'));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
  });

  it('gives /connexion the login and sign-up cards, the forced password change and the help', () => {
    assert.deepEqual(parseSitePath('/connexion'), { page: 'login' });
    assert.deepEqual(parseSitePath('/connexion/'), { page: 'login' });
    assert.equal(sitePath({ page: 'login' }), '/connexion');
    assert.ok(isShopRoute({ page: 'login' }));
    const { html, status } = shopPage({ page: 'login' });
    const body = html.split('</head>')[1];
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Connexion — Les Blés d’Or</title>'));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
    assert.ok(!html.includes('rel="canonical"'));
    assert.ok(body.includes('data-sf="login-page" data-site="site-1"'));
    // One h1 shown at a time: « Connexion », or « Nouveau mot de passe » that the runtime shows
    // in place of the cards for an e-mailed link (step 28).
    assert.equal(
      body.match(/<h1[ >]/g)?.length,
      2,
      'h1: « Connexion » and « Nouveau mot de passe »',
    );
    assert.ok(body.includes('id="sf-login-title">Connexion</h1>'));
    assert.ok(body.includes('id="sf-signup-title">Créer un compte</h2>'));
    assert.ok(body.includes('<p class="sf-eyebrow">Les Blés d’Or</p>'));
    assert.ok(body.includes('autocomplete="current-password"'));
    assert.ok(body.includes('autocomplete="new-password"'));
    assert.ok(body.includes('name="acceptPrivacy" type="checkbox" required'));
    assert.ok(body.includes('href="/mentions-legales#confidentialite" target="_blank"'));
    assert.ok(body.includes('name="privacyVersion" value="2026-12-08"'));
    assert.ok(body.includes('data-sf-password-change tabindex="-1"'));
    assert.ok(/data-sf-password-change[^>]*hidden>/.test(body));
    // The new password from the e-mailed link (step 28), hidden until the runtime shows it.
    assert.ok(/data-sf-password-reset[^>]*hidden>/.test(body));
    assert.ok(body.includes('id="sf-reset-title">Nouveau mot de passe</h1>'));
    assert.ok(body.includes('id="sf-reset-newPassword" name="newPassword" type="password"'));
    // « Mot de passe oublié ? »: a link by e-mail (step 28), and the shop's phone, e-mail and
    // contact page for the owner's temporary password.
    assert.ok(body.includes('data-sf-forgot-form novalidate'));
    assert.ok(body.includes('id="sf-forgot-email" name="email" type="email"'));
    assert.ok(body.includes('>Recevoir le lien</button>'));
    assert.ok(body.includes('data-sf-open="sf-forgot">Mot de passe oublié ?</button>'));
    assert.ok(body.includes('id="sf-forgot" data-sf="menu" data-sf-any-width hidden'));
    assert.ok(body.includes('href="tel:0478123456">'));
    assert.ok(body.includes('href="mailto:'));
    assert.ok(body.includes('href="/contact">Page contact</a>'));
    // The customer's page, not the shop's: « Boutique » isn't the current menu item.
    assert.ok(!/href="\/boutique" aria-current="page"/.test(body));
  });

  it('gives /compte the greeting, the four tabs, their panels and the delete window', () => {
    assert.deepEqual(parseSitePath('/compte'), { page: 'account' });
    assert.deepEqual(parseSitePath('/compte/'), { page: 'account' });
    assert.equal(sitePath({ page: 'account' }), '/compte');
    assert.ok(isShopRoute({ page: 'account' }));
    const { html, status } = shopPage({ page: 'account' });
    const body = html.split('</head>')[1];
    assert.equal(status, 200);
    assert.ok(html.includes('<title>Mon compte — Les Blés d’Or</title>'));
    assert.ok(html.includes('<meta name="robots" content="noindex">'));
    assert.ok(!html.includes('rel="canonical"'));
    assert.ok(body.includes('data-sf="account-page" data-site="site-1"'));
    assert.equal(body.match(/<h1[ >]/g)?.length, 1, 'one h1: « Bonjour, … »');
    assert.ok(body.includes('Bienvenue dans votre espace client Les Blés d’Or.'));
    // Hidden until the runtime has the account; a message without JavaScript.
    assert.ok(/data-sf-account-body hidden>/.test(body));
    assert.ok(body.includes('<noscript>'));
    // The tabs, with their panels; only the dashboard shows first.
    assert.equal(body.match(/role="tab" /g)?.length, 4);
    for (const tab of ['tableau-de-bord', 'commandes', 'adresse', 'details']) {
      assert.ok(body.includes(`id="sf-tab-${tab}" aria-controls="sf-panel-${tab}"`), tab);
      assert.ok(body.includes(`id="sf-panel-${tab}" role="tabpanel"`), tab);
    }
    assert.ok(body.includes('aria-selected="true" tabindex="0" data-sf-tab="tableau-de-bord"'));
    assert.ok(/data-sf-panel="commandes" hidden>/.test(body));
    assert.ok(!/data-sf-panel="tableau-de-bord" hidden>/.test(body));
    assert.ok(body.includes('>Mes commandes</span><span class="sf-acct__count"'));
    assert.equal(body.match(/data-sf-account-logout/g)?.length, 2);
    // The forms, the help blocks and « Supprimer mon compte ».
    assert.ok(body.includes('data-sf-address-form'));
    assert.ok(body.includes('autocomplete="postal-code"'));
    assert.ok(body.includes('data-sf-details-form'));
    assert.ok(body.includes('data-sf-password-form'));
    assert.ok(body.includes('data-sf-open="sf-account-delete">Supprimer mon compte</button>'));
    assert.ok(body.includes('id="sf-account-delete" data-sf="menu" data-sf-any-width hidden'));
    assert.ok(body.includes('href="tel:0478123456">'));
    assert.ok(body.includes('href="/contact">Contacter la boutique</a>'));
    assert.ok(body.includes('<template data-sf-order-row>'));
    // France only (decision `shop-customer-accounts`).
    for (const word of ['Gouvernorat', '+216', 'COD', 'Vérifié', 'Retours &amp;']) {
      assert.ok(!body.includes(word), word);
    }
    assert.ok(!/href="\/boutique" aria-current="page"/.test(body));
  });

  it('renders /compte in every theme and 404s it on a showcase site', () => {
    for (const theme of SITE_THEMES) {
      const { html } = shopPage({ page: 'account' }, { plan: plan({ theme }) });
      assert.ok(html.includes(`data-theme="${theme}"`) && html.includes('data-sf="account-page"'));
    }
    const { status, html } = renderSitePage({ plan: plan(), route: { page: 'account' } });
    assert.equal(status, 404);
    assert.ok(!html.includes('data-sf="account-page"'));
  });

  it('escapes the shop’s name and contact details on /connexion and /compte', () => {
    const hostile = plan();
    hostile.businessName = '<img src=x onerror=alert(1)>';
    for (const page of ['login', 'account'] as const) {
      const { html } = shopPage({ page }, { plan: hostile });
      assert.ok(!html.includes('<img src=x'), page);
      assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), page);
    }
  });

  it('puts the account link in a shop’s header and menu, never on a showcase site', () => {
    const { html } = shopPage({ page: 'catalogue' });
    const body = bodyOf(html);
    assert.ok(/<a class="sf-icon-btn sf-header__account" href="\/compte">/.test(body));
    assert.ok(body.includes('<span class="sf-visually-hidden">Mon compte</span>'));
    assert.ok(body.includes('<a class="sf-btn sf-btn--solid sf-menu__account" href="/compte">'));
    const showcase = bodyOf(renderSitePage({ plan: plan() }).html);
    assert.ok(!showcase.includes('sf-header__account') && !showcase.includes('sf-menu__account'));
  });

  it('offers « Déjà client ? Se connecter » on /commande and keeps the guest form', () => {
    const body = bodyOf(shopPage({ page: 'checkout' }).html);
    assert.ok(body.includes('data-sf-checkout-account'));
    assert.ok(body.includes('href="/connexion?retour=%2Fcommande">Se connecter</a>'));
    assert.ok(/<p data-sf-checkout-member hidden>/.test(body));
    assert.ok(body.includes('href="/compte#commandes"'));
    for (const field of ['name', 'email', 'phone', 'address', 'postalCode', 'city']) {
      assert.ok(body.includes(`name="${field}"`), field);
    }
  });

  it('renders « Page introuvable » (404) for /connexion on a showcase site', () => {
    const { status, html } = renderSitePage({ plan: plan(), route: { page: 'login' } });
    assert.equal(status, 404);
    assert.ok(!html.includes('data-sf="login-page"'));
  });

  it('renders « Page introuvable » (404) for a shop page of a showcase site', () => {
    const { html, status } = renderSitePage({ plan: plan(), route: { page: 'cart' }, catalogue });
    assert.equal(status, 404);
    assert.ok(html.includes('<h1 class="sf-pageband__title">Page introuvable</h1>'));
    assert.ok(!html.split('</head>')[1].includes('data-sf="cart-page"'));
    assert.ok(!html.includes('/boutique'));
  });

  it('renders every shop page in every theme', () => {
    for (const theme of SITE_THEMES) {
      for (const route of [
        { page: 'catalogue' },
        { page: 'category', slug: 'vetements' },
        { page: 'product', id: P1 },
        { page: 'cart' },
        { page: 'checkout' },
        { page: 'login' },
      ] as SiteRoute[]) {
        const { html } = shopPage(route, { plan: plan({ theme }) });
        assert.ok(html.includes(`data-theme="${theme}"`) && html.includes('</html>'));
      }
    }
  });
});

describe('Pack 2 home: « Nouveautés par rayon » and partner brands (decision lina-home-blocks)', () => {
  const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
  const category = (id: string, name: string, extra: Partial<ShopCategory> = {}): ShopCategory => ({
    id,
    parentId: null,
    name,
    description: '',
    imageUrl: null,
    imageAlt: '',
    position: 0,
    visible: true,
    createdAt: at(0),
    updatedAt: at(0),
    ...extra,
  });
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const product = (
    n: number,
    categoryId: string,
    extra: Partial<ShopProduct> = {},
  ): ShopProduct => ({
    id: uuid(n),
    categoryId,
    name: `Produit ${n}`,
    description: '',
    price: 10,
    compareAtPrice: null,
    stock: 2,
    status: 'active',
    images: [],
    createdAt: at(n),
    updatedAt: at(n),
    ...extra,
  });
  // Femme (with its subcategory Robes): 12 products, the newest in Robes; Homme: 2; Hidden: 1.
  const catalogue: ShopCatalogue = {
    categories: [
      category('femme', 'Femme'),
      category('robes', 'Robes', { parentId: 'femme' }),
      category('homme', 'Homme <b>', { position: 1 }),
      category('vide', 'Vide', { position: 2 }),
      category('cache', 'Cachée', { position: 3, visible: false }),
    ],
    products: [
      ...Array.from({ length: 11 }, (_, i) => product(i + 1, 'femme')),
      product(40, 'robes', { name: 'Robe la plus récente', stock: 0 }),
      product(41, 'femme', { status: 'draft', name: 'Brouillon' }),
      product(20, 'homme'),
      product(21, 'homme', { name: 'Chemise' }),
      product(30, 'cache', { name: 'Produit caché' }),
    ],
  };
  const now = new Date('2026-02-01T00:00:00.000Z');
  const home = (extra: Partial<Parameters<typeof renderSitePage>[0]> = {}) =>
    renderSitePage({
      plan: plan({ theme: 'fashion' }),
      hasShop: true,
      siteId: 'site-1',
      catalogue,
      now,
      ...extra,
    }).html.split('</head>')[1];
  const brands = [
    {
      name: 'Maison <Carthage>',
      text: 'Maroquinerie & cuir',
      place: 'Lyon',
      image: '/api/files/images/b.jpg',
      imageAlt: '',
    },
    { name: 'sahel', text: '', place: '', image: '', imageAlt: '' },
  ];

  it('gives one tab per level-1 category with products, 10 newest each, subcategories in', () => {
    const { arrivals } = shopHomeView(catalogue, now);
    assert.deepEqual(
      arrivals.map((tab) => [tab.name, tab.count, tab.label, tab.selected]),
      [
        ['Femme', 10, '10 nouveautés Femme', true],
        ['Homme <b>', 2, '2 nouveautés Homme <b>', false],
      ],
    );
    const femme = arrivals[0].products.map((p) => p.name);
    // Newest first, the subcategory's product included, out of stock kept, the draft left out.
    assert.equal(femme[0], 'Robe la plus récente');
    assert.deepEqual(femme.slice(1, 4), ['Produit 11', 'Produit 10', 'Produit 9']);
    assert.ok(!femme.includes('Produit 2') && !femme.includes('Brouillon'));
    assert.equal(arrivals[1].products[0].name, 'Chemise');
    assert.equal(arrivals[0].tabId, 'sf-arrivals-femme-tab');
    assert.equal(arrivals[0].panelId, 'sf-arrivals-femme-panel');
    assert.equal(
      shopHomeView({ categories: catalogue.categories, products: [] }).arrivals.length,
      0,
    );
  });

  it('shows the tabs and panels in place of the about teaser, escaped', () => {
    const body = home();
    assert.ok(body.includes('>Les dernières arrivées par rayon</h2>'));
    assert.ok(!body.includes('sf-about--teaser'));
    assert.ok(
      body.includes('role="tablist" aria-labelledby="s-arrivals-title" data-sf-tablist hidden'),
    );
    assert.ok(
      body.includes(
        'role="tab" id="sf-arrivals-femme-tab" aria-controls="sf-arrivals-femme-panel" aria-selected="true">Femme <span class="sf-tab__count">10</span>',
      ),
    );
    assert.ok(body.includes('aria-selected="false">Homme &lt;b&gt; <span'));
    assert.ok(
      body.includes(
        '<div class="sf-arrivals__panel" id="sf-arrivals-homme-b-panel" data-sf-tabpanel>',
      ),
    );
    assert.ok(body.includes('>2 nouveautés Homme &lt;b&gt;</p>'));
    assert.ok(!body.includes('<b>'));
    // Each panel: a slider of product cards (quick view and quick add), arrows and dots.
    const panel = body.slice(
      body.indexOf('id="sf-arrivals-femme-panel"'),
      body.indexOf('id="sf-arrivals-homme-b-panel"'),
    );
    assert.equal(panel.split('<li class="sf-product').length - 1, 10);
    assert.ok(panel.includes('data-sf="slider"') && panel.includes('data-sf-track'));
    assert.ok(panel.includes('aria-label="Produits précédents"') && panel.includes('data-sf-dots'));
    assert.ok(panel.includes('data-sf-quick-view') && panel.includes('data-sf="add-to-cart"'));
    assert.ok(panel.includes('href="/categorie/femme">Tout le rayon Femme</a>'));
    assert.ok(!body.includes('Produit caché'));
    // After the shop's blocks, before the services teaser.
    assert.ok(body.indexOf('>Nos essentiels<') < body.indexOf('id="s-arrivals"'));
  });

  it('has no tabs for one category, and no section without products', () => {
    const one = home({
      catalogue: {
        ...catalogue,
        products: catalogue.products.filter((p) => p.categoryId === 'homme'),
      },
    });
    assert.ok(one.includes('id="s-arrivals"') && !one.includes('role="tablist"'));
    assert.ok(one.includes('id="sf-arrivals-homme-b-panel"'));
    const none = home({ catalogue: { ...catalogue, products: [] } });
    assert.ok(!none.includes('id="s-arrivals"'));
    // The about teaser stays while no product shows.
    assert.ok(none.includes('sf-about--teaser'));
  });

  it('shows the partner brands in place of the call-to-action band, escaped', () => {
    const without = home();
    assert.ok(!without.includes('id="s-brands"') && without.includes('class="sf-cta"'));
    const body = home({ plan: plan({ theme: 'fashion', brands }) });
    assert.ok(!body.includes('class="sf-cta"'));
    assert.ok(body.includes('>Nos maisons partenaires</p>'));
    const block = body.slice(body.indexOf('id="s-brands"'), body.indexOf('class="sf-reassure"'));
    assert.equal(block.split('<li class="sf-brand">').length - 1, 2);
    assert.ok(block.includes('>Maison &lt;Carthage&gt;</h3>') && !block.includes('<Carthage>'));
    // The photo's alt falls back to the brand's name; no photo: the palette placeholder.
    assert.ok(block.includes('src="/api/files/images/b.jpg" alt="Maison &lt;Carthage&gt;"'));
    assert.ok(block.includes('sf-ph'));
    assert.ok(
      block.includes('aria-hidden="true">MC</span>') &&
        block.includes('aria-hidden="true">SA</span>'),
    );
    assert.ok(
      block.includes('>Maroquinerie &amp; cuir</p>') &&
        block.includes('class="sf-brand__place">Lyon</p>'),
    );
    assert.ok(!block.includes('<a '));
    assert.ok(block.includes('aria-label="Marques suivantes"') && block.includes('tabindex="0"'));
    // Only on the home page: the about page keeps its band.
    const about = renderSitePage({
      plan: plan({ theme: 'fashion', brands }),
      hasShop: true,
      catalogue,
      route: { page: 'about' },
      now,
    }).html;
    assert.ok(!about.includes('id="s-brands"') && about.includes('class="sf-cta"'));
  });

  it('keeps the teaser and the band on a showcase site, brands or not', () => {
    const body = renderSitePage({ plan: plan({ brands }), catalogue, now }).html;
    assert.ok(body.includes('sf-about--teaser') && body.includes('class="sf-cta"'));
    assert.ok(!body.includes('id="s-arrivals"') && !body.includes('id="s-brands"'));
  });

  it('checks the brands: up to 10, a name each, never asked of the AI; old plans parse', () => {
    assert.ok(sitePlanSchema.safeParse(plan()).success);
    assert.ok(sitePlanSchema.safeParse(plan({ brands })).success);
    const many = Array.from({ length: 11 }, (_, i) => ({ ...brands[1], name: `M${i}` }));
    assert.ok(!sitePlanSchema.safeParse(plan({ brands: many })).success);
    assert.ok(!sitePlanSchema.safeParse(plan({ brands: [{ ...brands[1], name: '  ' }] })).success);
    assert.ok(
      !sitePlanSchema.safeParse(plan({ brands: [{ ...brands[1], place: 'x'.repeat(41) }] }))
        .success,
    );
    assert.ok(!JSON.stringify(planJsonSchema).includes('"brands"'));
    assert.equal(brandInitials('Maison Carthage'), 'MC');
    assert.equal(brandInitials('élan'), 'ÉL');
    assert.equal(brandInitials('  '), '');
  });

  it('renders both blocks in every theme', () => {
    for (const theme of SITE_THEMES) {
      const body = home({ plan: plan({ theme, brands }) });
      assert.ok(body.includes('id="s-arrivals"') && body.includes('id="s-brands"'), theme);
    }
  });
});

describe('hero slides (decision `lina-hero-slides`)', () => {
  const slides = [
    {
      title: 'Des farines <b>locales</b>',
      subtitle: 'Moulues à moins de 50 km.',
      ctaLabel: '',
      image: '/api/files/sites/s1/ble.jpg',
      imageAlt: 'Un champ de blé',
    },
    { title: 'Commandez vos gâteaux', subtitle: '', ctaLabel: 'Écrire', image: '', imageAlt: '' },
  ];
  /** The sample plan with the hero's `extraSlides` and variant. */
  function withSlides(extraSlides: unknown[] | undefined, variant: 'split' | 'centered' = 'split') {
    const copy = plan();
    const hero = copy.pages[0].sections[0] as { variant?: string; content: object };
    hero.variant = variant;
    hero.content = { ...hero.content, extraSlides };
    return copy;
  }
  /** The hero section's HTML of the home page. */
  function heroHtml(source: SitePlanV2): string {
    const html = renderSitePage({ plan: source }).html;
    const start = html.indexOf('<section class="sf-hero');
    return html.slice(start, html.indexOf('</section>', start));
  }

  it('keeps one slide without arrows nor dots for old plans and an empty list', () => {
    for (const source of [plan(), withSlides([])]) {
      const hero = heroHtml(source);
      assert.ok(!hero.includes('data-sf="slider"') && !hero.includes('Diapositive'));
      assert.equal(hero.match(/<h1 /g)?.length, 1);
      assert.ok(hero.includes('alt="Pains sur une étagère" loading="eager"'));
    }
  });

  it('renders 3 slides as a looping carousel in both variants', () => {
    for (const variant of ['split', 'centered'] as const) {
      const hero = heroHtml(withSlides(slides, variant));
      assert.ok(hero.includes('data-sf="slider" data-sf-loop data-sf-dot-label="Diapositive"'));
      assert.equal(hero.match(/class="sf-hero__slide"/g)?.length, 3, variant);
      assert.ok(hero.includes('id="s-hero-3" role="group"'), variant);
      assert.ok(hero.includes('aria-label="Diapositive 3 sur 3"'), variant);
      assert.equal(hero.match(/<h1 /g)?.length, 1, variant);
      assert.equal(hero.match(/<h2 class="sf-hero__title"/g)?.length, 2, variant);
      // Text escaped; a slide without a picture shows the theme's placeholder.
      assert.ok(hero.includes('Des farines &lt;b&gt;locales&lt;/b&gt;'), variant);
      assert.ok(hero.includes('alt="Un champ de blé" loading="lazy"'), variant);
      assert.ok(hero.includes('sf-ph'), variant);
      // Every slide links to the contact page; a blank button text gets the default one.
      assert.equal(hero.match(/href="\/contact"/g)?.length, 3, variant);
      assert.ok(hero.includes('>Nous contacter</a>') && hero.includes('>Écrire</a>'), variant);
    }
    assert.ok(heroHtml(withSlides(slides, 'centered')).includes('sf-hero__banner sf-hero--photo'));
  });

  it('checks the slides: at most 2 more, a title each; the AI must write them', () => {
    assert.ok(sitePlanSchema.safeParse(withSlides(slides)).success);
    assert.ok(!sitePlanSchema.safeParse(withSlides([...slides, slides[1]])).success);
    assert.ok(!sitePlanSchema.safeParse(withSlides([{ ...slides[1], title: ' ' }])).success);
    const hero = JSON.stringify(planJsonSchema).match(/"required":\[[^\]]*"extraSlides"[^\]]*\]/);
    assert.ok(hero, 'extraSlides is required from the AI');
    const parsed = sitePlanSchema.parse(withSlides(slides));
    const content = parsed.pages[0].sections[0].content as Parameters<typeof heroSlides>[0];
    assert.deepEqual(
      heroSlides(content).map((slide) => slide.title),
      ['Le bon pain du quartier', slides[0].title, slides[1].title],
    );
  });

  it('edits, adds and removes slides as Step 6 does', () => {
    const content = structuredClone(withSlides(slides).pages[0].sections[0].content) as Parameters<
      typeof heroSlides
    >[0];
    const titles = () => heroSlides(content).map((slide) => slide.title);
    assert.equal(addHeroSlide(content), null);
    updateHeroSlide(content, 2, { title: 'Trois', image: '/api/files/x.png' });
    updateHeroSlide(content, 5, { title: 'Ignoré' });
    assert.deepEqual(titles(), ['Le bon pain du quartier', slides[0].title, 'Trois']);
    // Removing slide 1 moves slide 2 up; the highlights stay.
    assert.ok(removeHeroSlide(content, 0));
    assert.deepEqual(titles(), [slides[0].title, 'Trois']);
    assert.equal(content.image, slides[0].image);
    assert.equal(content.highlights.length, 1);
    assert.ok(removeHeroSlide(content, 1));
    assert.equal(content.extraSlides, undefined);
    assert.ok(!removeHeroSlide(content, 0));
    assert.equal(addHeroSlide(content), 1);
    assert.deepEqual(titles(), [slides[0].title, 'Nouvelle diapositive']);
    assert.ok(heroContentSchema.safeParse(content).success);
  });

  it('asks for the alt of every slide picture before publishing', () => {
    assert.deepEqual(missingImageAlts(withSlides(slides)), []);
    assert.deepEqual(missingImageAlts(withSlides([{ ...slides[0], imageAlt: ' ' }])), ['hero']);
  });

  it('renders 3 slides in every theme', () => {
    for (const theme of SITE_THEMES) {
      const source = { ...withSlides(slides), theme };
      assert.equal(heroHtml(source).match(/class="sf-hero__slide"/g)?.length, 3, theme);
    }
  });
});

describe('gallery, opening hours and map link (step 21, T044)', () => {
  const now = new Date('2026-12-15T10:00:00+01:00'); // a Tuesday in Paris
  const render = (route: SiteRoute, base = withExtras()) =>
    renderSitePage({ plan: base, route, now });

  it('gives the gallery its page in the menu and a teaser on the home page', () => {
    const home = render({ page: 'home' });
    assert.equal(home.status, 200);
    assert.ok(home.html.includes('href="/galerie"'));
    assert.ok(home.html.includes('sf-gallery--teaser'));
    assert.ok(home.html.includes('Voir toute la galerie'));
    const gallery = render({ page: 'gallery' });
    assert.equal(gallery.status, 200);
    assert.ok(gallery.html.includes('<title>Galerie — Les Blés d’Or</title>'));
    assert.ok(gallery.html.includes('alt="Des miches dorées"'));
    assert.ok(gallery.html.includes('<figcaption class="sf-gallery__caption">Pain de campagne'));
    assert.ok(!gallery.html.includes('Voir toute la galerie'));
    assert.equal(parseSitePath('/galerie')?.page, 'gallery');
    assert.equal(sitePath({ page: 'gallery' }), '/galerie');
  });

  it('shows no gallery page, link nor teaser before the first photo', () => {
    const base = withExtras();
    const gallery = base.pages[0].sections.find((s) => s.type === 'gallery');
    if (gallery?.type === 'gallery') gallery.content.images = [];
    assert.equal(render({ page: 'gallery' }, base).status, 404);
    const home = render({ page: 'home' }, base).html;
    assert.ok(!home.includes('href="/galerie"'));
    assert.ok(!home.includes('id="s-gallery"'));
    assert.equal(sectionPagePath(base, 'gallery'), '/');
  });

  it('puts the hours and the map under the contact details, today marked', () => {
    const contact = render({ page: 'contact' }).html;
    const order = ['id="s-contact"', 'id="s-hours"', 'id="s-map"'].map((id) => contact.indexOf(id));
    assert.ok(
      order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])),
      String(order),
    );
    assert.ok(
      contact.includes(
        '<th class="sf-hours__day" scope="row">Mardi <span class="sf-hours__badge">Aujourd’hui</span>',
      ),
    );
    assert.equal(contact.match(/aria-current="date"/g)?.length, 1);
    assert.ok(contact.includes('9 h – 12 h 30, 14 h – 19 h'));
    assert.ok(contact.includes('Fermé les jours fériés'));
    // The structured hours replace the contact's free text, on the page and in the footer.
    assert.ok(!contact.includes('Mar–Sam 7 h–19 h'));
    assert.ok(
      contact.includes('<span class="sf-footer__day">Lun – Sam</span> 9 h – 12 h 30, 14 h – 19 h'),
    );
    assert.ok(contact.includes('<span class="sf-footer__day">Dim</span> Fermé'));
    // The map is a link (decision `map-link`): no iframe.
    assert.ok(
      contact.includes(
        'href="https://www.openstreetmap.org/search?query=12%20rue%20de%20la%20Charit%C3%A9%2C%2069002%20Lyon"',
      ),
    );
    assert.ok(contact.includes('https://www.google.com/maps/search/?api=1&amp;query=12%20rue'));
    assert.ok(!contact.includes('<iframe'));
    const home = render({ page: 'home' }).html;
    assert.ok(!home.includes('id="s-hours"') && !home.includes('id="s-map"'));
    assert.equal(sectionPagePath(withExtras(), 'hours'), '/contact#s-hours');
    assert.equal(sectionPagePath(withExtras(), 'map'), '/contact#s-map');
  });

  it('keeps the hours and the map on the home page of a site without a contact section', () => {
    const base = withExtras();
    base.pages[0].sections = base.pages[0].sections.filter((s) => s.type !== 'contact');
    const home = render({ page: 'home' }, base).html;
    assert.ok(home.includes('id="s-hours"') && home.includes('id="s-map"'));
    assert.equal(sectionPagePath(base, 'map'), '/#s-map');
  });

  it('hides a week with no open day', () => {
    const base = withExtras();
    const hours = base.pages[0].sections.find((s) => s.type === 'hours');
    if (hours?.type === 'hours')
      hours.content.days = hours.content.days.map(() => ({ closed: true, ranges: [] }));
    const contact = render({ page: 'contact' }, base).html;
    assert.ok(!contact.includes('id="s-hours"'));
    assert.ok(contact.includes('Mar–Sam 7 h–19 h'), 'the free text comes back');
  });

  it('refuses to publish gallery photos without alt text', () => {
    const base = withExtras();
    const gallery = base.pages[0].sections.find((s) => s.type === 'gallery');
    if (gallery?.type === 'gallery') gallery.content.images[1].imageAlt = ' ';
    assert.deepEqual(missingImageAlts(base), ['gallery']);
    assert.equal(sitePlanSchema.safeParse(withExtras()).success, true);
  });

  it('never offers the new types to the AI', () => {
    const text = JSON.stringify(planJsonSchema);
    for (const type of ['gallery', 'hours', 'map'])
      assert.ok(!text.includes(`"const":"${type}"`), type);
    assert.ok(text.includes('"const":"hero"'));
  });
});

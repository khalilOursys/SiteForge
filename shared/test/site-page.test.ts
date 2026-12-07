// Unit tests of the site templates and the page renderer (step 38, T072). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TEMPLATE_FILES } from '../src/generated/templates.js';
import { contrastRatio, PALETTE_MIN_CONTRAST } from '../src/palette.js';
import {
  SECTION_TYPES,
  SECTION_VARIANTS,
  sitePlanSchema,
  type SectionType,
  type SitePlanV2,
} from '../src/plan.js';
import { SITE_THEMES, type SiteTheme } from '../src/sector.js';
import { renderSitePage } from '../src/site-page.js';
import {
  checkSiteTemplate,
  rootSurfaces,
  siteTemplate,
  siteTemplateIds,
  templateThemeCard,
  themeContrastSurface,
} from '../src/site-template.js';
import { DEFAULT_TEMPLATE } from '../src/site-view.js';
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
function withVariants(base: SitePlanV2, i: number): SitePlanV2 {
  const copy = structuredClone(base);
  for (const section of copy.pages[0].sections) {
    (section as { variant?: string }).variant = SECTION_VARIANTS[section.type as SectionType][i];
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
  const defines = (extra = '') =>
    [...SECTION_TYPES, 'shop']
      .map((t) => `{{#define ${t}}}<section></section>{{/define}}`)
      .join('') + extra;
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
    for (const type of [...sections, 'footer', 'shop']) {
      assert.ok(problems.includes(`Missing {{#define ${type}}}`), type);
    }
  });

  it('refuses unknown parts, defines and variants', () => {
    const source = page(
      defines().replace(
        '{{#define hero}}<section></section>',
        '{{#define hero}}{{#variant split}}a{{/variant}}{{#variant wavy}}b{{/variant}}',
      ) + '{{#define gallery}}x{{/define}}<p>{{> newsletter}}</p>',
    );
    const problems = checkSiteTemplate(parseTemplate(source));
    assert.ok(problems.includes('Unknown part {{> newsletter}}'));
    assert.ok(problems.includes('Unknown define "gallery"'));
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
      const { html } = renderSitePage({ plan: withVariants(plan(), i) });
      for (const type of SECTION_TYPES) {
        const variant = SECTION_VARIANTS[type][i];
        // The centered hero is the reference's full-bleed banner.
        const modifier = type === 'hero' && variant === 'centered' ? 'banner' : variant;
        assert.ok(html.includes(`sf-${type}--${modifier}`), `${type} ${variant}`);
      }
      // Every section, the footer included, carries its anchor (navigation and the checklist).
      for (const section of plan().pages[0].sections) {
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
    assert.ok(html.includes('data-site="site-1"'));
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
    assert.ok(html.includes('sf-hero--split'));
    assert.ok(html.includes('sf-footer--simple'));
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

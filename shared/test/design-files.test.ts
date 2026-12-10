// Unit tests of a custom design's cleaning, checks and rendering (step 37, T071). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ShopCatalogue } from '../src/catalogue.js';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  customSiteTemplate,
  designFontThemes,
  standardDesignSource,
  themeFontFamilies,
  type SiteDesignFiles,
} from '../src/design-files.js';
import { DESIGN_HTML_MAX_BYTES } from '../src/design.js';
import type { SitePlanV2 } from '../src/plan.js';
import { SITE_THEMES } from '../src/sector.js';
import { renderSitePage } from '../src/site-page.js';
import { siteCss, siteTemplate } from '../src/site-template.js';
import type { SiteRoute } from '../src/shop-view.js';

/** A small but complete design: its own skeleton, hero, services, contact and footer. */
const DESIGN_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="sf dz" data-theme="{{theme}}">
<a class="sf-skip" href="#sf-main">Aller au contenu</a>
<header class="dz-header" data-sf="header">
  <a class="dz-logo" href="/">{{site.name}}</a>
  <button class="dz-toggle" type="button" aria-controls="sf-menu" aria-expanded="false" data-sf-open="sf-menu">Menu</button>
  <nav aria-label="Navigation principale"><ul>{{#each nav}}<li><a href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a></li>{{/each}}</ul></nav>
  {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
</header>
<div class="sf-menu" id="sf-menu" data-sf="menu" hidden><div class="sf-menu__panel" role="dialog" aria-modal="true" aria-label="Menu">
  <button type="button" data-sf-close>Fermer</button>
  <ul>{{#each nav}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}</ul>
</div></div>
{{#if site.shop}}{{> shop-dialogs}}{{/if}}
<main id="sf-main" tabindex="-1">
{{#if pageBand}}<div class="dz-band"><h1>{{pageBand.title}}</h1>{{#if pageBand.intro}}<p>{{pageBand.intro}}</p>{{/if}}</div>{{/if}}
{{> sections}}
{{#if reassurance}}<ul class="dz-reassure">{{#each reassurance}}<li>{{> icon}}<strong>{{this.title}}</strong></li>{{/each}}</ul>{{/if}}
</main>
{{> footer}}
</body>
</html>
{{#define hero}}
<section class="dz-hero" id="{{section.anchor}}">
  {{#each section.slides}}{{> hero-slide}}{{/each}}
</section>
{{/define}}
{{#define hero-slide}}
<div class="dz-slide">
  {{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}">{{/if}}
  {{#if this.first}}<h1>{{this.title}}</h1>{{else}}<h2>{{this.title}}</h2>{{/if}}
  {{#if this.ctaLabel}}<a class="dz-btn" href="{{url this.ctaHref}}">{{this.ctaLabel}}</a>{{/if}}
</div>
{{/define}}
{{#define services}}
<section class="dz-services dz-services--{{section.variant}}" id="{{section.anchor}}">
  <h2>{{section.title}}</h2>
  <ul>{{#each section.items}}<li><h3>{{this.title}}</h3>{{#if this.price}}<p>{{this.price}}</p>{{/if}}</li>{{/each}}</ul>
</section>
{{/define}}
{{#define contact}}
<section class="dz-contact" id="{{section.anchor}}">
  <h2>{{section.title}}</h2>
  {{#if section.phone}}<a href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{/if}}
  {{> contact-form}}
</section>
{{/define}}
{{#define footer}}
<footer class="dz-footer" id="{{section.anchor}}">
  <p>© {{site.year}} {{site.name}}</p>
  {{> socials}}
  <ul>{{#each legalLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}</ul>
</footer>
{{/define}}
`;

const DESIGN_CSS = `:root { --sf-surface: #fbf7f0; }
.dz-header { display: flex; gap: 1rem; }
.dz-hero h1 { font-family: 'Fraunces Variable', Georgia, serif; }
@media (min-width: 992px) { .dz-services ul { display: grid; grid-template-columns: repeat(3, 1fr); } }`;

function design(html = DESIGN_HTML, css = DESIGN_CSS): SiteDesignFiles {
  return { html: cleanDesignHtml(html).text, css: cleanDesignCss(css).text };
}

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
            variant: 'centered',
            content: {
              title: 'Le bon pain du quartier',
              subtitle: 'Levain naturel.',
              ctaLabel: 'Nous contacter',
              image: '/api/files/sites/s1/hero.jpg',
              imageAlt: 'Pains',
            },
          },
          {
            id: 'about',
            type: 'about',
            variant: 'split',
            content: {
              title: 'Notre histoire',
              story: 'Un four.',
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
              items: [{ title: 'Baguette', description: '' }],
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
              hours: '',
            },
          },
          { id: 'footer', type: 'footer', variant: 'simple', content: { text: '' } },
        ],
      },
    ],
    faq: [{ question: 'Livrez-vous ?', answer: 'Non.', topic: 'general' }],
    ...overrides,
  } as SitePlanV2;
}

const P1 = '11111111-1111-4111-8111-111111111111';
const catalogue: ShopCatalogue = {
  categories: [
    {
      id: 'pains',
      parentId: null,
      name: 'Pains',
      description: '',
      imageUrl: null,
      imageAlt: '',
      position: 0,
      visible: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  products: [
    {
      id: P1,
      categoryId: 'pains',
      name: 'Miche',
      description: '',
      price: 4.5,
      compareAtPrice: null,
      stock: 3,
      status: 'active',
      images: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

describe('cleanDesignHtml', () => {
  it('keeps a good design as it is, markers untouched', () => {
    const { text, removed } = cleanDesignHtml(DESIGN_HTML);
    assert.deepEqual(removed, []);
    for (const marker of [
      '{{> head}}',
      '{{url this.href}}',
      'tel:{{section.phoneHref}}',
      '{{#define footer}}',
    ]) {
      assert.ok(text.includes(marker), marker);
    }
    assert.ok(text.includes('data-sf-open="sf-menu"'));
    assert.ok(text.includes('<!doctype html>'));
  });

  it('removes scripts, frames, styles, links, forms, comments and their content', () => {
    const { text, removed } = cleanDesignHtml(
      `<p>a</p><script>alert(1)</script><SCRIPT src="https://x.test/a.js"></SCRIPT>` +
        `<style>body{}</style><iframe src="https://x.test"></iframe><object data="x"></object>` +
        `<link rel="stylesheet" href="https://x.test/a.css"><base href="https://x.test/">` +
        `<meta http-equiv="refresh" content="0;url=https://x.test"><!-- <p>hidden</p> -->` +
        `<form action="https://x.test"><input name="card"><button type="submit">Go</button></form>` +
        `<svg><foreignObject><p>x</p></foreignObject><use href="https://x.test/s.svg#a"/></svg><p>b</p>`,
    );
    for (const bad of [
      'script',
      'alert',
      'style',
      'iframe',
      'object',
      'link',
      'base',
      'refresh',
      'hidden',
      'form',
      'input',
      'foreignObject',
      'use',
      'x.test',
      'submit',
    ]) {
      assert.ok(!text.toLowerCase().includes(bad.toLowerCase()), `${bad} in ${text}`);
    }
    assert.ok(text.startsWith('<p>a</p>'));
    assert.ok(text.endsWith('<p>b</p>'));
    assert.ok(removed.includes('<script> element'));
  });

  it('removes event handlers, style attributes and unknown attributes', () => {
    const { text } = cleanDesignHtml(
      `<img src="{{url site.logo}}" alt="" onerror="alert(1)" ONLOAD=x style="background:url(https://x.test)">` +
        `<div class="a" srcset="x" formaction="https://x.test" data-x="1" aria-label="ok" data-sf-loop>t</div>`,
    );
    assert.equal(
      text,
      `<img src="{{url site.logo}}" alt=""><div class="a" aria-label="ok" data-sf-loop>t</div>`,
    );
  });

  it('keeps only safe links: anchors, site pages, tel, mailto, markers', () => {
    const links = [
      ['#s-about', true],
      ['/a-propos', true],
      ['/', true],
      ['tel:+33 4 78 12 34 56', true],
      ['mailto:a@b.fr', true],
      ['{{url this.href}}', true],
      ['tel:{{contact.phoneHref}}', true],
      ['https://x.test', false],
      ['http://x.test', false],
      ['//x.test', false],
      ['/\\x.test', false],
      ['javascript:alert(1)', false],
      ['JaVaScRiPt:alert(1)', false],
      ['&#106;avascript:alert(1)', false],
      ['data:text/html,x', false],
      ['/api/sites/1/publish', false],
      ['{{url this.href}}javascript:alert(1)', false],
      ['x{{url this.href}}', false],
    ] as const;
    for (const [href, kept] of links) {
      const { text } = cleanDesignHtml(`<a href="${href}">x</a>`);
      assert.equal(text.includes('href='), kept, href);
    }
    // An image only from a marker (the plan's files): never a written address.
    assert.equal(cleanDesignHtml('<img src="/logo.png" alt="">').text, '<img alt="">');
  });

  it('allows only the design behaviours in data-sf', () => {
    assert.equal(
      cleanDesignHtml('<div data-sf="slider">x</div>').text,
      '<div data-sf="slider">x</div>',
    );
    assert.equal(cleanDesignHtml('<div data-sf="contact-form">x</div>').text, '<div>x</div>');
  });

  it('escapes stray brackets and drops an unclosed tag and unknown elements', () => {
    assert.equal(cleanDesignHtml('<p>1 < 2</p>').text, '<p>1 &lt; 2</p>');
    assert.equal(cleanDesignHtml('<p>a</p><img src="x').text, '<p>a</p>');
    assert.equal(cleanDesignHtml('<font color="red">t</font><marquee>m</marquee>').text, 'tm');
  });

  it('cannot be tricked by quotes, case or the placeholder characters', () => {
    const { text } = cleanDesignHtml(
      `<a title='x" onclick="alert(1)' href="/">a</a><a href = "/b" ONCLICK = 'x'>b</a>\uE0000\uE001<p>`,
    );
    assert.ok(!/onclick=/i.test(text.replace(/title='[^']*'/, '')));
    assert.ok(!text.includes('\uE000'));
    assert.ok(text.includes(`title='x" onclick="alert(1)'`), 'kept inside the quoted value');
  });
});

describe('cleanDesignCss', () => {
  it('keeps ordinary rules, media queries and keyframes', () => {
    const { text, removed } = cleanDesignCss(
      `.a { color: red; margin: 0 auto !important }\n@media (min-width: 600px) { .b { display: grid } }\n` +
        `@keyframes fade { from { opacity: 0 } to { opacity: 1 } }\n.c { & .d { color: var(--sf-ink) } }`,
    );
    assert.deepEqual(removed, []);
    for (const part of [
      '.a{color:red;margin:0 auto !important;}',
      '@media (min-width: 600px){.b{display:grid;}}',
      '@keyframes fade{from{opacity:0;}',
      '& .d{color:var(--sf-ink);}',
    ]) {
      assert.ok(text.includes(part), `${part} in ${text}`);
    }
  });

  it('removes imports, font faces, outside urls and fetching functions', () => {
    const { text } = cleanDesignCss(
      `@import url("https://x.test/a.css");\n@import 'b.css';\n@font-face { font-family: X; src: url(https://x.test/x.woff2) }\n` +
        `.a { background: url(https://x.test/a.png); color: blue }\n.b { background-image: image-set("https://x.test/a.png" 1x) }\n` +
        `.c { background: URL( 'javascript:alert(1)' ) }\n.d { --x: url(//x.test/a) }\n.e { background: u\\72l(https://x.test) }\n` +
        `.f { behavior: url(x.htc); -moz-binding: url(x) }\n.g { width: expression(alert(1)) }\n` +
        `.h { background: url("/api/files/sites/s1/a.jpg") } .i { clip-path: url(#c) }`,
    );
    for (const bad of [
      'import',
      'font-face',
      'x.test',
      'image-set',
      'javascript',
      'behavior',
      'binding',
      'expression',
      '\\',
    ]) {
      assert.ok(!text.toLowerCase().includes(bad), `${bad} in ${text}`);
    }
    assert.ok(text.includes('.a{color:blue;}'));
    assert.ok(text.includes('url("/api/files/sites/s1/a.jpg")'));
    assert.ok(text.includes('url(#c)'));
  });

  it('cannot close the style element nor hide rules in comments or strings', () => {
    const { text } = cleanDesignCss(
      `.a{color:red}</style><script>alert(1)</script>\n/* .b{background:url(https://x.test)} */ .c{content:"}"; color: red}`,
    );
    assert.ok(!text.includes('<'));
    assert.ok(!text.includes('x.test'));
    assert.ok(text.includes('.c{content:"}";color:red;}'));
  });

  it('keeps the client’s palette: no --sf-primary, --sf-secondary, --sf-accent', () => {
    const { text } = cleanDesignCss(
      ':root { --sf-primary: #000; --sf-surface: #fff; --sf-accent: red }',
    );
    assert.equal(text, ':root{--sf-surface:#fff;}');
  });

  it('allows only self-hosted and system fonts, and no font shorthand', () => {
    const { text } = cleanDesignCss(
      `.a { font-family: 'Fraunces Variable', Georgia, serif } .b { font-family: "Comic Sans MS", cursive }` +
        ` .c { font-family: var(--sf-font-heading) } .d { font: 16px/1.5 Arial }`,
    );
    assert.equal(
      text,
      `.a{font-family:'Fraunces Variable', Georgia, serif;}\n.b{}\n.c{font-family:var(--sf-font-heading);}\n.d{}`,
    );
  });
});

describe('design fonts', () => {
  it('lists each theme’s self-hosted families', () => {
    const families = themeFontFamilies();
    assert.deepEqual(families.food, ['Fraunces Variable', 'Source Sans 3 Variable']);
    for (const theme of SITE_THEMES) assert.ok(families[theme].length > 0, theme);
  });

  it('links the stylesheets of the other themes whose fonts a design names', () => {
    assert.deepEqual(designFontThemes('general', null), ['general']);
    assert.deepEqual(designFontThemes('general', ".a{font-family:'Fraunces Variable'}"), [
      'general',
      'food',
    ]);
  });
});

describe('checkDesignTemplate', () => {
  it('accepts the sample design', () => {
    assert.deepEqual(checkDesignTemplate(design()), []);
  });

  it('lists what a design lacks', () => {
    const problems = checkDesignTemplate({
      html: '<html><head>{{> head}}</head><body><main>{{> sections}}</main></body></html>{{#define contact}}<p>x</p>{{/define}}{{#define footer}}<p>f</p>{{/define}}',
      css: '',
    });
    for (const problem of [
      'Missing {{> footer}} in the page skeleton',
      'Missing {{> cart}} in the page skeleton',
      'Missing {{> shop-dialogs}} in the page skeleton',
      'The page skeleton never uses "nav"',
      'The page skeleton never uses "pageBand"',
      'The page skeleton never uses "reassurance"',
      'Missing {{> contact-form}} in "contact"',
      '"footer" never uses "legalLinks"',
    ]) {
      assert.ok(problems.includes(problem), `${problem} in ${problems.join(' | ')}`);
    }
  });

  it('refuses the standard template’s other blocks, unknown parts, bad markers and big files', () => {
    const withBlock = DESIGN_HTML + '{{#define product}}<p>x</p>{{/define}}';
    assert.match(checkDesignTemplate({ html: withBlock, css: '' })[0], /define product/);
    const unknownPart = DESIGN_HTML.replace('{{> sections}}', '{{> sections}}{{> admin}}');
    assert.ok(
      checkDesignTemplate({ html: unknownPart, css: '' }).includes('Unknown part {{> admin}}'),
    );
    const badMarker = DESIGN_HTML.replace(
      '{{site.name}}</a>',
      '{{site.name}}</a><a href="{{site.logo}}">x</a>',
    );
    assert.match(checkDesignTemplate({ html: badMarker, css: '' })[0], /Use \{\{url …\}\}/);
    assert.match(
      checkDesignTemplate({ html: 'x'.repeat(DESIGN_HTML_MAX_BYTES + 1), css: '' })[0],
      /over/,
    );
  });

  it('checks the variants of the blocks the design writes', () => {
    const html = DESIGN_HTML.replace(
      '<ul>{{#each section.items}}',
      '{{#variant cards}}<p>c</p>{{/variant}}{{#variant grid}}<p>g</p>{{/variant}}<ul>{{#each section.items}}',
    ).replace('dz-services--{{section.variant}}', 'dz-services');
    const problems = checkDesignTemplate({ html, css: '' });
    assert.ok(problems.includes('Unknown variant "grid" in "services"'), problems.join(' | '));
    assert.ok(
      problems.includes('No block for the variant "list" of "services"'),
      problems.join(' | '),
    );
  });
});

describe('customSiteTemplate and renderSitePage with a design', () => {
  const files = design();

  it('merges the design over the standard template, its CSS last', () => {
    const template = customSiteTemplate(files);
    const standard = siteTemplate();
    assert.equal(template.page.defines.get('product'), standard.page.defines.get('product'));
    assert.notEqual(template.page.defines.get('hero'), standard.page.defines.get('hero'));
    assert.ok(siteCss(template, 'food').endsWith(files.css));
    assert.equal(customSiteTemplate(files), template, 'cached');
    assert.throws(() => customSiteTemplate({ html: '<p>x</p>', css: '' }), /Custom design/);
  });

  const showcaseRoutes: SiteRoute[] = [
    { page: 'home' },
    { page: 'about' },
    { page: 'services' },
    { page: 'contact' },
    { page: 'legal' },
    { page: 'faq' },
  ];
  const shopRoutes: SiteRoute[] = [
    ...showcaseRoutes,
    { page: 'catalogue' },
    { page: 'category', slug: 'pains' },
    { page: 'product', id: P1 },
    { page: 'cart' },
    { page: 'checkout' },
    { page: 'login' },
    { page: 'account' },
  ];

  for (const [pack, routes] of [
    ['showcase', showcaseRoutes],
    ['ecommerce', shopRoutes],
  ] as const) {
    it(`renders every page of a ${pack} site with the design`, () => {
      for (const route of routes) {
        const page = renderSitePage({
          plan: plan(),
          hasShop: pack === 'ecommerce',
          siteId: 'site-1',
          catalogue: pack === 'ecommerce' ? catalogue : null,
          route,
          design: files,
          now: new Date('2026-01-20T00:00:00.000Z'),
        });
        assert.equal(page.status, 200, route.page);
        assert.ok(page.html.includes('class="dz-header"'), route.page);
        assert.ok(page.html.includes('class="dz-footer"'), route.page);
        assert.ok(page.html.includes('Mentions légales'), route.page);
        assert.equal(page.html.includes('data-sf="cart"'), pack === 'ecommerce', route.page);
        assert.ok(
          page.inlineStyles.some((css) => css.endsWith(files.css)),
          route.page,
        );
      }
    });
  }

  it('uses the design’s blocks and the standard ones it leaves out', () => {
    const home = renderSitePage({ plan: plan(), design: files }).html;
    assert.ok(home.includes('class="dz-hero"'));
    assert.ok(home.includes('<h1>Le bon pain du quartier</h1>'));
    const contact = renderSitePage({
      plan: plan(),
      design: files,
      route: { page: 'contact' },
    }).html;
    assert.ok(contact.includes('class="dz-contact"'));
    assert.ok(contact.includes('data-sf="contact-form"'));
    const about = renderSitePage({ plan: plan(), design: files, route: { page: 'about' } }).html;
    assert.ok(about.includes('sf-about'), 'the standard about block');
    assert.ok(about.includes('class="dz-band"'));
  });

  it('inlines the design CSS after a linked site CSS, before the palette, for the CSP', () => {
    const page = renderSitePage({
      plan: plan(),
      design: files,
      assets: { siteCssHref: '/_sf/classic/food.css?v=1', runtimeSrc: '/assets/rt.js' },
    });
    const link = page.html.indexOf('/_sf/classic/food.css');
    const designAt = page.html.indexOf(files.css);
    const paletteAt = page.html.indexOf('--sf-primary:');
    assert.ok(link > 0 && designAt > link && paletteAt > designAt);
    assert.deepEqual(page.inlineStyles, [files.css, page.inlineStyles[1]]);
  });

  it('renders as before without a design', () => {
    const before = renderSitePage({ plan: plan() });
    const none = renderSitePage({ plan: plan(), design: null });
    assert.equal(none.html, before.html);
    assert.ok(!before.html.includes('dz-header'));
  });

  it('escapes hostile plan text in the design’s blocks', () => {
    const hostile = plan({ businessName: '<script>alert(1)</script>' });
    const html = renderSitePage({ plan: hostile, design: files }).html;
    assert.ok(!html.includes('<script>alert'));
  });
});

describe('standardDesignSource (the Gemini reference, part C)', () => {
  it('is the skeleton and the design blocks only, without comments, and passes as a design', () => {
    const source = standardDesignSource();
    assert.ok(source.startsWith('<!doctype html>'));
    assert.ok(!source.includes('{{!'));
    assert.ok(source.includes('{{#define hero-slide}}'));
    assert.ok(!source.includes('{{#define listing}}'));
    assert.ok(!source.includes('{{#define product-card}}'));
    const html = cleanDesignHtml(source);
    assert.deepEqual(html.removed, []);
    assert.deepEqual(checkDesignTemplate({ html: html.text, css: '' }), []);
  });

  it('lets a lone marker give an image its loading value, nothing else', () => {
    const ok = cleanDesignHtml('<img src="{{url this.image}}" alt="" loading="{{this.loading}}">');
    assert.deepEqual(ok.removed, []);
    assert.ok(ok.text.includes('loading="{{this.loading}}"'));
    const bad = cleanDesignHtml(
      '<img src="{{url this.image}}" alt="" loading="x{{this.loading}}">',
    );
    assert.ok(!bad.text.includes('loading='));
  });
});

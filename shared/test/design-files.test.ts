// Unit tests of a custom design's cleaning, checks and rendering (step 37, T071). `npm test -w shared`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { ShopCatalogue } from '../src/catalogue.js';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  CUSTOM_TEMPLATE_ID,
  DESIGN_PLATFORM_CLASSES,
  customSiteTemplate,
  designContractSource,
  designFontThemes,
  DESIGN_ANIMATIONS,
  invalidGridTemplates,
  MODEL_DEFINES,
  platformCss,
  renameReservedClasses,
  themeFontFamilies,
  type SiteDesignFiles,
} from '../src/design-files.js';
import { DESIGN_DEFINES, DESIGN_HTML_MAX_BYTES } from '../src/design.js';
import type { SitePlanV2 } from '../src/plan.js';
import { SITE_THEMES } from '../src/sector.js';
import { renderSitePage } from '../src/site-page.js';
import { TEMPLATE_FILES } from '../src/generated/templates.js';
import { siteCss, siteTemplate, TEMPLATE_DEFINES } from '../src/site-template.js';
import type { SiteRoute } from '../src/shop-view.js';

/**
 * A complete design (decision `design-full`): the neutral contract with a few classes of its own on
 * the header, the about section (the first showcase block since step 51), the footer and the
 * product cards.
 */
const DESIGN_HTML = designContractSource()
  .replace('<header data-sf="header">', '<header class="dz-header" data-sf="header">')
  .replace(
    '<section id="{{section.anchor}}" data-sf-variant="{{section.variant}}">',
    '<section class="dz-about" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">',
  )
  .replace('<footer id="{{section.anchor}}"', '<footer class="dz-footer" id="{{section.anchor}}"')
  .replace('<li data-sf-card>', '<li class="dz-card" data-sf-card>');

const DESIGN_CSS = `:root { --sf-surface: #fbf7f0; --sf-ink: #1d1a16; }
.dz-header { display: flex; gap: 1rem; }
.dz-about h2 { font-family: 'Fraunces Variable', Georgia, serif; }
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

  it('keeps the entrance effects of data-sf-anim and drops any other value', () => {
    for (const effect of DESIGN_ANIMATIONS) {
      const html = `<div data-sf="reveal" data-sf-anim="${effect}">x</div>`;
      assert.deepEqual(cleanDesignHtml(html), { text: html, removed: [] });
    }
    const { text, removed } = cleanDesignHtml('<div data-sf="reveal" data-sf-anim="spin">x</div>');
    assert.equal(text, '<div data-sf="reveal">x</div>');
    assert.deepEqual(removed, ['attribute "data-sf-anim" value']);
  });

  it('keeps the soft & premium effects: color-mix, backdrop-filter, layered shadows', () => {
    const css =
      `.a { background: color-mix(in srgb, var(--sf-ink) 45%, transparent); backdrop-filter: blur(6px); ` +
      `-webkit-backdrop-filter: blur(6px); box-shadow: 0 1px 2px rgb(0 0 0 / 6%), 0 12px 32px -8px rgb(0 0 0 / 18%) }`;
    const { text, removed } = cleanDesignCss(css);
    assert.deepEqual(removed, []);
    for (const part of [
      'color-mix(in srgb, var(--sf-ink) 45%, transparent)',
      'backdrop-filter:blur(6px)',
      '0 12px 32px -8px',
    ]) {
      assert.ok(text.includes(part), `${part} in ${text}`);
    }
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

  it('links the standard template’s theme fonts, or only the fonts a design names', () => {
    assert.deepEqual(designFontThemes('general', null), ['general']);
    assert.deepEqual(designFontThemes('general', ".a{font-family:'Fraunces Variable'}"), ['food']);
    assert.deepEqual(designFontThemes('food', '.a{font-family:Georgia,serif}'), []);
  });
});

describe('checkDesignTemplate', () => {
  it('refuses a grid track list the browser would drop (auto-fit next to fr)', () => {
    assert.deepEqual(
      invalidGridTemplates(
        '.a{grid-template-columns:1.4fr repeat(auto-fit, minmax(11rem, 1fr));}' +
          '.b{grid-template-columns:repeat(auto-fill,minmax(12rem,1fr)) auto;}' +
          '.c{grid-template-rows:repeat(auto-fit,10rem) repeat(auto-fill,5rem);}',
      ),
      [
        'grid-template-columns: 1.4fr repeat(auto-fit, minmax(11rem, 1fr))',
        'grid-template-columns: repeat(auto-fill,minmax(12rem,1fr)) auto',
        'grid-template-rows: repeat(auto-fit,10rem) repeat(auto-fill,5rem)',
      ],
    );
    assert.deepEqual(
      invalidGridTemplates(
        '.a{grid-template-columns:repeat(auto-fit, minmax(11rem, 1fr));}' +
          '.b{grid-template-columns:minmax(16rem, 1.4fr) repeat(auto-fit, minmax(11rem, 1fr));}' +
          '.c{grid-template-columns:[full-start] 18rem repeat(auto-fill, 10rem) [full-end];}' +
          '.d{grid-template-columns:1.4fr 1fr 1fr;}' +
          '.e{grid-template-columns:var(--cols) repeat(auto-fit, 10rem);}',
      ),
      [],
    );
    const problems = checkDesignTemplate({
      ...design(),
      css: `${DESIGN_CSS}\n.f{grid-template-columns:1.4fr repeat(auto-fit, minmax(11rem, 1fr));}`,
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /grid-template-columns: 1\.4fr repeat.*invalid CSS.*one column/);
  });

  it('accepts the sample design and the bare contract', () => {
    assert.deepEqual(checkDesignTemplate(design()), []);
    assert.deepEqual(
      checkDesignTemplate({ html: designContractSource(), css: ':root{--sf-surface:#fff000;}' }),
      [],
    );
  });

  it('lists what a design lacks: skeleton parts and values, every block, their parts', () => {
    const problems = checkDesignTemplate({
      html: '<html><head>{{> head}}</head><body><main>{{> sections}}</main></body></html>{{#define contact}}<p>x</p>{{/define}}{{#define footer}}<p>f</p>{{/define}}{{#define listing}}<p>{{section.title}}</p>{{/define}}',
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
      'Missing {{> shop-filters}} in "listing"',
      'Missing {{> product-card}} in "listing"',
      'Missing {{#define product}}',
      'Missing {{#define account}}',
      'Missing {{#define notfound}}',
      'style.css must declare the page background as --sf-surface: #rrggbb; in :root',
    ]) {
      assert.ok(problems.includes(problem), `${problem} in ${problems.join(' | ')}`);
    }
  });

  it('requires the purchase, cart, order and account parts in their blocks', () => {
    const html = DESIGN_HTML.replace('{{> add-to-cart}}', '')
      .replace('{{> cart-page}}', '')
      .replace('{{> checkout-page}}', '')
      .replace('{{> login-page}}', '')
      .replace('{{> account-page}}', '')
      .replace('{{> quick-view}}', '');
    const problems = checkDesignTemplate({ html, css: DESIGN_CSS });
    for (const problem of [
      'Missing {{> add-to-cart}} in "product"',
      'Missing {{> cart-page}} in "cart"',
      'Missing {{> checkout-page}} in "checkout"',
      'Missing {{> login-page}} in "login"',
      'Missing {{> account-page}} in "account"',
      'Missing {{> quick-view}} in "product-card"',
    ]) {
      assert.ok(problems.includes(problem), `${problem} in ${problems.join(' | ')}`);
    }
  });

  it('refuses the standard template’s classes but the platform’s two', () => {
    const html = DESIGN_HTML.replace(
      '<header class="dz-header"',
      '<header class="dz-header sf-header sf-container {{#if site.shop}}sf-shop{{/if}}"',
    );
    const problems = checkDesignTemplate({ html, css: DESIGN_CSS });
    assert.equal(problems.length, 1, problems.join(' | '));
    assert.match(problems[0], /belong to the platform .*: sf-header, sf-container, sf-shop$/);
    assert.ok(DESIGN_HTML.includes('class="sf-visually-hidden"'));
    assert.ok(DESIGN_HTML.includes('class="sf-skip"'));
  });

  it('renames a design’s own sf- classes dz- and widens their CSS selectors', () => {
    const html = DESIGN_HTML.replace(
      '<header class="dz-header"',
      '<header class="dz-header sf-btn {{#if site.shop}}sf-shop{{/if}} sf-tone--{{theme}}"',
    );
    const css = `${DESIGN_CSS}\n.sf-btn,.sf-btn--solid{padding:1rem;}\na.sf-shop:hover::after{content:".sf-shop";}\n.sf-tone--dark .sf-icon-btn{color:red;}`;
    const files = design(html, css);
    const fixed = renameReservedClasses(files.html, files.css);
    assert.deepEqual(fixed.renamed, ['sf-btn', 'sf-shop', 'sf-tone--']);
    assert.ok(
      fixed.html.includes(
        '<header class="dz-header dz-btn {{#if site.shop}}dz-shop{{/if}} dz-tone--{{theme}}"',
      ),
    );
    assert.ok(fixed.html.includes('class="sf-visually-hidden"'));
    assert.ok(fixed.html.includes('class="sf-skip"'));
    // `.sf-btn--solid` and `.sf-icon-btn` aren't in the markup: unchanged; the string too.
    assert.ok(fixed.css.includes(':is(.sf-btn,.dz-btn),.sf-btn--solid{'), fixed.css);
    assert.ok(fixed.css.includes('a:is(.sf-shop,.dz-shop):hover::after{content:".sf-shop";}'));
    assert.ok(fixed.css.includes(':is(.sf-tone--dark,.dz-tone--dark) .sf-icon-btn{'));
    assert.deepEqual(checkDesignTemplate(fixed), []);
    // A second pass (a later call of the same design) doesn't widen again.
    const again = renameReservedClasses(html, fixed.css);
    assert.equal(again.css, fixed.css);
    // Nothing to rename: the same strings.
    assert.deepEqual(renameReservedClasses(DESIGN_HTML, DESIGN_CSS), {
      html: DESIGN_HTML,
      css: DESIGN_CSS,
      renamed: [],
    });
  });

  it('refuses unknown blocks, unknown parts, bad markers and big files', () => {
    const withBlock = DESIGN_HTML + '{{#define admin}}<p>x</p>{{/define}}';
    assert.match(checkDesignTemplate({ html: withBlock, css: DESIGN_CSS })[0], /define admin/);
    const unknownPart = DESIGN_HTML.replace('{{> sections}}', '{{> sections}}{{> admin}}');
    assert.ok(
      checkDesignTemplate({ html: unknownPart, css: DESIGN_CSS }).includes(
        'Unknown part {{> admin}}',
      ),
    );
    const badMarker = DESIGN_HTML.replace(
      '<p>{{site.name}}</p>',
      '<p>{{site.name}}</p><a href="{{site.logo}}">x</a>',
    );
    assert.match(checkDesignTemplate({ html: badMarker, css: DESIGN_CSS })[0], /Use \{\{url …\}\}/);
    assert.match(
      checkDesignTemplate({ html: 'x'.repeat(DESIGN_HTML_MAX_BYTES + 1), css: '' })[0],
      /over/,
    );
  });

  it('checks the variants of the blocks', () => {
    const html = DESIGN_HTML.replace(
      '{{#each section.paragraphs}}',
      '{{#variant split}}<p>s</p>{{/variant}}{{#variant grid}}<p>g</p>{{/variant}}{{#each section.paragraphs}}',
    ).replace(/(\{\{#define about\}\}[\s\S]*?) data-sf-variant="\{\{section\.variant\}\}"/, '$1');
    const problems = checkDesignTemplate({ html, css: DESIGN_CSS });
    assert.ok(problems.includes('Unknown variant "grid" in "about"'), problems.join(' | '));
    assert.ok(
      problems.includes('No block for the variant "stacked" of "about"'),
      problems.join(' | '),
    );
  });

  it('needs no hero nor services block, and never uses one (step 51, section models)', () => {
    assert.ok(!DESIGN_HTML.includes('{{#define hero}}'));
    assert.ok(!DESIGN_HTML.includes('{{#define services}}'));
    assert.deepEqual(checkDesignTemplate(design()), []);
    // A design made before step 51 keeps its own blocks: they still pass, unused.
    const old = DESIGN_HTML.replace(
      '{{#define about}}',
      '{{#define hero}}<section class="dz-old-hero" id="{{section.anchor}}">{{section.title}}</section>{{/define}}\n{{#define services}}<section class="dz-old-services" id="{{section.anchor}}">{{section.title}}</section>{{/define}}\n{{#define about}}',
    );
    assert.deepEqual(checkDesignTemplate(design(old)), []);
    const home = renderSitePage({ plan: plan(), design: design(old), siteId: 's1' }).html;
    assert.ok(!home.includes('dz-old-hero') && !home.includes('dz-old-services'));
    assert.ok(home.includes('class="sf-sm sf-sm-hero sf-sm-hero--'));
    assert.ok(home.includes('class="sf-sm sf-sm-section sf-sm-services sf-sm-services--'));
  });
});

describe('customSiteTemplate and renderSitePage with a design', () => {
  const files = design();

  it('is a template of its own over the platform CSS only', () => {
    const template = customSiteTemplate(files);
    assert.equal(template.id, CUSTOM_TEMPLATE_ID);
    assert.equal(template.baseCss, platformCss());
    assert.deepEqual(template.themeCss, {});
    assert.equal(siteCss(template, 'food'), `${platformCss()}\n\n${files.css}`);
    for (const name of TEMPLATE_DEFINES) assert.ok(template.page.defines.has(name), name);
    // Plus the section models' slide fragment (step 51), which a design never writes.
    assert.deepEqual(
      [...template.page.defines.keys()].filter((name) => !DESIGN_DEFINES.includes(name)),
      ['model-hero-slide'],
    );
    assert.equal(customSiteTemplate(files), template, 'cached');
    assert.throws(() => customSiteTemplate({ html: '<p>x</p>', css: '' }), /Custom design/);
  });

  it('keeps platform.css to behaviour: no colour, font or background', () => {
    // The one exception: every window's black see-through backdrop, which no design can change.
    const backdrop =
      /\[data-sf='menu'\]\s*\{\s*background-color:\s*rgb\(0 0 0 \/ 0\.5\) !important;\s*\}/;
    assert.match(platformCss(), backdrop);
    const css = platformCss().replace(backdrop, '');
    assert.ok(css.includes('[hidden]'));
    assert.ok(css.includes("[data-sf='menu']"));
    assert.ok(css.includes('[data-sf-track]'));
    assert.doesNotMatch(
      css,
      /(?:^|[\s;{])(?:color|background(?:-color)?|font(?:-family|-size)?)\s*:/,
    );
    assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b|rgba?\(/i);
    // The placeholder's SVG parts get a neutral default (no black boxes): text colour or clear.
    for (const [, value] of css.matchAll(/(?:fill|stroke)\s*:\s*([^;]+);/g)) {
      assert.match(value.trim(), /^(?:currentColor|transparent|none)$/);
    }
    assert.ok(css.includes(':where(.sf-ph__bg)'));
    assert.ok(css.includes(':where(svg.sf-svg, svg.sf-icon)'));
    assert.ok(!css.includes('{{'), 'inlined in every page: no marker, even in a comment');
  });

  it('gives every entrance effect a start state, and none under reduced motion', () => {
    const css = platformCss();
    for (const effect of DESIGN_ANIMATIONS.filter((name) => name !== 'fade-up')) {
      assert.ok(css.includes(`.sf-reveal[data-sf-anim='${effect}']`), effect);
    }
    assert.ok(css.includes("[data-sf-anim='stagger'] > *"));
    assert.ok(css.includes('var(--sf-i, 0)'));
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const rule of ['transition-delay: 0s !important', 'animation-delay: 0s !important']) {
      assert.ok(reduced.includes(rule), rule);
    }
  });

  const showcaseRoutes: SiteRoute[] = [
    { page: 'home' },
    { page: 'about' },
    { page: 'services' },
    { page: 'contact' },
    { page: 'legal' },
    { page: 'faq' },
    { page: 'about', missing: true } as unknown as SiteRoute,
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
  /** The start of the standard template's CSS, which must never reach a page with a design. */
  const standardCss = siteCss(siteTemplate(), 'food').slice(0, 300);
  /** The classes only the standard template's markup writes (not the platform's parts). */
  const platformSources = [
    'site-parts.ts',
    'account-parts.ts',
    'shop-view.ts',
    'site-page.ts',
    'site-icons.ts',
    'site-illustration.ts',
  ]
    .map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'))
    .join('\n');
  const standardOnly = new Set(
    [...(TEMPLATE_FILES.classic?.['site.html'] ?? '').matchAll(/class="([^"]*)"/g)]
      .flatMap((m) => m[1].replace(/\{\{[\s\S]*?\}\}/g, ' ').split(/\s+/))
      .filter(
        (name) =>
          name.startsWith('sf-') &&
          !DESIGN_PLATFORM_CLASSES.includes(name) &&
          !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(platformSources),
      ),
  );

  it('knows the standard template’s own classes', () => {
    assert.ok(standardOnly.size > 50, String(standardOnly.size));
    assert.ok(standardOnly.has('sf-header') && standardOnly.has('sf-hero__title'));
  });

  for (const [pack, routes] of [
    ['showcase', showcaseRoutes],
    ['ecommerce', shopRoutes],
  ] as const) {
    it(`renders every page of a ${pack} site from the design, nothing of the standard template`, () => {
      for (const route of routes) {
        const missing = 'missing' in route;
        const page = renderSitePage({
          plan: missing ? plan({ faq: [] }) : plan(),
          hasShop: pack === 'ecommerce',
          siteId: 'site-1',
          catalogue: pack === 'ecommerce' ? catalogue : null,
          route: missing ? { page: 'faq' } : route,
          design: files,
          assets: { siteCssHref: '/_sf/classic/food.css?v=1', runtimeSrc: '/assets/rt.js' },
          now: new Date('2026-01-20T00:00:00.000Z'),
        });
        const name = missing ? 'notfound' : route.page;
        assert.equal(page.status, missing ? 404 : 200, name);
        assert.ok(page.html.includes('class="dz-header"'), name);
        assert.ok(page.html.includes('class="dz-footer"'), name);
        assert.ok(page.html.includes('Mentions légales'), name);
        assert.equal(page.html.includes('data-sf="cart"'), pack === 'ecommerce', name);
        assert.ok(!page.html.includes('/_sf/'), `${name}: no standard stylesheet`);
        // Then the section models' CSS (step 51).
        assert.ok(page.inlineStyles[0].startsWith(`${platformCss()}\n\n${files.css}\n`), name);
        assert.ok(!page.inlineStyles.some((css) => css.includes(standardCss)), name);
        // No class of the standard template's own markup: only the platform's parts (forms, cart,
        // dialogs, icons) write `sf-` classes.
        const classes = [...page.html.matchAll(/class="([^"]*)"/g)].flatMap((m) =>
          m[1].split(/\s+/),
        );
        assert.deepEqual([...new Set(classes.filter((c) => standardOnly.has(c)))], [], name);
      }
    });
  }

  it('uses the design’s blocks on the home, contact and shop pages', () => {
    const home = renderSitePage({ plan: plan(), design: files }).html;
    assert.ok(home.includes('class="dz-about"'));
    // The hero is the platform's section model (step 51), its first title the page's h1.
    assert.ok(home.includes('<h1 class="sf-hm__title">Le bon pain du quartier</h1>'));
    const contact = renderSitePage({ plan: plan(), design: files, route: { page: 'contact' } });
    assert.ok(contact.html.includes('data-sf="contact-form"'));
    const shop = renderSitePage({
      plan: plan(),
      design: files,
      hasShop: true,
      catalogue,
      route: { page: 'catalogue' },
    }).html;
    assert.ok(shop.includes('class="dz-card" data-sf-card'));
    assert.ok(shop.includes('data-sf="drawer"'));
  });

  it('puts the palette after the design’s CSS, for the CSP', () => {
    const page = renderSitePage({ plan: plan(), design: files });
    const designAt = page.html.indexOf(files.css);
    const paletteAt = page.html.indexOf('--sf-primary:');
    assert.ok(designAt > 0 && paletteAt > designAt);
    assert.equal(page.inlineStyles.length, 2);
  });

  it('writes the text on the primary colour dark on a dark design, white on a light one', () => {
    const onPrimary = (css: string) =>
      /--sf-on-primary:(#[0-9a-f]{6})/.exec(
        renderSitePage({ plan: plan(), design: design(DESIGN_HTML, css) }).html,
      )?.[1];
    assert.equal(onPrimary(DESIGN_CSS), '#ffffff');
    // On a dark surface the contrast rule lightens the primary: white text would vanish on it.
    const dark = ':root { --sf-surface: #111317; --sf-surface-alt: #1b1e24; --sf-ink: #f2f0eb; }';
    assert.equal(onPrimary(dark), '#111317');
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

describe('designContractSource (the Gemini reference)', () => {
  it('is every block in bare markup, with comments, and passes the cleaning unchanged', () => {
    const source = designContractSource();
    assert.ok(source.startsWith('<!doctype html>'));
    assert.ok(source.includes('{{!'));
    // Every block but the hero, its slide and the services, the section models' (step 51).
    for (const name of DESIGN_DEFINES) {
      const model = [...MODEL_DEFINES, 'hero-slide'].includes(name);
      assert.equal(source.includes(`{{#define ${name}}}`), !model, name);
    }
    const html = cleanDesignHtml(source);
    assert.deepEqual(html.removed, []);
    assert.equal(html.text, source);
    const classes = [...source.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(classes)].sort(), ['sf-skip', 'sf-visually-hidden']);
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

describe('the section types a design may leave out (step 21, T044)', () => {
  /** The design without its gallery, hours and map blocks: a design saved before step 21. */
  const older = () =>
    design(
      DESIGN_HTML.replace(/\{\{#define (gallery|hours|map)\}\}[\s\S]*?\{\{\/define\}\}\n?/g, ''),
    );
  const extras = (): SitePlanV2 => {
    const base = plan();
    const sections = base.pages[0].sections;
    sections.splice(sections.length - 1, 0, {
      id: 'gallery',
      type: 'gallery',
      variant: 'mosaic',
      content: {
        title: 'En images',
        intro: '',
        images: [{ image: '/api/files/sites/s1/g1.jpg', imageAlt: 'Le four', caption: '' }],
      },
    });
    return base;
  };

  it('passes the checks without them and shows the platform blocks', () => {
    const files = older();
    assert.ok(!files.html.includes('{{#define gallery}}'));
    assert.deepEqual(checkDesignTemplate(files), []);
    const html = renderSitePage({ plan: extras(), design: files, route: { page: 'gallery' } }).html;
    assert.ok(html.includes('class="sf-ps sf-ps-gallery"'));
    assert.ok(html.includes('alt="Le four"'));
    assert.ok(platformCss().includes('.sf-ps-gallery__grid'));
  });

  it('uses the design own block when it has one', () => {
    const html = renderSitePage({
      plan: extras(),
      design: design(),
      route: { page: 'gallery' },
    }).html;
    assert.ok(!html.includes('class="sf-ps sf-ps-gallery"'));
    assert.ok(html.includes('alt="Le four"'));
  });
});

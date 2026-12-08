// Unit tests of the template engine (step 38, T072). Run with `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  escapeHtml,
  parseTemplate,
  renderTemplate,
  safeUrl,
  TemplateError,
} from '../src/template.js';

function render(source: string, view: Record<string, unknown>, partials = {}): string {
  return renderTemplate(parseTemplate(source), view, { partials });
}

const HOSTILE = `"><script>alert('x')</script><img src=x onerror=alert(1)>&\``;

describe('escaping', () => {
  it('escapes every HTML-significant character', () => {
    assert.equal(
      escapeHtml(`<a href="x" title='y'>&\``),
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&#96;',
    );
  });

  it('escapes values in text', () => {
    const html = render('<p>{{site.name}}</p>', { site: { name: HOSTILE } });
    assert.ok(!html.includes('<script'));
    assert.ok(!html.includes('<img'));
    assert.equal(html, `<p>${escapeHtml(HOSTILE)}</p>`);
  });

  it('escapes values in attributes, so they cannot leave the quotes', () => {
    for (const quote of ['"', "'"]) {
      const html = render(`<img alt=${quote}{{alt}}${quote}>`, { alt: HOSTILE });
      assert.equal(html.split(quote).length, 3, html);
      assert.ok(!html.includes('<script'));
    }
  });

  it('escapes values inside each, if and sections', () => {
    const source =
      '{{#define card}}<h2>{{section.title}}</h2>{{#each section.items}}<li>{{this.name}} {{@number}}</li>{{/each}}{{/define}}' +
      '{{#if title}}<h1>{{title}}</h1>{{/if}}{{> sections}}';
    const html = render(source, {
      title: HOSTILE,
      sections: [{ type: 'card', title: HOSTILE, items: [{ name: HOSTILE }] }],
    });
    assert.ok(!/<(script|img)/.test(html), html);
    assert.equal(html.split(escapeHtml(HOSTILE)).length - 1, 3);
    assert.ok(html.includes(' 01</li>'));
  });

  it('renders numbers, and nothing for missing values and booleans', () => {
    assert.equal(render('{{a}}|{{b.c}}|{{d}}', { a: 3, d: true }), '3||');
  });

  it('refuses objects and lists as text', () => {
    assert.throws(() => render('{{a}}', { a: { b: 1 } }), TemplateError);
    assert.throws(() => render('{{a}}', { a: [1] }), TemplateError);
  });

  it('does not read inherited properties', () => {
    assert.equal(render('{{a.constructor}}{{a.__proto__}}', { a: {} }), '');
  });
});

describe('URLs', () => {
  it('lets only our files and https addresses through', () => {
    assert.equal(safeUrl('/api/files/sites/1/logo.png'), '/api/files/sites/1/logo.png');
    assert.equal(safeUrl('https://images.example.com/a.jpg'), 'https://images.example.com/a.jpg');
    for (const bad of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<script>',
      'http://example.com/a.jpg',
      '//evil.example/a.jpg',
      '/apix/a',
      '/api\\..\\x',
      'vbscript:x',
      'https://',
      'https://a b.example/',
      'https://x.example/\\evil',
      'https://-x.example/',
      42,
      undefined,
    ]) {
      assert.equal(safeUrl(bad), '', String(bad));
    }
  });

  it('filters and escapes {{url}} in attributes', () => {
    assert.equal(render('<img src="{{url a}}">', { a: 'javascript:alert(1)' }), '<img src="">');
    assert.equal(
      render('<a href="{{url a}}">', { a: 'https://x.example/?a=1&b="2"' }),
      '<a href="https://x.example/?a=1&amp;b=&quot;2&quot;">',
    );
  });

  it('refuses a plain value where a URL goes', () => {
    assert.throws(() => parseTemplate('<a href="{{a}}">'), TemplateError);
    assert.throws(() => parseTemplate('<img src="/api/{{a}}">'), TemplateError);
    assert.throws(() => parseTemplate('<form action="{{a}}">'), TemplateError);
    // The scanner is not fooled by a ">" inside an earlier attribute value.
    assert.throws(() => parseTemplate('<a title="a > b" href="{{a}}">'), TemplateError);
  });

  it('allows a plain value after a fixed #, tel: or mailto:', () => {
    assert.equal(render('<a href="#{{id}}">', { id: 'about' }), '<a href="#about">');
    assert.equal(render('<a href="tel:{{p}}">', { p: '+33478' }), '<a href="tel:+33478">');
    assert.equal(render('<a href="mailto:{{e}}">', { e: 'a@b.fr' }), '<a href="mailto:a@b.fr">');
  });

  it('refuses {{url}} anywhere but at the start of a URL attribute', () => {
    assert.throws(() => parseTemplate('<p>{{url a}}</p>'), TemplateError);
    assert.throws(() => parseTemplate('<img alt="{{url a}}">'), TemplateError);
    assert.throws(() => parseTemplate('<a href="https://x/{{url a}}">'), TemplateError);
  });
});

describe('placement', () => {
  it('refuses markers in scripts, styles, event handlers and style attributes', () => {
    for (const source of [
      '<script>var a = "{{a}}";</script>',
      '<style>.a { color: {{a}} }</style>',
      '<div onclick="{{a}}"></div>',
      '<div style="color: {{a}}"></div>',
      '<div {{a}}></div>',
      '<div class={{a}}></div>',
      '<!-- {{a}} -->',
      '<div>{{> part}}</div><p class="{{> part}}">',
    ]) {
      assert.throws(() => parseTemplate(source), TemplateError, source);
    }
  });

  it('accepts markers after a closed script or style', () => {
    assert.equal(
      render('<style>p{}</style><p>{{a}}</p>', { a: 'x' }),
      '<style>p{}</style><p>x</p>',
    );
  });
});

describe('blocks', () => {
  it('renders a fragment (the template’s own define) in the scope of the call', () => {
    const source =
      '{{#define card}}<b>{{this.name}}{{> tag}}</b>{{/define}}{{#each list}}{{> card}}{{/each}}';
    const html = render(
      source,
      { list: [{ name: 'a' }, { name: '<b>' }] },
      { tag: (scope: { item?: unknown }) => `[${(scope.item as { name: string }).name.length}]` },
    );
    assert.equal(html, '<b>a[1]</b><b>&lt;b&gt;[3]</b>');
  });

  it('prefers a platform part to a define of the same name, and refuses a looping fragment', () => {
    assert.equal(
      render('{{#define cart}}page{{/define}}{{> cart}}', {}, { cart: () => 'btn' }),
      'btn',
    );
    assert.throws(() => render('{{#define a}}{{> a}}{{/define}}{{> a}}', {}), /calls itself/);
  });

  it('renders if / else on present, non-empty values', () => {
    const source = '{{#if a}}yes{{else}}no{{/if}}';
    assert.equal(render(source, { a: 'x' }), 'yes');
    for (const empty of ['', '   ', [], undefined, null, false, 0]) {
      assert.equal(render(source, { a: empty }), 'no', String(empty));
    }
    assert.equal(render(source, { a: [1] }), 'yes');
  });

  it('loops with this, @index, @number, @first and @last', () => {
    const html = render(
      '{{#each list}}[{{@index}} {{@number}} {{this.t}}{{#if @first}} first{{/if}}{{#if @last}} last{{/if}}]{{/each}}',
      { list: [{ t: 'a' }, { t: 'b' }, { t: 'c' }] },
    );
    assert.equal(html, '[0 01 a first][1 02 b][2 03 c last]');
  });

  it('nests loops, this being the innermost item', () => {
    const html = render('{{#each a}}{{#each this.b}}{{this}}{{/each}};{{/each}}', {
      a: [{ b: ['x', 'y'] }, { b: ['z'] }],
    });
    assert.equal(html, 'xy;z;');
  });

  it('renders sections with their define and variant', () => {
    const source =
      '{{#define hero}}<h1>{{section.title}}</h1>{{#variant split}}S{{/variant}}{{#variant centered other}}C{{/variant}}{{/define}}' +
      '{{#define about}}<h2>{{section.title}}</h2>{{/define}}<main>{{> sections}}</main>';
    const html = render(source, {
      sections: [
        { type: 'hero', variant: 'centered', title: 'A' },
        { type: 'about', title: 'B' },
        { type: 'hero', variant: 'split', title: 'C' },
      ],
    });
    assert.equal(html, '<main><h1>A</h1>C<h2>B</h2><h1>C</h1>S</main>');
  });

  it('refuses a section without a define', () => {
    assert.throws(() => render('{{> sections}}', { sections: [{ type: 'x' }] }), TemplateError);
  });

  it('calls platform parts with the scope, unescaped', () => {
    const html = render(
      '{{#define hero}}{{> placeholder}}{{/define}}{{> sections}}{{> cart}}',
      { sections: [{ type: 'hero', id: 'h1' }] },
      {
        placeholder: ({ section }: { section?: Record<string, unknown> }) =>
          `<svg data-seed="${String(section?.id)}"></svg>`,
        cart: () => '<button>Panier</button>',
      },
    );
    assert.equal(html, '<svg data-seed="h1"></svg><button>Panier</button>');
  });

  it('refuses unknown parts at render time', () => {
    assert.throws(() => render('{{> nope}}', {}), TemplateError);
  });

  it('ignores comments', () => {
    assert.equal(render('a{{! a note }}b', {}), 'ab');
  });
});

describe('syntax errors', () => {
  for (const source of [
    '{{#if a}}x',
    '{{/if}}',
    '{{#if a}}{{/each}}',
    '{{#each a}}{{else}}{{/each}}',
    '{{#if a}}{{else}}{{else}}{{/if}}',
    '{{#variant a}}x{{/variant}}',
    '{{#if a}}{{#define x}}{{/define}}{{/if}}',
    '{{#define x}}{{/define}}{{#define x}}{{/define}}',
    '{{#define Bad}}{{/define}}',
    '{{{raw}}}',
    '{{& raw}}',
    '{{a b}}',
    '{{a..b}}',
    '{{constructor()}}',
    '{{#if}}{{/if}}',
    '{{#unless a}}{{/unless}}',
    '{{> }}',
    'a {{ b',
  ]) {
    it(`refuses ${JSON.stringify(source)}`, () => {
      assert.throws(() => parseTemplate(source), TemplateError);
    });
  }
});

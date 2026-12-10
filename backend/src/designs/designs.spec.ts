import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { GenerateContentParameters } from '@google/genai';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  DESIGN_DEFINES,
} from '@siteforge/shared';
import { GeneratorError } from '../generation/gemini/gemini.generator';
import { createDesignGenerator } from './design-generator.provider';
import type { DesignInput } from './design-generator.types';
import { parisDayStart } from './designs.service';
import {
  buildDesignPrompt,
  DESIGN_CSS_DELIMITER,
  DESIGN_DIRECTIONS,
  DESIGN_HTML_DELIMITER,
  designDirection,
  designFontList,
  GEMINI_DESIGN_INSTRUCTION,
  parseDesignAnswer,
} from './gemini/design-prompt';
import {
  DEFAULT_GEMINI_DESIGN_MODEL,
  GEMINI_DESIGN_MAX_OUTPUT_TOKENS,
  GeminiDesignGenerator,
} from './gemini/gemini-design.generator';
import { StubDesignGenerator } from './stub/stub-design.generator';
import { STUB_DESIGNS, stubDesign, stubDesignFiles } from './stub/stub-designs';
import { STUB_PARTS_CSS } from './stub/stub-parts';

// Step 37 (T071), part C: the design generators (stub and Gemini), the prompt, the provider and
// the Paris day of the daily limit. The service's flow is in test/design-generation.e2e-spec.ts.

const FAKE_KEY = 'AIzaSy-test-key-that-must-never-leak';

const INPUT: DesignInput = {
  siteId: '6f1c2a3b-0000-4000-8000-000000000001',
  businessName: 'Boulangerie Martin',
  activity: 'Boulangerie artisanale',
  description: 'Pains au levain et viennoiseries pur beurre, au cœur de Nantes.',
  pack: 'showcase',
  sector: 'food',
  theme: 'food',
  palette: { primary: '#7c2d12', secondary: '#1c1917', accent: '#ca8a04' },
  brief: null,
  previousDesigns: 0,
};

const COMBINATIONS = STUB_DESIGNS.length;
/** Each stub design's own class prefix. */
const PREFIXES: Record<string, string> = { kiosque: 'kq', nuit: 'nt', bloc: 'bk' };

/** The classes of a design's markup (markers left out). */
function classesOf(html: string): Set<string> {
  const names = [...html.matchAll(/\sclass="([^"{]*)"/g)].flatMap((m) => m[1].split(/\s+/));
  return new Set(names.filter(Boolean));
}

describe('stub designs', () => {
  it('every design comes out of the cleaning unchanged and passes the checks', () => {
    for (const source of STUB_DESIGNS) {
      // Nothing of the written CSS is dropped by the cleaning (stubDesignFiles() returns its text).
      const raw = [`:root{${source.root}}`, STUB_PARTS_CSS, source.css].join('\n');
      expect({ id: source.id, removed: cleanDesignCss(raw).removed }).toEqual({
        id: source.id,
        removed: [],
      });
      const design = stubDesignFiles(source);
      const html = cleanDesignHtml(design.html);
      const css = cleanDesignCss(design.css);
      expect({ id: source.id, removed: [...html.removed, ...css.removed] }).toEqual({
        id: source.id,
        removed: [],
      });
      expect(html.text).toBe(design.html);
      expect(css.text).toBe(design.css);
      expect(checkDesignTemplate({ html: html.text, css: css.text })).toEqual([]);
    }
  });

  it('goes through the looks before repeating, from a start set by the name', () => {
    const ids = Array.from({ length: COMBINATIONS }, (_, i) => stubDesign('Fleurs de Lila', i).id);
    expect(new Set(ids).size).toBe(COMBINATIONS);
    expect(stubDesign('Fleurs de Lila', COMBINATIONS).id).toBe(ids[0]);
    expect(stubDesign('  FLEURS de lila ', 0).id).toBe(ids[0]);
  });

  it('gives two businesses of one sector different first designs', () => {
    const names = ['Boulangerie Martin', 'Le Fournil de Paul', 'Pâtisserie Rose', 'Au Bon Pain'];
    const first = new Set(names.map((name) => stubDesign(name, 0).id));
    expect(first.size).toBeGreaterThan(1);
  });

  it('writes every block, each design with its own classes only (nothing of the standard template)', () => {
    for (const { id, html } of STUB_DESIGNS) {
      const defines = [...html.matchAll(/\{\{#define ([a-z-]+)\}\}/g)].map((m) => m[1]);
      expect([...defines].sort()).toEqual([...DESIGN_DEFINES].sort());
      const prefix = PREFIXES[id];
      const foreign = [...classesOf(html)].filter(
        (name) =>
          !name.startsWith(`${prefix}-`) &&
          !['dz', `dz--${id}`, 'sf-skip', 'sf-visually-hidden'].includes(name),
      );
      expect({ id, foreign }).toEqual({ id, foreign: [] });
      expect(html).toContain(`<body class="dz dz--${id}" data-theme="{{theme}}">`);
    }
  });

  it('gives three designs unlike each other: no shared class, different blocks', () => {
    const [a, b, c] = STUB_DESIGNS.map((d) => classesOf(d.html));
    const own = (set: Set<string>) => [...set].filter((n) => !n.startsWith('sf-') && n !== 'dz');
    for (const [x, y] of [
      [a, b],
      [a, c],
      [b, c],
    ]) {
      expect(own(x).filter((name) => y.has(name))).toEqual([]);
    }
    const block = (html: string, name: string) => {
      const from = html.indexOf(`{{#define ${name}}}`);
      return html.slice(from, html.indexOf('{{/define}}', from));
    };
    // The blocks a visitor sees first are written differently, not only restyled.
    for (const name of ['hero', 'hero-slide', 'footer', 'product-card', 'listing', 'product', 'cart']) {
      const shapes = STUB_DESIGNS.map((d) => block(d.html, name).replace(/class="[^"]*"/g, ''));
      expect({ name, distinct: new Set(shapes).size }).toEqual({ name, distinct: COMBINATIONS });
    }
  });

  it('the stub generator answers { html, css }', async () => {
    await expect(new StubDesignGenerator().generate(INPUT)).resolves.toEqual({
      html: stubDesign(INPUT.businessName, 0).html,
      css: stubDesign(INPUT.businessName, 0).css,
    });
  });
});

describe('design prompt', () => {
  it('sends the business as data, never its contact details', () => {
    const prompt = buildDesignPrompt(INPUT);
    expect(prompt).toContain('<entreprise>\nNom : Boulangerie Martin');
    expect(prompt).toContain('--sf-primary #7c2d12');
    expect(prompt).toContain('Alimentation');
    expect(prompt).toContain('site vitrine');
    expect(prompt).not.toContain('<souhait>');
    // The reference holds `{{@number}}`: check the business part only.
    const business = prompt.slice(0, prompt.indexOf('<reference>'));
    expect(business).not.toMatch(/@|\b0\d(?: ?\d\d){4}\b|rue /);
  });

  it('gives the neutral contract of every block as the reference (design-full)', () => {
    const prompt = buildDesignPrompt(INPUT);
    const reference = prompt.slice(prompt.indexOf('<reference>'), prompt.indexOf('</reference>'));
    expect(reference).toContain('{{> head}}');
    expect(reference).toContain('{{#define hero-slide}}');
    expect(reference).toContain('{{> contact-form}}');
    expect(reference).toContain('{{#define listing}}');
    expect(reference).not.toContain('class="sf-header');
  });

  it('frames the brief, lists the fonts and the retry problems', () => {
    const prompt = buildDesignPrompt(
      { ...INPUT, pack: 'ecommerce', brief: 'plus moderne, tons sombres' },
      { problems: ['Missing {{> footer}} in the page skeleton'] },
    );
    expect(prompt).toContain('<souhait>plus moderne, tons sombres</souhait>');
    expect(prompt).toContain('boutique en ligne');
    expect(prompt).toContain('polices du thème actuel : Fraunces Variable');
    expect(prompt).toContain('- Missing {{> footer}} in the page skeleton');
    expect(designFontList()).toContain('Bodoni Moda Variable');
  });

  it('gives each request a layout direction: stable per site, the next one for a new design', () => {
    const direction = designDirection(INPUT);
    expect(DESIGN_DIRECTIONS).toContain(direction);
    expect(designDirection(INPUT)).toBe(direction);
    expect(buildDesignPrompt(INPUT)).toContain(`Direction de mise en page : ${direction}`);
    const next = designDirection({ ...INPUT, previousDesigns: 1 });
    expect(DESIGN_DIRECTIONS.indexOf(next)).toBe(
      (DESIGN_DIRECTIONS.indexOf(direction) + 1) % DESIGN_DIRECTIONS.length,
    );
    // Sites of one sector start apart: 12 site ids cover several directions.
    const ids = Array.from({ length: 12 }, (_, n) => `site-${n}-6f1c2a3b`);
    const used = new Set(ids.map((siteId) => designDirection({ siteId, previousDesigns: 0 })));
    expect(used.size).toBeGreaterThanOrEqual(4);
  });

  it('names every block a design may write and the behaviours it may ask for', () => {
    for (const name of DESIGN_DEFINES) expect(GEMINI_DESIGN_INSTRUCTION).toContain(`« ${name} »`);
    expect(GEMINI_DESIGN_INSTRUCTION).toContain('"slider"');
  });
});

describe('parseDesignAnswer', () => {
  const H = DESIGN_HTML_DELIMITER;
  const C = DESIGN_CSS_DELIMITER;
  const FENCE = '```';

  it('splits the two files, quotes untouched, fences and blank lines dropped', () => {
    const text = [
      '',
      H,
      `${FENCE}html`,
      `<a href="/" title='x'>"y"</a>`,
      FENCE,
      '',
      `${C}\r`,
      `${FENCE}css`,
      'a{content:"\\""}',
      FENCE,
      '',
    ].join('\n');
    expect(parseDesignAnswer(text)).toEqual({
      html: `<a href="/" title='x'>"y"</a>`,
      css: 'a{content:"\\""}',
    });
  });

  it('takes the files in either order and lenient delimiter lines', () => {
    expect(parseDesignAnswer('=== style.css ===\nb{}\n==== INDEX.HTML ====\n<b></b>')).toEqual({
      html: '<b></b>',
      css: 'b{}',
    });
  });

  it('returns the text unchanged when a delimiter is missing or repeated', () => {
    const missing = `${H}\n<p></p>`;
    expect(parseDesignAnswer(missing)).toBe(missing);
    const twice = `${H}\n<p></p>\n${C}\np{}\n${H}\n<i></i>`;
    expect(parseDesignAnswer(twice)).toBe(twice);
    expect(parseDesignAnswer({ html: 'x' })).toEqual({ html: 'x' });
  });
});

describe('GeminiDesignGenerator', () => {
  const okResponse = (text: string) => ({
    text,
    candidates: [{ finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 9000, candidatesTokenCount: 8000, totalTokenCount: 17000 },
  });

  it('asks for a plain-text answer with the design model, cap and timeout', async () => {
    const generateContent = jest.fn(async (params: GenerateContentParameters) => {
      void params;
      return okResponse(
        `${DESIGN_HTML_DELIMITER}\n<p class="a">x</p>\n${DESIGN_CSS_DELIMITER}\np{}\n`,
      );
    });
    const generator = new GeminiDesignGenerator(
      { models: { generateContent } } as never,
      'gemini-3.5-flash',
      1_000,
    );
    await expect(generator.generate(INPUT, { problems: ['Empty index.html'] })).resolves.toEqual({
      html: '<p class="a">x</p>',
      css: 'p{}',
    });
    const params = generateContent.mock.calls[0][0];
    expect(params.model).toBe('gemini-3.5-flash');
    expect(params.contents).toContain('- Empty index.html');
    expect(params.config).toMatchObject({
      systemInstruction: GEMINI_DESIGN_INSTRUCTION,
      responseMimeType: 'text/plain',
      maxOutputTokens: GEMINI_DESIGN_MAX_OUTPUT_TOKENS,
      httpOptions: { timeout: 1_000 },
    });
    expect(params.config?.responseJsonSchema).toBeUndefined();
  });

  it('maps a quota error to a GeneratorError that is not retryable, without the SDK text', async () => {
    const generateContent = jest.fn(() =>
      Promise.reject(
        Object.assign(new Error(`quota for key ${FAKE_KEY}`), {
          status: 429,
          message: JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: FAKE_KEY } }),
        }),
      ),
    );
    const generator = new GeminiDesignGenerator({ models: { generateContent } } as never, 'm');
    const error = (await generator.generate(INPUT).catch((e: unknown) => e)) as GeneratorError;
    expect(error).toBeInstanceOf(GeneratorError);
    expect(error.retryable).toBe(false);
    expect(error.message).not.toContain(FAKE_KEY);
  });

  it('refuses an answer cut at the token cap', async () => {
    const generateContent = jest.fn(() =>
      Promise.resolve({ text: '{"html":"<p', candidates: [{ finishReason: 'MAX_TOKENS' }] }),
    );
    const generator = new GeminiDesignGenerator({ models: { generateContent } } as never, 'm');
    await expect(generator.generate(INPUT)).rejects.toThrow('Gemini stopped early (MAX_TOKENS)');
  });
});

describe('createDesignGenerator', () => {
  const config = (values: Record<string, string | undefined>) =>
    ({ get: (key: string) => values[key] }) as unknown as ConfigService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('uses the stub without a key or with SITE_GENERATOR=stub', () => {
    expect(createDesignGenerator(config({})).name).toBe('stub');
    expect(
      createDesignGenerator(config({ GEMINI_API_KEY: FAKE_KEY, SITE_GENERATOR: 'stub' })).name,
    ).toBe('stub');
  });

  it('uses Gemini with GEMINI_DESIGN_MODEL, else gemini-3.5-flash, and never logs the key', () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const byDefault = createDesignGenerator(config({ GEMINI_API_KEY: FAKE_KEY }));
    expect(byDefault).toMatchObject({ name: 'gemini', model: DEFAULT_GEMINI_DESIGN_MODEL });
    expect(DEFAULT_GEMINI_DESIGN_MODEL).toBe('gemini-3.5-flash');
    const chosen = createDesignGenerator(
      config({ GEMINI_API_KEY: FAKE_KEY, GEMINI_DESIGN_MODEL: ' gemini-x ' }),
    );
    expect(chosen.model).toBe('gemini-x');
    expect(JSON.stringify(log.mock.calls)).not.toContain(FAKE_KEY);
    expect(Object.values(byDefault)).not.toContain(FAKE_KEY);
  });
});

describe('parisDayStart', () => {
  it('is midnight in Paris, in winter (UTC+1) and in summer (UTC+2)', () => {
    expect(parisDayStart(new Date('2026-12-10T15:00:00Z')).toISOString()).toBe(
      '2026-12-09T23:00:00.000Z',
    );
    expect(parisDayStart(new Date('2026-07-01T23:30:00Z')).toISOString()).toBe(
      '2026-07-01T22:00:00.000Z',
    );
    // 00:30 in Paris is already the next day.
    expect(parisDayStart(new Date('2026-12-10T23:30:00Z')).toISOString()).toBe(
      '2026-12-10T23:00:00.000Z',
    );
  });
});

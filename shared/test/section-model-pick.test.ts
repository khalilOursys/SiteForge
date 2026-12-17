// Unit tests of the section models' pick (step 51, T102, decisions `section-models-ai` and
// `section-models-design`): what suits a site, the server's pick by site id and Gemini's answer
// checked. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PACK_TYPES,
  SECTION_MODEL_VARIANTS,
  STYLE_PRESETS,
  missingImageAlts,
  type SitePlanV2,
} from '../src/plan.js';
import { SECTORS } from '../src/sector.js';
import {
  SECTION_MODEL_FITS,
  pickSectionModels,
  sectionModelsOrPick,
  suitableSectionModels,
} from '../src/section-model-pick.js';

const types = ['hero', 'services'] as const;

describe('section model pick', () => {
  it('describes every model, and only the models', () => {
    for (const type of types) {
      assert.deepEqual(
        Object.keys(SECTION_MODEL_FITS[type]).sort(),
        [...SECTION_MODEL_VARIANTS[type]].sort(),
      );
    }
  });

  it('always offers at least one model, never a showcase-only one to a shop', () => {
    for (const type of types) {
      for (const style of STYLE_PRESETS) {
        for (const sector of SECTORS) {
          for (const pack of PACK_TYPES) {
            const list = suitableSectionModels(type, { style, sector, pack });
            assert.ok(list.length > 0, `${type} ${style} ${sector} ${pack}`);
            const fits = SECTION_MODEL_FITS[type] as Record<string, { showcaseOnly: boolean }>;
            if (pack === 'ecommerce') assert.ok(list.every((model) => !fits[model].showcaseOnly));
          }
        }
      }
    }
  });

  it('follows the style: minimaliste gets the sober models', () => {
    const list = suitableSectionModels('hero', {
      style: 'minimaliste',
      sector: 'advisory',
      pack: 'showcase',
    });
    assert.ok(list.includes('typo-minimal'));
    assert.ok(!list.includes('playful-blobs'));
  });

  it('picks by site id: the same site keeps its pick, sites of one sector differ', () => {
    const input = { style: 'moderne', sector: 'general', pack: 'showcase' } as const;
    const a = pickSectionModels({ ...input, siteId: 'site-1' });
    assert.deepEqual(pickSectionModels({ ...input, siteId: 'site-1' }), a);
    const heroes = new Set(
      Array.from(
        { length: 40 },
        (_, i) => pickSectionModels({ ...input, siteId: `site-${i}` }).hero,
      ),
    );
    assert.ok(heroes.size > 1);
    for (const hero of heroes) assert.ok(suitableSectionModels('hero', input).includes(hero));
  });

  it("keeps Gemini's known answer and picks for the rest", () => {
    const input = { siteId: 's', style: 'chaleureux', sector: 'food', pack: 'showcase' } as const;
    const fallback = pickSectionModels(input);
    assert.deepEqual(sectionModelsOrPick({ hero: 'split-image', services: 'cards-grid' }, input), {
      hero: 'split-image',
      services: 'cards-grid',
      fromAnswer: ['hero', 'services'],
    });
    assert.deepEqual(sectionModelsOrPick({ hero: 'sticky-split', services: 'nope' }, input), {
      ...fallback,
      fromAnswer: [],
    });
    assert.deepEqual(sectionModelsOrPick('not json', input), { ...fallback, fromAnswer: [] });
  });

  it('asks the alt text of a services item picture before publishing', () => {
    const plan = {
      pages: [
        {
          slug: 'accueil',
          title: 'Accueil',
          sections: [
            {
              id: 's',
              type: 'services',
              content: {
                title: 'Services',
                intro: '',
                items: [
                  { title: 'A', description: 'a', priceHint: '' },
                  {
                    title: 'B',
                    description: 'b',
                    priceHint: '',
                    image: '/api/files/x.png',
                    imageAlt: ' ',
                  },
                ],
              },
            },
          ],
        },
      ],
    } as unknown as Pick<SitePlanV2, 'pages'>;
    assert.deepEqual(missingImageAlts(plan), ['services']);
    (plan.pages[0].sections[0].content as { items: { imageAlt?: string }[] }).items[1].imageAlt =
      'Une photo';
    assert.deepEqual(missingImageAlts(plan), []);
  });
});

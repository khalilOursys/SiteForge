// Unit tests of the custom designs' shared rules (step 37, T071): request schemas, size limits,
// the blocks a design may write, the French labels. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DESIGN_BRIEF_MAX_LENGTH,
  DESIGN_CSS_MAX_BYTES,
  DESIGN_DEFINES,
  DESIGN_HTML_MAX_BYTES,
  designActivateSchema,
  designLabel,
  designNeedsConfirmation,
  designRequestSchema,
  designSizeProblems,
  FREE_CUSTOM_DESIGNS,
  freeDesignsUsedLabel,
  utf8Bytes,
} from '../src/design.js';
import { TEMPLATE_DEFINES, TEMPLATE_FRAGMENTS } from '../src/site-template.js';

describe('custom designs (T071)', () => {
  it('accepts a request without a wish, and trims a blank wish to null', () => {
    assert.deepEqual(designRequestSchema.parse({}), { brief: null, confirm: false });
    assert.deepEqual(designRequestSchema.parse({ brief: '   ', confirm: true }), {
      brief: null,
      confirm: true,
    });
    assert.equal(
      designRequestSchema.parse({ brief: ' Plus moderne, tons sombres ' }).brief,
      'Plus moderne, tons sombres',
    );
  });

  it('refuses a wish over the limit and a confirm that is not a boolean', () => {
    const long = designRequestSchema.safeParse({ brief: 'a'.repeat(DESIGN_BRIEF_MAX_LENGTH + 1) });
    assert.equal(long.success, false);
    assert.match(long.error!.issues[0].message, /300 caractères/);
    assert.equal(designRequestSchema.safeParse({ confirm: 'yes' }).success, false);
    assert.equal(
      designRequestSchema.safeParse({ brief: 'a'.repeat(DESIGN_BRIEF_MAX_LENGTH) }).success,
      true,
    );
  });

  it('activates a design by id or goes back to the standard template with null', () => {
    const id = '6f1c2b1e-8a4d-4c1e-9a55-0d7b3c2e1f00';
    assert.deepEqual(designActivateSchema.parse({ designId: id }), { designId: id });
    assert.deepEqual(designActivateSchema.parse({ designId: null }), { designId: null });
    assert.equal(designActivateSchema.safeParse({ designId: '../x' }).success, false);
    assert.equal(designActivateSchema.safeParse({}).success, false);
  });

  it('checks the sizes in UTF-8 bytes', () => {
    assert.deepEqual(designSizeProblems('<p>x</p>', ''), []);
    assert.deepEqual(designSizeProblems('  ', ''), ['Empty index.html']);
    assert.equal(designSizeProblems('é'.repeat(DESIGN_HTML_MAX_BYTES / 2 + 1), '').length, 1);
    assert.equal(designSizeProblems('<p>x</p>', 'a'.repeat(DESIGN_CSS_MAX_BYTES + 1)).length, 1);
  });

  it('lets a design write only showcase blocks the standard template knows', () => {
    for (const name of DESIGN_DEFINES) {
      assert.ok(
        TEMPLATE_DEFINES.includes(name) || TEMPLATE_FRAGMENTS.includes(name),
        `${name} is a define of the standard template`,
      );
    }
    for (const shopPage of ['listing', 'product', 'cart', 'checkout', 'login', 'account']) {
      assert.ok(!DESIGN_DEFINES.includes(shopPage), `${shopPage} stays the standard one`);
    }
  });

  it('asks for a confirmation from the 4th design and labels the count in French', () => {
    assert.equal(designNeedsConfirmation(FREE_CUSTOM_DESIGNS - 1), false);
    assert.equal(designNeedsConfirmation(FREE_CUSTOM_DESIGNS), true);
    assert.equal(freeDesignsUsedLabel(0), '0 design gratuit utilisé sur 3');
    assert.equal(freeDesignsUsedLabel(1), '1 design gratuit utilisé sur 3');
    assert.equal(freeDesignsUsedLabel(2), '2 designs gratuits utilisés sur 3');
    assert.equal(freeDesignsUsedLabel(7), '3 designs gratuits utilisés sur 3');
    assert.equal(designLabel(2), 'Design IA n°\u00a02');
  });
});

describe('utf8Bytes', () => {
  it('counts UTF-8 bytes like an encoder', () => {
    for (const text of ['', 'abc', 'é', '€', '😀', 'a€😀é']) {
      assert.equal(utf8Bytes(text), Buffer.byteLength(text, 'utf8'), text);
    }
  });
});

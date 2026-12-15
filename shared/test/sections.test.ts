// Unit tests of the section management rules (step 21, T043; decisions `section-one-per-type`,
// `section-order`). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addableSectionTypes,
  defaultSectionContent,
  insertIndexOf,
  isAddableSectionType,
  moveSection,
  newSection,
  sectionContentSchemas,
  sectionDeleteError,
  SECTION_MESSAGES,
  sectionOrderError,
  SECTION_TYPES,
} from '../src/index.js';

const page = [
  { id: 'h', type: 'hero' },
  { id: 'a', type: 'about' },
  { id: 's', type: 'services' },
  { id: 'f', type: 'footer' },
] as const;

describe('section management rules', () => {
  it('offers only the types the page lacks, never the footer', () => {
    assert.deepEqual(addableSectionTypes(page), ['contact']);
    assert.deepEqual(addableSectionTypes([]), ['hero', 'about', 'services', 'contact']);
    assert.equal(isAddableSectionType('footer'), false);
    assert.equal(isAddableSectionType('gallery-xyz'), false);
    assert.equal(isAddableSectionType('about'), true);
  });

  it('gives every type a starting content its schema accepts', () => {
    for (const type of SECTION_TYPES) {
      const content = defaultSectionContent(type, { businessName: 'Atelier Rose', tagline: '' });
      assert.equal(sectionContentSchemas[type].safeParse(content).success, true, type);
    }
    // A blank name still gives a valid hero title.
    const hero = defaultSectionContent('hero', { businessName: '  ' });
    assert.equal(sectionContentSchemas.hero.safeParse(hero).success, true);
    assert.deepEqual(newSection('services', 'x', { businessName: 'A' }).variant, 'cards');
  });

  it('inserts before the footer, or at the end without one', () => {
    assert.equal(insertIndexOf(page), 3);
    assert.equal(insertIndexOf(page.slice(0, 2)), 2);
  });

  it('checks a new order: every id once, the footer last', () => {
    assert.equal(sectionOrderError(page, ['s', 'h', 'a', 'f']), null);
    assert.equal(sectionOrderError(page, ['s', 'h', 'a']), SECTION_MESSAGES.badOrder);
    assert.equal(sectionOrderError(page, ['s', 's', 'a', 'f']), SECTION_MESSAGES.badOrder);
    assert.equal(sectionOrderError(page, ['s', 'x', 'a', 'f']), SECTION_MESSAGES.badOrder);
    assert.equal(sectionOrderError(page, ['f', 's', 'h', 'a']), SECTION_MESSAGES.footerFixed);
  });

  it('never deletes the footer nor the last section besides it', () => {
    assert.equal(sectionDeleteError(page, 'a'), null);
    assert.equal(sectionDeleteError(page, 'f'), SECTION_MESSAGES.footerFixed);
    assert.equal(sectionDeleteError(page.slice(2), 's'), SECTION_MESSAGES.lastSection);
  });

  it('moves a section one place, never past the footer', () => {
    assert.deepEqual(
      moveSection(page, 0, 1)?.map((s) => s.id),
      ['a', 'h', 's', 'f'],
    );
    assert.deepEqual(
      moveSection(page, 2, -1)?.map((s) => s.id),
      ['h', 's', 'a', 'f'],
    );
    assert.equal(moveSection(page, 0, -1), null);
    assert.equal(moveSection(page, 2, 1), null);
    assert.equal(moveSection(page, 3, -1), null);
  });
});

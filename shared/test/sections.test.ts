// Unit tests of the section management rules (step 21, T043; decisions `section-one-per-type`,
// `section-order`). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addableSectionTypes,
  defaultSectionContent,
  defaultWeek,
  frenchTime,
  groupedWeek,
  hasOpenDay,
  mapLinks,
  todayIndex,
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
    assert.deepEqual(addableSectionTypes(page), ['gallery', 'hours', 'map', 'contact']);
    assert.deepEqual(addableSectionTypes([]), [
      'hero',
      'about',
      'services',
      'gallery',
      'hours',
      'map',
      'contact',
    ]);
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

describe('opening hours helpers (step 21, T044)', () => {
  it('writes times and groups the week the French way', () => {
    assert.equal(frenchTime('09:00'), '9 h');
    assert.equal(frenchTime('12:30'), '12 h 30');
    const week = defaultWeek();
    assert.deepEqual(groupedWeek(week), [
      { days: 'Lun – Sam', hours: '9 h – 12 h 30, 14 h – 19 h' },
      { days: 'Dim', hours: 'Fermé' },
    ]);
    assert.equal(hasOpenDay(week), true);
    assert.equal(hasOpenDay(week.map(() => ({ closed: false, ranges: [] }))), false);
  });

  it('finds today in Paris time, Monday first', () => {
    assert.equal(todayIndex(new Date('2026-12-14T12:00:00Z')), 0); // Monday
    assert.equal(todayIndex(new Date('2026-12-20T23:30:00Z')), 0); // Monday 00:30 in Paris
    assert.equal(todayIndex(new Date('2026-12-20T12:00:00Z')), 6); // Sunday
  });

  it('starts the map from the contact address', () => {
    const map = defaultSectionContent('map', {
      businessName: 'A',
      address: '1 rue X, 75001 Paris',
    });
    assert.equal(map.address, '1 rue X, 75001 Paris');
    assert.equal(
      defaultSectionContent('map', { businessName: 'A' }).address,
      'Adresse à compléter',
    );
    assert.equal(mapLinks('a b').osm, 'https://www.openstreetmap.org/search?query=a%20b');
  });
});

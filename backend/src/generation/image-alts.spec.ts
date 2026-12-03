import { findSection, missingImageAlts } from '@siteforge/shared';
import { v2Sample } from '../../test/plan-fixtures';
import { fillMissingImageAlts } from './generation.service';

describe('image text alternatives (step 18, T025)', () => {
  it('fills a blank hero or about imageAlt from the title and business name', () => {
    const plan = v2Sample();
    const hero = findSection(plan, 'hero')!;
    const about = findSection(plan, 'about')!;
    hero.content.imageAlt = '';
    about.content.imageAlt = '   ';
    fillMissingImageAlts(plan, 'Boulangerie Martin');
    expect(hero.content.imageAlt).toBe(
      hero.content.title.includes('Boulangerie Martin')
        ? hero.content.title
        : `${hero.content.title} — Boulangerie Martin`,
    );
    expect(about.content.imageAlt).toBe(`${about.content.title} — Boulangerie Martin`);
  });

  it('keeps an imageAlt the generator wrote', () => {
    const plan = v2Sample();
    findSection(plan, 'hero')!.content.imageAlt = 'Pains au levain sur une planche';
    fillMissingImageAlts(plan, 'Boulangerie Martin');
    expect(findSection(plan, 'hero')!.content.imageAlt).toBe('Pains au levain sur une planche');
  });

  it('lists the sections whose uploaded image has no imageAlt', () => {
    const plan = v2Sample();
    const hero = findSection(plan, 'hero')!;
    const about = findSection(plan, 'about')!;
    hero.content.image = '';
    hero.content.imageAlt = '';
    about.content.image = '/api/files/images/x.png';
    about.content.imageAlt = '';
    expect(missingImageAlts(plan)).toEqual(['about']);
    about.content.imageAlt = 'L’équipe';
    expect(missingImageAlts(plan)).toEqual([]);
  });
});

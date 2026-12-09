// Unit tests of the FAQ and the legal page's company details (step 38, T081): grouping, schemas,
// field rules and normalisation. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FAQ_DEFAULT_TOPIC, faqGroups, type FaqItem } from '../src/faq.js';
import { faqSchema, legalInfoSchema, planJsonSchema, sitePlanSchema } from '../src/plan.js';
import {
  formatSiret,
  isValidSiret,
  LEGAL_MESSAGES,
  legalFieldError,
  normalizeLegalInfo,
} from '../src/site-legal.js';

const q = (topic: string, question: string): FaqItem => ({ topic, question, answer: 'Oui.' });

describe('FAQ (T081)', () => {
  it('groups the questions by topic, in the order topics first appear', () => {
    const groups = faqGroups([
      q('Commandes', 'A ?'),
      q('Contact', 'B ?'),
      q(' commandes ', 'C ?'),
      q('', 'D ?'),
    ]);
    assert.deepEqual(
      groups.map((g) => [g.title, g.items.map((i) => i.question)]),
      [
        ['Commandes', ['A ?', 'C ?']],
        ['Contact', ['B ?']],
        [FAQ_DEFAULT_TOPIC, ['D ?']],
      ],
    );
  });

  it('accepts 1 to 12 questions with every field filled in', () => {
    assert.ok(faqSchema.safeParse([q('T', 'Q ?')]).success);
    assert.ok(!faqSchema.safeParse([]).success);
    assert.ok(!faqSchema.safeParse(Array.from({ length: 13 }, () => q('T', 'Q ?'))).success);
    assert.ok(!faqSchema.safeParse([{ topic: 'T', question: 'Q ?', answer: ' ' }]).success);
    assert.ok(!faqSchema.safeParse([{ ...q('T', 'Q ?'), answer: 'x'.repeat(601) }]).success);
  });

  it('is asked of the AI, the legal details never are', () => {
    const schema = planJsonSchema as { properties: Record<string, unknown>; required: string[] };
    assert.ok(schema.required.includes('faq'));
    assert.ok(!('legal' in schema.properties));
  });
});

describe('legal details (T081)', () => {
  it('checks the SIRET checksum (La Poste’s too)', () => {
    assert.ok(isValidSiret('73282932000074'));
    assert.ok(isValidSiret('35600000049837'));
    assert.ok(!isValidSiret('73282932000075'));
    assert.ok(!isValidSiret('7328293200007'));
    assert.equal(formatSiret('73282932000074'), '732 829 320 00074');
  });

  it('gives one French message per bad field, nothing for an empty one', () => {
    assert.equal(legalFieldError('siret', ''), null);
    assert.equal(legalFieldError('siret', '732 829 320 00074'), null);
    assert.equal(legalFieldError('siret', '732.829.320-00074'), null);
    assert.equal(legalFieldError('siret', '1234'), LEGAL_MESSAGES.siretFormat);
    assert.equal(legalFieldError('siret', '73282932000075'), LEGAL_MESSAGES.siretChecksum);
    assert.equal(legalFieldError('vatNumber', 'fr 12 732 829 320'), null);
    assert.equal(legalFieldError('vatNumber', 'BE0123456789'), LEGAL_MESSAGES.vatNumber);
    assert.equal(legalFieldError('director', 'x'.repeat(81)), LEGAL_MESSAGES.tooLong(80));
  });

  it('normalises what is stored and leaves out the empty fields', () => {
    const legal = normalizeLegalInfo({
      legalForm: 'sas',
      siret: ' 732 829 320 00074 ',
      vatNumber: 'fr12 732829320',
      director: '  Camille   Martin ',
      registration: '',
    });
    assert.deepEqual(legal, {
      legalForm: 'sas',
      siret: '73282932000074',
      vatNumber: 'FR12732829320',
      director: 'Camille Martin',
    });
    assert.ok(legalInfoSchema.safeParse(legal).success);
    assert.equal(normalizeLegalInfo({ siret: ' ', director: '' }), null);
    assert.ok(!legalInfoSchema.safeParse({ siret: '732 829 320 00074' }).success);
    assert.ok(!legalInfoSchema.safeParse({ legalForm: 'gmbh' }).success);
  });

  it('is part of a stored plan, which stays valid without it', () => {
    const plan = {
      version: 2,
      businessName: 'Atelier',
      tagline: '',
      palette: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#f59e0b' },
      pages: [
        {
          slug: 'accueil',
          title: 'Accueil',
          sections: [{ id: 'footer', type: 'footer', content: { text: '' } }],
        },
      ],
    };
    assert.ok(sitePlanSchema.safeParse(plan).success);
    assert.ok(
      sitePlanSchema.safeParse({ ...plan, legal: { director: 'Camille' }, faq: [q('T', 'Q ?')] })
        .success,
    );
  });
});

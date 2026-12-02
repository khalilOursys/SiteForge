import { legacyPlanToV2, type LegacySitePlan, type SitePlanV2 } from '@siteforge/shared';

// Sample plans shared by the plan unit tests and e2e tests.

/** A v1 plan as the prototype's mock generator stores it in localStorage. */
export function legacySample(): LegacySitePlan {
  return {
    businessName: 'Boulangerie Martin',
    tagline: 'Le bon pain du quartier',
    palette: { primary: '#1f2937', secondary: '#f3f4f6', accent: '#d97706' },
    meta: {
      generatedAt: '2026-12-02T10:00:00.000Z',
      pack: 'vitrine',
      style: 'chaleureux',
      usedLogo: false,
      source: 'mock-generator-v1',
    },
    pages: {
      accueil: {
        title: 'Boulangerie Martin',
        subtitle: 'Pains et viennoiseries faits maison',
        ctaLabel: 'Nous contacter',
        image: '',
        imageAlt: 'Illustration principale de Boulangerie Martin',
        highlights: [
          { title: 'Fait maison', text: 'Tout est pétri sur place.' },
          { title: 'Local', text: 'Farines de la région.' },
        ],
      },
      apropos: {
        title: 'Notre histoire',
        story: 'Depuis 1998, la famille Martin…',
        image: 'https://example.com/equipe.jpg',
        imageAlt: 'L’équipe de la boulangerie',
        values: [{ title: 'Qualité', text: 'Des ingrédients choisis.' }],
      },
      services: {
        title: 'Nos produits',
        intro: 'Chaque jour au fournil :',
        items: [
          { title: 'Pain de campagne', description: 'Levain naturel.', priceHint: 'Dès 3 €' },
          { title: 'Croissants', description: 'Pur beurre.', priceHint: '' },
        ],
      },
      contact: {
        title: 'Nous trouver',
        intro: 'Passez nous voir.',
        address: '12 rue du Four, 69001 Lyon',
        phone: '04 72 00 00 00',
        email: 'contact@boulangerie-martin.fr',
        hours: 'Mar–Dim 7h–19h',
      },
    },
  };
}

export function v2Sample(): SitePlanV2 {
  return legacyPlanToV2(legacySample());
}

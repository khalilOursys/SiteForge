import {
  SECTION_MODEL_VARIANTS,
  isSectionModel,
  type PackType,
  type SectionModel,
  type SectionModelType,
  type StylePreset,
} from './plan.js';
import type { Sector } from './sector.js';

/**
 * What suits each section model (step 51, T102, decisions `section-models-ai` and
 * `section-models-design`): read from the models' `manifest.json` (`docs/section-models/`) and
 * mapped to the step 4 styles and the platform's sectors as proposed in
 * `docs/steps/site-design-plan.md` « Étape 51 »: manifest style moderne → moderne, ludique →
 * moderne and chaleureux, chaleureux → chaleureux, luxe → editorial, sobre → minimaliste;
 * restaurant → food, mode → fashion, artisan → craft, beaute → beauty, conseil and immobilier →
 * advisory, sante-bien-etre → health, commerce → general, `*` → every sector. `showcaseOnly`: the
 * manifest's packs are VITRINE only. `description`: the manifest's French one, for Gemini.
 */
interface ModelFit {
  styles: readonly StylePreset[];
  /** Empty: every sector. */
  sectors: readonly Sector[];
  showcaseOnly: boolean;
  description: string;
}

const M = 'moderne';
const E = 'editorial';
const C = 'chaleureux';
const N = 'minimaliste';

export const SECTION_MODEL_FITS: {
  [T in SectionModelType]: Record<SectionModel<T>, ModelFit>;
} = {
  hero: {
    'arch-showcase': {
      styles: [C, E],
      sectors: ['beauty', 'health', 'food', 'craft', 'fashion'],
      showcaseOnly: false,
      description:
        'Mise en page chaleureuse avec visuel découpé en arche architecturale à gauche et contenu éditorial équilibré à droite.',
    },
    'bento-mosaic': {
      styles: [M, C],
      sectors: ['general', 'fashion', 'advisory', 'craft'],
      showcaseOnly: false,
      description:
        'Grille bento structurée en tuiles distinctes séparant le bloc éditorial, la tuile d’action colorée et la vitrine visuelle sur toute la hauteur.',
    },
    'centered-gradient': {
      styles: [M, C],
      sectors: ['advisory', 'general', 'fashion', 'health'],
      showcaseOnly: false,
      description:
        'Composition verticale centrée sur un fond dégradé aux couleurs principales avec appel à l’action contrasté et aperçu visuel en dessous.',
    },
    'diagonal-split': {
      styles: [M, C],
      sectors: ['general', 'craft', 'advisory'],
      showcaseOnly: false,
      description:
        'Division dynamique en deux moitiés séparées par une découpe diagonale sur grand écran, alliant zone de texte structurée et visuel plein cadre.',
    },
    'editorial-framed': {
      styles: [E, N],
      sectors: ['fashion', 'beauty', 'advisory', 'craft'],
      showcaseOnly: true,
      description:
        'Mise en page magazine haut de gamme avec titre monumental pleine largeur au-dessus d’un bandeau divisé entre texte à gauche et portrait encadré à droite.',
    },
    'floating-card': {
      styles: [C, M],
      sectors: ['food', 'craft', 'health', 'advisory'],
      showcaseOnly: false,
      description:
        'Composition en couches avec un grand bandeau visuel en arrière-plan chevauché par une carte de contenu lumineuse ancrée en bas à gauche.',
    },
    'fullbleed-overlay': {
      styles: [E, C],
      sectors: ['food', 'advisory', 'fashion', 'beauty'],
      showcaseOnly: false,
      description:
        'Bannière immersive pleine largeur où l’image occupe tout le fond sous un voile progressif avec le contenu ancré en bas à gauche.',
    },
    'playful-blobs': {
      styles: [M, C],
      sectors: ['general', 'food', 'craft', 'health', 'beauty'],
      showcaseOnly: false,
      description:
        'Mise en page dynamique avec visuel incliné entouré de formes géométriques colorées à gauche et texte rythmé avec bouton à ombre franche à droite.',
    },
    'split-image': {
      styles: [M, N],
      sectors: [],
      showcaseOnly: false,
      description:
        'Mise en page asymétrique en deux colonnes avec texte aligné à gauche et visuel encadré sur fond décalé à droite.',
    },
    'typo-minimal': {
      styles: [N, E],
      sectors: ['advisory', 'craft', 'fashion'],
      showcaseOnly: true,
      description:
        'Composition suisse très aérée dominée par une grande typographie, une barre d’action horizontale et un ruban panoramique épuré en pied de section.',
    },
  },
  services: {
    'alternating-rows': {
      styles: [C, E],
      sectors: ['craft', 'food', 'advisory', 'health'],
      showcaseOnly: false,
      description:
        'Présentation narrative en rangées pleines alternant visuel à gauche puis à droite pour valoriser chaque service ou savoir-faire en détail.',
    },
    'arch-gallery': {
      styles: [C, E],
      sectors: ['beauty', 'health', 'food', 'craft', 'fashion'],
      showcaseOnly: false,
      description:
        'Présentation douce et raffinée en colonnes où chaque élément est coiffé d’un médaillon visuel en arche avec texte centré en dessous.',
    },
    'bento-asymmetric': {
      styles: [M, C],
      sectors: ['general', 'fashion', 'advisory', 'craft'],
      showcaseOnly: false,
      description:
        'Grille modulaire aux tuiles de largeurs variées mettant en valeur le premier atout sur fond coloré et les suivants sur fond clair.',
    },
    'cards-grid': {
      styles: [M, N],
      sectors: [],
      showcaseOnly: false,
      description:
        'En-tête centré suivi d’une grille de cartes avec barre d’accent, vignette optionnelle et texte structuré.',
    },
    'gradient-showcase': {
      styles: [M, C],
      sectors: ['general', 'advisory', 'health', 'fashion'],
      showcaseOnly: false,
      description:
        'Section pleine largeur sur dégradé aux couleurs du thème accueillant des cartes translucides contrastées pour un rendu moderne et marquant.',
    },
    'horizontal-carousel': {
      styles: [M, C],
      sectors: ['fashion', 'food', 'beauty', 'general'],
      showcaseOnly: false,
      description:
        'Rangée défilable horizontalement présentant chaque élément dans une grande carte illustrée, adaptée au mobile et à la boutique.',
    },
    'minimal-table': {
      styles: [N, E],
      sectors: ['fashion', 'beauty', 'advisory'],
      showcaseOnly: true,
      description:
        'Mise en page minimaliste inspirée du design suisse en lignes pleines largeur sans cartes, structurées par des filets fins et une typographie sobre.',
    },
    'numbered-steps': {
      styles: [N, M],
      sectors: ['advisory', 'craft', 'health'],
      showcaseOnly: true,
      description:
        'Frise structurée en étapes numérotées reliées par un fil conducteur, verticale sur mobile et en colonnes alignées sur grand écran.',
    },
    'playful-stickers': {
      styles: [M, C],
      sectors: ['general', 'food', 'craft', 'beauty'],
      showcaseOnly: false,
      description:
        'Grille dynamique au style graphique affirmé avec cartes encadrées à ombres décalées, pastilles colorées alternées et formes décoratives en fond.',
    },
    'sticky-split': {
      styles: [N, E],
      sectors: ['advisory', 'craft', 'fashion'],
      showcaseOnly: true,
      description:
        'Deux colonnes avec titre et introduction fixes à gauche sur grand écran et liste numérotée aérée à droite.',
    },
  },
};

/** Sectors no manifest names: the style's models, with no sector filter. */
const UNLISTED_SECTORS: readonly Sector[] = ['sport', 'tourism', 'auto'];

export interface SectionModelPickInput {
  siteId: string;
  style: StylePreset;
  sector: Sector;
  pack: PackType;
}

export type SectionModelPick = { [T in SectionModelType]: SectionModel<T> };

/**
 * The models of `type` that suit a site, best first: the pack's (a shop never gets a showcase-only
 * model), then the style's and the sector's; each filter is dropped when nothing is left, so the
 * list is never empty. Gemini is given this list (decision `section-models-ai`).
 */
export function suitableSectionModels<T extends SectionModelType>(
  type: T,
  input: Omit<SectionModelPickInput, 'siteId'>,
): SectionModel<T>[] {
  const all = SECTION_MODEL_VARIANTS[type] as readonly SectionModel<T>[];
  const fits = SECTION_MODEL_FITS[type] as Record<SectionModel<T>, ModelFit>;
  const byPack = all.filter((model) => input.pack !== 'ecommerce' || !fits[model].showcaseOnly);
  const byStyle = byPack.filter((model) => fits[model].styles.includes(input.style));
  const pool = byStyle.length ? byStyle : byPack;
  if (UNLISTED_SECTORS.includes(input.sector)) return pool;
  const bySector = pool.filter(
    (model) => fits[model].sectors.length === 0 || fits[model].sectors.includes(input.sector),
  );
  return bySector.length ? bySector : pool;
}

/**
 * The server's pick of a site's hero and services models (decision `section-models-ai`): one of
 * `suitableSectionModels()` chosen by a hash of the site id, so the sites of one sector differ.
 * Used by the stub and whenever Gemini's answer is missing or names an unknown model.
 */
export function pickSectionModels(input: SectionModelPickInput): SectionModelPick {
  const pick = <T extends SectionModelType>(type: T): SectionModel<T> => {
    const list = suitableSectionModels(type, input);
    return list[fnv1a(`${type}:${input.style}:${input.siteId}`) % list.length];
  };
  return { hero: pick('hero'), services: pick('services') };
}

/** Gemini's answer where it names known models, the server's pick for the rest. */
export function sectionModelsOrPick(
  answer: unknown,
  input: SectionModelPickInput,
): SectionModelPick & { fromAnswer: SectionModelType[] } {
  const fallback = pickSectionModels(input);
  const raw = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
  const fromAnswer: SectionModelType[] = [];
  const hero = isSectionModel('hero', raw.hero) ? raw.hero : fallback.hero;
  if (hero === raw.hero) fromAnswer.push('hero');
  const services = isSectionModel('services', raw.services) ? raw.services : fallback.services;
  if (services === raw.services) fromAnswer.push('services');
  return { hero, services, fromAnswer };
}

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// The layout recipe of a custom design (step 44 part A, T088, decision `design-recipe`). Six
// independent choices (header, hero, cards, section rhythm, shapes, mood: 5,760 combinations)
// replace step 43's six layout directions, so hundreds of shops of one sector get different
// designs. Each request gets the combination furthest from the recipes of the sector and pack's
// ready designs (`pickDesignRecipe()`); failed requests don't count. The recipe is saved on the
// design's row and sent to the AI as French lines (`designRecipeLines()`); the client's wish wins.
import { z } from 'zod';

/** One choice of an axis: its id (saved), its French label and the line the AI gets. */
export interface DesignRecipeOption {
  id: string;
  label: string;
  prompt: string;
}

/** One axis of the recipe. */
export interface DesignRecipeAxis {
  key: DesignRecipeKey;
  label: string;
  options: readonly DesignRecipeOption[];
}

export const DESIGN_RECIPE_KEYS = ['header', 'hero', 'card', 'rhythm', 'shapes', 'mood'] as const;
export type DesignRecipeKey = (typeof DESIGN_RECIPE_KEYS)[number];

/** A design's recipe: one option id per axis. */
export type DesignRecipe = Record<DesignRecipeKey, string>;

export const DESIGN_RECIPE_AXES: readonly DesignRecipeAxis[] = [
  {
    key: 'header',
    label: 'En-tête',
    options: [
      {
        id: 'centred',
        label: 'Logo centré au-dessus du menu',
        prompt:
          'logo centré sur sa propre ligne, le menu centré dessous ; les icônes (recherche, compte, panier) alignées à droite de la ligne du logo.',
      },
      {
        id: 'compact',
        label: 'Une ligne compacte',
        prompt:
          'une seule ligne basse : logo à gauche, menu au centre ou à droite, icônes au bout ; hauteur réduite.',
      },
      {
        id: 'split',
        label: 'Menu partagé',
        prompt:
          'logo au centre de la ligne, les liens du menu répartis de part et d’autre à partir de 1200 px (la moitié à gauche, le reste et les icônes à droite) ; sous 1200 px, le logo à gauche et le bouton de menu à droite.',
      },
      {
        id: 'side',
        label: 'Menu latéral',
        prompt:
          'à partir de 1200 px, l’en-tête devient une colonne fixe à gauche (logo en haut, menu vertical, icônes en bas, largeur de 240 à 280 px) et tout le contenu, pied de page compris, est décalé d’autant ; sous 1200 px, une barre compacte en haut avec le bouton de menu.',
      },
    ],
  },
  {
    key: 'hero',
    label: 'Héros',
    options: [
      {
        id: 'fullscreen',
        label: 'Plein écran',
        prompt:
          'image pleine largeur d’au moins 80vh, le titre et les boutons posés dessus sur un dégradé qui garantit le contraste, en bas à gauche.',
      },
      {
        id: 'split',
        label: 'Écran partagé',
        prompt:
          'deux moitiés côte à côte à partir de 768 px : le texte sur une surface de couleur unie, l’image de l’autre côté jusqu’au bord de l’écran ; empilées sur mobile.',
      },
      {
        id: 'type',
        label: 'Typographie géante',
        prompt:
          'le titre en très grande typographie (au moins 4,5rem sur grand écran) sur un fond uni, l’image plus petite, décalée à côté ou dessous comme un encart.',
      },
      {
        id: 'magazine',
        label: 'Encart magazine',
        prompt:
          'une grande image dans un cadre, le titre et les boutons dans un encart de couleur qui la chevauche en partie, comme une couverture de magazine.',
      },
      {
        id: 'mosaic',
        label: 'Mosaïque',
        prompt:
          'le texte à côté d’une mosaïque de 3 ou 4 images de tailles différentes (les images du héros et des sections, ou des produits sur une boutique), en grille asymétrique ; la mosaïque passe sous le texte sur mobile.',
      },
      {
        id: 'slider',
        label: 'Diaporama',
        prompt:
          'un diaporama pleine largeur (data-sf="slider") de toutes les diapositives du héros, avec des flèches et des points bien visibles, le texte de chaque diapositive dans un panneau translucide.',
      },
    ],
  },
  {
    key: 'card',
    label: 'Cartes',
    options: [
      {
        id: 'overlay',
        label: 'Photo et texte en surimpression',
        prompt:
          'l’image remplit la carte, le nom et le prix (ou le titre) posés dessus en bas sur un dégradé sombre, texte clair.',
      },
      {
        id: 'bordered',
        label: 'Carte bordée',
        prompt:
          'carte sur la surface de la page avec une bordure fine de --sf-line, l’image en haut avec une marge intérieure, le texte et le bouton dessous.',
      },
      {
        id: 'bleed',
        label: 'Image bord à bord',
        prompt:
          'sans fond ni bordure : l’image bord à bord en grand format (4:5), le nom et le prix en dessous, alignés à gauche, très sobres.',
      },
      {
        id: 'list',
        label: 'Liste avec un grand prix',
        prompt:
          'en lignes horizontales : une petite image carrée à gauche, le nom et la description au centre, le prix en grand à droite ; séparées par des filets ; en grille de deux colonnes sur grand écran.',
      },
      {
        id: 'polaroid',
        label: 'Polaroïd',
        prompt:
          'carte blanche ou claire avec une large marge autour de l’image et une bande plus haute dessous pour le texte, une ombre douce, légèrement inclinée (rotate de -1 à 1deg, droite au survol).',
      },
    ],
  },
  {
    key: 'rhythm',
    label: 'Rythme des sections',
    options: [
      {
        id: 'alternating',
        label: 'Alterné',
        prompt:
          'les sections avec une image alternent image à gauche puis à droite ; le texte et l’image côte à côte à partir de 768 px.',
      },
      {
        id: 'bands',
        label: 'Bandeaux de couleur',
        prompt:
          'chaque section est un bandeau plein qui change de fond (surface, surface alternative, et une ou deux sections sur une couleur de la palette avec des textes adaptés au contraste).',
      },
      {
        id: 'column',
        label: 'Colonne centrée',
        prompt:
          'textes dans une colonne étroite centrée (720 px au plus), titres centrés, beaucoup d’espace entre les sections ; seules les images et les grilles débordent de la colonne.',
      },
      {
        id: 'asymmetric',
        label: 'Grille asymétrique',
        prompt:
          'grille asymétrique sur grand écran : titres dans une colonne étroite à gauche (un tiers), contenu dans la colonne large à droite ; certaines images décalées ou débordantes.',
      },
    ],
  },
  {
    key: 'shapes',
    label: 'Formes',
    options: [
      {
        id: 'sharp',
        label: 'Angles nets',
        prompt:
          'angles nets (border-radius de 0 à 4 px) sur les cartes, images, champs et boutons, filets fins, ombres très légères ; l’élégance vient de la typographie et de l’espace.',
      },
      {
        id: 'soft',
        label: 'Arrondis doux',
        prompt:
          'coins arrondis de 12 à 24 px sur les cartes, images, fenêtres et champs ; boutons aux coins de 12 px.',
      },
      {
        id: 'pill',
        label: 'Pilules',
        prompt:
          'tout en pilules et grands arrondis : boutons, badges, champs et onglets en border-radius: 999px, cartes et images aux coins de 24 à 32 px.',
      },
      {
        id: 'slanted',
        label: 'Bords en biais',
        prompt:
          'des bords en biais : le bas du héros et de un ou deux bandeaux coupé en diagonale (clip-path: polygon, le contenu jamais coupé, une marge intérieure suffisante), coins de 8 px ailleurs.',
      },
    ],
  },
  {
    key: 'mood',
    label: 'Ambiance',
    options: [
      {
        id: 'light',
        label: 'Claire',
        prompt: 'fond de page clair (blanc ou presque blanc), textes foncés.',
      },
      {
        id: 'dark',
        label: 'Foncée',
        prompt:
          'fond de page foncé (--sf-surface entre #0f0f12 et #22242a, ou un foncé teinté de la palette), textes clairs, cartes un peu plus claires que le fond ; contrastes vérifiés partout, parties de la plateforme comprises.',
      },
      {
        id: 'colour',
        label: 'Surface colorée',
        prompt:
          'fond de page nettement coloré mais clair (une teinte pâle tirée de la palette, en hexadécimal), sections et cartes sur des teintes voisines, textes foncés.',
      },
    ],
  },
];

/** The number of combinations (4 × 6 × 5 × 4 × 4 × 3 = 5,760). */
export const DESIGN_RECIPE_COUNT = DESIGN_RECIPE_AXES.reduce(
  (n, axis) => n * axis.options.length,
  1,
);

const optionIds = (key: DesignRecipeKey): [string, ...string[]] =>
  DESIGN_RECIPE_AXES.find((axis) => axis.key === key)!.options.map((option) => option.id) as [
    string,
    ...string[],
  ];

/** A saved recipe (`site_design.recipe`); rows with another shape are ignored. */
export const designRecipeSchema = z.object({
  header: z.enum(optionIds('header')),
  hero: z.enum(optionIds('hero')),
  card: z.enum(optionIds('card')),
  rhythm: z.enum(optionIds('rhythm')),
  shapes: z.enum(optionIds('shapes')),
  mood: z.enum(optionIds('mood')),
});

/** The recipe's number, 0 to `DESIGN_RECIPE_COUNT` - 1 (mixed radix, header first). */
export function designRecipeCode(recipe: DesignRecipe): number {
  let code = 0;
  for (const axis of DESIGN_RECIPE_AXES) {
    const index = axis.options.findIndex((option) => option.id === recipe[axis.key]);
    if (index < 0) throw new Error(`Unknown ${axis.key} option: ${recipe[axis.key]}`);
    code = code * axis.options.length + index;
  }
  return code;
}

/** The recipe of a number (`designRecipeCode()`'s inverse). */
export function designRecipeFromCode(code: number): DesignRecipe {
  const digits = recipeDigits(code);
  const recipe = {} as DesignRecipe;
  DESIGN_RECIPE_AXES.forEach((axis, n) => {
    recipe[axis.key] = axis.options[digits[n]].id;
  });
  return recipe;
}

function recipeDigits(code: number): number[] {
  if (!Number.isInteger(code) || code < 0 || code >= DESIGN_RECIPE_COUNT) {
    throw new Error(`Recipe code out of range: ${code}`);
  }
  const digits: number[] = [];
  for (let n = DESIGN_RECIPE_AXES.length - 1; n >= 0; n--) {
    const size = DESIGN_RECIPE_AXES[n].options.length;
    digits[n] = code % size;
    code = Math.floor(code / size);
  }
  return digits;
}

/** How many axes differ between two recipes (0 to 6). */
export function designRecipeDistance(a: DesignRecipe, b: DesignRecipe): number {
  return DESIGN_RECIPE_KEYS.filter((key) => a[key] !== b[key]).length;
}

/** FNV-1a, for a stable tie-break by site. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The recipe for a new design (T088): the combination whose distance to the nearest recipe of
 * `used` (the sector and pack's ready designs, oldest first) is the largest, never one in
 * `siteUsed` (the site's own designs) while another remains. Ties: the values used least, then
 * those used longest ago, then a hash of `seed` (the site id), so the pick is deterministic. The
 * distances come from one breadth-first search over the 5,760 combinations (each has 20
 * neighbours), so a few thousand used recipes cost almost nothing.
 */
export function pickDesignRecipe(
  used: readonly DesignRecipe[],
  siteUsed: readonly DesignRecipe[] = [],
  seed = '',
): DesignRecipe {
  const axes = DESIGN_RECIPE_AXES;
  const sizes = axes.map((axis) => axis.options.length);
  // The place value of each axis in a code (header first).
  const weights = sizes.map((_, n) => sizes.slice(n + 1).reduce((w, size) => w * size, 1));

  const unseen = axes.length + 1;
  const distance = new Uint8Array(DESIGN_RECIPE_COUNT).fill(unseen);
  const queue = new Int32Array(DESIGN_RECIPE_COUNT);
  let tail = 0;
  const counts = sizes.map((size) => new Array<number>(size).fill(0));
  const lastUse = sizes.map((size) => new Array<number>(size).fill(-1));
  used.forEach((recipe, order) => {
    const code = designRecipeCode(recipe);
    recipeDigits(code).forEach((digit, n) => {
      counts[n][digit] += 1;
      lastUse[n][digit] = order;
    });
    if (distance[code] !== 0) {
      distance[code] = 0;
      queue[tail++] = code;
    }
  });
  for (let head = 0; head < tail; head++) {
    const code = queue[head];
    const digits = recipeDigits(code);
    for (let n = 0; n < axes.length; n++) {
      for (let value = 0; value < sizes[n]; value++) {
        if (value === digits[n]) continue;
        const next = code + (value - digits[n]) * weights[n];
        if (distance[next] === unseen) {
          distance[next] = distance[code] + 1;
          queue[tail++] = next;
        }
      }
    }
  }

  const excluded = new Set(siteUsed.map(designRecipeCode));
  if (excluded.size >= DESIGN_RECIPE_COUNT) excluded.clear();
  let best = -1;
  let bestKey: number[] = [];
  for (let code = 0; code < DESIGN_RECIPE_COUNT; code++) {
    if (excluded.has(code)) continue;
    const digits = recipeDigits(code);
    let count = 0;
    let recency = 0;
    digits.forEach((digit, n) => {
      count += counts[n][digit];
      recency += lastUse[n][digit] + 1;
    });
    // Smaller is better: the largest distance, then the least used, the least recent, the hash.
    const key = [-distance[code], count, recency, hash(`${seed}:${code}`)];
    if (best < 0 || compareKeys(key, bestKey) < 0) {
      best = code;
      bestKey = key;
    }
  }
  return designRecipeFromCode(best);
}

function compareKeys(a: number[], b: number[]): number {
  for (let n = 0; n < a.length; n++) {
    if (a[n] !== b[n]) return a[n] - b[n];
  }
  return 0;
}

/** The recipe as the French lines the AI gets, one per axis. */
export function designRecipeLines(recipe: DesignRecipe): string[] {
  return DESIGN_RECIPE_AXES.map((axis) => {
    const option = axis.options.find((candidate) => candidate.id === recipe[axis.key]);
    if (!option) throw new Error(`Unknown ${axis.key} option: ${recipe[axis.key]}`);
    return `- ${axis.label} (${option.label.toLowerCase()}) : ${option.prompt}`;
  });
}

/** A short French summary (`En-tête : Menu partagé · Héros : Mosaïque…`), for the admin and logs. */
export function designRecipeSummary(recipe: DesignRecipe): string {
  return DESIGN_RECIPE_AXES.map((axis) => {
    const option = axis.options.find((candidate) => candidate.id === recipe[axis.key]);
    return `${axis.label} : ${option?.label ?? recipe[axis.key]}`;
  }).join(' · ');
}

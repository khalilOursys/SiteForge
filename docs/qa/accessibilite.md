# Vérification d’accessibilité de base (T025)

Étape 18, partie B — 2026-12-02. Outils : Playwright et `@axe-core/playwright` 4.14 (décision
`ui-check-tool`), `npm run e2e`.

## Méthode

Les parcours de `e2e/layout.spec.ts` (voir `docs/qa/mobile-375.md`) passent aussi chaque écran à
axe, à 375 px et à 1280 px, soit 58 écrans : le créateur (accueil, compte, étapes 2 à 8 en vitrine
et en e-commerce, « Mes sites », pages légales) et les deux sites d’exemple publiés (vitrine ;
e-commerce avec boutique, catégorie, fiche produit, panier et confirmation de commande).

- Règles : WCAG 2.0 et 2.1, niveaux A et AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`), plus les
  bonnes pratiques d’axe (`best-practice` : ordre des titres, repères de page).
- axe tourne après un défilement complet de la page, une fois les animations jouées.
- **Critère de réussite** (le test échoue sinon) : aucune violation grave (`serious`) ni critique
  (`critical`) sur les écrans des sites d’exemple publiés (`v10-…`, `e10-…` à `e14-…`). Les écrans
  du créateur sont relevés de la même façon.
- **Contraste de la palette** : dans le parcours vitrine, l’étape 6 reçoit une couleur principale
  trop pâle (`#facc15`, 1,5:1 avec du texte blanc). L’éditeur doit afficher l’avertissement, et axe
  contrôle ensuite le site publié avec cette couleur.
- **Focus visible** (axe ne le vérifie pas) : sur « Mes sites » et sur le site vitrine publié, 12
  appuis sur Tab ; chaque élément atteint doit montrer un contour ou un anneau de focus, et le premier
  Tab du site publié doit atteindre le lien d’évitement.

`npx tsx e2e/summarize.ts [mobile-375|desktop-1280]` imprime le tableau axe du dernier passage.

## Avant corrections

Premier passage (WCAG A/AA seulement) :

| Règle | Impact | Où | Cause |
|---|---|---|---|
| `aria-required-children` | critique | site e-commerce, menu « Boutique » ouvert | `role="menu"` contenant des boutons qui ne sont pas des `menuitem` (boutons « Sous-catégories ») |
| `color-contrast` | grave | tous les écrans du créateur | bleu de marque `#0284c7` en texte de 12 px sur blanc : 4,09:1 (lien « Démo hors ligne », boutons) |
| `list` | grave | étape 1 (compte) | `<ol>` « Votre site en 8 étapes » dont les enfants sont des `<div>` animés |

Avec les bonnes pratiques ajoutées :

| Règle | Impact | Où |
|---|---|---|
| `landmark-one-main`, `region` | modéré | sites publiés : pas de `<main>`, contenu hors repères ; créateur : bandeau « Projet : … » hors repères |
| `heading-order` | modéré | étape 6 : `h3` directement après le `h1` |
| `empty-table-header` | mineur | étape 7 (tableau des produits) et panier : colonne d’actions sans en-tête |

Relevé aussi hors axe :

- Le contour de focus global (`#38bdf8` sur blanc) n’avait que 2,1:1, sous le minimum de 3:1 des
  éléments non textuels.
- Le rendu des sites utilisait les couleurs de la palette telles quelles : une couleur choisie à la
  main à l’étape 6 pouvait descendre sous 4,5:1. L’éditeur l’indiquait, mais le site ne corrigeait
  rien.
- Les textes alternatifs du logo et des images des sections étaient facultatifs, et le générateur
  pouvait renvoyer un `imageAlt` vide.

## Corrections

**Contraste**

- `renderablePalette()` (`frontend/src/lib/palette.ts`), appliquée par `GeneratedSiteView` (aperçu
  et site publié) : les couleurs principale et secondaire sont assombries juste assez pour atteindre
  4,5:1 sur `#f8fafc` (le fond clair le plus pâle du rendu, donc 4,5:1 au moins sur blanc, dans les
  deux sens : texte coloré sur blanc, texte blanc sur bouton coloré). L’accent, décoratif, est réglé
  à 3:1. La teinte est conservée. Exemple : `#facc15` devient `#876e0b` (4,92:1).
- Étape 6 : l’avertissement donne le contraste sur fond clair, le minimum, et la couleur que le site
  affichera (avec une pastille).
- Créateur : `#0284c7` → `#0369a1` (5,9:1), survol `#075985`. Contour de focus global `#0369a1` (5,9:1
  sur blanc). Sur l’accueil sombre (`.obsidian-stage`), il reste `#38bdf8` (environ 9:1 sur ce
  fond).
- Compteurs du menu Boutique `text-slate-400` (2,6:1) → `text-slate-600`.

**Textes alternatifs**

- Logo (étape 4) : obligatoire dès qu’un logo est envoyé (pré-rempli « Logo de … » à l’envoi), avec
  une aide et le message « Le texte alternatif du logo est obligatoire » au passage à l’étape 5.
- Images des sections (étape 6, onglet Images) : nouveau composant `SectionImageField`. Le champ
  devient obligatoire (`*`, `aria-invalid`, message) dès qu’une image est envoyée.
- Publication : la règle partagée `missingImageAlts()` (`shared/src/plan.ts`) liste les sections
  dont l’image n’a pas de texte alternatif. `POST /api/sites/:id/publish` répond 400
  (`PUBLISH_MESSAGES.imageAltRequired` / `logoAltRequired`) dans ce cas, comme un logo sans texte
  alternatif. L’étape 8 affiche « Textes alternatifs des images : À compléter » et désactive
  « Publier mon site » et « Republier ».
- Générateur : `fillMissingImageAlts()` (`backend/src/generation/generation.service.ts`) complète
  un `imageAlt` vide de l’accueil ou de « À propos » (titre de la section et nom de l’entreprise)
  avant l’enregistrement, quel que soit le modèle. Le prompt Gemini le demandait déjà.
- Les images produits gardent le nom du produit si le texte alternatif est vide (API, étape 12).

**Structure et ARIA**

- Menu « Boutique » des sites : modèle « disclosure » (`aria-expanded` + `aria-controls`) à la
  place de `role="menu"` / `menuitem`, qui imposait une navigation aux flèches non implémentée.
- Vignettes de la fiche produit : `aria-pressed` sur l’image affichée.
- Site publié (`standalone`) : le contenu est dans `<main>`, avec un lien « Aller au contenu » en
  premier arrêt de tabulation. L’aperçu de l’étape 6 reste une `div`, car il est déjà dans le
  `<main>` du créateur.
- Bandeau « Projet : … » du créateur : `<section aria-label="Site en cours">`.
- `MotionBlock` accepte `as="li"`, pour la liste des 8 étapes.
- Étape 6 : `h3` → `h2`. Colonnes d’actions : en-tête lu par les lecteurs d’écran (« Actions »,
  « Retirer »).

## Après corrections

`npm run e2e` : 4 tests réussis (2 parcours × 2 largeurs).

| | 375 px | 1280 px |
|---|---|---|
| Écrans analysés | 29 | 29 |
| Violations critiques | 0 | 0 |
| Violations graves | 0 | 0 |
| Violations modérées | 0 | 0 |
| Violations mineures | 0 | 0 |
| Focus visible (Tab × 12, 2 écrans) | ok | ok |

Les sites d’exemple publiés (vitrine, et e-commerce de l’accueil à la confirmation de commande) ont
zéro violation grave ou critique : **T025 est rempli**. Le créateur n’en a plus non plus.

## Limites

- axe ne détecte qu’une partie des problèmes d’accessibilité. Il ne remplace pas un essai au lecteur
  d’écran (NVDA, VoiceOver) ni une navigation complète au clavier, prévus au test manuel de
  l’étape 19.
- Le contraste du texte posé sur une image envoyée par le client ne se calcule pas automatiquement.
  Les sections actuelles ne posent pas de texte sur les images.
- La pertinence des textes alternatifs (et pas seulement leur présence) reste à la charge du
  client.

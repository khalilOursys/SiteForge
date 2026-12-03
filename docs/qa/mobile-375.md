# Vérification mobile à 375 px (T024)

Étape 18, partie A — 2026-12-02. Outil : Playwright (décision `ui-check-tool`), `npm run e2e`.

## Méthode

`e2e/layout.spec.ts` parcourt l’application dans Chromium, à 375 × 812 px (tactile, projet
`mobile-375`) et à 1280 × 800 px (projet `desktop-1280`), sur une pile dédiée (API sur :3201 avec le
générateur stub, Vite sur :3200, `DATA_DIR` dans `e2e/.data`) :

- **Créateur** : accueil, étape 1 (création de compte), étapes 2 à 8 pour un site vitrine
  (« Boulangerie Les Blés d’Or », .fr avec la case AFNIC) et un site e-commerce (« Atelier Maille et
  Lin », .shop, exemples de catalogue), publication, « Mes sites », les trois pages légales.
- **Sites d’exemple publiés** (sur `<sous-domaine>.localhost:3200`) : la page vitrine ; pour
  l’e-commerce, l’accueil, la boutique, une catégorie, une fiche produit, le panier, le formulaire de
  commande et la confirmation (commande réellement enregistrée).

Chaque écran est capturé en pleine page (`e2e/.output/screens/<projet>/`, non versionné) après un
défilement complet (pour déclencher les animations « à l’apparition »), puis mesuré :

- **débordement** : largeur de la page > largeur de l’écran, ou élément visible qui sort de l’écran
  hors d’une zone qui défile ou rogne (le test échoue dans ce cas) ;
- **cibles tactiles** : contrôles visibles de moins de 44 × 44 px (et de moins de 24 px, seuil WCAG
  2.5.8) ; les liens dans une phrase sont exclus ;
- **texte** de moins de 12 px.

Un contrôle masqué ou inaccessible ferait échouer le parcours (chaque bouton est réellement cliqué).
`npx tsx e2e/summarize.ts` imprime le tableau ci-dessous après un passage.

## Avant corrections

Aucune page plus large que l’écran. Problèmes relevés à 375 px :

| Problème | Où | Mesure |
|---|---|---|
| Colonnes « Sous-total » et bouton « Retirer » cachés à droite (tableau à 5 colonnes qui défile) | Panier des sites e-commerce | contrôle hors de vue |
| Liens de la barre mobile (Accueil, Créateur, Mes sites, Démo HTML/JS) | En-tête du créateur, tous les écrans | 16 px de haut |
| Liens du pied de page (Mentions légales, CGU, Confidentialité, démo hors ligne) | Tous les écrans | 16 px |
| Bouton de fermeture des notifications | Créateur et sites publiés | 16 × 16 px |
| « Changer de site », « Supprimer » (logo) | Bandeau du projet, étape 4 | 16 px |
| Fil d’Ariane (Boutique / catégorie / sous-catégorie) | Boutique, catégorie, produit | 16 px |
| Boutons − / + de quantité | Panier | 32 × 32 px |
| Bouton « Sous-catégories de … », « Afficher les catégories de la boutique » | Menu boutique | 24–28 px |
| Navigation des sites générés (Accueil, Boutique, À propos…) | Sites publiés, aperçu étape 6 | ≈ 30 px |
| Entrées du menu et de la liste des catégories, case « En stock uniquement » | Boutique | 28–36 px |
| Boutons, champs et listes en `min-h-[34–42px]` (étapes, onglets, actions, formulaires) | Tout le créateur, formulaires de contact et de commande | 34–42 px |
| Champs fichier (logo, images de section, images produit et catégorie) | Étapes 4, 6, 7 | 34 px |
| Texte en 11 px (numéros d’étape, codes couleur, libellés de palette, compteurs) | Étapes, étape 6, boutique, accueil | 11 px |
| Mini-navigation de la démo animée | Page d’accueil | 23 px (< 24) |

## Corrections

- Panier : sous 672 px de large (conteneur `@2xl`), chaque ligne devient une carte (nom, sous-total,
  prix unitaire, − / quantité / +, « Retirer ») ; le tableau reste au-delà. Boutons − / + en 44 px,
  avec le nom du produit dans leur `aria-label`.
- Tous les `min-h-[32px]` à `min-h-[42px]` de `frontend/src/` passent à `min-h-11` (44 px), et
  `text-[11px]` à `text-xs` (12 px).
- 44 px minimum ajoutés : barre mobile et logo de l’en-tête, pied de page, fermeture des
  notifications (créateur et sites publiés), « Changer de site », « Supprimer » le logo, fil
  d’Ariane, navigation et logo des sites générés, menu et liste des catégories, bascules des
  sous-catégories (44 px en mobile, 24–28 px au-delà de `@xl`), « Voir toute la boutique », case
  « En stock uniquement », champs fichier, case AFNIC de l’étape 3 (20 px de haut sur une ligne
  en bureau), options de test RDAP et IA (développement).
- Démo de la page d’accueil : boutons agrandis au-dessus de 24 px (élément illustratif).

## Après corrections (2026-12-02)

Les 4 parcours passent (`npm run e2e`) : aucun débordement, aucune cible sous 24 px et aucun texte
sous 12 px, à 375 px comme à 1280 px. À 1280 px (souris), des contrôles de 36–40 px restent (menu
de l’en-tête…), ce qui est attendu ; l’objectif de 44 px vise le tactile. À 375 px, 15 occurrences
restent sous 44 px, volontairement :

| Cible | Mesure | Raison |
|---|---|---|
| Démo animée de l’accueil (Aperçu bureau / mobile, palettes, mini-navigation) | 26–29 px | Illustration de la page marketing, pas le créateur ni un site d’exemple ; ≥ 24 px (WCAG 2.5.8) |
| Noms de produits sous les cartes produit | 24 px de haut | L’image de la carte ouvre la même fiche en grand (« Voir le produit … ») |
| Fil d’Ariane court (« Robes ») | 37 × 44 px | Hauteur 44 px ; largeur fixée par le mot |
| Fermeture des notifications | 43 × 43 px | Arrondi de rendu de `h-11 w-11` |

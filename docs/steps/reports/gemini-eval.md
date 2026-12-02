# Évaluation de la génération Gemini (T027)

Rapport écrit par `backend/scripts/eval-generation.ts` le 2026-12-02 à 13:19 UTC, modèle `gemini-3.5-flash-lite`, sur les 10 entreprises fictives de `backend/scripts/fixtures/businesses.json`.

**Résultat : 10/10 valides.** Une génération est valide quand le plan passe le schéma partagé (`sitePlanSchema`) en deux tentatives au plus et a la structure attendue (une page, les sections hero, about, services, contact et footer dans cet ordre). Les alertes signalent des défauts de rédaction à surveiller ; elles ne font pas échouer la génération.

Nouvelles tentatives : 0. Latence moyenne d’une génération valide : 3,3 s. Jetons : 14869 en entrée, 8579 en sortie, soit environ 0,0259 $ au tarif payant.

| Entreprise | Pack · style | Résultat | Tentatives | Latence | Alertes |
|---|---|---|---|---|---|
| Boulangerie des Tilleuls (`boulangerie`) | vitrine · chaleureux | ✅ valide | 1 | 2,9 s | 2 |
| Durand Plomberie Chauffage (`plombier`) | vitrine · moderne | ✅ valide | 1 | 2,8 s | 1 |
| Atelier Mèches (`coiffure`) | vitrine · editorial | ✅ valide | 1 | 2,8 s | 0 |
| Camille Roux Kinésithérapie (`kine`) | vitrine · minimaliste | ✅ valide | 1 | 2,6 s | 0 |
| Le Comptoir du Marché (`restaurant`) | vitrine · chaleureux | ✅ valide | 1 | 2,8 s | 0 |
| Pétales & Cie (`fleuriste`) | boutique · moderne | ✅ valide | 1 | 2,7 s | 0 |
| Garage Martin Automobiles (`garage`) | vitrine · moderne | ✅ valide | 1 | 3,7 s | 2 |
| Cabinet Lemoine Expertise (`comptable`) | vitrine · editorial | ✅ valide | 1 | 3,0 s | 0 |
| Studio Prana (`yoga`) | vitrine · minimaliste | ✅ valide | 1 | 7,2 s | 0 |
| Maison Céleste (`bijoux`) | boutique · editorial | ✅ valide | 1 | 2,7 s | 0 |

## Détail

### Boulangerie des Tilleuls (`boulangerie`)

- Tentative 1 : valide (2,9 s, 1494 + 885 jetons)
- Accroche : « Découvrez notre boulangerie-pâtisserie artisanale à Angers. »
- Titre : « Bienvenue à la Boulangerie des Tilleuls »
- Sous-titre : « Nous vous accueillons à Angers pour vous faire découvrir nos pains au levain, viennoiseries pur beurre et pâtisseries de saison. »
- Alertes : formule absente des informations about.story : « au quotidien » ; formule absente des informations about.imageAlt : « équipe »

### Durand Plomberie Chauffage (`plombier`)

- Tentative 1 : valide (2,8 s, 1483 + 876 jetons)
- Accroche : « Durand Plomberie Chauffage : votre plombier chauffagiste à Nantes »
- Titre : « Vos travaux de plomberie et de chauffage à Nantes »
- Sous-titre : « Nous vous accueillons pour tous vos projets et vos besoins de plomberie et de chauffage à Nantes et dans les communes voisines. »
- Alertes : formule absente des informations about.story : « urgences »

### Atelier Mèches (`coiffure`)

- Tentative 1 : valide (2,8 s, 1497 + 917 jetons)
- Accroche : « Votre salon de coiffure mixte à Lille »
- Titre : « Atelier Mèches, salon de coiffure mixte à Lille »
- Sous-titre : « Nous vous accueillons dans notre salon pour prendre soin de vos cheveux et vous proposer des prestations adaptées à vos envies. »
- Alertes : aucune

### Camille Roux Kinésithérapie (`kine`)

- Tentative 1 : valide (2,6 s, 1520 + 785 jetons)
- Accroche : « Camille Roux Kinésithérapie à Rennes »
- Titre : « Masseur-kinésithérapeute à Rennes »
- Sous-titre : « Je vous reçois dans mon cabinet pour vos soins de rééducation et vos séances sur rendez-vous. »
- Alertes : aucune

### Le Comptoir du Marché (`restaurant`)

- Tentative 1 : valide (2,8 s, 1494 + 856 jetons)
- Accroche : « Découvrez notre bistrot de quartier à Lyon. »
- Titre : « Bienvenue au Comptoir du Marché à Lyon »
- Sous-titre : « Nous vous accueillons dans notre bistrot chaleureux près des halles pour partager des moments conviviaux autour de nos plats. »
- Alertes : aucune

### Pétales & Cie (`fleuriste`)

- Tentative 1 : valide (2,7 s, 1462 + 844 jetons)
- Accroche : « Pétales & Cie, votre fleuriste en ligne à Bordeaux. »
- Titre : « Commandez vos fleurs en ligne à Bordeaux »
- Sous-titre : « Nous vous proposons des bouquets de saison, des compositions pour mariages et deuils ainsi que des plantes d’intérieur. »
- Alertes : aucune

### Garage Martin Automobiles (`garage`)

- Tentative 1 : valide (3,7 s, 1460 + 849 jetons)
- Accroche : « Votre garage automobile toutes marques à Dijon »
- Titre : « Garage Martin Automobiles à Dijon »
- Sous-titre : « Nous vous accueillons dans notre garage indépendant pour l’entretien et la réparation de votre véhicule toutes marques. »
- Alertes : formule absente des informations hero.imageAlt : « professionnels » ; formule absente des informations about.story : « au quotidien »

### Cabinet Lemoine Expertise (`comptable`)

- Tentative 1 : valide (3,0 s, 1499 + 959 jetons)
- Accroche : « Cabinet Lemoine Expertise à Toulouse : votre expert-comptable »
- Titre : « Cabinet d’expertise comptable à Toulouse »
- Sous-titre : « Nous vous accompagnons dans la gestion de votre activité avec des solutions adaptées en comptabilité et fiscalité. »
- Alertes : aucune

### Studio Prana (`yoga`)

- Tentative 1 : valide (7,2 s, 1456 + 791 jetons)
- Accroche : « Studio de yoga à Montpellier »
- Titre : « Studio Prana, studio de yoga à Montpellier »
- Sous-titre : « Nous vous accueillons pour des cours de yoga vinyasa et hatha. Pratique en petits groupes, du débutant au confirmé. »
- Alertes : aucune

### Maison Céleste (`bijoux`)

- Tentative 1 : valide (2,7 s, 1504 + 817 jetons)
- Accroche : « Découvrez mes bijoux faits main en argent recyclé et pierres fines. »
- Titre : « Maison Céleste, créatrice de bijoux »
- Sous-titre : « Je vous invite à découvrir mes créations façonnées à la main dans mon atelier. »
- Alertes : aucune

## Exemples complets

Le texte complet de quelques sites générés, tel qu’il est enregistré (les champs `address`, `phone` et `email` viennent de la fiche du site, pas de Gemini).

### Boulangerie des Tilleuls (exemple)

- **Accroche** : Découvrez notre boulangerie-pâtisserie artisanale à Angers.

**hero**

- title : Bienvenue à la Boulangerie des Tilleuls
- subtitle : Nous vous accueillons à Angers pour vous faire découvrir nos pains au levain, viennoiseries pur beurre et pâtisseries de saison.
- ctaLabel : Découvrir nos créations
- imageAlt : Devanture et vitrine de notre boulangerie-pâtisserie artisanale.
- highlights :
  - **Cuisson au feu de bois** : Nos pains au levain sont cuits au feu de bois dans notre fournil.
  - **Produits pur beurre** : Nous préparons nos viennoiseries avec du pur beurre.
  - **Farines régionales** : Nous travaillons des farines de meuniers de la région.

**about**

- title : À propos
- story :

> Située à Angers, la Boulangerie des Tilleuls vous propose une sélection de pains au levain cuits au feu de bois, de viennoiseries pur beurre et de pâtisseries de saison.
>
> Nous sélectionnons avec soin nos ingrédients en travaillant des farines de meuniers de la région pour vous offrir des produits savoureux au quotidien.

- imageAlt : Notre équipe dans l’atelier de la boulangerie.
- values :
  - **Artisanat** : Nous mettons notre savoir-faire au service de la fabrication de nos pains et pâtisseries.
  - **Proximité** : Nous vous accueillons chaleureusement dans notre boutique à Angers.
  - **Qualité** : Nous privilégions des ingrédients rigoureusement sélectionnés auprès de meuniers locaux.

**services**

- title : Nos spécialités
- intro : Découvrez l’ensemble de nos fabrications artisanales préparées sur place avec soin.
- items :
  - **Pains au levain** : Nos pains au levain sont cuits au feu de bois pour un goût unique.
  - **Viennoiseries pur beurre** : Nous vous proposons des viennoiseries pur beurre croustillantes et savoureuses.
  - **Pâtisseries de saison** : Nous élaborons des pâtisseries de saison selon les envies du moment.

**contact**

- title : Contactez-nous
- intro : Contactez-nous pour toute question sur nos produits ou pour nous rendre visite à Angers.
- address : 1 place des Tilleuls, 49000 Angers
- phone : 02 00 00 00 01
- email : contact@tilleuls.example
- hours : Ouvert du mardi au dimanche de 7h à 19h30, fermé le lundi.

**footer**

- text : Boulangerie des Tilleuls à Angers.

### Durand Plomberie Chauffage (exemple)

- **Accroche** : Durand Plomberie Chauffage : votre plombier chauffagiste à Nantes

**hero**

- title : Vos travaux de plomberie et de chauffage à Nantes
- subtitle : Nous vous accueillons pour tous vos projets et vos besoins de plomberie et de chauffage à Nantes et dans les communes voisines.
- ctaLabel : Découvrir nos prestations
- imageAlt : Un espace de travail moderne avec des outils de plomberie et de chauffage bien rangés.
- highlights :
  - **Intervention locale** : Nous intervenons à Nantes et dans les communes voisines.
  - **Devis gratuit** : Nous vous proposons un devis gratuit pour vos projets.
  - **Métiers techniques** : Nous assurons la plomberie et le chauffage.

**about**

- title : À propos de notre entreprise
- story :

> Basée à Nantes, notre entreprise Durand Plomberie Chauffage met son savoir-faire à votre service pour vos installations et vos équipements thermiques.
>
> Nous vous accompagnons dans vos projets de salles de bains et de chauffage, ainsi que pour vos urgences et vos entretiens.

- imageAlt : L’atelier de plomberie chauffage avec du matériel professionnel prêt à l’emploi.
- values :
  - **Proximité** : Nous vous accompagnons à Nantes et dans les environs.
  - **Clarté** : Nous réalisons systématiquement un devis gratuit.
  - **Engagement** : Nous répondons à vos besoins en plomberie et chauffage.

**services**

- title : Nos prestations
- intro : Découvrez l’ensemble de nos interventions en plomberie et chauffage à Nantes.
- items :
  - **Dépannage de fuites** : Nous intervenons pour résoudre vos problèmes de fuites d’eau.
  - **Remplacement de chauffe-eau** : Nous procédons au changement de votre chauffe-eau.
  - **Installation de salles de bains** : Nous réalisons la pose de votre nouvelle salle de bains.
  - **Entretien de chaudières gaz** : Nous effectuons la maintenance de vos chaudières gaz.

**contact**

- title : Contactez-nous
- intro : Contactez-nous pour toute demande de devis gratuit ou pour un projet à Nantes et dans les communes voisines.
- address : 44000 Nantes
- phone : 06 00 00 00 02

**footer**

- text : Durand Plomberie Chauffage à Nantes : plomberie et chauffage.

### Maison Céleste (exemple)

- **Accroche** : Découvrez mes bijoux faits main en argent recyclé et pierres fines.

**hero**

- title : Maison Céleste, créatrice de bijoux
- subtitle : Je vous invite à découvrir mes créations façonnées à la main dans mon atelier.
- ctaLabel : Voir la boutique
- imageAlt : Un établi de bijoutier avec des outils et des créations en argent.
- highlights :
  - **Argent recyclé** : Je conçois mes pièces à partir d’argent recyclé.
  - **Pierres fines** : J’associe l’argent à des pierres fines soigneusement choisies.
  - **Petites séries** : Je réalise mes collections en petites séries dans mon atelier.

**about**

- title : À propos
- story :

> Je crée des bijoux en argent recyclé et pierres fines, fabriqués à la main dans mon atelier. Je façonne chaque modèle en petites séries pour vous proposer des pièces soignées.
>
> Mon travail s’articule autour du travail de l’argent et des pierres fines, assemblés selon des méthodes artisanales. Chaque bijou est expédié dans un écrin pour veiller à sa protection.

- imageAlt : Vue de l’atelier où je confectionne mes bijoux.
- values :
  - **Fabrication artisanale** : Je fabrique chaque bijou à la main dans mon atelier.
  - **Matières premières** : J’utilise de l’argent recyclé et des pierres fines.
  - **Soin des finitions** : J’expédie chaque bijou dans un écrin.

**services**

- title : Mes créations
- intro : Parcourez mes différentes gammes de bijoux disponibles sur cette boutique en ligne.
- items :
  - **Bagues** : Je vous propose des bagues en argent recyclé et pierres fines. (À partir de 45 €)
  - **Boucles d’oreilles** : Je réalise des boucles d’oreilles façonnées à la main.
  - **Colliers** : Je confectionne des colliers en petites séries.

**contact**

- title : Contactez-moi
- intro : Écrivez-moi pour toute question concernant mes bijoux.
- email : atelier@maison-celeste.example

**footer**

- text : Maison Céleste, créations de bijoux faits main.

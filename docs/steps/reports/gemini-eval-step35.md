# Évaluation de la génération Gemini (T027)

Rapport écrit par `backend/scripts/eval-generation.ts` le 2026-12-03 à 16:24 UTC, modèle `gemini-3.5-flash-lite`, sur les 6 entreprises fictives de `backend/scripts/fixtures/businesses.json`.

**Résultat : 6/6 valides.** Une génération est valide quand le plan passe le schéma partagé (`sitePlanSchema`) en deux tentatives au plus et a la structure attendue (une page, les sections hero, about, services, contact et footer dans cet ordre). Les alertes signalent des défauts de rédaction à surveiller ; elles ne font pas échouer la génération.

Nouvelles tentatives : 0. Latence moyenne d’une génération valide : 8,9 s. Jetons : 13270 en entrée, 5462 en sortie, soit environ 0,0176 $ au tarif payant.

| Entreprise | Pack · style | Résultat | Tentatives | Latence | Alertes | Secteur · mises en page |
|---|---|---|---|---|---|---|
| Boulangerie des Tilleuls (`boulangerie`) | vitrine · chaleureux | ✅ valide | 1 | 20,9 s | 2 | food · hero split, about split, services cards, contact stacked, footer columns |
| Camille Roux Kinésithérapie (`kine`) | vitrine · minimaliste | ✅ valide | 1 | 9,4 s | 0 | health · hero centered, about stacked, services list, contact split, footer simple |
| Garage Martin Automobiles (`garage`) | vitrine · moderne | ✅ valide | 1 | 3,5 s | 1 | auto · hero split, about split, services cards, contact split, footer columns |
| Studio Prana (`yoga`) | vitrine · minimaliste | ✅ valide | 1 | 6,7 s | 1 | sport · hero centered, about stacked, services list, contact split, footer simple |
| Maison Céleste (`bijoux`) | boutique · editorial | ✅ valide | 1 | 9,6 s | 0 | fashion · hero centered, about stacked, services list, contact stacked, footer simple |
| Gîte du Moulin Bleu (`gite`) | vitrine · editorial | ✅ valide | 1 | 3,3 s | 1 | tourism · hero centered, about stacked, services list, contact stacked, footer simple |

## Détail

### Boulangerie des Tilleuls (`boulangerie`)

- Tentative 1 : valide (20,9 s, 2218 + 999 jetons)
- Accroche : « Découvrez notre boulangerie-pâtisserie artisanale à Angers. »
- Titre : « Boulangerie des Tilleuls : pains et gourmandises à Angers »
- Sous-titre : « Nous vous accueillons pour vous faire découvrir nos créations boulangères et pâtissières préparées avec soin au sein de notre établissement. »
- Secteur et mises en page : food · hero split, about split, services cards, contact stacked, footer columns
- Alertes : formule absente des informations about.story : « au quotidien » ; jours d’ouverture affirmés services.intro : « chaque jour »

### Camille Roux Kinésithérapie (`kine`)

- Tentative 1 : valide (9,4 s, 2244 + 853 jetons)
- Accroche : « Camille Roux Kinésithérapie à Rennes »
- Titre : « Camille Roux Kinésithérapie à Rennes »
- Sous-titre : « Je vous reçois dans mon cabinet pour vos séances de kinésithérapie à Rennes. »
- Secteur et mises en page : health · hero centered, about stacked, services list, contact split, footer simple
- Alertes : aucune

### Garage Martin Automobiles (`garage`)

- Tentative 1 : valide (3,5 s, 2184 + 995 jetons)
- Accroche : « Votre garage automobile toutes marques à Dijon. »
- Titre : « Garage Martin Automobiles : entretien et réparations à Dijon »
- Sous-titre : « Nous vous accueillons dans notre garage indépendant pour prendre soin de votre véhicule toutes marques avec rigueur et efficacité. »
- Secteur et mises en page : auto · hero split, about split, services cards, contact split, footer columns
- Alertes : formule absente des informations about.values[0].text : « au cœur de »

### Studio Prana (`yoga`)

- Tentative 1 : valide (6,7 s, 2180 + 816 jetons)
- Accroche : « Studio Prana à Montpellier »
- Titre : « Studio Prana »
- Sous-titre : « Nous vous accueillons à Montpellier pour des cours de yoga. »
- Secteur et mises en page : sport · hero centered, about stacked, services list, contact split, footer simple
- Alertes : titre hero = nom seul

### Maison Céleste (`bijoux`)

- Tentative 1 : valide (9,6 s, 2228 + 900 jetons)
- Accroche : « Bijoux en argent recyclé et pierres fines fabriqués à la main »
- Titre : « Maison Céleste, création de bijoux artisanaux »
- Sous-titre : « Je vous invite à découvrir mes collections de bijoux en argent recyclé et pierres fines, façonnés à la main dans mon atelier. »
- Secteur et mises en page : fashion · hero centered, about stacked, services list, contact stacked, footer simple
- Alertes : aucune

### Gîte du Moulin Bleu (`gite`)

- Tentative 1 : valide (3,3 s, 2216 + 899 jetons)
- Accroche : « Séjournez dans notre ancien moulin au bord de la rivière à Saumur. »
- Titre : « Bienvenue au Gîte du Moulin Bleu »
- Sous-titre : « Nous vous accueillons dans notre ancien moulin au bord de la rivière pour un séjour au calme. »
- Secteur et mises en page : tourism · hero centered, about stacked, services list, contact stacked, footer simple
- Alertes : 2 prestations

## Exemples complets

Le texte complet de quelques sites générés, tel qu’il est enregistré (les champs `address`, `phone` et `email` viennent de la fiche du site, pas de Gemini).

### Camille Roux Kinésithérapie (exemple)

- **Accroche** : Camille Roux Kinésithérapie à Rennes

**hero**

- title : Camille Roux Kinésithérapie à Rennes
- subtitle : Je vous reçois dans mon cabinet pour vos séances de kinésithérapie à Rennes.
- ctaLabel : Voir les prestations
- imageAlt : Le cabinet de kinésithérapie de Camille Roux.
- highlights :
  - **Au cabinet** : Je vous accueille sur rendez-vous.
  - **À domicile** : Je me déplace pour les personnes ne pouvant pas se déplacer.
  - **Soins ciblés** : Je pratique la rééducation et le suivi adapté à chaque situation.

**about**

- title : À propos
- story :

> Je suis masseur-kinésithérapeute. Je vous reçois dans mon cabinet situé à Rennes.
>
> Je réalise les séances sur rendez-vous, selon vos besoins. Je propose également des interventions à domicile pour les personnes qui ne peuvent pas se déplacer.

- imageAlt : La salle de consultation du cabinet.
- values :
  - **Écoute** : Je prends en compte votre situation pour chaque séance.
  - **Disponibilité** : Je vous reçois au cabinet ou me déplace à votre domicile.
  - **Suivi** : Je vous accompagne tout au long de votre parcours de soins.

**services**

- title : Prestations
- intro : Je vous propose différentes prises en charge kinésithérapiques.
- items :
  - **Rééducation après une blessure** : Je vous accompagne pour retrouver vos capacités physiques après un traumatisme.
  - **Rééducation après une opération** : Je réalise les soins nécessaires suite à une intervention chirurgicale.
  - **Douleurs de dos** : Je propose des séances adaptées pour soulager vos douleurs vertébrales.
  - **Kinésithérapie du sport** : Je prends en charge les sportifs pour la prévention et la récupération.

**contact**

- title : Contact
- intro : Contactez-moi pour fixer un rendez-vous au cabinet ou à domicile.
- address : 15 boulevard de la Liberté, 35000 Rennes
- phone : 02 00 00 00 04
- email : cabinet@roux-kine.example

**footer**

- text : Camille Roux Kinésithérapie à Rennes.

### Gîte du Moulin Bleu (exemple)

- **Accroche** : Séjournez dans notre ancien moulin au bord de la rivière à Saumur.

**hero**

- title : Bienvenue au Gîte du Moulin Bleu
- subtitle : Nous vous accueillons dans notre ancien moulin au bord de la rivière pour un séjour au calme.
- ctaLabel : Découvrir nos chambres
- imageAlt : Vue extérieure de l’ancien moulin au bord de l’eau avec son jardin arboré.
- highlights :
  - **Au bord de l’eau** : Notre établissement est situé directement au bord de la rivière.
  - **Jardin et parking** : Profitez de notre jardin et de notre parking sur place.
  - **Situation idéale** : Partez à la découverte des vignobles et des châteaux à vélo.

**about**

- title : À propos de notre maison
- story :

> Situé à Saumur, le Gîte du Moulin Bleu vous invite à vivre une expérience unique dans un ancien moulin chargé d’histoire. Entouré par la rivière, notre domaine offre un cadre privilégié pour vos séjours de détente ou de découverte.
>
> Nous mettons un point d’honneur à vous offrir un accueil chaleureux et attentif. Chaque matin, notre petit-déjeuner maison vous est servi sur la terrasse pour bien commencer votre journée.
>
> Notre emplacement privilégié vous permet de rejoindre facilement les pistes cyclables pour explorer les châteaux et les vignobles environnants.

- imageAlt : La terrasse ensoleillée du moulin où nous servons le petit-déjeuner.
- values :
  - **Le calme** : Nous vous offrons un environnement paisible au bord de la rivière.
  - **Le fait maison** : Nous vous préparons un petit-déjeuner maison servi sur la terrasse.
  - **La découverte** : Nous vous conseillons pour explorer les châteaux et les vignobles à vélo.

**services**

- title : Nos hébergements
- intro : Découvrez nos trois chambres et notre gîte pour organiser votre séjour à Saumur.
- items :
  - **Chambre d’hôtes** : Nous vous proposons nos trois chambres confortables pour vos nuitées.
  - **Gîte de six personnes** : Nous mettons à votre disposition un gîte d’une capacité de six personnes.

**contact**

- title : Contactez-nous
- intro : Écrivez-nous ou appelez-nous pour toute question ou demande de réservation.
- address : Chemin du Moulin, 49400 Saumur
- phone : 02 00 00 00 11
- email : bonjour@moulinbleu.example

**footer**

- text : Gîte du Moulin Bleu – Séjournez dans notre ancien moulin à Saumur.

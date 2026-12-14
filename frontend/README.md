# Atelier Web — Prototype front-end de créateur de site web IA (2 versions)

Prototype destiné aux petites entreprises françaises, avec un design moderne **Editorial Studio Minimal** et des **animations fluides par bloc** (respectant `prefers-reduced-motion`). La version React utilise l'API NestJS (`backend/`) : comptes, sites, plans, images, catalogue et commandes sont sur le serveur depuis l'étape 12. La version HTML/CSS/JS est une **démo hors ligne figée** qui garde ses propres données dans `localStorage` (clés `atelier_web_v1_*`).

---

## Les 2 versions livrées

### 1. Démo hors ligne HTML / CSS / JavaScript natifs (sans framework, sans build, sans backend)

Située dans le dossier `/vanilla/`, figée depuis l'étape 01 (bandeau « Démo hors ligne », plus de nouvelles fonctionnalités) :

- `vanilla/index.html` — structure HTML5 sémantique et accessible (langue `fr`).
- `vanilla/styles.css` — design studio moderne mobile-first, animations par bloc (`@keyframes`, `IntersectionObserver`, respect de `prefers-reduced-motion`).
- `vanilla/app.js` — logique complète sans dépendance : authentification SHA-256, assistant 8 étapes, RDAP, génération IA simulée avec reprise sur erreur, éditeur en direct, catalogue Pack 2, boutique, panier et gestion multi-sites.

### 2. Version ReactJS + TypeScript + Tailwind CSS + Motion

Située dans `/src/` et servie à la racine `/` via `index.html` :

- `src/App.tsx` — orchestration de l'assistant 8 étapes, gestion multi-sites, modales accessibles et transitions `AnimatePresence`.
- `src/site-runtime/` (étape 38) — le petit script des sites générés (menu, carrousel, formulaire de contact, panier et commande), sans React. Le site publié, sur `http://<sous-domaine>.localhost:3000` en développement, est une page HTML complète rendue par le serveur à partir du modèle `shared/templates/classic/` ; l’aperçu de l’étape 6 affiche la même page dans un cadre.
- `src/components/MotionBlock.tsx` — composant d'animation par bloc (`motion/react`, propriétés GPU uniquement, `MotionConfig reducedMotion="user"`).
- `src/components/WizardSteps.tsx`, `Step6PreviewEditor.tsx`, `Step7Catalogue.tsx`, `SitePreviewFrame.tsx`, `SitesAndLegal.tsx` — composants modulaires pour chaque étape et le catalogue Pack 2.
- `src/admin/` (étape 40) — le panneau d'administration de la plateforme, à `/admin` : réservé à l'exploitant, avec ses propres comptes et sa propre connexion, chargé à part et sans lien depuis le créateur.
- `src/lib/` (`api.ts`, `sites.ts`, `storage.ts`, `domainCheck.ts`, `storefront.ts`…) — client de l'API et logique métier. Seul le panier des visiteurs d'une boutique reste dans le navigateur (`localStorage`, un panier par site).

> **Lien vers la démo :** la barre de navigation de la version React (« Démo HTML/JS ») et son pied de page (« Démo hors ligne HTML / CSS / JS ») ouvrent la démo `/vanilla/index.html`. Elle ne partage ni les comptes ni les sites de la version React : ses données restent dans le navigateur.

---

## Lancer le projet

### Mode complet (les 2 versions sur le même serveur)

```bash
npm install
npm run dev
```

- **Version ReactJS** : `http://localhost:3000/`
- **Démo hors ligne HTML / CSS / JS** : `http://localhost:3000/vanilla/index.html`
- **Panneau d'administration** : `http://localhost:3000/admin`. Le premier administrateur est créé au démarrage du backend à partir de `ADMIN_EMAIL` et `ADMIN_PASSWORD` (12 caractères au moins) dans `backend/.env`, tant que la table `admin` est vide ; retirez ensuite `ADMIN_PASSWORD` et changez le mot de passe dans le panneau (« Mot de passe »).
- **Sites publiés** : `http://<sous-domaine>.localhost:3000/` (les navigateurs résolvent `*.localhost` ; adresse affichée à l'étape 8). Le backend sert aussi ces pages sur `http://<sous-domaine>.localhost:3001/` une fois le frontend construit (`npm run build`), comme en production.

### Lancer uniquement la démo HTML / CSS / JS (zéro build)

```bash
python3 -m http.server 8000 --directory vanilla
```

Puis ouvrez `http://localhost:8000/index.html` dans votre navigateur (un repli SHA-256 en JavaScript est prévu si `crypto.subtle` n'est pas disponible hors contexte sécurisé `localhost`/`https`).

---

## Ce qui est réel vs simulé (mock)

| Composant                                                             | Statut dans ce prototype                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Notes pour la version de production                                                                                                                                      |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Vérification de domaine (RDAP)**                                    | **Serveur** depuis l'étape 09 : `GET /api/domains/check` interroge directement le registre RDAP de l'extension (`rdap.nic.fr` pour `.fr` ; rdap.org seulement pour `.eu`, sans registre RDAP), une requête à la fois par registre, avec une pause après un 429 (délai de 5 s), met le résultat en cache 10 minutes dans la table `verification_domaine` et limite à 10 vérifications par minute et par client. Toute réponse incertaine donne « inconnu », jamais « libre ». Les noms en `.fr` interdits par la charte de l'AFNIC sont refusés avant la vérification. Le domaine choisi et son statut sont enregistrés avec le site. Mode simulation réservé au développement. Étude : `docs/spec/rdap-afnic.md` (étape 10).                              | Rien pour la vérification. L'achat du domaine reste simulé.                                                                                                              |
| **Génération IA**                                                     | **Serveur** depuis l'étape 07 : `POST /api/generate-site` génère le plan, le valide (schéma partagé), fait 1 nouvelle tentative automatique puis renvoie une erreur claire. Gemini (`gemini-3.5-flash-lite`, prompt en français de l'étape 11) quand `GEMINI_API_KEY` est renseignée, sinon générateur provisoire (modèles par secteur) ; la clé reste côté serveur et n'est jamais dans le navigateur. La démo hors ligne (`vanilla/`) garde son générateur simulé.                                                                                                                                                                                                                                                                                      | Passer la clé sur un projet Google Cloud avec facturation avant les premiers clients (décision `gemini-tier`).                                                           |
| **Persistance des données & images**                                  | **Serveur** depuis l'étape 12 : comptes, sites, informations de l'entreprise, domaine, plan et textes modifiés, catalogue (catégories, produits, prix en centimes) et commandes sont en base PostgreSQL ; le logo, les images des sections et celles du catalogue sont des fichiers dans `DATA_DIR` (`backend/data/` en développement), seul leur chemin est en base. Un site créé dans un navigateur se retrouve en se connectant depuis un autre. Seul le panier des visiteurs reste dans leur navigateur (`localStorage`) ; la commande est envoyée au serveur, qui recalcule les prix et décrémente le stock. « Télécharger mes données » utilise `GET /api/me/export`. Les sites enregistrés dans le navigateur avant l'étape 12 ne sont pas repris. | Volume `/data` en production, puis stockage objet S3.                                                                                                                    |
| **Comptes, mots de passe et sessions**                                | **Réel côté serveur** pour la version React (API `/api/auth`, hachage `Argon2id`, session en cookie `httpOnly`, limitation du débit avec HTTP 429). La démo HTML/JS hors ligne garde ses comptes locaux (SHA-256 côté client).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Fait à l'étape 04.                                                                                                                                                       |
| **Hébergement publié**                                                | **Serveur** depuis l'étape 13 : « Publier » (`POST /api/sites/:id/publish`) attribue un sous-domaine (gardé ensuite, même dépublié) et enregistre un instantané du site ; les modifications suivantes restent en brouillon jusqu'à « Republier ». Le site est servi sur `<sous-domaine>.<domaine de base>` (`*.localhost` en développement) ; un brouillon, un site dépublié ou une adresse inconnue renvoient la page « Site introuvable » avec un HTTP 404.                                                                                                                                                                                                                                                                                             | Domaine de base, DNS générique et HTTPS à l'étape 15 (décision `sites-base-domain`) ; domaine du client à l'étape 26.                                                    |
| **Panneau d'administration**                                          | **Réel côté serveur** depuis l'étape 40 : comptes administrateurs séparés des clients (table `admin`, mot de passe Argon2id, cookie `sf_admin` limité à `/api/admin`, sessions de 8 heures, limite stricte des tentatives), listes des clients et des sites, fiche client (sites, commandes, journal), actions « Dépublier », « Restaurer » (site ou compte, pendant le délai de récupération) et « Export RGPD » par les mêmes règles que côté client. Chaque fiche ouverte et chaque action sont inscrites dans `admin_action`, qui reste après la purge. Les commandes y apparaissent avec le seul statut « nouvelle ».                                                                                                                                | Statuts des commandes à l'étape 25, paiement à l'étape 28, nouveau modèle d'interface à l'étape 33 ; second facteur d'authentification plus tard (décision `admin-2fa`). |
| **Paiement en ligne**                                                 | **Hors v1** (affiché comme « Bientôt disponible »)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | À intégrer lors d'une version ultérieure.                                                                                                                                |
| **Textes juridiques (CGU, Confidentialité, Mentions légales, AFNIC)** | **Projets rédigés (étape 18)**, marqués « Projet — à faire relire par un juriste », avec les informations de la société « à compléter » ; acceptation obligatoire à l’inscription (date et version enregistrées). Le texte AFNIC de l’étape 3 est validé depuis l’étape 10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Informations de la société et relecture facultative par un juriste : ticket T066 (étape 20), avant les clients bêta.                                                     |

---

## Liste de vérification des tests (FR)

Les tests ci-dessous portent sur la version React, avec l'API (`npm run dev` à la racine, PostgreSQL démarré). La démo HTML/CSS/JS hors ligne n'est plus testée (elle est figée).

La version détaillée, avec une colonne ordinateur et une colonne mobile (375 px) et les résultats du dernier passage, est `docs/qa/checklist-backend.md` ; `npm run e2e:checklist` la déroule avec Playwright (étape 19).

### 1. Inscription, connexion et RGPD

- [ ] À l'étape 1, créer un compte avec nom, e-mail et mot de passe (≥ 8 caractères). Un e-mail déjà utilisé est refusé.
- [ ] Sans cocher « J’accepte les CGU et la Politique de confidentialité », la création est refusée (« Vous devez accepter les CGU… »). Les liens « Conditions générales d’utilisation » et « Politique de confidentialité » ouvrent le texte dans un nouvel onglet (`/#cgu`, `/#confidentialite`) sans vider le formulaire. Après inscription, `client.terms_accepted_at` et `client.terms_version` sont remplis en base.
- [ ] Vérifier en base (`client.password_hash`) que la valeur commence par `$argon2id$`, et dans les outils développeur que le cookie `sf_session` est `HttpOnly` (absent de `document.cookie`).
- [ ] Recharger la page : la session est conservée.
- [ ] Se déconnecter, tenter une connexion avec un mauvais mot de passe (message « Adresse e-mail ou mot de passe incorrect. »), puis se reconnecter avec les bons identifiants.
- [ ] Déconnecté, cliquer sur « Mes sites » ou sur une étape de l'assistant : le formulaire d'inscription / connexion s'affiche à la place.
- [ ] Six tentatives de connexion en moins d'une minute avec le même e-mail : la sixième affiche « Trop de tentatives… » (HTTP 429).
- [ ] Compte de démonstration local (après `npm run db:seed -w backend`) : `demo@siteforge.local` / `demo-siteforge`.

- [ ] Dans « Mes sites », cliquer sur **« Télécharger mes données »** : un fichier JSON est téléchargé (`GET /api/me/export`) avec le compte et chaque site (plan, catalogue, commandes, messages de contact), sans hachage de mot de passe ni session.
- [ ] **Deux navigateurs** : créer un site avec un logo, un plan généré, des images de sections et (Pack 2) un produit avec image dans le navigateur A, puis se connecter avec le même compte dans le navigateur B (ou une fenêtre privée) : tout est là, images comprises.
- [ ] Le lien « Démo HTML/JS » de la barre supérieure (et « Démo hors ligne HTML / CSS / JS » du pied de page) ouvre la démo hors ligne, avec son bandeau « Démo hors ligne » ; elle ne voit ni les comptes ni les sites de la version React.

### 2. Vérification de domaine RDAP (dont cas incertain)

Depuis l'étape 09, la vérification passe par le serveur (`GET /api/domains/check`) : lancer `npm run dev` à la racine.

- [ ] À l'étape 3, le bouton **« Continuer vers le logo et l'activité »** reste désactivé (« Vérifiez la disponibilité du nom de domaine pour continuer. ») tant qu'aucun résultat n'est affiché pour le nom saisi ; modifier le nom ou l'extension après une vérification demande une nouvelle vérification.
- [ ] Choisir l'extension `.fr` et vérifier que le bloc **« Règles d'éligibilité de l'AFNIC pour un nom en .fr »** s'affiche (quatre points et le lien « Lire la charte de nommage de l'AFNIC », qui s'ouvre dans un nouvel onglet) et que la case doit être cochée avant de pouvoir continuer.
- [ ] En `.fr`, saisir `co` ou `mairie-gouv` puis vérifier → message **« Ce nom ne peut pas être enregistré en .fr : il est réservé ou interdit par la charte de nommage de l'AFNIC… »**, sans vérification RDAP ; le même nom en `.com` se vérifie normalement. Saisir `ab--cd` → message « Nom de domaine invalide… ».
- [ ] Tester un domaine connu (ex. `google.com`) → statut **« Pris »** (HTTP 200).
- [ ] Tester un domaine libre (ex. `exemple-inexistant-987654.com`) → statut **« Libre (à confirmer) »** (HTTP 404) avec mention précisant qu'un 404 ne garantit pas toujours la disponibilité.
- [ ] Re-vérifier le même domaine immédiatement → la mention **« Résultat en cache (10 min) »** apparaît (le serveur n'a pas réinterrogé RDAP).
- [ ] Tester un domaine en `.eu` (ex. `europa.eu`) → statut **« Inconnu »** : aucun registre RDAP n'existe pour `.eu` (rdap.org répond lui-même 404).
- [ ] En développement, dans « Options de test RDAP (développement uniquement) », sélectionner **« Simuler erreur réseau / 503 → inconnu »** (ou arrêter le serveur pour voir le message « Impossible de joindre le serveur… ») → le statut affiché est bien **« Inconnu »** (jamais « libre ») avec un bouton **« Réessayer »**. Ce bloc n'apparaît pas dans un build de production.
- [ ] Après 10 vérifications dans la même minute, la suivante affiche « Limite de 10 vérifications par minute atteinte… » (réponse 429 du serveur) et le dernier résultat reste affiché.
- [ ] Cliquer sur **« Continuer »** : le domaine est enregistré avec le site (`PATCH /api/sites/:id`), avec le statut de la dernière vérification réelle faite par le serveur (une réponse simulée laisse le statut vide côté serveur).

### 3. Sortie IA invalide et nouvelle tentative unique

- [ ] À l'étape 2, choisir un pack puis « Continuer » : le site est créé sur l'API (`GET /api/sites` le liste en brouillon avec ce pack).
- [ ] À l'étape 4, téléverser un logo PNG/JPG/SVG (≤ 2 Mo) : l'aperçu s'affiche depuis `/api/files/logos/…` et le fichier est enregistré dans `backend/data/logos/<id du site>/`. Saisir un texte alternatif et une description en français (vérifier le compteur de caractères).
- [ ] Tenter un fichier > 2 Mo, un format non pris en charge, puis un fichier texte renommé en `.png` : chacun est refusé avec un message en français et l'ancien logo reste en place.
- [ ] Téléverser un SVG contenant `<script>` : il est accepté mais nettoyé (ouvrir son URL : aucun script, en-tête `Content-Security-Policy` restrictif). Remplacer le logo supprime l'ancien fichier ; « Supprimer » retire le logo.
- [ ] À l'étape 4, cliquer « Continuer » avec le formulaire vide : les erreurs en français s'affichent (nom, activité, description, au moins un e-mail ou un téléphone) et l'étape 5 n'est pas atteinte. Un téléphone invalide (« 12 34 ») est refusé.
- [ ] Remplir nom, activité, description et un téléphone ou un e-mail, puis « Continuer » : l'étape 5 s'ouvre et `GET /api/sites` renvoie ces informations. Après génération, la page Contact affiche les coordonnées saisies.
- [ ] À l'étape 5, lancer la génération : `POST /api/generate-site` répond 200, le plan s'affiche et le compteur « Générations » augmente (valeur renvoyée par l'API). Le journal du backend indique le générateur utilisé (`stub` sans `GEMINI_API_KEY`), jamais la clé.
- [ ] En développement, ouvrir « Simulation de sortie IA invalide (développement uniquement) » et choisir **« Sortie invalide (1er essai) → nouvelle tentative auto réussie »**. Lancer la génération : le message indique la nouvelle tentative automatique (1/1) réussie et le plan s'affiche. Ce bloc n'apparaît pas dans le build de production.
- [ ] Choisir **« Sortie invalide persistante → 1 tentative puis message d'erreur »** et relancer : l'API répond 502 et le message « La génération n'a pas abouti. Veuillez réessayer dans quelques instants. » s'affiche ; le plan précédent (s'il existe) reste affiché.
- [ ] Onze générations en moins d'une heure avec le même compte : la onzième affiche « Vous avez atteint la limite de générations… » (HTTP 429).

### 4. Édition en direct dans l'aperçu

- [ ] Onglet **Design** (premier onglet de l'étape 6) : la tuile du thème du secteur détecté à partir de l'activité porte « Recommandé » (boulangerie → « Alimentation et restauration », kiné → « Santé », garage → « Automobile »…). Choisir un autre thème : polices, coins, fonds et illustrations de l'aperçu changent aussitôt, l'indicateur passe à « Enregistré », et le thème revient après rechargement. Revenir au thème « Recommandé ».
- [ ] Dans le même onglet, changer la mise en page de chaque section (À propos : « Côte à côte » / « Empilé »… ; deux choix par section ; l’Accueil n’a plus de choix : toujours le bandeau de Boutique Lina) : l'aperçu change en direct, en ordinateur comme en mobile, et le choix est conservé après rechargement. Les textes ne changent pas.
- [ ] Designs IA (étape 37) : en haut de l'onglet **Design**, « Design standard du secteur » est « Utilisé » et « 0 design gratuit utilisé sur 3 ». Décrire le design souhaité (2 000 caractères au plus, compteur en direct ; un des 4 exemples remplit le champ) puis « Générer un design avec l'IA » : un message dit que le design est en cours d'écriture (1 à 6 minutes avec Gemini, quelques secondes avec le simulateur) ; ensuite « Design IA n° 1 » est « Utilisé », l'aperçu change complètement, en ordinateur comme en mobile, et le compteur passe à 1. « Utiliser le design standard du secteur » le rend, « Utiliser » le remet, sans toucher au compteur. Le site publié garde son design jusqu'à « Republier ». À partir du 4e design, une confirmation « Générer un design supplémentaire ? » s'ouvre d'abord ; « Annuler » ne lance rien.
- [ ] Design à la création (étape 44) : sur un nouveau site, l'étape 5 propose « Design du site » avec « Design standard » et « Design sur mesure par l'IA » (coché par défaut), le champ de description et ses 4 exemples. « Générer mon site avec l'IA » crée le plan puis affiche « Création de votre design sur mesure… » ; « Ouvrir l'aperçu en direct » est déjà actif. Quand le design est prêt, l'étape 5 indique « Design du site : Design IA n° 1 » et l'aperçu l'utilise. Le choix ne revient plus ensuite : « Régénérer le plan » ne crée pas de design. Avec « Design standard », aucun design n'est demandé. Si le design est refusé (limite du jour, service occupé, échec), un encadré orange « Votre site utilise le design standard » donne la raison et renvoie à l'onglet « Design ».
- [ ] Section sans image téléversée : une illustration abstraite aux couleurs de la palette remplace la photo (aucun cadre vide).
- [ ] Avec un logo coloré (étape 4), l'onglet **Couleurs** de l'étape 6 affiche « Palette proposée à partir du logo » avec trois couleurs lisibles sur fond blanc ; « Accepter » recolore l'aperçu et affiche « ✓ Palette appliquée ». Sans logo (ou avec un logo noir et blanc), la palette proposée est celle du style choisi.
- [ ] « Choisir une autre palette » affiche les palettes prédéfinies et les sélecteurs : modifier la couleur principale, secondaire et d'accent et vérifier la mise à jour instantanée de l'aperçu (un contraste trop faible est signalé).
- [ ] Enregistrement automatique : sous le titre de l'étape 6, l'indicateur passe à « Enregistrement… » pendant la saisie puis à « Enregistré » environ 1 s après la dernière frappe. Modifier un texte et une couleur, recharger la page, se déconnecter puis se reconnecter : les valeurs reviennent (elles sont en base : `GET /api/sites/<id>/plan`).
- [ ] Vider le titre d'une section : l'indicateur affiche « Erreur d'enregistrement » avec la raison, l'aperçu garde la saisie, et l'enregistrement reprend dès que le titre est corrigé. Backend arrêté : un toast « Modification non enregistrée : … » apparaît une seule fois, la modification reste à l'écran.
- [ ] Onglet **Textes** : choisir chaque section dans « Section à modifier » (Accueil, À propos, Services, Contact, Pied de page) et modifier ses champs (engagements, valeurs, prix indicatifs compris) : vérifier que la saisie reste fluide (sans perte de focus) et que l'aperçu se met à jour en direct.
- [ ] Le site vitrine est **une seule page** : cliquer sur À propos, Services ou Contact dans le menu du site (ou sur « Nous contacter », « Demander un renseignement ») fait défiler jusqu'à la section, sans changer de page. Sur un site Pack 2, « Boutique » ouvre toujours les pages de la boutique, et un clic sur Contact depuis la boutique revient à la page et descend à la section.
- [ ] Onglet **Images** : téléverser une image pour l'accueil et pour « À propos » : elle est envoyée au serveur (`POST /api/sites/:id/images`, fichier dans `backend/data/images/<id du site>/`), l'indicateur reste sur « Enregistrement… » pendant l'envoi puis passe à « Enregistré », et l'image revient après rechargement. La remplacer supprime l'ancien fichier. Recharger la page pendant l'envoi fait demander confirmation par le navigateur.
- [ ] Formulaire de contact : dans l'aperçu de l'étape 6, l'envoi indique « Aperçu : … aucun message n'est envoyé ». Dans le site publié (son adresse `http://<sous-domaine>.localhost:3000`), un message valide affiche « Merci, votre message a bien été envoyé. » et s'enregistre (table `contact_message`) ; un champ invalide affiche le message d'erreur en français.
- [ ] Basculer l'aperçu entre **Ordinateur** et **Mobile** et vérifier la mise en page responsive.

### 5. Catalogue Pack 2 et visibilité des catégories

- [ ] Choisir le Pack 2 (étape 2) puis ouvrir l'étape 7. Sur un site vitrine, « Passer au Pack 2 » enregistre le pack sur le serveur.
- [ ] « Ajouter des exemples » crée les catégories et produits d'exemple sur le serveur ; recharger la page : ils sont toujours là.
- [ ] Créer, modifier et supprimer une catégorie (image PNG/JPG/SVG, ≤ 2 Mo) et un produit : chaque action est enregistrée (les formulaires sont désactivés pendant l'envoi) et survit au rechargement. Les images sont dans `backend/data/products/<id du site>/`.
- [ ] Produit : saisir le prix « 12,50 » (ou « 12.5 ») → « Affiché : 12,50 € » ; « 12,505 » ou un prix barré pas plus élevé → message en français dans le formulaire, rien n'est envoyé. Dans une sous-catégorie, le produit s'enregistre avec son prix et son stock.
- [ ] Images d'un produit : PNG, JPG ou WebP (un SVG est refusé), 6 au plus (le champ d'ajout disparaît à 6), texte alternatif obligatoire pour chacune (sinon message « Image N : … »). Changer un texte alternatif, monter / descendre une image (la première est l'image principale de la boutique), en retirer une : après « Enregistrer le produit » et rechargement, l'ordre et les textes sont conservés et le fichier retiré a disparu de `backend/data/products/<id du site>/`.
- [ ] Supprimer une catégorie qui contient encore des produits, ou des sous-catégories : refus avec un message en français (HTTP 409).
- [ ] Flèches « Monter » / « Descendre » d’une catégorie et d’une sous-catégorie : l’ordre change dans l’arborescence, reste après rechargement et se retrouve sur la boutique ; la première ne monte pas, la dernière ne descend pas.
- [ ] Vérifier qu'une sous-catégorie (niveau 2) ne peut être rattachée qu'à une catégorie de niveau 1 (impossible de créer un niveau 3).
- [ ] Créer une catégorie visible sans produit actif → vérifier qu'elle **n'apparaît pas** sur la boutique.
- [ ] Ajouter un produit au statut **« Brouillon »** dans cette catégorie → vérifier que la catégorie reste absente de la boutique.
- [ ] Passer le produit en statut **« Actif »** → vérifier que la catégorie et le produit apparaissent immédiatement sur la boutique.
- [ ] Cliquer sur **« Masquer »** sur la catégorie → vérifier qu'elle disparaît aussitôt de la boutique, ainsi que ses produits.
- [ ] Ouvrir une sous-catégorie dans la boutique → vérifier le tri (nouveautés, prix croissant/décroissant), le filtre recherche / en stock, l'état vide si aucun résultat, et le lien retour vers la catégorie parente.

### 6. Panier, totaux et commande sans paiement

Depuis l’étape 38, la boutique est une suite de vraies pages (`/boutique`, `/categorie/…`, `/produit/…`, `/panier`) : dans l’aperçu de l’étape 6 on y navigue, mais la commande indique « Aperçu : … aucune commande n’est envoyée » ; les vérifications ci-dessous se font sur le site publié.

- [ ] Sur une page produit, vérifier le prix en EUR avec 2 décimales (et le prix barré optionnel), le stock, puis cliquer sur **« Ajouter au panier »**.
- [ ] Ouvrir le panier, modifier les quantités (`+` / `−`) et vérifier le calcul exact des sous-totaux et du total TTC.
- [ ] Recharger la page du navigateur (`F5`) et vérifier que le panier est toujours conservé (`localStorage`, seule donnée gardée dans le navigateur).
- [ ] Remplir le formulaire de commande (vérifier la mention **« Paiement en ligne : bientôt disponible »**) et valider : le bouton est désactivé pendant l'envoi, le panier se vide, la confirmation affiche le statut **« nouvelle »** et la référence de la commande, le stock du produit baisse, et la commande apparaît dans l'onglet **« Commandes »** de l'étape 7 (aussi depuis un autre navigateur).
- [ ] Commander une quantité supérieure au stock : refus avec un message en français (HTTP 409), rien n'est enregistré.
- [ ] Les pages de la boutique (accueil de la boutique, catégorie, produit, panier, commande) et le bloc « Sélection boutique » sous l'accueil prennent le thème du site (polices, coins, boutons, fonds) ; à 375 px, deux produits par ligne, aucun défilement horizontal, boutons d'au moins 44 px de haut.

### 6b. Pages des sites générés, comptes clients (étape 38)

- [ ] Un site publié a ses pages séparées : Accueil, `/a-propos`, `/services`, `/contact` (bandeau de page, menu qui marque la page en cours), `/mentions-legales` (les champs manquants affichent « à compléter ») et `/faq` quand le site a des questions (absente du menu et du pied de page sinon). Le bandeau de réassurance et les liens des réseaux sociaux (pied de page, carte WhatsApp sur `/contact`) s'affichent, et disparaissent quand ils sont vides.
- [ ] À l'étape 6, onglet **Textes** : « Bandeau de réassurance », « Questions fréquentes (FAQ) » (« Proposer des questions ») et, pour un Pack 2, « Marques partenaires » s'enregistrent seuls et ouvrent leur page dans l'aperçu ; l'onglet **Mentions légales** reçoit la forme juridique, le SIRET (refusé s'il est faux)… et « Voir la page dans l'aperçu » ouvre `/mentions-legales`. Les réseaux sociaux se saisissent avec les informations de l'entreprise.
- [ ] Accueil : le carrousel du haut de page a 3 diapositives sur un site généré (flèches qui bouclent, points « Diapositive N sur 3 », glisser au doigt), aucune flèche ni point avec une seule. À l'étape 6, onglet **Textes**, section « Accueil » : « Supprimer » une diapositive (jamais la dernière), « + Ajouter une diapositive » (3 au plus), et l'aperçu montre la diapositive en cours de saisie ; onglet **Images** : une photo et son texte alternatif par diapositive (publication refusée sans texte alternatif).
- [ ] Pack 2, accueil : « Nouveautés par rayon » (un onglet par catégorie, flèches du clavier) et le carrousel des marques partenaires (caché tant qu'il n'y a aucune marque).
- [ ] En-tête : la loupe ouvre la fenêtre de recherche (Échap la ferme, le focus revient sur la loupe) et mène à `/boutique?q=…` ; l'icône du panier ouvre le mini-panier (lignes, quantités, sous-total, « Voir le panier », « Commander »).
- [ ] Carte produit : « Aperçu » ouvre la fenêtre d'aperçu rapide, « + Ajouter » la fenêtre « Choix des options » (miniature, prix, quantité) ; après chaque ajout (ces fenêtres ou la page produit), le mini-panier s'ouvre avec la ligne et le compteur du panier se met à jour.
- [ ] `/connexion` : créer un compte client, se déconnecter, se reconnecter ; `/compte` montre « Mes commandes » (une commande passée connecté y apparaît, une commande sans compte non), l'adresse enregistrée pré-remplit `/commande`. À l'étape 7, « Clients » liste les comptes et donne un mot de passe temporaire, à changer à la connexion suivante.
- [ ] À 375 et 1280 px, ces pages n'ont aucun défilement horizontal, dans chaque thème.

### 7. Publication, multi-sites et confirmation de suppression

- [ ] À l'étape 8, avant toute publication : **« Publier mon site »** est désactivé tant que le site n'a pas été généré (étape 5). Le domaine choisi n'est pas nécessaire (il sera rattaché dans une prochaine version).
- [ ] Publier : le site reçoit une adresse `http://<sous-domaine>.localhost:3000`, tirée du nom de domaine choisi ou à défaut du nom de l'entreprise (`-2`, `-3`… si elle est déjà prise ; `www`, `api`, `admin`… jamais attribués). **« Ouvrir le site publié »** l'ouvre dans un nouvel onglet : le site s'affiche (et la boutique pour un Pack 2), le titre de l'onglet est le nom de l'entreprise.
- [ ] Modifier un texte à l'étape 6 puis recharger le site publié : il montre encore l'ancienne version. Cliquer sur **« Republier »** à l'étape 8 : la modification apparaît en ligne, à la même adresse.
- [ ] Même chose pour le thème et les mises en page (onglet **Design**) : le site publié garde l'ancien design jusqu'à « Republier ». Un site publié avant l'étape 35 (sans secteur, thème ni mise en page enregistrés) s'affiche toujours, avec le thème du secteur tiré de son activité.
- [ ] **« Dépublier »** : le statut repasse à « brouillon », l'adresse reste réservée au site, et `curl -i http://<sous-domaine>.localhost:3000/` répond **HTTP 404** avec la page « Site introuvable ». Même réponse pour un site jamais publié et pour une adresse inconnue. Après rechargement, le statut est conservé (il est sur le serveur).
- [ ] Sur le site publié, un panier et une commande (Pack 2) et le formulaire de contact fonctionnent sans être connecté (navigation privée) ; une fois le site dépublié, ces envois sont refusés.
- [ ] Dans **« Mes sites »**, créer un second site pour vérifier la gestion multi-sites ; il apparaît aussi dans un autre navigateur connecté au même compte.
- [ ] **Tableau de bord « Mes sites »** (étape 22) : chaque site montre son nom, son pack, son statut (**Brouillon**, **Publié** ou **Modifications non publiées**), son adresse publique, la date de dernière publication et celle de dernière modification. Modifier un texte d'un site publié à l'étape 6, revenir à « Mes sites » : le statut passe à **« Modifications non publiées »** ; **« Republier »** depuis le tableau de bord le remet à **« Publié »**, met la date de dernière publication à jour et affiche la date dans le message. **« Publier »** (site généré mais jamais publié), **« Dépublier »** (avec confirmation), **« Voir le site »** (nouvel onglet) et **« Modifier »** fonctionnent depuis la carte du site.
- [ ] « Mes sites » à 375 px : pas de défilement horizontal, boutons d'au moins 44 px ; pendant le chargement, « Chargement de vos sites… » ; serveur arrêté, un message d'erreur en français avec **« Réessayer »**.
- [ ] Cliquer sur **« Supprimer »** (étape 22) : la boîte de confirmation indique que le site est mis hors ligne immédiatement et **restaurable pendant 30 jours** (plus de « à confirmer »). Après confirmation : le site quitte la liste, son adresse publique répond **HTTP 404**, il apparaît sous **« Sites supprimés »** avec sa date de suppression définitive, et son panier local est retiré. Ses données et fichiers (`backend/data/…/<id du site>/`) restent jusqu'à la purge. **« Restaurer »** le remet dans la liste en **brouillon** (à republier).
- [ ] Purge (étape 22) : dans `psql`, reculer la suppression d'un site de 31 jours (`UPDATE site SET deleted_at = now() - interval '31 days' WHERE id = '<id>';`) : il disparaît des « Sites supprimés » et « Restaurer » répond « Le délai de récupération… est dépassé ». La purge quotidienne (3 h, `DeletionPurgeService`) efface ensuite sa ligne, ses pages, son catalogue, ses commandes et ses fichiers ; le journal du backend n'affiche que des nombres.
- [ ] **« Supprimer mon compte… »** (étape 22, en bas de « Mes sites ») : un mauvais mot de passe est refusé (« Mot de passe incorrect. ») ; avec le bon, déconnexion, tous les sites hors ligne (HTTP 404). Se reconnecter : un encadré indique que le compte a été supprimé, avec la date de suppression définitive et **« Restaurer mon compte »** ; un mauvais mot de passe donne le message générique. « Restaurer mon compte » reconnecte, et les sites reviennent en brouillon.
- [ ] La Politique de confidentialité (§ 6) et les CGU (§ 11) décrivent le délai de récupération de 30 jours et la conservation dans les sauvegardes (durée « à compléter » jusqu'à l'étape 17) ; la version affichée est `2026-12-04-2-projet`. La Politique de confidentialité (§ 3, 4, 6 et 8) indique aussi que les administrateurs de la plateforme peuvent consulter vos données pour l'assistance, la modération et les demandes RGPD, que chaque consultation et action est journalisée, et ce que le journal garde après l'effacement.

### 8. Panneau d'administration de la plateforme (étape 40)

La version détaillée est la section 11 de `docs/qa/checklist-backend.md` ; `e2e/admin.spec.ts` (`npm run e2e`) déroule le parcours dans un navigateur à 375 et 1280 px.

- [ ] Avec `ADMIN_EMAIL` et `ADMIN_PASSWORD` (≥ 12 caractères) dans `backend/.env` et la table `admin` vide, démarrer le backend : le journal du backend annonce la création du compte avec l'e-mail seulement. Au redémarrage, rien ne se passe ; sans ces variables ou avec un mot de passe trop court, un avertissement et le backend démarre quand même.
- [ ] Ouvrir `http://localhost:3000/admin` : « Espace administrateur ». Un compte client ne s'y connecte pas (message générique), et une session client n'ouvre aucune route `/api/admin` (HTTP 401), ni l'inverse.
- [ ] Après la connexion, la « Vue d'ensemble » affiche les quatre chiffres, les suppressions en cours, les dernières actions, les inscriptions et les publications récentes.
- [ ] « Clients » et « Sites » : recherche, filtres avec leurs nombres, 25 lignes par page, jamais d'empreinte de mot de passe. La fiche d'un client montre ses sites, ses commandes et ses entrées du journal ; l'ouvrir ajoute une entrée « Fiche consultée » au journal.
- [ ] « Dépublier » un site (avec un motif) : son adresse publique répond HTTP 404, le sous-domaine reste réservé. « Restaurer » un site ou un compte supprimé depuis moins de 30 jours : il revient en brouillon chez le client. « Export RGPD » télécharge le même fichier que « Télécharger mes données ». Chaque action apparaît dans « Journal » avec son motif.
- [ ] Après la purge d'un client (voir la section 7), ses entrées restent dans le « Journal », avec « Client purgé » comme cible.
- [ ] « Mot de passe » : l'actuel est demandé, le nouveau fait au moins 12 caractères ; les autres sessions administrateur sont fermées.

# Atelier Web — Prototype front-end de créateur de site web IA (2 versions)

Prototype complet destiné aux petites entreprises françaises, livré en **deux versions synchronisées** partageant le même stockage local (`localStorage`, clés `atelier_web_v1_*`), un design moderne **Editorial Studio Minimal** et des **animations fluides par bloc** (respectant `prefers-reduced-motion`).

---

## Les 2 versions livrées

### 1. Version HTML / CSS / JavaScript natifs (sans framework, sans build, sans backend)

Située dans le dossier `/vanilla/` :

- `vanilla/index.html` — structure HTML5 sémantique et accessible (langue `fr`).
- `vanilla/styles.css` — design studio moderne mobile-first, animations par bloc (`@keyframes`, `IntersectionObserver`, respect de `prefers-reduced-motion`).
- `vanilla/app.js` — logique complète sans dépendance : authentification SHA-256, assistant 8 étapes, RDAP, génération IA simulée avec reprise sur erreur, éditeur en direct, catalogue Pack 2, boutique, panier et gestion multi-sites.

### 2. Version ReactJS + TypeScript + Tailwind CSS + Motion

Située dans `/src/` et servie à la racine `/` via `index.html` :

- `src/App.tsx` — orchestration de l'assistant 8 étapes, gestion multi-sites, modales accessibles, visionneuse de site publié et transitions `AnimatePresence`.
- `src/components/MotionBlock.tsx` — composant d'animation par bloc (`motion/react`, propriétés GPU uniquement, `MotionConfig reducedMotion="user"`).
- `src/components/WizardSteps.tsx`, `Step6PreviewEditor.tsx`, `Step7Catalogue.tsx`, `GeneratedSiteView.tsx`, `SitesAndLegal.tsx` — composants modulaires pour chaque étape et la boutique Pack 2.
- `src/lib/` (`api.ts`, `storage.ts`, `domainCheck.ts`, `storefront.ts`) — client de l'API et logique métier partagée ; schéma `localStorage` identique à la version HTML/JS. La génération IA est faite par le serveur (`POST /api/generate-site`, étape 07).

> **Bascule en un clic :** la barre de navigation supérieure des deux versions permet de passer instantanément de la **Version ReactJS** (`/`) à la **Version HTML/JS** (`/vanilla/index.html`) en conservant le compte connecté, les sites, les produits, les commandes et le panier.

---

## Lancer le projet

### Mode complet (les 2 versions sur le même serveur)

```bash
npm install
npm run dev
```

- **Version ReactJS** : `http://localhost:3000/`
- **Version HTML / CSS / JS natifs** : `http://localhost:3000/vanilla/index.html`

### Lancer uniquement la version HTML / CSS / JS (zéro build)

```bash
python3 -m http.server 8000 --directory vanilla
```

Puis ouvrez `http://localhost:8000/index.html` dans votre navigateur (un repli SHA-256 en JavaScript est prévu si `crypto.subtle` n'est pas disponible hors contexte sécurisé `localhost`/`https`).

---

## Ce qui est réel vs simulé (mock)

| Composant                                           | Statut dans ce prototype                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Notes pour la version de production                                                      |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Vérification de domaine (RDAP)**                  | **Serveur** depuis l'étape 09 : `GET /api/domains/check` interroge directement le registre RDAP de l'extension (`rdap.nic.fr` pour `.fr` ; rdap.org seulement pour `.eu`, sans registre RDAP), une requête à la fois par registre, avec une pause après un 429 (délai de 5 s), met le résultat en cache 10 minutes dans la table `verification_domaine` et limite à 10 vérifications par minute et par client. Toute réponse incertaine donne « inconnu », jamais « libre ». Les noms en `.fr` interdits par la charte de l'AFNIC sont refusés avant la vérification. Le domaine choisi et son statut sont enregistrés avec le site. Mode simulation réservé au développement. Étude : `docs/spec/rdap-afnic.md` (étape 10). | Rien pour la vérification. L'achat du domaine reste simulé.                              |
| **Génération IA**                                   | **Serveur** depuis l'étape 07 : `POST /api/generate-site` génère le plan, le valide (schéma partagé), fait 1 nouvelle tentative automatique puis renvoie une erreur claire. Générateur provisoire (modèles par secteur) tant que `GEMINI_API_KEY` est vide ; la clé reste côté serveur. La démo hors ligne (`vanilla/`) garde son générateur simulé.                                                                                                                                                                                                                                                                                                                                                                         | Brancher la vraie clé Gemini et le prompt définitif (étape 11).                          |
| **Persistance des données & images**                | **Locale** (`localStorage`, images encodées en data URL avec alerte de quota). Depuis l'étape 05, le site est aussi créé sur l'API à l'étape 2 et les informations de l'entreprise y sont enregistrées à l'étape 4 (`/api/sites`). Le logo est téléversé sur le serveur (dossier `DATA_DIR`, chemin en base) ; les autres images restent en data URL jusqu'à l'étape 12. Depuis l'étape 08, les textes et couleurs modifiés à l'étape 6 sont enregistrés automatiquement en base (sauf les images des sections).                                                                                                                                                                                                             | Remplacer par PostgreSQL + stockage de fichiers (volume `/data` puis stockage objet S3). |
| **Comptes, mots de passe et sessions**              | **Réel côté serveur** pour la version React (API `/api/auth`, hachage `Argon2id`, session en cookie `httpOnly`, limitation du débit avec HTTP 429). La démo HTML/JS hors ligne garde ses comptes locaux (SHA-256 côté client).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Fait à l'étape 04. Les sites restent dans `localStorage` jusqu'à l'étape 12.             |
| **Hébergement publié**                              | **Simulé** (URL affichée sur le domaine choisi + visionneuse plein écran)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Brancher sur l'hébergeur cible retenu.                                                   |
| **Paiement en ligne**                               | **Hors v1** (affiché comme « Bientôt disponible »)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | À intégrer lors d'une version ultérieure.                                                |
| **Textes juridiques (CGU, Confidentialité, AFNIC)** | **Textes provisoires**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | À remplacer par les textes juridiques définitifs avant mise en ligne.                    |

---

## Liste de vérification des tests (FR)

Les tests ci-dessous s'appliquent aux deux versions (ReactJS et HTML/CSS/JS) :

### 1. Inscription, connexion et RGPD

Version React (API requise : `npm run dev` à la racine, PostgreSQL démarré) :

- [ ] À l'étape 1, créer un compte avec nom, e-mail et mot de passe (≥ 8 caractères). Un e-mail déjà utilisé est refusé.
- [ ] Vérifier en base (`client.password_hash`) que la valeur commence par `$argon2id$`, et dans les outils développeur que le cookie `sf_session` est `HttpOnly` (absent de `document.cookie`).
- [ ] Recharger la page : la session est conservée.
- [ ] Se déconnecter, tenter une connexion avec un mauvais mot de passe (message « Adresse e-mail ou mot de passe incorrect. »), puis se reconnecter avec les bons identifiants.
- [ ] Déconnecté, cliquer sur « Mes sites » ou sur une étape de l'assistant : le formulaire d'inscription / connexion s'affiche à la place.
- [ ] Six tentatives de connexion en moins d'une minute avec le même e-mail : la sixième affiche « Trop de tentatives… » (HTTP 429).
- [ ] Compte de démonstration local (après `npm run db:seed -w backend`) : `demo@siteforge.local` / `demo-siteforge`.

Les deux versions :

- [ ] Cliquer sur **« Télécharger mes données »** et vérifier qu'un fichier JSON est téléchargé sans aucun hachage de mot de passe.
- [ ] Basculer vers l'autre version depuis la barre supérieure (`Version HTML/JS` ↔ `Version ReactJS`). Depuis l'étape 04, les comptes ne sont plus partagés : la démo HTML/JS hors ligne garde ses comptes locaux, la version React utilise ceux du serveur.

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

- [ ] Avec un logo coloré (étape 4), l'onglet **Couleurs** de l'étape 6 affiche « Palette proposée à partir du logo » avec trois couleurs lisibles sur fond blanc ; « Accepter » recolore l'aperçu et affiche « ✓ Palette appliquée ». Sans logo (ou avec un logo noir et blanc), la palette proposée est celle du style choisi.
- [ ] « Choisir une autre palette » affiche les palettes prédéfinies et les sélecteurs : modifier la couleur principale, secondaire et d'accent et vérifier la mise à jour instantanée de l'aperçu (un contraste trop faible est signalé).
- [ ] Enregistrement automatique : sous le titre de l'étape 6, l'indicateur passe à « Enregistrement… » pendant la saisie puis à « Enregistré » environ 1 s après la dernière frappe. Modifier un texte et une couleur, recharger la page, se déconnecter puis se reconnecter : les valeurs reviennent (elles sont en base : `GET /api/sites/<id>/plan`).
- [ ] Vider le titre d'une section : l'indicateur affiche « Erreur d'enregistrement » avec la raison, l'aperçu garde la saisie, et l'enregistrement reprend dès que le titre est corrigé. Backend arrêté : un toast « Modification non enregistrée : … » apparaît une seule fois, la modification reste à l'écran.
- [ ] Onglet **Textes** : choisir chaque section dans « Section à modifier » (Accueil, À propos, Services, Contact, Pied de page) et modifier ses champs (engagements, valeurs, prix indicatifs compris) : vérifier que la saisie reste fluide (sans perte de focus) et que l'aperçu se met à jour en direct.
- [ ] Le site vitrine est **une seule page** : cliquer sur À propos, Services ou Contact dans le menu du site (ou sur « Nous contacter », « Demander un renseignement ») fait défiler jusqu'à la section, sans changer de page. Sur un site Pack 2, « Boutique » ouvre toujours les pages de la boutique, et un clic sur Contact depuis la boutique revient à la page et descend à la section.
- [ ] Un site créé avant l'étape 06 (plan en quatre pages dans `localStorage`) s'affiche toujours, converti en une page de sections.
- [ ] Formulaire de contact : dans l'aperçu de l'étape 6, l'envoi indique « Aperçu : … aucun message n'est envoyé ». Dans le site publié (simulation), un message valide affiche « Merci, votre message a bien été envoyé. » et s'enregistre (table `contact_message`) ; un champ invalide affiche le message d'erreur en français.
- [ ] Basculer l'aperçu entre **Ordinateur** et **Mobile** et vérifier la mise en page responsive.

### 5. Catalogue Pack 2 et visibilité des catégories

- [ ] Choisir le Pack 2 (étape 2) puis ouvrir l'étape 7.
- [ ] Vérifier qu'une sous-catégorie (niveau 2) ne peut être rattachée qu'à une catégorie de niveau 1 (impossible de créer un niveau 3).
- [ ] Créer une catégorie visible sans produit actif → vérifier qu'elle **n'apparaît pas** sur la boutique.
- [ ] Ajouter un produit au statut **« Brouillon »** dans cette catégorie → vérifier que la catégorie reste absente de la boutique.
- [ ] Passer le produit en statut **« Actif »** → vérifier que la catégorie et le produit apparaissent immédiatement sur la boutique.
- [ ] Cliquer sur **« Masquer »** sur la catégorie → vérifier qu'elle disparaît aussitôt de la boutique.
- [ ] Ouvrir une sous-catégorie dans la boutique → vérifier le tri (nouveautés, prix croissant/décroissant), le filtre recherche / en stock, l'état vide si aucun résultat, et le lien retour vers la catégorie parente.

### 6. Panier, totaux et commande sans paiement

- [ ] Sur une page produit, vérifier le prix en EUR avec 2 décimales (et le prix barré optionnel), le stock, puis cliquer sur **« Ajouter au panier »**.
- [ ] Ouvrir le panier, modifier les quantités (`+` / `−`) et vérifier le calcul exact des sous-totaux et du total TTC.
- [ ] Recharger la page du navigateur (`F5`) et vérifier que le panier est toujours conservé (`localStorage`).
- [ ] Remplir le formulaire de commande (vérifier la mention **« Paiement en ligne : Bientôt disponible »**) et valider : vérifier que le panier se vide, que la confirmation affiche le statut **« nouvelle »**, et que la commande apparaît dans l'onglet **« Commandes »** de l'étape 7.

### 7. Publication, multi-sites et confirmation de suppression

- [ ] À l'étape 8, lancer **« Re-vérifier le domaine maintenant »**, publier le site, ouvrir la vue **« Ouvrir le site publié »**, puis dépublier (statut « brouillon »).
- [ ] Dans **« Mes sites »**, créer un second site pour vérifier la gestion multi-sites.
- [ ] Cliquer sur **« Supprimer le site »** : vérifier l'apparition d'une boîte de confirmation mentionnant le **délai de récupération de 30 jours prévu (à confirmer)**, puis confirmer et vérifier que le site, ses données et son panier sont supprimés.

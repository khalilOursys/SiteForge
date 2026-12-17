# Liste de vérification : le frontend sur le backend (T029)

Étape 19. Reprise de la « Liste de vérification des tests (FR) » de `frontend/README.md`, adaptée à
l’API NestJS : rien d’un site n’est gardé dans le navigateur (sauf le panier des visiteurs), les mots
de passe sont hachés en Argon2id côté serveur, le cache RDAP est la table `verification_domaine`, la
publication donne un vrai sous-domaine `<sous-domaine>.localhost:3000` et les sites non publiés
répondent en 404.

## Comment l’utiliser

- **Environnement** : `npm run dev` à la racine (API :3001, Vite :3000), PostgreSQL 16 démarré (`npm run db:up`, conteneur Docker), base
  migrée (`npm run db:migrate -w backend`). Avec ou sans `GEMINI_API_KEY` : le point 3.7 note le
  générateur utilisé.
- **Deux colonnes par point** : **Ordinateur** (fenêtre de 1280 px) et **Mobile (375 px)** (fenêtre de
  375 × 812 px, tactile). Chaque point d’interface est vérifié aux deux tailles.
- **Valeurs** : `OK`, `Échec` (avec le ticket `T0NN` créé dans `backlog.md`, décision
  `bug-tracking`), `À faire`, ou `s.o.` (sans objet) pour une vérification purement serveur (base,
  fichiers, `curl`) qui ne dépend pas de la taille de la fenêtre : elle est faite une fois, dans la
  colonne Ordinateur.
- **Comment c’est vérifié** (décision `test-driver`) : Claude pilote l’application avec Playwright
  et contrôle la base (`psql`), l’API et les fichiers de `backend/data/` ; les points qu’il ne peut pas
  automatiser sont marqués **(manuel)** et restent à l’utilisateur.
- Les simulations RDAP et IA existent toujours, en développement seulement (décisions `domain-sim`
  et `generation-sim`) : les blocs « … (développement uniquement) » n’apparaissent pas dans un build de
  production (point 9.2).

## 1. Inscription, connexion et RGPD

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 1.1 | À l’étape 1, créer un compte avec nom, e-mail et mot de passe (≥ 8 caractères). Un e-mail déjà utilisé est refusé avec un message en français. | OK | OK | Doublon (même e-mail en majuscules) refusé : « Un compte existe déjà… » ; mot de passe < 8 refusé. |
| 1.2 | Sans cocher « J’accepte les CGU et la Politique de confidentialité », la création est refusée (« Vous devez accepter les CGU… »). Les liens « Conditions générales d’utilisation » et « Politique de confidentialité » ouvrent le texte dans un nouvel onglet (`/#cgu`, `/#confidentialite`) sans vider le formulaire. | OK | OK | Les deux liens ouvrent `/#cgu` et `/#confidentialite` dans un onglet ; nom et e-mail conservés. |
| 1.3 | En base, après inscription : `client.terms_accepted_at` et `client.terms_version` sont remplis ; `client.password_hash` commence par `$argon2id$` (aucun hachage côté navigateur, rien dans `localStorage`). | OK | s.o. | `$argon2id$…`, CGU acceptées (version `2026-12-03-projet`) ; `localStorage` vide. |
| 1.4 | Le cookie `sf_session` est `HttpOnly` : absent de `document.cookie` ; la table `session` ne contient que le SHA-256 du jeton. | OK | s.o. | `HttpOnly`, `SameSite=Lax` ; `session.token_hash` = SHA-256 (64 hex), différent du cookie. |
| 1.5 | Recharger la page : la session est conservée. | OK | OK |  |
| 1.6 | Se déconnecter, se connecter avec un mauvais mot de passe (« Adresse e-mail ou mot de passe incorrect. »), puis avec les bons identifiants. | OK | OK |  |
| 1.7 | Déconnecté, cliquer sur « Mes sites » ou sur une étape de l’assistant : le formulaire d’inscription / connexion s’affiche à la place. | OK | OK |  |
| 1.8 | Six tentatives de connexion en moins d’une minute avec le même e-mail : la sixième affiche « Trop de tentatives… » (HTTP 429). | OK | OK | 6e tentative : « Trop de tentatives. Veuillez patienter une minute… ». |
| 1.9 | Compte de démonstration (après `npm run db:seed -w backend`) : connexion avec `demo@siteforge.local` / `demo-siteforge`. | OK | OK | Compte présent en base (seed déjà fait) ; 1 site. |
| 1.10 | Dans « Mes sites », **« Télécharger mes données »** télécharge un fichier JSON (`GET /api/me/export`) avec le compte et chaque site (plan, catalogue, commandes, messages de contact), sans hachage de mot de passe ni session. | OK | OK | `siteforge-mes-donnees-AAAA-MM-JJ.json` : `account`, `sites`… ; ni hachage ni jeton. |
| 1.11 | Le lien « Démo HTML/JS » de la barre supérieure (et « Démo hors ligne HTML / CSS / JS » du pied de page) ouvre la démo hors ligne avec son bandeau « Démo hors ligne » ; elle ne voit ni les comptes ni les sites de la version React. | OK | OK | Bandeau « Démo hors ligne » ; la démo ne voit pas les comptes React. |
| 1.12 | **« Supprimer mon compte… »** (en bas de « Mes sites », étape 22) : un mauvais mot de passe est refusé (« Mot de passe incorrect. ») sans rien changer ; avec le bon, déconnexion, sites publiés hors ligne (HTTP 404), `client.deleted_at` rempli. À la reconnexion, un mauvais mot de passe donne le message générique ; le bon affiche « Ce compte a été supprimé… » avec la date de suppression définitive (30 jours) et **« Restaurer mon compte »**, qui reconnecte : les sites reviennent en brouillon, toujours hors ligne jusqu’à « Republier ». | OK | OK | Site public 200 → 404 ; « Ce compte a été supprimé… », suppression définitive le 03/01/2027 ; après restauration, `deleted_at` vide et site en brouillon. |

## 2. Deux navigateurs (vérification de l’étape 12 dans un vrai navigateur)

L’étape 12 n’a vérifié ce point que par l’API (deux jeux de cookies, décision `browser-test-step`) :
c’est ici sa première exécution dans un navigateur. « Navigateur B » = un second contexte Playwright
sans cookies ni `localStorage` (équivalent d’une fenêtre privée ou d’un autre navigateur).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 2.1 | Navigateur A : créer un site Pack 2 avec un logo, des infos d’entreprise, un domaine vérifié, un plan généré, une image de section, une catégorie et un produit avec image. | OK | OK | Site Pack 2 complet créé dans le navigateur A. |
| 2.2 | Navigateur B, même compte : « Mes sites » liste le site ; pack, infos, domaine, logo, plan (textes modifiés compris), image de section, catégorie, produit et leurs images sont là et s’affichent (fichiers servis par `/api/files/…`). | OK | OK | Navigateur B (contexte neuf) : site, domaine, titre modifié, logo et 2 images de section servis (200), 4 produits ; depuis l’étape 38, les 2 commandes (invitée en 7.4, avec un compte client en 7.9). |
| 2.3 | Une modification faite dans B (texte à l’étape 6, stock à l’étape 7) apparaît dans A après rechargement. | OK | OK | Titre modifié dans B, relu dans A après rechargement. |
| 2.4 | Une commande passée par un visiteur sur le site publié apparaît dans la page « Commandes » de l’espace **« Gérer »** de la boutique (étape 49) dans A et dans B. | OK | OK | Commande du visiteur listée dans A (7.4) et dans B (2.2). |

## 3. Vérification de domaine RDAP (dont cas incertain)

La vérification passe par le serveur (`GET /api/domains/check`) ; le navigateur n’appelle plus RDAP.

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 3.1 | À l’étape 3, **« Continuer vers le logo et l’activité »** reste désactivé (« Vérifiez la disponibilité du nom de domaine pour continuer. ») tant qu’aucun résultat n’est affiché pour le nom saisi ; modifier le nom ou l’extension après une vérification en demande une nouvelle. | OK | OK |  |
| 3.2 | En `.fr`, le bloc **« Règles d’éligibilité de l’AFNIC pour un nom en .fr »** s’affiche (quatre points, lien « Lire la charte de nommage de l’AFNIC » dans un nouvel onglet) et la case doit être cochée pour continuer. | OK | OK |  |
| 3.3 | En `.fr`, `co` ou `mairie-gouv` → « Ce nom ne peut pas être enregistré en .fr : il est réservé ou interdit par la charte de nommage de l’AFNIC… », sans requête RDAP ; le même nom en `.com` se vérifie normalement. `ab--cd` → « Nom de domaine invalide… ». | OK | OK | Aucune requête pour `co.fr` / `mairie-gouv.fr` ; `ab--cd` invalide ; `co.com` vérifié (Pris). |
| 3.4 | `google.com` → **« Pris »** (RDAP 200). | OK | OK |  |
| 3.5 | `exemple-inexistant-987654.com` → **« Libre (à confirmer) »** (RDAP 404), avec la mention qu’un 404 ne garantit pas toujours la disponibilité. | OK | OK | Mention « à confirmer » affichée. |
| 3.6 | Re-vérifier le même domaine aussitôt → **« Résultat en cache (10 min) »**. En base, `verification_domaine` contient une seule ligne pour ce domaine, `expires_at` ≈ `checked_at` + 10 min ; le journal du backend ne montre pas de seconde requête RDAP. | OK | OK | 1 ligne valide dans `verification_domaine`, HTTP 404, `expires_at` = `checked_at` + 10 min. |
| 3.7 | `europa.eu` → **« Inconnu »** (pas de serveur RDAP pour `.eu`). | OK | OK | RDAP réel (rdap.org). |
| 3.8 | Dans « Options de test RDAP (développement uniquement) », **« Simuler erreur réseau / 503 → inconnu »** → statut **« Inconnu »** (jamais « libre ») avec **« Réessayer »**. Backend arrêté → « Impossible de joindre le serveur… ». | OK | OK | Simulation 503 → Inconnu + « Réessayer » ; requête coupée → « Impossible de joindre le serveur… ». |
| 3.9 | Onze vérifications dans la même minute : la onzième affiche « Limite de 10 vérifications par minute atteinte… » (HTTP 429) et le dernier résultat reste affiché. | OK | OK | 11e vérification refusée (simulation « libre »), le 10e résultat reste affiché. |
| 3.10 | **« Continuer »** enregistre le domaine sur le site (`PATCH /api/sites/:id`) : en base, `site.domain_status` / `domain_checked_at` reprennent la dernière vérification réelle ; après une réponse simulée, le statut reste vide. | OK | s.o. | Après réponse simulée : `domain_status` NULL ; après `google.com` réel : `taken`. |

## 4. Logo, informations et sortie IA invalide

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 4.1 | À l’étape 2, choisir un pack puis « Continuer » : le site est créé sur l’API (`GET /api/sites` le liste en brouillon avec ce pack). | OK | OK |  |
| 4.2 | À l’étape 4, téléverser un logo PNG/JPG/SVG (≤ 2 Mo) : l’aperçu vient de `/api/files/logos/…`, le fichier est dans `backend/data/logos/<id du site>/`. Texte alternatif et description en français avec compteur de caractères. | OK | OK | Fichier dans `logos/<id>/` ; compteur « N / 500 ». |
| 4.3 | Un fichier > 2 Mo, un format non pris en charge, puis un fichier texte renommé en `.png` : chacun est refusé avec un message en français et l’ancien logo reste en place. | OK | OK | « Le fichier dépasse… 2 Mo. » / « Format non pris en charge… » (GIF, texte renommé) ; logo conservé. |
| 4.4 | Un SVG contenant `<script>` est accepté mais nettoyé (son URL ne contient aucun script, en-tête `Content-Security-Policy` restrictif). Remplacer le logo supprime l’ancien fichier ; « Supprimer » retire le logo. | OK | OK | Ni `<script>` ni `onload` ; CSP `default-src 'none'…` ; ancien fichier supprimé ; « Supprimer » vide le dossier. |
| 4.5 | « Continuer » avec le formulaire vide : erreurs en français (nom, activité, description, au moins un e-mail ou un téléphone), l’étape 5 n’est pas atteinte. « 12 34 » est refusé comme téléphone. | OK | OK | Quatre erreurs listées ; « 12 34 » refusé. |
| 4.6 | Formulaire rempli puis « Continuer » : l’étape 5 s’ouvre et `GET /api/sites` renvoie ces informations. Après génération, la section Contact affiche les coordonnées saisies. | OK | OK |  |
| 4.7 | À l’étape 5, la génération (`POST /api/generate-site`, 200) affiche le plan et le compteur « Générations » augmente (valeur de l’API). Le journal du backend nomme le générateur (`gemini` ou `stub`), jamais la clé. | OK | OK | Générateur `stub` (API de test, pas d’appel Gemini) ; journal « attempt 1/2: plan saved (stub) », sans clé. |
| 4.8 | « Simulation de sortie IA invalide (développement uniquement) » → **« Sortie invalide (1er essai) → nouvelle tentative auto réussie »** : le message indique la nouvelle tentative automatique (1/1) réussie, le plan s’affiche. | OK | OK | Message « … nouvelle tentative automatique (1/1) » ; compteur à 2. |
| 4.9 | **« Sortie invalide persistante → 1 tentative puis message d’erreur »** : HTTP 502 et « La génération n’a pas abouti. Veuillez réessayer dans quelques instants. » ; le plan précédent reste affiché. | OK | OK | HTTP 502, plan conservé. L’apostrophe droite de « n'a pas abouti » (**T067**) est corrigée le 2026-12-04. |
| 4.10 | Onze générations en moins d’une heure avec le même compte : la onzième affiche « Vous avez atteint la limite de générations… » (HTTP 429). | OK | OK | Requêtes 4 à 11 : 7 × 200 puis 429 et le message. |
| 4.11 | Réseaux sociaux de l’étape 4 (étape 38, T082) : un lien Instagram hors du domaine d’Instagram et un numéro WhatsApp fixe sont refusés à « Continuer » (« Lien Instagram invalide… », « Numéro WhatsApp invalide… ») ; `www.Instagram.com/…` (sans `https://`) et un mobile `06 …` sont acceptés. Le site publié les montre au point 8.6b. | OK | OK | Étape 39 : Instagram hors domaine et numéro fixe refusés en français ; adresse sans `https://` et numéro mobile acceptés. |

## 5. Édition en direct dans l’aperçu

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 5.1 | Avec un logo coloré, l’onglet **Couleurs** de l’étape 6 propose « Palette proposée à partir du logo » (trois couleurs lisibles sur fond blanc) ; « Accepter » recolore l’aperçu (« ✓ Palette appliquée »). Sans logo ou avec un logo noir et blanc, la palette proposée est celle du style. | OK | OK | Palette du logo acceptée ; cas sans logo non rejoué (vérifié à l’étape 08). |
| 5.2 | « Choisir une autre palette » : palettes prédéfinies et sélecteurs ; changer les couleurs principale, secondaire et d’accent met l’aperçu à jour aussitôt ; un contraste trop faible est signalé. | OK | OK | Contraste trop faible signalé pour `#facc15`. |
| 5.3 | Enregistrement automatique : l’indicateur passe à « Enregistrement… » pendant la saisie puis à « Enregistré » ~1 s après. Texte et couleur modifiés reviennent après rechargement, déconnexion et reconnexion (en base : `GET /api/sites/<id>/plan`). | OK | OK | Titre relu après rechargement puis déconnexion / reconnexion, et dans `GET /api/sites/<id>/plan`. |
| 5.4 | Titre de section vidé : « Erreur d’enregistrement » avec la raison, la saisie reste, l’enregistrement reprend une fois le titre corrigé. Backend arrêté : un seul toast « Modification non enregistrée : … », la modification reste à l’écran. | OK | OK | Erreur affichée avec sa raison ; hors ligne : 1 seul toast, saisie conservée, reprise ensuite. Retaper le titre enregistré remet « Enregistré » (**T068**, corrigé le 2026-12-04). |
| 5.5 | Onglet **Textes** : chaque section de « Section à modifier » (Accueil, À propos, Services, Contact, Pied de page) se modifie, engagements, valeurs et prix indicatifs compris ; saisie fluide (pas de perte de focus), aperçu à jour en direct. | OK | OK | Accueil, À propos, Services, Contact, Pied de page : focus conservé, aperçu à jour. |
| 5.6 | Le site a **des pages séparées** depuis l’étape 38 (T082) : dans l’aperçu de l’étape 6, le menu « Contact » ouvre la page Contact (avec sa section et son formulaire) sans changer l’adresse du créateur ; sur un Pack 2, « Boutique » ouvre les pages de la boutique et « Contact » depuis la boutique ramène à la page Contact. | OK | OK | Étape 39 : le menu « Contact » de l’aperçu ouvre la page Contact (section et formulaire) ; l’accueil, « À propos » et « Services » sont des pages à part. |
| 5.6b | Pack 2, dans l’aperçu de l’étape 6 (étape 38) : la boutique se parcourt dans le cadre (menu « Boutique » → une catégorie → « Aperçu » d’une carte ouvre sa fenêtre (étape 38 partie M) → un produit → « Ajouter au panier » → « Panier (1) » → « Passer la commande » → formulaire de commande `/commande`) ; la validation affiche « Aperçu : … aucune commande n’est envoyée », le créateur reste sur l’étape 6 et aucune commande n’est enregistrée. | OK | OK | Étape 38 (2026-12-08) : « Boutique » → « Accessoires » → produit → panier → `/commande` → « Aperçu : … » ; étape 6 conservée, aucune ligne en base ; le panier de l’aperçu est ensuite retiré du `localStorage`. |
| 5.6c | Les pages du site dans l’aperçu de l’étape 6 (étape 38, T082) : choisir une section dans « Section à modifier » ouvre sa page dans le cadre, à la section (« À propos » → `/a-propos`, « Contact » → `/contact` avec le formulaire, « Bandeau de réassurance » → l’accueil au bandeau) ; le menu du site change de page (lien courant marqué) ; modifier une section depuis une autre page rouvre sa page. | OK | OK | Étape 38 (2026-12-08) : À propos → « Notre histoire » à la section, Contact → « Contactez-nous » avec le formulaire, bandeau → accueil, bandeau à l’écran ; menu « Services » → « Nos prestations » (`aria-current`) ; titre du contact modifié depuis l’accueil → `/contact`, « Enregistré ». |
| 5.6d | Les pages d’information dans l’aperçu de l’étape 6 (étape 38, T081) : l’onglet « Mentions légales » → « Voir la page dans l’aperçu » ouvre `/mentions-legales` ; le lien « CGV » du pied de page fait défiler jusqu’à la section ; le sommaire défile dans la page ; « Questions fréquentes » du pied ouvre `/faq` (questions en accordéon) ; choisir « Questions fréquentes (FAQ) » dans « Textes » ouvre `/faq` et une question modifiée s’y affiche. | Échec (T099) | OK | Étape 24 (2026-12-16) : à 1280 px (onglet « Grand écran »), « Accueil » depuis `/faq` ne change pas la page de l’aperçu, 3 essais sur 3 → T099 ; OK à 375 px. Étape 38 (2026-12-08) : onglet « Mentions légales » → « Informations légales » ; pied « CGV » → section `#cgv` à l’écran ; sommaire → `#confidentialite` ; pied « Questions fréquentes » → `/faq`, accordéon ouvert ; « Questions fréquentes (FAQ) » choisi depuis l’accueil → `/faq`, question modifiée visible, « Enregistré ». |
| 5.6e | Les comptes clients dans l’aperçu de l’étape 6 (étape 38, T080) : l’icône « Mon compte » de l’en-tête ouvre `/compte` avec des données d’exemple (« Bonjour, … », commandes) et l’avis « Aperçu : les comptes clients fonctionnent sur le site publié. » ; les onglets changent ; « Déconnexion » mène à `/connexion`, dont les formulaires affichent le même avis ; aucun appel aux routes publiques. | OK | OK | Étape 38 (2026-12-09) : icône → `/compte` « Bonjour, … » et l’avis ; « Mes commandes » sélectionné avec ses lignes d’exemple ; « Déconnexion » → `/connexion` ; « Se connecter » → avis d’aperçu ; aucune requête `/api/public/`. |
| 5.6f | Les marques partenaires (étape 38, partie N) : dans « Textes », choisir « Marques partenaires » (Pack 2) ; « + Ajouter une marque », saisir le nom, la phrase et le lieu : « Enregistré », et l’accueil de l’aperçu montre la carte (initiales, nom, lieu) dans le carrousel « Nos maisons partenaires » à la place du bandeau « Un projet, une question ? ». | OK | OK | Étape 38 (2026-12-09) : « Atelier du Lin » (badge « AD », « Roubaix ») enregistré, carte dans le cadre, plus de `#s-cta` ; `site.brands` en base. |
| 5.6g | L’accueil publié d’une boutique (étape 38, partie N) : « Nouveautés par rayon » a un onglet par catégorie de premier niveau (nom et nombre) ; la souris et les touches ←, →, Début et Fin changent d’onglet (`aria-selected`), un seul panneau visible, le produit le plus récent en premier ; dans un rayon de plus d’un écran, « Produits suivants » / « Produits précédents » font défiler les cartes, désactivés aux bouts, et les points suivent (un point ramène au début) ; la marque ajoutée en 5.6f s’affiche, sans bandeau « Un projet, une question ? ». | OK | OK | Étape 38 (2026-12-09) : rayon « Linge de table » de 5 produits ajouté par l’API pour le point puis retiré ; 3 onglets, souris, →, Début, Fin, ← ; un seul panneau ; « Sets de table en lin » en premier ; 5 points à 375 px, 2 à 1280 px, flèches désactivées aux bouts ; marque publiée par 8.2. |
| 5.6h | Le carrousel d’accueil dans l’étape 6 (étape 38, partie Q) : « Textes », section « Accueil » : un bloc par diapositive (« Diapositive 1 sur 3 »…), le site généré en a 3 ; « Supprimer » la 3, puis la 2 : l’aperçu passe à 2 diapositives, puis à une seule, sans flèches ni points, et le dernier « Supprimer » disparaît ; « + Ajouter une diapositive » deux fois (le bouton disparaît à 3) ; changer le titre de la diapositive 2 : « Enregistré », le cadre montre la diapositive 2 et le plan enregistré contient le titre. Les photos se choisissent par diapositive dans « Images ». | OK | OK | Étape 38 (2026-12-09) : 3 → 2 → 1 → 3 diapositives, la 2 retitrée et montrée dans le cadre aux deux tailles. |
| 5.6i | Le carrousel de l’accueil publié (étape 38, partie Q) : 3 diapositives, un seul titre `h1` (la diapositive 1) ; « Diapositive suivante » montre la 2 (titre changé en 5.6h) et son point devient courant ; le point « Diapositive 3 sur 3 » montre la 3 ; « suivante » depuis la 3 revient à la 1 et « précédente » depuis la 1 va à la 3 (jamais désactivées) ; défilement au doigt calé sur les diapositives. | OK | OK | Étape 38 (2026-12-09) : aux deux tailles, après la publication 8.2. |
| 5.6j | Bandeau de réassurance dans l’étape 6 (étape 38, T082) : « Textes » → « Bandeau de réassurance » montre les 3 ou 4 arguments écrits à la génération (l’avis « Ce sont les arguments proposés pour votre secteur… » ne s’affiche que pour un site généré avant l’étape 38, sans bandeau enregistré) ; renommer l’argument 1 met à jour le bandeau du cadre ; « + Ajouter un argument » (jusqu’à 4) puis « Retirer l’argument … » (jamais sous 3) : le cadre suit, « Enregistré », `site.reassurance` en base. | OK | OK | Étape 39 : 4 arguments écrits à la génération ; le premier renommé, un ajouté puis retiré, le cadre suit ; `site.reassurance` enregistré. |
| 5.7 | Onglet **Images** : une image pour l’accueil et pour « À propos » part sur le serveur (`POST /api/sites/:id/images`, fichier dans `backend/data/images/<id du site>/`), « Enregistré », l’image revient après rechargement ; la remplacer supprime l’ancien fichier. | OK | OK | Corrigé (T069, 2026-12-03) : « Enregistrement… » pendant l’envoi, adresse de l’image enregistrée aussitôt ; fichiers dans `images/<id>/`, image relue après rechargement, ancien fichier supprimé ; recharger pendant l’envoi fait demander confirmation. |
| 5.8 | Formulaire de contact dans l’aperçu de l’étape 6 : « Aperçu : … aucun message n’est envoyé ». | OK | OK | Message « Aperçu : … aucun message n’est envoyé » ; rien en base. |
| 5.9 | Bascule de l’aperçu **Grand écran** / **Tablette** / **Mobile** (étape 48, T096) : la mise en page s’adapte ; « Grand écran » montre le site à 1 440 px réduit au panneau. | OK | OK | Cadre ≤ 390 px en mode Mobile. Avant l’étape 48 : **Ordinateur** / **Mobile** ; les trois onglets sont vérifiés par `e2e/preview-devices.spec.ts`. |
| 5.10 | Onglet **Design** (étape 35) : la tuile du thème du secteur tiré de l’activité porte « Recommandé » ; un autre thème change aussitôt polices, coins, fonds et illustrations de l’aperçu, « Enregistré », et revient après rechargement (`PATCH /api/sites/:id/theme`, colonne `site.theme`) ; revenir à « Recommandé » remet `site.theme` à null. | OK | OK | Étape 38 : tuiles dessinées depuis le CSS du modèle ; « Recommandé » sur « Alimentation et restauration » ; « Mode et accessoires » change la police des titres dans le cadre de l’aperçu, `site.theme` = fashion, gardé après rechargement ; retour à « Recommandé » → null. (Étape 36 : OK.) Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |
| 5.11 | Onglet **Design** : une mise en page par section (deux choix chacune, sauf l’accueil : toujours le bandeau de Boutique Lina depuis le 2026-12-10, sans choix) change l’aperçu en direct sans toucher aux textes et reste après rechargement (`section.variant`). Une section sans image montre une illustration aux couleurs de la palette. | OK | OK | Étape 38 : accueil « Centré » change la mise en page du cadre, titre identique, `section.variant` = centered après rechargement ; illustrations (`svg.sf-ph`) sans image. (Étape 36 : OK ; T073 corrigé le 2026-12-04.) Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |

## 6. Catalogue Pack 2 et visibilité des catégories

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 6.1 | Pack 2 choisi à l’étape 2, l’étape 7 s’ouvre. Sur un site vitrine, « Passer au Pack 2 » enregistre le pack sur le serveur. | OK | OK |  |
| 6.2 | « Ajouter des exemples » crée catégories et produits sur le serveur ; ils sont toujours là après rechargement. | OK | OK | 4 produits d’exemple, toujours là après rechargement. |
| 6.3 | Créer, modifier, supprimer une catégorie et un produit, avec une image (PNG/JPG/SVG, ≤ 2 Mo) : chaque action est enregistrée (formulaires désactivés pendant l’envoi) et survit au rechargement ; images dans `backend/data/products/<id du site>/`, prix en centimes en base (`produit.price_cents`). | OK | OK | Prix 89,90 € → `price_cents` 8990, puis 7950 ; images dans `products/<id>/`, supprimées avec le produit. |
| 6.4 | Supprimer une catégorie qui contient des produits : refus en français (HTTP 409). | OK | OK | 409 « Cette catégorie… contient encore des produits… ». |
| 6.5 | Une sous-catégorie (niveau 2) ne se rattache qu’à une catégorie de niveau 1 (pas de niveau 3). | OK | OK | Une sous-catégorie n’apparaît pas comme parent possible ; l’API refuse un niveau 3 (400). |
| 6.6 | Catégorie visible sans produit actif → absente de la boutique. | OK | OK | Contrôlé sur la boutique publiée (visiteur non connecté). |
| 6.7 | Produit **« Brouillon »** dans cette catégorie → la catégorie reste absente. | OK | OK |  |
| 6.8 | Produit passé **« Actif »** → catégorie et produit apparaissent aussitôt sur la boutique. | OK | OK | Produit actif dans la bonne catégorie (base) ; visible aussitôt sur la boutique. |
| 6.9 | **« Masquer »** la catégorie → elle disparaît aussitôt de la boutique, avec ses produits. | OK | OK |  |
| 6.10 | Sous-catégorie dans la boutique : tri (nouveautés, prix croissant / décroissant), recherche, filtre en stock, état vide, lien retour vers la catégorie parente. | OK | OK | Sous-catégorie « T-shirts » : recherche → « Aucun produit… », filtre en stock, « Retour à Vêtements » ; tri croissant / décroissant vérifié sur « Accessoires » (2 prix). |

## 7. Panier, totaux et commande sans paiement

Sur le site publié (`http://<sous-domaine>.localhost:3000`), en visiteur non connecté (7.7 à 7.10 : avec un compte client de la boutique, dans une autre fenêtre).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 7.1 | Page produit : prix en EUR à 2 décimales (prix barré optionnel), stock, **« Ajouter au panier »** ; depuis l’étape 38 (décision `lina-quick-add`), l’ajout ouvre le mini-panier avec la ligne, et sa fermeture rend le focus au bouton. | OK | OK | 165,00 €, « En stock (4 disponibles) ». |
| 7.1b | Recherche (étape 38, T081) : l’icône loupe de l’en-tête ouvre une fenêtre de recherche (focus dans le champ, Échap la ferme et rend le focus à l’icône) ; la recherche affiche `/boutique?q=…` avec le produit trouvé. | OK | OK | Étape 38 (2026-12-08) : « Montre » → `/boutique?q=Montre`, « Montre classique cadran ivoire » listé ; Échap rend le focus à la loupe. |
| 7.1c | Mini-panier (étape 38, T081) : l’icône panier ouvre le panneau latéral (photo, quantité `−` / `+`, « Retirer », sous-total juste, « Voir le panier », « Commander ») ; Échap le ferme et rend le focus ; sans JavaScript, l’icône mène à `/panier`. | OK | OK | Étape 38 (2026-12-08) : sous-total 165,00 € → 330,00 € → 165,00 € ; Échap ferme et rend le focus ; « Voir le panier » → `/panier`. |
| 7.1d | Aperçu rapide (étape 38, décision `lina-quick-view`) : le bouton « Aperçu » d’une carte produit (`/boutique`) ouvre une fenêtre (photo, catégorie, nom, prix, badges, description, quantité bornée par le stock, « Ajouter au panier », « Voir tous les détails du produit → ») ; le focus va au bouton « Fermer l’aperçu », Échap ferme et rend le focus à « Aperçu » ; 2 ajoutés → la fenêtre se ferme et le mini-panier s’ouvre avec la ligne ×2, « Panier (2) » (décision `lina-quick-add`) ; le lien de détails ouvre la fiche produit ; sans JavaScript, « Aperçu » mène à la fiche produit. | OK | OK | Étape 38 (2026-12-09) : « Aperçu de « Montre classique cadran ivoire » » : focus sur « Fermer l’aperçu », Échap rend le focus ; 2 ajoutés → « Panier (2) » ; « Voir tous les détails » → fiche produit ; aussi dans le cadre de l’étape 6 (5.6b). |
| 7.1e | « + Ajouter » d’une carte produit (étape 38, décision `lina-quick-add`, la fenêtre « Choix des options » de Boutique Lina) : une petite fenêtre (miniature, nom, prix, quantité bornée par le stock, « Ajouter au panier ») ; le focus va au bouton « Fermer », Échap ferme, rend le focus à « + Ajouter » et n’ajoute rien ; quantité 2 → « Ajouter au panier » → la fenêtre se ferme, le mini-panier s’ouvre avec la ligne ×2, « Panier (2) », et sa fermeture rend le focus à « + Ajouter ». Pas de « + Ajouter » sur une carte épuisée. | OK | OK | Étape 38 partie P (2026-12-09) : « Montre classique cadran ivoire » : fenêtre avec nom et prix, focus sur « Fermer », Échap rend le focus et n’ajoute rien ; ×2 → mini-panier avec la ligne ×2, « Panier (2) », focus rendu à « + Ajouter ». |
| 7.2 | Panier : quantités `+` / `−`, sous-totaux et total TTC exacts ; colonnes et bouton « Retirer » visibles sans défilement horizontal. | OK | OK | 2 × 165,00 € = 330,00 € ; « Retirer » visible, pas de défilement horizontal. |
| 7.3 | Recharger (`F5`) : le panier est conservé (`localStorage`, seule donnée gardée dans le navigateur, une clé par site). | OK | OK | Clé `atelier_web_v1_carts`, panier rangé sous l’id du site. |
| 7.4 | Commande : à l’étape « Règlement », **« Paiement à la livraison ou au retrait »** est coché (seul choix sans compte Stripe ; étape 28, section 14) ; bouton désactivé pendant l’envoi, panier vidé, confirmation avec la référence (le statut **« Nouvelle »** se lit dans l’espace « Gérer ») ; stock baissé ; total recalculé par le serveur (`commande.total_cents`) ; commande visible dans la page **« Commandes »** de l’espace « Gérer » (étape 49 ; l’étape 7 a un lien « Gérer la boutique »). | OK | OK | « Envoi de la commande… » désactivé (requête ralentie) ; statut « nouvelle », référence `CMD-…` ; `total_cents` 33000 ; stock 4 → 2 ; listée dans « Commandes ». |
| 7.5 | Quantité supérieure au stock : refus en français (HTTP 409), rien n’est enregistré. | OK | OK | 409 « Stock insuffisant… : 2 disponibles. », aucune commande ; testé par l’API (l’interface plafonne la quantité au stock). |
| 7.6 | Pages de la boutique (accueil, catégorie, produit, panier, commande) et bloc « Sélection boutique » au thème du site ; à 375 px, deux produits par ligne, pas de défilement horizontal, boutons d’au moins 44 px. | OK | Échec (T103) | Étape 38 : pages serveur (`/boutique`, catégorie, produit, `/panier`, `/commande` depuis la partie H, 2026-12-08) au thème « fashion », même police des titres partout, confirmation comprise ; 2 produits par ligne à 375 px ; pas de défilement horizontal ; cibles ≥ 44 px (liens étirés des cartes comptés comme la carte). (T074 corrigé le 2026-12-04.) Étape 51 (2026-12-17) : 1280 px OK ; 375 px, la confirmation fait 383 px de large : la mention de franchise de TVA (`th.is-num`, sans retour à la ligne) ajoutée par l’étape 28 → T103. |
| 7.7 | Comptes clients (étape 38, T080) : l’icône « Mon compte » mène à `/connexion?retour=%2Fcompte` (« Connexion » et « Créer un compte », côte à côte sur ordinateur, l’un sous l’autre à 375 px) ; bouton afficher / masquer le mot de passe ; sans la case de confidentialité, refus en français ; l’inscription connecte et ouvre `/compte` « Bonjour, <prénom> ». Cookie `sf_customer` httpOnly, `SameSite=Lax`, limité à l’hôte du site ; mot de passe haché en Argon2id. | OK | OK | Étape 38 (2026-12-09) : consentement exigé ; compte créé → `/compte` « Bonjour, Léa » ; cookie sur `<sous-domaine>.localhost`, httpOnly, Lax ; `password_hash` `$argon2id$…` ; version de confidentialité enregistrée. |
| 7.8 | Onglets de « Mon compte » : « Tableau de bord », « Mes commandes » (vide : « Vous n’avez pas encore passé de commande… »), « Adresses de livraison », « Détails du compte » ; flèches du clavier et adresse `/compte#<onglet>` (gardée au rechargement) ; un code postal non français est refusé, l’adresse s’enregistre ; les détails sont remplis ; pas de défilement horizontal. | OK | OK | Étape 38 (2026-12-09) : flèche droite → « Mes commandes » (`#commandes`) ; « 4400 » refusé, adresse enregistrée ; e-mail et téléphone remplis ; onglet gardé au rechargement. |
| 7.9 | Déconnexion → `/connexion` ; `/compte` sans session mène à `/connexion?retour=%2Fcompte` ; mauvais mot de passe : « Adresse e-mail ou mot de passe incorrect. ». Sur `/commande`, un visiteur voit « Déjà client ? Se connecter » (le formulaire invité reste) ; après la connexion il revient sur `/commande`, coordonnées et adresse enregistrée pré-remplies ; la confirmation mène par « Voir mes commandes » à `/compte#commandes`, où la commande et son détail figurent. En base, cette commande est liée au compte, la commande invitée (7.4) à personne. | OK | OK | Étape 38 (2026-12-09) : retour à `/commande` après connexion, champs pré-remplis ; commande listée avec son détail ; `commande.customer_id` du compte, nul pour 7.4. |
| 7.10 | Espace « Gérer » (étape 49), page **« Clients »** : rechercher l’e-mail du client, ouvrir sa fiche (nom, e-mail, téléphone, nombre de commandes) ; « Mot de passe temporaire » (confirmation) affiche un mot de passe de 12 caractères une seule fois (« Copier »), le badge « Mot de passe temporaire à changer » et ferme les sessions du client ; à la connexion avec lui, « Choisissez un nouveau mot de passe » (pré-rempli) puis `/compte`. « Supprimer mon compte » (mot de passe redemandé) supprime le compte ; ses commandes restent à la boutique, sans lien. | OK | OK | Étape 38 (2026-12-09) : mot de passe temporaire affiché, badge, session du client fermée ; changement forcé → `/compte` ; compte supprimé, commande gardée avec `customer_id` nul. |

## 8. Publication, multi-sites et suppression

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 8.1 | À l’étape 8 : **« Publier mon site »** est désactivé tant que le site n’a pas été généré ; le domaine choisi n’est pas nécessaire. | OK | OK | Bouton désactivé sur un site non généré. |
| 8.2 | Publier : adresse `http://<sous-domaine>.localhost:3000` tirée du domaine choisi, sinon du nom de l’entreprise (`-2`, `-3`… en cas de collision). **« Ouvrir le site publié »** l’ouvre dans un nouvel onglet : le site (et la boutique pour un Pack 2) s’affiche, le titre de l’onglet est le nom de l’entreprise. | OK | OK | `http://<label du domaine>.localhost:3200` (API de test) ; nouvel onglet ; titre = nom de l’entreprise. |
| 8.3 | Sous-domaines réservés : un site nommé « www », « api » ou « admin » reçoit une autre adresse (`www-2`…), jamais le mot réservé. | OK | s.o. | Par l’API : `www` → `www-2`, `api` → `api-2`, `admin` → `admin-2`. |
| 8.4 | Modifier un texte à l’étape 6 : le site publié montre encore l’ancienne version. **« Republier »** : la modification est en ligne, à la même adresse. | OK | OK | Ancienne version en ligne jusqu’à « Republier ». |
| 8.4b | Thème et mises en page (onglet **Design**) : le site publié garde l’ancien design jusqu’à « Republier ». Un site publié avant l’étape 35 (instantané sans secteur, thème ni mise en page) s’affiche toujours, avec le thème du secteur tiré de l’activité. | OK | OK | Étape 38 : thème « sport » invisible en ligne avant « Republier », visible après ; instantané privé de secteur, thème et mises en page → page serveur au thème « food » tiré de l’activité, titre affiché. Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |
| 8.5 | Formulaire de contact du site publié : un message valide affiche « Merci, votre message a bien été envoyé. » et s’enregistre (`contact_message`) ; un champ invalide affiche l’erreur en français. | OK | OK | E-mail invalide : « Adresse e-mail invalide. » ; message valide enregistré dans `contact_message`. |
| 8.6 | Panier, commande (Pack 2) et formulaire de contact fonctionnent sur le site publié sans être connecté. | OK | OK | Contexte sans cookie `sf_session`. |
| 8.6b | Site publié (étape 38, T082) : en base, l’adresse Instagram de 4.11 normalisée (`https://www.instagram.com/…`) ; le pied de page montre les boutons ronds « Instagram de … » et « WhatsApp de … » (`https://wa.me/336…`, nouvel onglet), la page Contact la carte WhatsApp, et le bandeau de réassurance modifié en 5.6j est en bas de l’accueil et de la page Contact. | OK | OK | Étape 39 : en base `https://www.instagram.com/atelier-lin` et `06 12 34 56 78` ; pied de page Instagram et WhatsApp (nouvel onglet), carte WhatsApp sur `/contact`, bandeau modifié sur l’accueil et `/contact`. |
| 8.7 | **« Dépublier »** : statut « brouillon », adresse conservée pour le site (republier redonne la même), statut conservé après rechargement. | OK | OK | Statut « brouillon » après rechargement, sous-domaine conservé. |
| 8.8 | Site dépublié, site jamais publié et adresse inconnue : `curl -i http://<sous-domaine>.localhost:3000/` répond **HTTP 404** avec la page « Site introuvable » ; la même page s’affiche dans le navigateur. | OK | OK | Requête HTTP (en-tête Host) : 404 + « Site introuvable » pour le site dépublié et une adresse inconnue ; page affichée dans le navigateur. Un site jamais publié n’a pas d’adresse (8.1). |
| 8.9 | Site dépublié : l’envoi d’une commande et d’un message de contact par un visiteur non connecté (`/api/public/sites/:id/…`) est refusé (404). | OK | s.o. | Contact 404, commande 404 pour un visiteur. |
| 8.10 | « Mes sites » : créer un second site (multi-sites) ; il apparaît aussi dans un autre navigateur connecté au même compte. | OK | OK | Second site créé ; « Mes sites (2) » dans un autre navigateur. |
| 8.11 | **« Supprimer »** (étape 22) : la boîte de confirmation indique que le site est mis hors ligne immédiatement et **restaurable pendant 30 jours** ; après confirmation, le site quitte la liste et apparaît sous **« Sites supprimés »** avec sa date de suppression définitive et **« Restaurer »** ; sa ligne `site` (`deleted_at` rempli, brouillon) et ses fichiers (`backend/data/…/<id du site>/`) restent jusqu’à la purge quotidienne, et son panier local est retiré. (La purge après 30 jours est vérifiée par `backend/test/deletion.e2e-spec.ts`.) | OK | OK | « Sites supprimés » avec « Restaurer » ; `deleted_at` posé, brouillon ; fichiers logos/images/products gardés jusqu’à la purge ; panier local retiré. |

## 9. Hors de la liste du README

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 9.1 | Pages légales du créateur (mentions légales, CGU, confidentialité) accessibles depuis son pied de page, marquées « Projet » avec les champs « à compléter » (finalisées dans T066). | OK | OK | Marqueur « Projet » ; 14, 7 et 10 champs « à compléter ». |
| 9.2 | Build de production (`npm run build -w frontend`) : les blocs « Options de test RDAP » et « Simulation de sortie IA invalide » sont absents du bundle, et l’API ignore `simulate` avec `NODE_ENV=production`. | OK | s.o. | Aucun bloc de simulation dans `frontend/dist` ; API : test `generation.e2e-spec` « ignores the simulation in production », `DomainsService` (lecture du code). |
| 9.3 | Aucune donnée de site dans `localStorage` ni `sessionStorage` du créateur après tout le parcours (seuls les paniers des sites publiés). | OK | OK | `localStorage` : seulement `atelier_web_v1_carts` ; `sessionStorage` vide. |

## 10. Design des sites générés (étape 35, T070)

Ajouté à l’étape 36. Les points 5.10, 5.11, 7.6 et 8.4b couvrent déjà l’onglet **Design**, la
boutique et les anciens instantanés ; ceux-ci couvrent les secteurs, chacun des 10 thèmes et chaque
mise en page sur le site publié. Les points 10.5 à 10.9 (étape 37, T071) couvrent les designs écrits par
l’IA à la demande, avec le générateur simulé ; les vrais designs de Gemini sont l’étape 43. Les points
10.10 et 10.11 (étape 51, T102) couvrent les modèles de sections qui dessinent l’accueil et les services
d’un design IA, et le design standard inchangé.

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 10.1 | Secteur tiré de l’activité à la génération, un exemple par secteur : « Boulangerie-pâtisserie » → alimentation, « Boutique de vêtements » → mode, « Plombier chauffagiste » → artisanat, « Salon de coiffure » → beauté, « Cabinet d’expertise comptable » → conseil, « Cabinet de kinésithérapie » → santé, « Studio de yoga » → sport, « Gîte rural » → tourisme, « Garage automobile » → automobile, « Mercerie de quartier » → commerce de proximité. En base, `site.sector` porte ce secteur et `site.theme` reste null ; à l’étape 6, la tuile de ce secteur porte « Recommandé ». | OK | s.o. | Étape 38 : les 10 exemples donnent le secteur attendu ; `site.theme` null. Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |
| 10.2 | Chacun des 10 thèmes, choisi à l’étape 6 puis republié : le site publié porte le thème (`body[data-theme]` depuis l’étape 38, `data-site-theme` avant), ses deux polices se chargent (servies par le site, aucune requête vers Google Fonts), pas de défilement horizontal, aucune violation axe grave ou critique, contraste suffisant même avec une couleur principale pâle. | OK | OK | Étape 38 : principale #facc15 ; pour chaque thème `body[data-theme]`, les deux polices chargées depuis le site (aucune requête Google Fonts), pas de débordement, 0 violation axe grave ou critique. Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |
| 10.3 | Chaque mise en page sur le site publié : accueil `split` / `centered`, à propos `split` / `stacked`, services `cards` / `list`, contact `split` / `stacked`, pied de page `simple` / `columns` ; titres, textes, coordonnées et liens de navigation présents dans les deux cas. | OK | OK | Étape 38 : les deux mises en page de chaque section ont une structure différente sur la page serveur, avec tous les textes (à propos, services et contact lus sur leur page depuis la partie I ; les deux mises en page du contact ne diffèrent que par la classe de la section : côte à côte ou l’un sous l’autre dès 992 px) ; le pied de page `columns` reprend la navigation. Étape 51 (2026-12-17) : OK aux deux largeurs (design standard inchangé). |
| 10.4 | Génération avec Gemini (`GEMINI_API_KEY`, sans `SITE_GENERATOR=stub`) : le plan reçu a un secteur parmi les 10, conforme à l’activité, et une mise en page valide pour chaque section ; aucun thème n’est imposé par l’IA (`site.theme` null). | OK | s.o. | Étape 38 (2026-12-08) : API sur :3202 avec Gemini (`gemini-3.5-flash-lite`), « Garage automobile » → auto, « Institut de beauté » (Pack 2) → beauty, 1 tentative chacun ; mises en page valides ; `site.theme` null en base ; les deux sites publiés rendus par le serveur (200, CSP, `data-theme` du secteur, un seul `h1`, aucun marqueur restant ; `/boutique` 200 pour le Pack 2, 404 pour la vitrine). Étape 39 (2026-12-10) : même vérification, « Garage automobile » → auto (2e tentative, après deux réponses HTTP 503 de Google sur les deux premiers appels), « Institut de beauté » (Pack 2) → beauty (1 tentative) ; une seule page `accueil` avec des mises en page valides, bandeau de réassurance et FAQ écrits par l’IA ; `site.theme` null ; publiés, `/`, `/a-propos`, `/services`, `/contact`, `/mentions-legales` et `/faq` en 200 avec CSP, thème du secteur, un seul `h1`, aucun marqueur ni valeur brute ; `/boutique` 200 (Pack 2), 404 « Site introuvable » (vitrine, voulu). |
| 10.5 | Designs IA à la demande (étape 37, T071), onglet **Design** de l’étape 6 : un nouveau site utilise « Design standard du secteur » (« Utilisé »), « 0 design gratuit utilisé sur 3 ». Un souhait puis « Générer un design avec l’IA » : message d’attente, bouton « Création en cours… » désactivé ; puis « Design IA n° 1 » utilisé et appliqué à l’aperçu, son souhait affiché, compteur à 1. En base, `site_design` `ready`, `free`, rapport des contrôles `passed`. | OK | OK | Étape 37 (2026-12-11) : « Design standard du secteur » utilisé au départ, « 0 design gratuit utilisé sur 3 » ; « Création en cours… » désactivé avec le message d’attente ; « Design IA n° 1 » (simulateur « kiosque ») utilisé et appliqué à l’aperçu, souhait affiché, compteur à 1 ; en base `ready`, `free`, contrôles passés. |
| 10.6 | Retour et instantané : « Utiliser le design standard du secteur » rend l’aperçu au thème du secteur ; le site publié garde le design publié jusqu’à « Republier », puis prend le thème ; « Utiliser le Design IA n° 1 » le remet sans toucher au compteur. | OK | OK | Étape 37 : publié avec « kiosque » ; retour au design standard : aperçu standard, `activeDesignId` null, le site publié garde « kiosque » jusqu’à « Republier », puis prend le thème du secteur ; retour au « Design IA n° 1 » sans changer le compteur. |
| 10.7 | À partir du 4e design : sans confirmation l’API refuse (409, message en français) ; « Générer un design avec l’IA » ouvre « Générer un design supplémentaire ? » avec le prix lu chez Stripe (« 1,00 € ajouté à votre prochaine facture. », depuis l’étape 47 ; avant : le texte de la bêta) et « Seul un design réussi est facturé… » ; « Annuler » ne lance rien ; « Confirmer et générer » crée le « Design IA n° 2 », « 4 designs créés au total », facturation `pending` et « Designs IA à facturer : 1 × 1,00 € » sous le compteur. | OK | OK | Étape 37 : compteur mis à 3 en base ; API sans `confirm` → 409 « Vos 3 designs gratuits sont utilisés… » ; « Annuler » ne lance rien ; « Confirmer » → « Design IA n° 2 » utilisé, « 4 designs créés au total », `billing` `confirmed`. Le dialogue ne prend pas le focus : T084. Étape 47 (2026-12-15) : « 1,00 € ajouté à votre prochaine facture. », « Confirmer et générer » → « Design IA n° 2 », `billing` `pending`, « Designs IA à facturer : 1 × 1,00 € ». |
| 10.8 | Limites et accès : souhait de plus de 300 caractères → 400 ; une 2e demande pendant la 1re → 409 ; 10 essais par site et par jour (échecs compris) → 429, sans toucher au compteur gratuit ; un autre client → 404 sur la liste, les fichiers, « Utiliser » et la demande ; sans session → 401. | OK | s.o. | Étape 37 : 301 caractères → 400 en français ; 2e demande → 409 « Un design est déjà en cours de création… » ; 10 essais du jour (9 échecs insérés) → 429 « …limite de 10 designs par jour… », compteur gratuit resté à 1 ; autre client → 404 (liste, fichiers, « Utiliser », demande), design d’un autre site → 404 ; sans session → 401. |
| 10.9 | Les trois designs du simulateur (« kiosque », « nuit », « bloc ») : trois demandes donnent trois designs différents (en-têtes de structure différente), fichiers nettoyés (ni script, ni adresse externe, aucune classe du modèle standard) ; sur l’accueil publié un seul `h1`, pas de défilement horizontal, 0 violation axe grave ou critique ; rapport des contrôles à 375 et 1280 px en base. Toutes les pages des deux packs : `e2e/custom-designs.spec.ts`. | OK | OK | Étape 37 : « kiosque », « nuit », « bloc », trois en-têtes de structure différente ; ni script, ni gestionnaire `on…`, ni adresse externe, aucune classe du modèle standard ; un seul `h1`, pas de débordement, 0 violation axe grave ou critique ; rapport en base à 375 et 1280 px (14 pages). Toutes les pages des deux packs : `e2e/custom-designs.spec.ts` (4 tests sur 4). |
| 10.10 | Modèles de sections (étape 51, T102) : un design IA fixe un modèle d’accueil et un modèle de services (`model` dans le plan) ; à l’étape 6, sous ce design, l’onglet **Design** les propose en vignettes (« Accueil : modèle « … » », « Services : modèle « … » »), au clavier (flèches), l’aperçu suit aussitôt, le choix reste après rechargement et sur le site publié après « Republier ». Chacun des 10 modèles d’accueil et des 10 de services, publié sous le design : présent, pas de défilement horizontal, 0 violation axe grave ou critique (contraste compris) ; un modèle d’un autre type → 400. | OK | OK | Étape 51 (2026-12-17) : modèles choisis par le design du simulateur (floating-card + horizontal-carousel à 1280, playful-blobs + cards-grid à 375) ; les 10 modèles d’accueil et les 10 de services publiés tour à tour : chacun présent sur le design « kiosque », pas de défilement horizontal, 0 violation axe grave ou critique dans la section ; modèle de services sur l’accueil → 400. Sélecteur (vignettes, flèches, aperçu, rechargement, site publié) : `e2e/design-tab.spec.ts` 2/2. |
| 10.11 | Design standard inchangé (étape 51, décision `section-models-standard`) : sans design IA, l’onglet **Design** ne propose aucun modèle, seulement les mises en page d’avant (services « Cartes » / « Liste », l’accueil sans choix…) ; le site publié n’en utilise aucun ; les pages rendues sont identiques à celles d’avant l’étape 51. | OK | OK | Étape 51 (2026-12-17) : aucun sélecteur de modèle sous le design standard, services « Cartes » / « Liste », accueil sans choix, aucun `model` dans le plan ni dans le site publié ; 640 pages rendues avec le `shared` de `main` et celui de l’étape : identiques à l’octet. |

## 11. Panneau d’administration de la plateforme (étape 40, T075)

Ajouté à l’étape 40 ; le passage complet est celui de l’étape 41 (décision `admin-panel-test`), qui a
ajouté les points 11.13 à 11.15 (`e2e/checklist/11-admin.check.ts`). Le
panneau est à `/admin` (décision `admin-ui`), avec ses propres comptes (table `admin`, premier
compte tiré de `ADMIN_EMAIL` / `ADMIN_PASSWORD` dans `backend/.env`, décision `admin-accounts`) et sa
session (cookie `sf_admin`). Déjà couverts par des tests automatiques à l’étape 40 :
`backend/test/admin-auth.e2e-spec.ts` et `backend/test/admin.e2e-spec.ts` (API), et
`e2e/admin.spec.ts` (navigateur, 375 et 1280 px, écrans `a01` à `a09`).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 11.1 | Premier administrateur : table `admin` vide, `ADMIN_EMAIL` et `ADMIN_PASSWORD` (≥ 12 caractères) dans `backend/.env` → au démarrage, le compte est créé (Argon2id) et le journal de démarrage ne montre que l’e-mail. Redémarrer avec d’autres valeurs ne change rien. Variables absentes ou mot de passe trop court : un avertissement, aucun compte, l’API démarre quand même. Aucune route ne crée d’administrateur. | OK | s.o. | Étape 41 : aucune route ne crée d’administrateur (401/404) ; partie A sur une base jetable `siteforge_step41` : compte créé, seul l’e-mail au journal, redémarrage sans effet, variable absente, e-mail invalide ou mot de passe de 11 caractères → avertissement, aucun compte, l’API démarre. |
| 11.2 | `/admin` affiche « Espace administrateur » ; rien dans le créateur n’y mène. Un compte client ne s’y connecte pas (message générique) ; mauvais mot de passe → « Adresse e-mail ou mot de passe incorrect. » ; sixième essai en 15 minutes depuis la même adresse avec le même e-mail → « Trop de tentatives… » (HTTP 429). | OK | OK | Étape 41 : aucun lien vers `/admin` dans le créateur ; compte client et mauvais mot de passe → message générique ; sixième essai → 429. Écran `a01-connexion`. |
| 11.3 | Cookie `sf_admin` : `HttpOnly`, `SameSite=Strict`, `Path=/api/admin`, 8 heures, absent de `document.cookie` ; `admin_session` ne garde que le SHA-256 du jeton. Une session client n’ouvre aucune route `/api/admin` (401) et une session administrateur aucune route client (401). Après « Se déconnecter », l’ancienne session est refusée. | OK | s.o. | Étape 41 : `HttpOnly`, `SameSite=Strict`, `Path=/api/admin`, 8 h, absent de `document.cookie`, SHA-256 seul en base ; route par route : `backend/test/admin-access.e2e-spec.ts` (partie A). |
| 11.4 | Après la connexion, « Vue d’ensemble » : les quatre chiffres, « Suppressions en cours » (purge la plus proche d’abord, « Restaurer »), « Dernières actions », « Inscriptions récentes », « Publications récentes » ; la recherche par e-mail ouvre « Clients » filtré. | OK | OK | Étape 41 : quatre chiffres, quatre blocs, « Restaurer » ; la recherche ouvre « Clients » filtré. |
| 11.5 | « Clients » : recherche par e-mail ou nom, puces Tous / Actifs / Supprimés avec leurs nombres, 25 par page, aucune empreinte de mot de passe ; une ligne ouvre la fiche. Le tableau défile seul sur mobile (pas la page). | OK | OK | Étape 41 : puces avec nombres, 25 lignes au plus, recherche, aucune empreinte ; tableau défilant dans sa boîte à 375 px. |
| 11.6 | Fiche client : l’ouverture écrit `client.view` dans `admin_action` (bandeau « Ouverture de cette fiche inscrite dans le journal… ») ; sites (statut, formule, sous-domaine, dates, domaine choisi, commandes), commandes (les 6 plus récentes, « Afficher les N autres », chaque page lue est journalisée), compte (identifiant court, CGU, « Mot de passe : Jamais affiché »), « Journal de ce client ». | OK | OK | Étape 41 : `client.view` écrit à l’ouverture ; 6 commandes puis « Afficher les 2 autres commandes » (journalisé) ; « Jamais affiché ». |
| 11.7 | « Dépublier » avec un motif : dialogue (focus dedans, Échap le ferme et rend le focus au bouton) ; le site public répond 404, le sous-domaine est gardé, `site.unpublish` porte le motif ; « Sites » affiche « Dépublié aujourd’hui ». | OK | OK | Étape 41 : Échap ferme et rend le focus ; site public 404 « Site introuvable », sous-domaine gardé, motif au journal ; « Dépublié aujourd’hui ». |
| 11.8 | « Restaurer le site » (supprimé depuis moins de 30 jours) → brouillon chez le client ; « Restaurer le compte » → le client peut se reconnecter, ses sites en brouillon. Après le délai : refus ; site d’un compte supprimé : « restaurez d’abord le compte ». | OK | OK | Étape 41 : site restauré en brouillon ; délai dépassé : pas de bouton, API 404 ; site d’un compte supprimé → 409 « Restaurez d’abord le compte » ; compte restauré → reconnexion, sites en brouillon. |
| 11.9 | « Export RGPD » : fichier `siteforge-export-<8 caractères de l’identifiant>-<date>.json`, le même document que « Télécharger mes données » du client, sans hachage ni jeton ; `client.export` porte le motif et le nombre de sites. | OK | OK | Étape 41 : `siteforge-export-<8 car.>-<date>.json`, identique à « Télécharger mes données » (hors `exportedAt`), ni hachage ni jeton ; motif et nombre de sites au journal. |
| 11.10 | « Journal » : filtres Action, Administrateur, Client ou site (e-mail, nom, sous-domaine, identifiant ou ses premiers caractères), plus récentes d’abord, 25 par page. Après la purge d’un client, ses entrées restent, la cible affichée « Client purgé » avec l’identifiant court. | OK | OK | Étape 41 : 25 par page ; filtres action, administrateur, e-mail, nom, sous-domaine, début d’identifiant ; client purgé → « Client purgé » et `abcd…wxyz`. |
| 11.11 | « Mot de passe » : l’actuel est demandé, le nouveau fait au moins 12 caractères ; après le changement, les autres sessions sont fermées et `admin.password` est inscrit. | OK | OK | Étape 41 : trop court et mauvais mot de passe actuel refusés ; après le changement, l’autre session est fermée, celle-ci gardée, `admin.password` au journal. |
| 11.12 | Chaque écran du panneau aux deux tailles : aucune violation axe grave ou critique, pas de débordement horizontal, cibles d’au moins 44 px, focus clavier visible, lien « Aller au contenu ». | OK | OK | Étape 41 : 21 écrans du passage (dialogues, listes vides, valeurs longues, limite de connexion) : 0 débordement, 0 cible < 44 px, 0 texte < 12 px, 0 violation axe grave ou critique ; focus visible et « Aller au contenu ». Après correction de T076 et T077 (2026-12-04). Étape 38 (2026-12-09) : un site « test » en attente de purge donnait un lien de 24 × 44 px dans « Suppressions en cours » → T083, corrigé le même jour. |
| 11.13 | Deux fenêtres, un client en A et l’administrateur en B : A supprime un site → B le voit sur la fiche avec « Purge le … » et le restaure → A, après rechargement, le revoit en brouillon ; B dépublie un site → A le voit en brouillon. La session du client reste valide tout du long ; les deux actions sont au journal. | OK | OK | Étape 41 : A supprime → B voit « Purge le … » et restaure → A le revoit en brouillon ; B dépublie → A voit un brouillon ; session du client gardée ; les deux actions au journal. |
| 11.14 | Au clavier seul, de la connexion à une action (Clients → recherche → fiche → « Export RGPD » → téléchargement). Chaque dialogue (Export RGPD, Restaurer le site, Dépublier, Restaurer depuis la vue d’ensemble) : le focus y entre, Tab et Maj+Tab n’atteignent jamais la page derrière, Échap le ferme et rend le focus au bouton. | OK | OK | Étape 41 : de la connexion à l’export RGPD au clavier seul ; 4 dialogues (`<dialog>` natif) : le focus n’atteint jamais la page derrière, Échap ferme, focus rendu au bouton. Titre coupé à 375 px avec un e-mail long : T078 (11.15). |
| 11.15 | États vides (aucun client, aucun site, aucune entrée du journal, fiche sans site ni commande) ; valeurs longues (e-mail de 254 caractères, noms de 100) sans débordement ; texte en français partout (titres, `aria-label`, `title`, `placeholder`, aucune valeur brute du type `undefined`). | OK | OK | Étape 41 : listes vides et fiche sans site ni commande ; e-mail de 254 caractères (titre de dialogue compris) et noms de 100 sans débordement (6 écrans) ; français partout (20 écrans). Après correction de T077 et T078 (2026-12-04). |

## 12. Abonnement : essai gratuit, paiement, blocage (étape 45, T091 à T093)

Ajouté à l’étape 45 (règles : `docs/spec/abonnement.md`) ; points 12.15 à 12.19 ajoutés à l’étape 47 (T095, designs IA payants, § 7 de la spécification, il faut aussi `STRIPE_PRICE_EXTRA_DESIGN`) ; points 12.20 à 12.24 ajoutés à l’étape 50 (T100, la fenêtre de paiement, il faut aussi `STRIPE_PUBLISHABLE_KEY`). Vérifié par `e2e/billing-trial.spec.ts` et
`e2e/billing-block.spec.ts` (`npm run e2e`, écrans `b08` à `b23`), `e2e/admin.spec.ts`,
`backend/test/billing.e2e-spec.ts` (API, webhooks signés d’exemple) et, pour le vrai paiement de test
Stripe, `e2e/billing-payment.spec.ts` (à la demande, voir `e2e/README.md`). Il faut les clés et les
prix du **mode test** de Stripe dans `backend/.env`. Pour avancer la fin de l’essai, dans `psql` :
`UPDATE abonnement SET trial_ends_at = now() + interval '12 hours' WHERE site_id = '<id>';`.

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 12.1 | Première publication : l’étape 8 (encadré **« Abonnement »**) et la carte du site dans « Mes sites » affichent « Essai gratuit jusqu’au … », 2 jours plus tard, avec la même date aux deux endroits. | OK | OK | `billing-trial.spec.ts`. |
| 12.2 | « Republier », « Dépublier » puis « Publier » et les modifications ne relancent jamais l’essai. Un site supprimé puis recréé avec le même nom d’entreprise reprend la date de l’ancien essai. | OK | s.o. | `billing-trial.spec.ts` et API (`billing.e2e-spec.ts`). |
| 12.3 | Encadré « Abonnement » : prix mensuel et annuel du pack, en euros TTC, lus chez Stripe ; sans clés Stripe, message « Le paiement en ligne n’est pas encore disponible… » et « Payer » désactivé. | OK | OK | Avec les clés de test. |
| 12.4 | **« Payer »** ouvre la fenêtre de paiement de SiteForge (étape 50 ; avant : la page de Stripe) ; payé avec une carte de test, « Paiement accepté, merci ! », puis l’étape 8 : « Merci ! Votre abonnement est actif. », « prochain renouvellement le … » et « Gérer mon abonnement » à la place de « Payer ». | OK | OK | Paiement de test réel (carte 4242) le 2026-12-15 aux deux tailles ; dans la fenêtre (carte 3-D Secure) le 2026-12-16, `billing-payment.spec.ts`. |
| 12.5 | Webhooks : signature absente ou fausse → 400 et rien n’est enregistré ; un événement renvoyé ne change rien ; renouvellement refusé → « Le dernier paiement a échoué… », site toujours en ligne. | OK | s.o. | API (`billing.e2e-spec.ts`). |
| 12.6 | **« Gérer mon abonnement »** ouvre le portail Stripe (carte, factures, résiliation) ; après une résiliation : « Abonnement résilié : votre site reste en ligne jusqu’au … ». | OK | OK | Portail réel de Stripe (mode test) le 2026-12-15 : « Résilier l’offre » puis « Réactiver l’offre », l’étape 8 suit ; « Suspendre l’offre » désactivé dans les réglages du portail. |
| 12.7 | Dans les dernières 24 heures de l’essai, bandeau « Votre essai gratuit se termine le … » dans « Mes sites » et aux étapes 6 à 8, avec « Payer » ; pas de bandeau avant. | OK | OK | `billing-block.spec.ts`. |
| 12.8 | Essai terminé sans paiement : chaque page du site répond **HTTP 503** (`Retry-After: 86400`) avec « Ce site est momentanément indisponible », sans aucun mot sur le paiement ; contact, catalogue, commandes et comptes clients répondent 404 aux visiteurs. | OK | OK | `billing-block.spec.ts` ; routes : API. |
| 12.9 | Le lien « Réactiver le site » de cette page (`?paiement=payer`) demande la connexion puis ouvre l’étape 8 de ce site et la fenêtre de paiement (étape 50) ; le créateur affiche « Votre site est suspendu… » et le statut « Suspendu », sans « en ligne ». Les routes de l’aperçu répondent toujours au propriétaire. | OK | OK | `billing-block.spec.ts` ; aperçu : API. |
| 12.10 | Abonnement payé : le site est de nouveau en ligne tout de suite, sans republier, et le bandeau disparaît. | OK | OK | Statut écrit en base, comme le fait le webhook. |
| 12.11 | Supprimer un site (ou le compte) résilie l’abonnement à la fin de la période ; le restaurer annule cette résiliation, sans nouvel essai ; la purge y met fin tout de suite. Stripe en panne : la suppression se fait quand même, la résiliation est refaite par la tâche quotidienne. | OK | s.o. | API ; résiliation et reprise aussi vérifiées sur le compte de test Stripe le 2026-12-14. |
| 12.12 | Administration : état de l’abonnement dans « Sites » et sur la fiche client ; **« Prolonger l’essai »** (1 à 30 jours, motif obligatoire) remet aussitôt en ligne un site suspendu et s’inscrit au « Journal ». | OK | OK | `admin.spec.ts` et API. |
| 12.13 | « Télécharger mes données » contient `subscriptions` (essais et abonnements, ceux des sites purgés compris), sans donnée de carte. | OK | s.o. | API (`account.e2e-spec.ts`). |
| 12.14 | Aux deux tailles, sur les écrans de l’abonnement et la page de blocage : pas de défilement horizontal, aucune violation axe grave ou critique. | OK | OK | Écrans `b08`, `b09`, `b20` à `b23`. |
| 12.15 | Designs IA payants pendant l’essai : après les 3 gratuits, 2 designs de plus (chacun confirmé avec le prix) ; l’étape 8 et la carte de « Mes sites » affichent « Designs IA à facturer : 2 × 1,00 € », « Ajoutés à votre premier paiement de l’abonnement. ». « Payer » : la fenêtre de paiement (étape 50 ; avant : la page de Stripe) montre l’abonnement et « Design IA supplémentaire × 2 » dans un seul total ; après le paiement, une seule facture de 2 lignes, payée une fois, les designs `paid`, la ligne disparaît. | OK | OK | Paiement de test réel le 2026-12-16 aux deux tailles (`billing-payment.spec.ts`, T095) : Checkout à 52,00 € (50 + 2 × 1), première facture de 2 lignes payée une fois, designs `paid`. Étape 50, le même jour : la fenêtre montre « Design IA supplémentaire × 2 » à 2,00 € et un total égal à la facture Stripe, aux deux tailles. |
| 12.16 | Abonnement actif : un nouveau design devient une ligne de la prochaine facture d’abonnement (`invoiced`, « 1 × 1,00 € », « Ajoutés à votre prochaine facture d’abonnement. ») ; au renouvellement, une facture avec l’abonnement et le design, un seul prélèvement, puis `paid`. Résilié en fin de période : la dernière facture porte le design restant. | OK | s.o. | Abonnement actif : élément de facture sur la prochaine facture (`invoices.createPreview`) le 2026-12-16 (`billing-payment.spec.ts`) ; renouvellement 50 € + 1 € en un prélèvement et dernière facture après la résiliation : horloges de test de Stripe (`e2e/stripe-extra-design-probe.ts`, étape 47, partie B). |
| 12.17 | Jamais facturé deux fois : webhook renvoyé, Stripe en panne puis rétabli (le design reste `pending`, réessayé à l’étape 8 ou par la tâche quotidienne, sans doublon), page de paiement expirée puis rouverte ; un essai qui échoue ou un design pas fini ne coûte rien. | OK | s.o. | API (`backend/test/paid-designs.e2e-spec.ts`, 7 tests, webhooks signés d’exemple), étape 47. |
| 12.18 | États refusés : abonnement impayé, résilié ou site suspendu → 409 avec le message en français, et dans l’onglet **Design** le bouton désactivé avec le message et « Payer » ou « Gérer mon abonnement » ; sans prix configuré (ou Stripe en panne) → 503 « Les designs supplémentaires ne sont pas disponibles… », sans lien. La purge supprime les lignes jamais facturées. | OK | OK | API (`paid-designs.e2e-spec.ts`) ; onglet **Design** avec site suspendu : `npm run e2e:checklist` (12-design-ia), 0 violation axe grave ou critique ; refus `unavailable` : `design-tab.spec.ts` sans prix. |
| 12.20 | Étape 50 (T100) : la fenêtre « Payer l’abonnement » s’ouvre à l’étape 8, depuis la carte et le bandeau de « Mes sites » et après « Réactiver le site » ; récapitulatif (site, pack, ligne de l’abonnement, designs, « Total TTC à payer aujourd’hui ») lu dans la session Stripe ; « Mensuel » / « Annuel » change le total ; champs de carte de Stripe (iframes) aux couleurs du créateur ; jamais de redirection vers `checkout.stripe.com`. | OK | OK | `e2e/pay-modal.spec.ts` (écrans `50-pay-modal`, `50-pay-modal-dashboard`), `billing-block.spec.ts`. À 375 px les tests tournent avec un rapport de pixels de 1 : à 2, l’émulation de Chromium donne aux iframes de Stripe la moitié de leur largeur intérieure (171 px dans 341 px) ; à revoir sur un vrai téléphone. |
| 12.21 | Clavier : le focus va au titre à l’ouverture, Tab reste dans la fenêtre (iframes de Stripe comprises), Échap ferme (sauf pendant le paiement) et rend le focus au « Payer » qui l’a ouverte. | OK | OK | `pay-modal.spec.ts`. |
| 12.22 | Refus en français dans la fenêtre, sans quitter le créateur, la formule gardée : carte refusée `4000 0000 0000 0002` (« Votre banque a refusé le paiement… ») ; 3-D Secure `4000 0027 6000 3184` échoué (« Nous ne parvenons pas à authentifier… », message de Stripe en français) puis réussi (« Paiement accepté, merci ! »), l’abonnement actif par le webhook. | OK | OK | `pay-modal.spec.ts` (écran `50-pay-error`), `billing-payment.spec.ts` (écrans `50-pay-3ds-echec`, `50-pay-success`), paiements réels en mode test le 2026-12-16. |
| 12.23 | Stripe.js bloqué : « Le formulaire de paiement n’a pas pu se charger… » et « Payer sur la page Stripe » ouvre la page hébergée de Checkout. Rouvrir la fenêtre ou changer de formule expire la session précédente (jamais deux paiements) ; session payée dont le webhook n’est pas arrivé → 409 « Votre paiement a déjà été reçu… ». | OK | OK | `pay-modal.spec.ts` (écran `50-pay-fallback`) ; API (`billing.e2e-spec.ts`, `paid-designs.e2e-spec.ts`). |
| 12.24 | Aux deux tailles, sur les écrans `50-pay-*` : pas de défilement horizontal, aucune cible de moins de 44 px à nous, aucune violation axe grave ou critique sur notre balisage (les iframes de Stripe sont exclues d’axe). | OK | OK | `pay-modal.spec.ts`, `billing-payment.spec.ts`. |
| 12.19 | Administration, fiche du client : ligne « Designs IA payants » en lecture seule (« 2 à facturer (2,00 €) », dont sur la prochaine facture, « 1 payé »). | OK | OK | `admin.spec.ts`. |

## 13. Espace « Gérer » d’une boutique (étape 49, T054 et T098)

Ajouté à l’étape 49. Chaque site Pack 2 a son espace à `/sites/<id>/gerer`, ouvert par **« Gérer »**
sur sa carte dans « Mes sites » ou par « Gérer la boutique » à l’étape 7. Vérifié par
`e2e/manage.spec.ts` (`npm run e2e`, écrans `49-manage-…`), `e2e/admin.spec.ts` (statut dans le
panneau d’administration) et l’API (`backend/test/manage.e2e-spec.ts`,
`backend/test/manage-customers.e2e-spec.ts`).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 13.1 | « Gérer » n’apparaît que sur les cartes des sites Pack 2 ; il ouvre la « Vue d’ensemble » (commandes à traiter, nouveaux clients et commandes sur 30 jours, chiffre d’affaires sur 30 jours, dernières commandes) avec le menu latéral (un menu en haut à 375 px). | OK | OK | Écran `49-manage-overview`. |
| 13.2 | Accès : déconnecté, « Connectez-vous avec le compte qui a créé ce site » ; un autre client : « Site introuvable. » sans menu ; la session d’administration n’y donne pas accès. | OK | OK | `manage.spec.ts` et API (404). |
| 13.3 | « Commandes » : recherche (référence, nom, e-mail), filtres par statut avec leurs nombres, tri, 25 lignes par page ; la recherche et les filtres restent dans l’adresse après un rechargement. | OK | OK | Écran `49-manage-orders`. |
| 13.4 | Fiche d’une commande : lignes, client, adresse, total, historique ; « Confirmer », « Marquer expédiée », « Marquer livrée » (jamais en arrière) ; « Annuler la commande » demande une confirmation et remet le stock ; deux onglets qui changent le même statut : le second reçoit « Le statut de cette commande a changé entre-temps ». | OK | OK | Écran `49-manage-order` ; stock 17 → 19. |
| 13.5 | Le nouveau statut se voit dans « Mes commandes » du client sur la boutique (« Reçue », « Confirmée », « Expédiée », « Livrée », « Annulée ») et sur la fiche client du panneau d’administration (lecture seule, filtre « Statut »). | OK | OK | `manage.spec.ts` (« Expédiée »), `admin.spec.ts`. |
| 13.6 | « Clients » : comptes clients et acheteurs « sans compte » regroupés par e-mail ; recherche (nom, e-mail, téléphone), filtres « Tous / Avec compte / Sans compte », tri (plus récents, nom, nombre de commandes, total dépensé), conservés au rechargement. | OK | OK | Écran `49-manage-customers`. |
| 13.7 | Fiche d’un client : coordonnées, adresse enregistrée, date d’inscription, nombre de commandes, total dépensé (sans les commandes annulées), ses commandes, chacune ouvrant la commande ; « Mot de passe temporaire » (voir 7.10) ; un client sans compte n’a que ses commandes. | OK | OK | Écran `49-manage-customer`. |
| 13.8 | « Produits » et « Catégories » : les mêmes formulaires qu’à l’étape 7, sur les mêmes données. | OK | OK | Écran `49-manage-products`. |
| 13.9 | Aux deux tailles, sur tous les écrans de l’espace : pas de défilement horizontal, aucune cible sous 44 px, aucune violation axe grave ou critique ; rien sur les clients ou les commandes n’est gardé dans le navigateur. | OK | OK | Écrans `49-manage-…`. |

## 14. Paiement et TVA d’une boutique, e-mails (étape 28, T057 et T058)

Ajouté à l’étape 28. Réglages dans l’onglet **« Paiement et TVA »** de l’étape 7 ; le paiement en
ligne passe par le compte Stripe du commerçant (Stripe Connect, mode test en développement), le
paiement à la livraison ou au retrait reste possible. Vérifié par `e2e/shop-payments.spec.ts`
(`npm run e2e`, écrans `28-…`) et l’API (`backend/test/shop-payments.e2e-spec.ts`, Stripe
remplacé par un faux). Les webhooks Stripe Connect (partie B) : `backend/test/shop-payment-webhooks.e2e-spec.ts`
(événements signés comme Stripe) et le panneau d’administration (`e2e/admin.spec.ts`). Les e-mails
(partie C) : `backend/test/shop-emails.e2e-spec.ts` (envoi remplacé par un faux) et
`e2e/shop-emails.spec.ts` (sans clé Brevo, les e-mails sont écrits dans `e2e/.data/emails/`).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 14.1 | Onglet « Paiement et TVA » : état du compte Stripe (« Aucun compte Stripe », « Inscription à terminer », « Vérification en cours par Stripe », « Paiements en ligne actifs »), « Créer mon compte Stripe » ouvre l’inscription Stripe ; au retour (`?stripe=retour` ou `relancer`) l’étape 7 s’ouvre sur cet onglet et l’adresse est nettoyée. | OK | OK | Écran `28-paiement-tva`. Sans clé Stripe : « Le paiement en ligne n’est pas encore configuré sur SiteForge. » |
| 14.2 | Modes de paiement : « Paiement en ligne par carte » (actif seulement quand Stripe autorise les paiements) et « Paiement à la livraison ou au retrait » avec ses moyens (espèces, carte, chèque) ; décocher les deux affiche l’erreur et garde le dernier coché ; chaque changement affiche « Réglages de paiement enregistrés. ». | OK | OK | Espèces au-delà de 1 000 € non proposées. |
| 14.3 | TVA : « Assujetti à la TVA » ou « Franchise en base de TVA (micro-entreprise) » ; taux par produit (20 %, 10 %, 5,5 %, 2,1 %) dans le formulaire produit ; le panier et la commande affichent « dont TVA x % » par taux, ou la mention « TVA non applicable, art. 293 B du CGI ». | OK | OK | Écran `28-boutique-panier-tva` : 24,50 € à 5,5 % → 1,28 €. |
| 14.4 | Commande : un choix par mode proposé, le paiement en ligne en premier ; le bouton devient « Valider et payer » et la note cite Stripe ; flèches du clavier entre les choix ; sans paiement en ligne, un seul choix coché. | OK | OK | Écrans `28-boutique-commande`, `28-boutique-commande-en-ligne`. |
| 14.5 | Confirmation et « Gérer » : le règlement choisi, la TVA par taux et le statut de paiement (« À régler », « Paiement en cours », « Payée », « Paiement non abouti ») sur la confirmation, la liste et la fiche de commande. | OK | OK | Écrans `28-boutique-confirmation`, `28-gerer-commande`. |
| 14.6 | Paiement en ligne (API, faux Stripe) : la commande réserve le stock et renvoie vers Stripe ; le retour `?paiement=ok` marque la commande payée une seule fois ; `?paiement=annule` annule la commande et remet le stock (sauf si elle a été payée entre-temps) ; Stripe en panne → 503 et stock remis ; une session non payée est annulée par la tâche toutes les 10 minutes. | OK | — | `shop-payments.e2e-spec.ts`. Paiement réel avec Stripe CLI : partie B. |
| 14.7 | Webhooks (API) : `POST /api/webhooks/shop-payments` refuse une signature absente, fausse ou d’un autre secret (400) ; un paiement réussi → « Payée » une seule fois, même rejoué ; une session d’un autre compte Stripe est ignorée ; paiement différé réussi → « Payée », échoué → commande annulée et stock remis une fois ; session expirée → annulée, stock remis une fois ; remboursement total → « Remboursée » (partiel : inchangé) ; `account.updated` relit le compte et la boutique cesse ou recommence à proposer le paiement en ligne ; un traitement en échec est rejoué par Stripe. | OK | — | `shop-payment-webhooks.e2e-spec.ts` (12 tests). |
| 14.8 | « Gérer » : annuler une commande en ligne encore « Paiement en cours » expire sa session Stripe, passe le paiement à « Paiement non abouti » et remet le stock une seule fois. | OK | — | Même fichier. |
| 14.9 | Administration, fiche client : sur la carte d’une boutique, « Paiements de la boutique », « Compte Stripe de la boutique » (état et `acct_…`) et la TVA ; dans les commandes, le statut de paiement sous le statut ; le détail affiche « Paiement » (mode, statut, date, « Référence Stripe » `pi_…`). Lecture seule, aucune donnée de carte ni clé. | OK | OK | Écrans `a04-fiche-client`, `a04b-fiche-client-commande`. |
| 14.10 | E-mails de commande (API, faux envoi) : commande à régler en personne → « Votre commande CMD-… chez … » au client (lignes, total, TVA ou mention de franchise, moyens acceptés, coordonnées de la boutique, réponse à la boutique) et « Nouvelle commande … » au propriétaire (lien vers « Gérer », réponse au client) ; commande en ligne → rien tant que le paiement est en cours, puis « Paiement reçu » et « Nouvelle commande payée » une seule fois, même rejoués ; remboursement complet → « Remboursement » ; annulation dans « Gérer » d’une commande confirmée → « … a été annulée », pas pour une commande en ligne jamais payée. | OK | OK | `test/shop-emails.e2e-spec.ts`. |
| 14.11 | Envoi fiable : un échec passager est réessayé (1, 5, 15, 60, 180 min), un refus définitif abandonné, la commande réussit toujours ; le contenu d’un e-mail envoyé est effacé, les lignes supprimées après 90 jours ; un message du formulaire de contact est envoyé au propriétaire. Sans `BREVO_API_KEY` / `EMAIL_FROM`, les e-mails sont écrits dans `DATA_DIR/emails/`. | OK | OK | `test/shop-emails.e2e-spec.ts`. |
| 14.12 | « Mot de passe oublié ? » sur `/connexion` : la fenêtre reprend l’adresse saisie, « Recevoir le lien » affiche le même message que le compte existe ou non ; le lien de l’e-mail (`/connexion#reinitialiser=…`, retiré de la barre d’adresse) ouvre « Nouveau mot de passe » ; le nouveau mot de passe fonctionne, l’ancien non, le lien ne sert qu’une fois ; lien expiré, remplacé ou d’une autre boutique refusé ; 3 demandes par adresse et par quart d’heure. La fenêtre défile sur mobile. | OK | OK | Écrans `28-mot-de-passe-oublie`, `28-nouveau-mot-de-passe` ; `e2e/shop-emails.spec.ts`. |
| 14.13 | Politiques de confidentialité : celle de la plateforme cite Stripe Connect et Brevo, et la conservation des e-mails ; celle des sites cite Brevo (et, pour une boutique, Stripe pour le paiement en ligne). | OK | OK | Relu dans le code (`SitesAndLegal.tsx`, `site-legal-text.ts`). |
| 14.10 | Paiement réel en mode test Stripe, de bout en bout : commande en ligne sur une boutique publiée liée à un compte connecté de test (`?refresh=true` relit le compte chez Stripe : « Paiements en ligne actifs ») ; Stripe Checkout au nom du commerçant (paiement direct, 13,00 €), carte 4242 ; retour sur `/commande` « Paiement reçu — Merci, votre commande est payée » ; le webhook `checkout.session.completed` passe la commande à « Payée » (0,1 s avant la page de retour) ; un remboursement fait chez Stripe → `charge.refunded` → « Remboursée » ; `account.updated` relit le compte. | OK | OK | 2026-12-17, `stripe listen --forward-connect-to localhost:3001/api/webhooks/shop-payments`, compte de test Standard du bac à sable `acct_1UmdLWFyIozX0dMU` (l’inscription hébergée Stripe n’est pas refaite en réel : couverte par les tests avec un faux Stripe). Commande `CMD-X3Y2XLHQ` de la boutique de démonstration « Épicerie Test Stripe » (compte démo local). |

## Résultat du passage du 2026-12-17 (étape 51)

Modèles de sections sous un design IA (T102). `npm run e2e:checklist` sur `10-design` et `12-design-ia`
aux deux largeurs : 5.10, 5.11, 8.4b, 10.1 à 10.3, 10.5 à 10.11 et 12.18 `OK` (10.1 et 10.8 `s.o.` à
375 px, vérifications serveur) ; 7.6 `Échec` à 375 px seulement → **T103** (présent depuis l’étape 28).
10.8 a d’abord échoué à 1280 px parce que le test attendait « 2000 caractères » au lieu de « 2 000 »
(test resté à l’ancien format depuis l’étape 44, corrigé). `npm run e2e` (stub) : 41 tests passés sur 44
au premier passage ; `custom-designs` (les entrées animées des designs du simulateur étaient dans leurs
services, que les modèles remplacent : les listes des modèles ont maintenant `data-sf="reveal"`) et
`shop-payments` à 1280 px (le test décochait une case que le serveur recoche aussitôt : il clique
maintenant) corrigés puis repassés. Captures : `e2e/.baseline/after-step-51/stub/` (484 écrans, aucun
débordement, aucun texte de moins de 12 px, aucune violation axe grave ou critique ; les 388 écrans des
sites publiés sans aucun problème), comparées à `after-step-40/stub` dans
`e2e/.baseline/after-step-51/compare/index.html`.

## Résultat du passage du 2026-12-16 (étape 49)

Après l’espace « Gérer » des boutiques (étape 49 : T054, T098). `npm run e2e` : 40 tests réussis,
les 4 paiements réels sautés comme prévu (24,8 minutes, 265 écrans par largeur) ; sur tous les
écrans : aucun débordement, aucun texte sous 12 px, aucune violation axe grave ou critique ; les
seules cibles sous 44 px sont déjà connues (liens de la barre de navigation du créateur, boutons de
la démo HTML, bouton « Fermer la notification » mesuré 43 px pendant l’animation d’entrée d’un
toast). Nouveaux écrans `49-manage-overview`, `49-manage-orders`, `49-manage-order`,
`49-manage-customers`, `49-manage-customer` et `49-manage-products` : rien à signaler aux deux
tailles. `npx playwright test -c playwright.checklist.config.ts 05-site` : 2 tests sur 2 ; 2.2,
2.4, 7.4 et 7.10 (réécrits pour l’espace) réussis aux deux tailles. API : `npm test` 42 suites,
567 tests ; `npm test -w shared` 254 tests. Section 13 ajoutée. Aucun bogue consigné (sur la fiche
d’un client, le tableau de ses commandes ne répète plus la colonne « Client », corrigé pendant le
passage).

## Résultat du passage du 2026-12-16 (étape 47)

Après les designs IA payants (étape 47 : T095). `npm run e2e` : 34 tests réussis, les 4 paiements
réels sautés comme prévu (32,3 minutes, 258 écrans par largeur) ; sur tous les écrans : aucun
débordement, aucun texte sous 12 px, aucune violation axe grave ou critique ; les seules cibles sous
44 px sont les liens de la barre de navigation du créateur, déjà connus. Nouvel écran
`47-design-a-facturer` (onglet **Design** avec « Designs IA à facturer ») ; la fenêtre avec le prix
est `37-design-confirm`. `npm run e2e:checklist` sur `12-design-ia` : 10.5 à 10.9 et le nouveau
12.18 réussis aux deux tailles (6 tests sur 6). Paiements réels en mode test de Stripe
(`STRIPE_PAYMENT=1`, `stripe listen`) : 4 tests sur 4 aux deux tailles, après un premier passage
où la connexion à Stripe était coupée (l’API a répondu « Le service de paiement ne répond pas » et
« Payer » désactivé, comme prévu ; `stripe listen` s’était arrêté aussi). API : `npm test`
40 suites, 555 tests ; `npm test -w shared` 253 tests. Seules les sections 10.5 à 10.9 et 12 ont été
rejouées (le passage complet suivant est celui de l’étape 34).

- **Bogue consigné et corrigé : T097** (mineure, étape 47, partie B) : le lien de marque du design
  « nuit » du simulateur mesurait 40 px de large à partir de 992 px avec un logo carré, donc ce
  design échouait à ses propres contrôles ; `min-width: 44px`.

## Résultat du passage du 2026-12-15 (étape 45)

Après l’abonnement (étape 45 : T091 à T093). `npm run e2e` : 26 tests réussis, le paiement réel
sauté comme prévu (24,1 minutes, 248 écrans par largeur) ; puis le paiement réel en mode test de
Stripe avec le portail client, aux deux tailles (`STRIPE_PAYMENT=1`, 2 tests sur 2). Sur les écrans
`b08` à `b23` : aucun débordement, aucun texte sous 12 px, aucune violation axe ; à 1280 px, les
seules cibles sous 44 px sont les liens de la barre de navigation du créateur, déjà connus. La
section 12 a été ajoutée ; le reste de la liste n’a pas été rejoué (le passage complet suivant est
celui de l’étape 34).

- **Réglage corrigé** : le portail client du compte de test proposait « Suspendre l’offre ».
  SiteForge ne gère pas les abonnements suspendus (un client aurait pu payer un second abonnement
  pendant la suspension) : l’option a été désactivée le 2026-12-15 à la demande de l’utilisateur,
  et la spécification (§ 6 et § 9) demande qu’elle le reste dans le compte réel.

## Résultat du passage du 2026-12-11 (étape 37)

Après les designs écrits par l’IA à la demande (étape 37 : T071), avec le générateur simulé : toute
la liste, rejouée aux deux tailles (`npm run e2e:checklist`, 30 tests sur 30 en 13,7 minutes), sur
la même pile de test (API sur :3201 avec `SITE_GENERATOR=stub`, Vite sur :3200). L’étape 37 a ajouté
les points **10.5 à 10.9** (onglet **Design**, retour au design standard et instantané publié,
confirmation à partir du 4e, limites et accès, les trois designs du simulateur).

**121 points** : tous passent aux deux tailles (ou une fois pour les vérifications serveur, `s.o.`
à 375 px), après une correction du test 5.6g : depuis le 2026-12-10 (« Nouveautés par rayon » comme
Boutique Lina), la rangée montre 5 cartes par écran à partir de 992 px, et le test n’ajoutait que
5 produits, donc à 1280 px tout tenait sur un écran et les flèches restaient cachées, comme prévu. Le
test ajoute maintenant 7 produits ; 5.6g passe aux deux tailles. Les vrais designs de Gemini ne sont
pas joués ici : c’est l’étape 43 (décision `gemini-designs-later`).

- **Bogue consigné : T084** (mineure, déjà présent avant l’étape 37) : le dialogue de confirmation
  partagé du créateur (`App.tsx`, « Générer un design supplémentaire ? » en 10.7) ne prend pas le
  focus et ne le rend pas au bouton à la fermeture.
- **Bogue consigné et corrigé : T085** (mineure, présent depuis l’étape 05) : à 1280 px, l’écran
  `v04-activite` de `npm run e2e`, pris juste après l’envoi du logo, montrait encore « Aucun logo »,
  dont le contraste était de 2,51:1 (`text-slate-400`) : passé à `text-slate-500` (environ 4,6:1).
- **Bogue corrigé pendant le passage** (`DesignsService.toResponse()`) : ses quatre lectures en
  parallèle pouvaient encadrer l’enregistrement d’un design (dernière tentative `ready` sans le
  design dans la liste) ; une première correction en transaction donnait 500 sous charge (P2028,
  délai de 2 s de Prisma pour ouvrir une transaction) ; les lectures se font maintenant dans l’ordre,
  la dernière tentative d’abord.
- Les trois designs du simulateur sur toutes les pages des deux packs, aux deux tailles :
  `e2e/custom-designs.spec.ts` (4 tests sur 4), écrans `t-dz-<design>-<page>` audités comme les sites
  d’exemple : aucun débordement, aucune cible sous 44 px, aucune violation axe grave ou critique.
- Captures après l’étape 37 : `e2e/.baseline/after-step-37/stub/` (`npm run e2e`, 18 tests sur 18
  en 19,2 minutes, 228 écrans par largeur), comparées à `after-step-38/stub/`
  (`npm run e2e:compare -- after-step-38/stub after-step-37/stub`) : les 170 écrans communs sont
  là des deux côtés ; les 58 nouveaux sont ceux de l’étape 37 (l’onglet **Design** `37-design-…` et
  les 54 pages des trois designs du simulateur `t-dz-…`). Sur les pages des sites générés (designs
  compris) : aucun débordement, aucune cible sous 44 px, aucun texte sous 12 px, aucune violation axe
  grave ou critique ; dans le créateur, la seule violation grave était T085.

## Résultat du passage du 2026-12-10 (étape 39)

Après le nouveau rendu des sites générés (étape 38 : T072, T080, T081, T082) : toute la liste,
rejouée aux deux tailles (`npm run e2e:checklist`, 24 tests sur 24 en 28,8 minutes), sur la même pile
de test que les passages précédents (API sur :3201 avec `SITE_GENERATOR=stub`, Vite sur :3200).
L’étape 39 a d’abord ajouté trois points pour ce que l’étape 38 avait changé sans point à elle :
**4.11** (les réseaux sociaux de l’étape 4), **5.6j** (le bandeau de réassurance dans l’étape 6) et
**8.6b** (les deux sur le site publié), et réécrit 5.6 pour les pages séparées.

**116 points** : tous passent aux deux tailles (ou une fois pour les vérifications serveur, `s.o.` à
375 px). 115 sont joués par Playwright ; 10.4 (le vrai Gemini) a été vérifié à part, avec une API
lancée sur :3202 sans le générateur simulé : les deux premiers appels pour le garage ont reçu
HTTP 503 de Google aux deux tentatives (« La génération n’a pas abouti… », comme prévu), le troisième
est passé à la deuxième tentative. Ces 503 viennent du service de Google et la reprise du serveur a
fonctionné comme prévu : pas de ticket. **Aucun bogue consigné.** Les tickets ouverts par les passages
précédents (T067 à T069, T073, T074, T076 à T078, T083) étaient déjà tous corrigés.

- Captures après l’étape 38 : `e2e/.baseline/after-step-38/stub/` et `after-step-38/gemini/`
  (`npm run e2e`, 12 tests sur 12), comparées à `after-step-40/stub/` et `after-step-35/gemini/`
  (`npm run e2e:compare`). Sur toutes les pages des sites générés (les deux packs, les 10 thèmes,
  boutique et comptes clients compris) : aucun débordement, aucune cible sous 44 px, aucun texte sous
  12 px, aucune violation axe grave ou critique.
- Une adresse inconnue d’un site publié et les adresses de boutique d’un site vitrine renvoient la
  page « Site introuvable » de la plateforme (404), comme documenté dans `public-site-pages.ts`.
- À revoir à l’étape 37 (le contenu écrit par l’IA, pas le modèle) : sur un site vitrine généré par
  Gemini à la partie A, le sur-titre de l’accueil était une phrase entière avec un point final, et
  le bouton disait « Découvrir nos produits ».

## Passage partiel du 2026-12-09 (étape 38, partie O)

Fin de l’étape 38 (pages séparées, réassurance et réseaux sociaux T082, mentions légales, FAQ,
recherche et mini-panier T081, comptes clients T080, aperçu rapide, « Nouveautés par rayon » et
marques partenaires) : `e2e/checklist/05-site.check.ts` et `10-design.check.ts` aux deux tailles,
10 tests sur 10, tous les points `OK` (5.1 à 5.11, 5.6b à 5.6i, 7.1d, 7.6, 8.4b, 10.2, 10.3 ; 8.9 et
10.1 `s.o.` à 375 px, vérifications serveur faites à 1280 px). Un premier passage avait vu 5.11
échouer une fois à 375 px (« Execution context was destroyed » : le cadre de l’aperçu, réécrit
150 ms après la modification, au milieu d’une lecture) ; la lecture est maintenant retentée, et
5.11 passe. 10.4 (vrai Gemini) revient à l’étape 39. `npm run e2e` (stub) : 12 tests sur 12 ; sur
toutes les pages des sites (les deux packs, les 10 thèmes, comptes clients compris), aucun
débordement, aucune cible sous 44 px, aucun texte sous 12 px, aucune violation axe grave ou
critique. Captures : `e2e/.baseline/after-step-38/stub/` (remplacées), comparées à
`after-step-40/stub/`. Seul écart côté créateur : le bouton « Fermer la notification » d’un toast
mesuré 43 px pendant son animation d’entrée (e04-activite à 375 px ; `h-11 w-11` au repos, hors du
périmètre de l’étape). Aucun bogue consigné.

## Passage partiel du 2026-12-08 (étape 38)

Après le nouveau rendu des sites générés (étape 38, T072 : modèle HTML + CSS `classic`, pages
rendues par le serveur, boutique en vraies pages, aperçu de l’étape 6 dans un cadre) : les points du
design rejoués aux deux tailles (`e2e/checklist/10-design.check.ts`, 8 tests sur 8 : 5.10, 5.11,
7.6, 8.4b, 10.1 à 10.3), 10.4 avec le vrai Gemini, et le nouveau point **5.6b** (la boutique dans
l’aperçu, `e2e/checklist/05-site.check.ts`, joué avec 5.1 à 5.9 et 2.2 à la partie E le même jour).
Tous passent ; aucun bogue
consigné. `npm run e2e` (stub) passe aussi (10 tests sur 10) : sur toutes les pages des sites
publiés, de la boutique et des 10 thèmes (deux mises en page chacun), aucun débordement, aucune
cible sous 44 px, aucun texte sous 12 px, aucune violation axe grave ou critique. Captures :
`e2e/.baseline/after-step-38/stub/`, comparées à `after-step-40/stub/` (`npm run e2e:compare`).
Le passage complet de la liste revient à l’étape 39.

## Résultat du passage du 2026-12-04 (étape 41)

Après le panneau d’administration (étape 40, T075) : toute la liste, rejouée aux deux tailles avec la
section 11 complète (`e2e/checklist/11-admin.check.ts`, points 11.13 à 11.15 ajoutés par l’étape
41), sur la même pile de test que les passages précédents. Les accès, les fuites de données et le
journal de l’API d’administration ont été vérifiés à part, dans la partie A de l’étape 41
(`backend/test/admin-access.e2e-spec.ts`, `backend/test/admin-rules.e2e-spec.ts`) : aucun échec.

**97 points** : 92 passent aux deux tailles (ou une fois pour les vérifications serveur), **5
échouent** et ont chacun leur ticket : T067 (4.9), T068 (5.4) et T074 (7.6, à 375 px), inchangés
depuis l’étape 36, et les trois nouveaux tickets du panneau, tous mineurs : T076 (11.12), T077
(11.12 et 11.15, à 375 px) et T078 (11.15, à 375 px). Aucun ne touche à la sécurité ni aux données.
T076 à T078 ont été corrigés juste après (branche `fix-t076-t078`, décision `step41-bugs`) : la
section 11 passe entièrement aux deux tailles. T067, T068, T073 et T074 ont été corrigés ensuite
(branche `fix-t067-t068-t073-t074`, 2026-12-04) : 4.9, 5.4 et 7.6 passent aux deux tailles (rejoués :
tests « 4. », « 5–8 et 2. » et « 7.6. »), et `e2e/wizard-steps.spec.ts` vérifie l’étape affichée
après des changements d’étape rapides et des rechargements. Pendant ce passage, 2.2 a échoué une
fois à 1280 px (le site absent de « Mes sites » dans le second navigateur après 15 s, 2.3 à la
suite) ; le test rejoué passe entièrement (40 points).

- Les points 2.2, 2.3, 6.1, 8.1 et 8.7 à 8.10, signalés en échec à l’étape 23, passent : 2.2
  cherchait encore le domaine et le bouton « Modifier dans l’aperçu » sur la carte de « Mes sites »,
  que l’étape 22 a remplacés par l’adresse publique et « Modifier » (test corrigé) ; les autres
  échouaient à la suite de 2.2.
- T073 a été revu une fois (point 6.2 à 1280 px : barre sur « Catalogue », contenu sur l’étape 2),
  ce qui a fait échouer à la suite 6.3 à 8.10 sur ce passage ; tous passent au passage suivant.
- Les premiers échecs de 11.4, 11.10, 11.11, 11.14 et 11.15 venaient du test lui-même (libellé de la
  tuile, format de l’identifiant court, focus sur la barre du navigateur après le dernier bouton
  d’un `<dialog>` natif, dialogue resté ouvert) : corrigés, puis rejoués aux deux tailles. La mesure
  du débordement signale aussi, désormais, une fenêtre mobile élargie par le contenu (375 → 423 px),
  que la largeur de défilement seule ne montrait pas.
- Captures avant et après l’étape 40 (`e2e/.baseline/before-step-40/stub/` et
  `after-step-40/stub/`, `npm run e2e:compare`) : le créateur, les sites publiés et la boutique sont
  inchangés ; les écarts viennent des valeurs aléatoires de chaque passage (e-mails, domaines,
  numéros de commande, illustrations tirées de l’identifiant du site, notifications) et de la
  nouvelle version des pages juridiques (`2026-12-04-2-projet`, paragraphe sur le panneau dans la
  politique de confidentialité). Les écrans du panneau (a01 à a09) correspondent à la maquette
  approuvée, hors T076 à T078.

## Passage partiel du 2026-12-04 (étape 22)

Après le tableau de bord et la suppression avec délai de récupération (étape 22, T046 et T047) :
toute la liste a été rejouée aux deux tailles (20 tests Playwright sur 20). Le point 8.11 a été
réécrit pour le délai de 30 jours, et le point 1.12 (suppression et restauration du compte) a été
ajouté et passe aux deux tailles. Les résultats des autres points et les tickets des sections
ci-dessous n’ont pas été recopiés ici ; le passage complet suivant est celui de l’étape 34.

## Résultat du passage du 2026-12-03 (étape 36)

Après le nouveau design des sites (étape 35), même passage automatisé que celui de l’étape 19
ci-dessous, avec la section 10 et les points 5.10, 5.11, 7.6 et 8.4b ajoutés
(`e2e/checklist/10-design.check.ts`). Le point 10.4 a été vérifié à part, avec le vrai générateur
Gemini (API lancée sur :3202 sans `SITE_GENERATOR=stub`, deux générations).

**82 points** : 78 passent aux deux tailles (ou une fois pour les vérifications serveur), **4
échouent** et ont chacun leur ticket : T067, T068 et T069 (inchangés depuis l’étape 19) et T074
(7.6, à 375 px seulement). T073 a été vu une fois pendant 5.11 (l’assistant resté sur l’étape 2)
sans faire échouer le point. Les premiers échecs de 4.4, 4.7, 5.6 et 10.2 venaient des tests
eux-mêmes (attente trop courte, journal de l’API non écrit, vérification trop stricte pour la
nouvelle section Contact) : corrigés, puis rejoués aux deux tailles.

T069 a été corrigé juste après (branche `fix-t069`, décision `step36-bugs`) : le point 5.7 passe
aux deux tailles.

## Résultat du passage du 2026-12-03 (étape 19)

Passage automatisé (décision `test-driver`) : `npx playwright test -c playwright.checklist.config.ts`
(fichiers `e2e/checklist/*.check.ts`, résultats bruts dans `e2e/.output/checklist/` et
`npx tsx e2e/checklist/report.ts`), sur la pile de test de l’étape 18 : API sur :3201 avec le
générateur stub et `DATA_DIR=e2e/.data`, Vite sur :3200 (les adresses publiques sont donc
`<sous-domaine>.localhost:3200` au lieu de `:3000`), Chromium à 1280 × 800 et à 375 × 812 (tactile).
Les vérifications RDAP réelles (3.3 à 3.7, 3.10) interrogent les vrais registres. Les points qui
consomment des quotas (1.8, 3.9, 4.10) utilisent des comptes et des adresses IP de test distincts
(`X-Forwarded-For` derrière le proxy de Vite).

**73 points** : 70 passent aux deux tailles (ou une fois pour les vérifications serveur), **3
échouent** aux deux tailles et ont chacun leur ticket. Aucun point manuel n’est resté : tout a été
automatisé.

## Bogues consignés

| Ticket | Point | Titre | Gravité |
|---|---|---|---|
| T067 | 4.9 | Apostrophe droite dans le message d’échec de génération IA (corrigé le 2026-12-04) | Mineure |
| T068 | 5.4 | L’indicateur reste sur « Erreur d’enregistrement » quand on retape la valeur enregistrée (corrigé le 2026-12-04) | Mineure |
| T069 | 5.7 | « Enregistré » s’affiche pendant l’envoi d’une image de section, qui peut être perdue (corrigé le 2026-12-03) | Majeure |
| T073 | 5.11, 6.2 | L’assistant reste parfois affiché sur l’étape 2 alors que la barre indique une autre étape (étape 36 ; revu à l’étape 41 ; corrigé le 2026-12-04) | Mineure |
| T074 | 7.6 | Bouton du nom de produit de moins de 44 px de large quand le nom est court (étape 36 ; corrigé le 2026-12-04) | Mineure |
| T076 | 11.12 | Lien « Aller au contenu » du panneau d’administration mesuré comme une cible de 32 × 24 px (étape 41 ; corrigé le 2026-12-04) | Mineure |
| T077 | 11.12, 11.15 | Un nom long sans espace déborde de la vue d’ensemble et de la fiche client (mobile, étape 41 ; corrigé le 2026-12-04) | Mineure |
| T078 | 11.15 | Titre des dialogues de confirmation coupé avec un e-mail long (mobile, étape 41 ; corrigé le 2026-12-04) | Mineure |
| T083 | 11.12 | Lien d’un nom court trop étroit dans « Suppressions en cours » et le journal du panneau d’administration (étape 38 ; corrigé le 2026-12-09) | Mineure |
| T084 | 10.7 | Le dialogue de confirmation du créateur ne prend pas le focus et ne le rend pas (étape 37) | Mineure |
| T085 | `npm run e2e` (`v04-activite`) | Texte « Aucun logo » de l’étape 4 trop peu contrasté (2,51:1 ; étape 37 ; corrigé le 2026-12-11) | Mineure |
| T086 | `e2e/gemini-designs-37.ts` | Cases d’image noires et icônes pleines sous un design sur mesure (étape 43 ; corrigé le 2026-12-12) | Majeure |
| T087 | `e2e/gemini-designs-37.ts` | Plusieurs sites du même secteur reçoivent la même mise en page sur mesure (étape 43 ; corrigé le 2026-12-12) | Majeure |
| T097 | 10.9, `npm run e2e` (`design-tab`) | Design « nuit » du simulateur : lien de marque de 40 px de large sur ordinateur avec un logo carré, le design échoue à ses propres contrôles (étape 47 ; corrigé le 2026-12-15) | Mineure |
| T103 | 7.6 | Confirmation de commande : la mention de franchise de TVA déborde à 375 px (étape 51 ; présent depuis l’étape 28) | Mineure |

# Liste de vérification : le frontend sur le backend (T029)

Étape 19. Reprise de la « Liste de vérification des tests (FR) » de `frontend/README.md`, adaptée à
l’API NestJS : rien d’un site n’est gardé dans le navigateur (sauf le panier des visiteurs), les mots
de passe sont hachés en Argon2id côté serveur, le cache RDAP est la table `verification_domaine`, la
publication donne un vrai sous-domaine `<sous-domaine>.localhost:3000` et les sites non publiés
répondent en 404.

## Comment l’utiliser

- **Environnement** : `npm run dev` à la racine (API :3001, Vite :3000), PostgreSQL 16 démarré, base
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
| 1.1 | À l’étape 1, créer un compte avec nom, e-mail et mot de passe (≥ 8 caractères). Un e-mail déjà utilisé est refusé avec un message en français. | À faire | À faire | |
| 1.2 | Sans cocher « J’accepte les CGU et la Politique de confidentialité », la création est refusée (« Vous devez accepter les CGU… »). Les liens « Conditions générales d’utilisation » et « Politique de confidentialité » ouvrent le texte dans un nouvel onglet (`/#cgu`, `/#confidentialite`) sans vider le formulaire. | À faire | À faire | |
| 1.3 | En base, après inscription : `client.terms_accepted_at` et `client.terms_version` sont remplis ; `client.password_hash` commence par `$argon2id$` (aucun hachage côté navigateur, rien dans `localStorage`). | À faire | s.o. | |
| 1.4 | Le cookie `sf_session` est `HttpOnly` : absent de `document.cookie` ; la table `session` ne contient que le SHA-256 du jeton. | À faire | s.o. | |
| 1.5 | Recharger la page : la session est conservée. | À faire | À faire | |
| 1.6 | Se déconnecter, se connecter avec un mauvais mot de passe (« Adresse e-mail ou mot de passe incorrect. »), puis avec les bons identifiants. | À faire | À faire | |
| 1.7 | Déconnecté, cliquer sur « Mes sites » ou sur une étape de l’assistant : le formulaire d’inscription / connexion s’affiche à la place. | À faire | À faire | |
| 1.8 | Six tentatives de connexion en moins d’une minute avec le même e-mail : la sixième affiche « Trop de tentatives… » (HTTP 429). | À faire | À faire | |
| 1.9 | Compte de démonstration (après `npm run db:seed -w backend`) : connexion avec `demo@siteforge.local` / `demo-siteforge`. | À faire | À faire | |
| 1.10 | Dans « Mes sites », **« Télécharger mes données »** télécharge un fichier JSON (`GET /api/me/export`) avec le compte et chaque site (plan, catalogue, commandes, messages de contact), sans hachage de mot de passe ni session. | À faire | À faire | |
| 1.11 | Le lien « Démo HTML/JS » de la barre supérieure (et « Démo hors ligne HTML / CSS / JS » du pied de page) ouvre la démo hors ligne avec son bandeau « Démo hors ligne » ; elle ne voit ni les comptes ni les sites de la version React. | À faire | À faire | |

## 2. Deux navigateurs (vérification de l’étape 12 dans un vrai navigateur)

L’étape 12 n’a vérifié ce point que par l’API (deux jeux de cookies, décision `browser-test-step`) :
c’est ici sa première exécution dans un navigateur. « Navigateur B » = un second contexte Playwright
sans cookies ni `localStorage` (équivalent d’une fenêtre privée ou d’un autre navigateur).

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 2.1 | Navigateur A : créer un site Pack 2 avec un logo, des infos d’entreprise, un domaine vérifié, un plan généré, une image de section, une catégorie et un produit avec image. | À faire | À faire | |
| 2.2 | Navigateur B, même compte : « Mes sites » liste le site ; pack, infos, domaine, logo, plan (textes modifiés compris), image de section, catégorie, produit et leurs images sont là et s’affichent (fichiers servis par `/api/files/…`). | À faire | À faire | |
| 2.3 | Une modification faite dans B (texte à l’étape 6, stock à l’étape 7) apparaît dans A après rechargement. | À faire | À faire | |
| 2.4 | Une commande passée par un visiteur sur le site publié apparaît dans l’onglet « Commandes » de l’étape 7 dans A et dans B. | À faire | À faire | |

## 3. Vérification de domaine RDAP (dont cas incertain)

La vérification passe par le serveur (`GET /api/domains/check`) ; le navigateur n’appelle plus RDAP.

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 3.1 | À l’étape 3, **« Continuer vers le logo et l’activité »** reste désactivé (« Vérifiez la disponibilité du nom de domaine pour continuer. ») tant qu’aucun résultat n’est affiché pour le nom saisi ; modifier le nom ou l’extension après une vérification en demande une nouvelle. | À faire | À faire | |
| 3.2 | En `.fr`, le bloc **« Règles d’éligibilité de l’AFNIC pour un nom en .fr »** s’affiche (quatre points, lien « Lire la charte de nommage de l’AFNIC » dans un nouvel onglet) et la case doit être cochée pour continuer. | À faire | À faire | |
| 3.3 | En `.fr`, `co` ou `mairie-gouv` → « Ce nom ne peut pas être enregistré en .fr : il est réservé ou interdit par la charte de nommage de l’AFNIC… », sans requête RDAP ; le même nom en `.com` se vérifie normalement. `ab--cd` → « Nom de domaine invalide… ». | À faire | À faire | |
| 3.4 | `google.com` → **« Pris »** (RDAP 200). | À faire | À faire | |
| 3.5 | `exemple-inexistant-987654.com` → **« Libre (à confirmer) »** (RDAP 404), avec la mention qu’un 404 ne garantit pas toujours la disponibilité. | À faire | À faire | |
| 3.6 | Re-vérifier le même domaine aussitôt → **« Résultat en cache (10 min) »**. En base, `verification_domaine` contient une seule ligne pour ce domaine, `expires_at` ≈ `checked_at` + 10 min ; le journal du backend ne montre pas de seconde requête RDAP. | À faire | À faire | |
| 3.7 | `europa.eu` → **« Inconnu »** (pas de serveur RDAP pour `.eu`). | À faire | À faire | |
| 3.8 | Dans « Options de test RDAP (développement uniquement) », **« Simuler erreur réseau / 503 → inconnu »** → statut **« Inconnu »** (jamais « libre ») avec **« Réessayer »**. Backend arrêté → « Impossible de joindre le serveur… ». | À faire | À faire | |
| 3.9 | Onze vérifications dans la même minute : la onzième affiche « Limite de 10 vérifications par minute atteinte… » (HTTP 429) et le dernier résultat reste affiché. | À faire | À faire | |
| 3.10 | **« Continuer »** enregistre le domaine sur le site (`PATCH /api/sites/:id`) : en base, `site.domain_status` / `domain_checked_at` reprennent la dernière vérification réelle ; après une réponse simulée, le statut reste vide. | À faire | s.o. | |

## 4. Logo, informations et sortie IA invalide

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 4.1 | À l’étape 2, choisir un pack puis « Continuer » : le site est créé sur l’API (`GET /api/sites` le liste en brouillon avec ce pack). | À faire | À faire | |
| 4.2 | À l’étape 4, téléverser un logo PNG/JPG/SVG (≤ 2 Mo) : l’aperçu vient de `/api/files/logos/…`, le fichier est dans `backend/data/logos/<id du site>/`. Texte alternatif et description en français avec compteur de caractères. | À faire | À faire | |
| 4.3 | Un fichier > 2 Mo, un format non pris en charge, puis un fichier texte renommé en `.png` : chacun est refusé avec un message en français et l’ancien logo reste en place. | À faire | À faire | |
| 4.4 | Un SVG contenant `<script>` est accepté mais nettoyé (son URL ne contient aucun script, en-tête `Content-Security-Policy` restrictif). Remplacer le logo supprime l’ancien fichier ; « Supprimer » retire le logo. | À faire | À faire | |
| 4.5 | « Continuer » avec le formulaire vide : erreurs en français (nom, activité, description, au moins un e-mail ou un téléphone), l’étape 5 n’est pas atteinte. « 12 34 » est refusé comme téléphone. | À faire | À faire | |
| 4.6 | Formulaire rempli puis « Continuer » : l’étape 5 s’ouvre et `GET /api/sites` renvoie ces informations. Après génération, la section Contact affiche les coordonnées saisies. | À faire | À faire | |
| 4.7 | À l’étape 5, la génération (`POST /api/generate-site`, 200) affiche le plan et le compteur « Générations » augmente (valeur de l’API). Le journal du backend nomme le générateur (`gemini` ou `stub`), jamais la clé. | À faire | À faire | |
| 4.8 | « Simulation de sortie IA invalide (développement uniquement) » → **« Sortie invalide (1er essai) → nouvelle tentative auto réussie »** : le message indique la nouvelle tentative automatique (1/1) réussie, le plan s’affiche. | À faire | À faire | |
| 4.9 | **« Sortie invalide persistante → 1 tentative puis message d’erreur »** : HTTP 502 et « La génération n’a pas abouti. Veuillez réessayer dans quelques instants. » ; le plan précédent reste affiché. | À faire | À faire | |
| 4.10 | Onze générations en moins d’une heure avec le même compte : la onzième affiche « Vous avez atteint la limite de générations… » (HTTP 429). | À faire | À faire | |

## 5. Édition en direct dans l’aperçu

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 5.1 | Avec un logo coloré, l’onglet **Couleurs** de l’étape 6 propose « Palette proposée à partir du logo » (trois couleurs lisibles sur fond blanc) ; « Accepter » recolore l’aperçu (« ✓ Palette appliquée »). Sans logo ou avec un logo noir et blanc, la palette proposée est celle du style. | À faire | À faire | |
| 5.2 | « Choisir une autre palette » : palettes prédéfinies et sélecteurs ; changer les couleurs principale, secondaire et d’accent met l’aperçu à jour aussitôt ; un contraste trop faible est signalé. | À faire | À faire | |
| 5.3 | Enregistrement automatique : l’indicateur passe à « Enregistrement… » pendant la saisie puis à « Enregistré » ~1 s après. Texte et couleur modifiés reviennent après rechargement, déconnexion et reconnexion (en base : `GET /api/sites/<id>/plan`). | À faire | À faire | |
| 5.4 | Titre de section vidé : « Erreur d’enregistrement » avec la raison, la saisie reste, l’enregistrement reprend une fois le titre corrigé. Backend arrêté : un seul toast « Modification non enregistrée : … », la modification reste à l’écran. | À faire | À faire | |
| 5.5 | Onglet **Textes** : chaque section de « Section à modifier » (Accueil, À propos, Services, Contact, Pied de page) se modifie, engagements, valeurs et prix indicatifs compris ; saisie fluide (pas de perte de focus), aperçu à jour en direct. | À faire | À faire | |
| 5.6 | Le site vitrine est **une seule page** : À propos, Services, Contact (et « Nous contacter », « Demander un renseignement ») font défiler jusqu’à la section. Sur un Pack 2, « Boutique » ouvre les pages de la boutique et Contact depuis la boutique revient à la page et descend à la section. | À faire | À faire | |
| 5.7 | Onglet **Images** : une image pour l’accueil et pour « À propos » part sur le serveur (`POST /api/sites/:id/images`, fichier dans `backend/data/images/<id du site>/`), « Enregistré », l’image revient après rechargement ; la remplacer supprime l’ancien fichier. | À faire | À faire | |
| 5.8 | Formulaire de contact dans l’aperçu de l’étape 6 : « Aperçu : … aucun message n’est envoyé ». | À faire | À faire | |
| 5.9 | Bascule de l’aperçu **Ordinateur** / **Mobile** : la mise en page s’adapte. | À faire | À faire | |

## 6. Catalogue Pack 2 et visibilité des catégories

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 6.1 | Pack 2 choisi à l’étape 2, l’étape 7 s’ouvre. Sur un site vitrine, « Passer au Pack 2 » enregistre le pack sur le serveur. | À faire | À faire | |
| 6.2 | « Ajouter des exemples » crée catégories et produits sur le serveur ; ils sont toujours là après rechargement. | À faire | À faire | |
| 6.3 | Créer, modifier, supprimer une catégorie et un produit, avec une image (PNG/JPG/SVG, ≤ 2 Mo) : chaque action est enregistrée (formulaires désactivés pendant l’envoi) et survit au rechargement ; images dans `backend/data/products/<id du site>/`, prix en centimes en base (`produit.price_cents`). | À faire | À faire | |
| 6.4 | Supprimer une catégorie qui contient des produits : refus en français (HTTP 409). | À faire | À faire | |
| 6.5 | Une sous-catégorie (niveau 2) ne se rattache qu’à une catégorie de niveau 1 (pas de niveau 3). | À faire | À faire | |
| 6.6 | Catégorie visible sans produit actif → absente de la boutique. | À faire | À faire | |
| 6.7 | Produit **« Brouillon »** dans cette catégorie → la catégorie reste absente. | À faire | À faire | |
| 6.8 | Produit passé **« Actif »** → catégorie et produit apparaissent aussitôt sur la boutique. | À faire | À faire | |
| 6.9 | **« Masquer »** la catégorie → elle disparaît aussitôt de la boutique, avec ses produits. | À faire | À faire | |
| 6.10 | Sous-catégorie dans la boutique : tri (nouveautés, prix croissant / décroissant), recherche, filtre en stock, état vide, lien retour vers la catégorie parente. | À faire | À faire | |

## 7. Panier, totaux et commande sans paiement

Sur le site publié (`http://<sous-domaine>.localhost:3000`), en visiteur non connecté.

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 7.1 | Page produit : prix en EUR à 2 décimales (prix barré optionnel), stock, **« Ajouter au panier »**. | À faire | À faire | |
| 7.2 | Panier : quantités `+` / `−`, sous-totaux et total TTC exacts ; colonnes et bouton « Retirer » visibles sans défilement horizontal. | À faire | À faire | |
| 7.3 | Recharger (`F5`) : le panier est conservé (`localStorage`, seule donnée gardée dans le navigateur, une clé par site). | À faire | À faire | |
| 7.4 | Commande : mention **« Paiement en ligne : Bientôt disponible »** ; bouton désactivé pendant l’envoi, panier vidé, confirmation avec le statut **« nouvelle »** et la référence ; stock baissé ; total recalculé par le serveur (`commande.total_cents`) ; commande visible dans l’onglet **« Commandes »** de l’étape 7. | À faire | À faire | |
| 7.5 | Quantité supérieure au stock : refus en français (HTTP 409), rien n’est enregistré. | À faire | À faire | |

## 8. Publication, multi-sites et suppression

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 8.1 | À l’étape 8 : **« Publier mon site »** est désactivé tant que le site n’a pas été généré ; le domaine choisi n’est pas nécessaire. | À faire | À faire | |
| 8.2 | Publier : adresse `http://<sous-domaine>.localhost:3000` tirée du domaine choisi, sinon du nom de l’entreprise (`-2`, `-3`… en cas de collision). **« Ouvrir le site publié »** l’ouvre dans un nouvel onglet : le site (et la boutique pour un Pack 2) s’affiche, le titre de l’onglet est le nom de l’entreprise. | À faire | À faire | |
| 8.3 | Sous-domaines réservés : un site nommé « www », « api » ou « admin » reçoit une autre adresse (`www-2`…), jamais le mot réservé. | À faire | s.o. | |
| 8.4 | Modifier un texte à l’étape 6 : le site publié montre encore l’ancienne version. **« Republier »** : la modification est en ligne, à la même adresse. | À faire | À faire | |
| 8.5 | Formulaire de contact du site publié : un message valide affiche « Merci, votre message a bien été envoyé. » et s’enregistre (`contact_message`) ; un champ invalide affiche l’erreur en français. | À faire | À faire | |
| 8.6 | Panier, commande (Pack 2) et formulaire de contact fonctionnent sur le site publié sans être connecté. | À faire | À faire | |
| 8.7 | **« Dépublier »** : statut « brouillon », adresse conservée pour le site (republier redonne la même), statut conservé après rechargement. | À faire | À faire | |
| 8.8 | Site dépublié, site jamais publié et adresse inconnue : `curl -i http://<sous-domaine>.localhost:3000/` répond **HTTP 404** avec la page « Site introuvable » ; la même page s’affiche dans le navigateur. | À faire | À faire | |
| 8.9 | Site dépublié : l’envoi d’une commande et d’un message de contact par un visiteur non connecté (`/api/public/sites/:id/…`) est refusé (404). | À faire | s.o. | |
| 8.10 | « Mes sites » : créer un second site (multi-sites) ; il apparaît aussi dans un autre navigateur connecté au même compte. | À faire | À faire | |
| 8.11 | **« Supprimer le site »** : boîte de confirmation mentionnant le **délai de récupération de 30 jours prévu (à confirmer)** ; après confirmation, le site, ses données, ses fichiers (`backend/data/…/<id du site>/`) et son panier sont supprimés immédiatement (le délai arrive à l’étape 22). | À faire | À faire | |

## 9. Hors de la liste du README

| # | Point à vérifier | Ordinateur | Mobile (375 px) | Note / ticket |
|---|---|---|---|---|
| 9.1 | Pages légales (mentions légales, CGU, confidentialité) accessibles depuis le pied de page du créateur et des sites publiés, marquées « Projet » avec les champs « à compléter » (finalisées dans T066). | À faire | À faire | |
| 9.2 | Build de production (`npm run build -w frontend`) : les blocs « Options de test RDAP » et « Simulation de sortie IA invalide » sont absents du bundle, et l’API ignore `simulate` avec `NODE_ENV=production`. | À faire | s.o. | |
| 9.3 | Aucune donnée de site dans `localStorage` ni `sessionStorage` du créateur après tout le parcours (seuls les paniers des sites publiés). | À faire | À faire | |

## Bogues consignés

| Ticket | Point | Titre | Gravité |
|---|---|---|---|
| — | | | |

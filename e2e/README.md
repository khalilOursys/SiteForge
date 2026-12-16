# Vérifications navigateur (Playwright)

Depuis l’étape 18 (décision `ui-check-tool`). Parcourt le créateur et deux sites d’exemple publiés à
375 px et 1280 px, capture chaque écran, mesure la mise en page mobile (résultats dans
`docs/qa/mobile-375.md`) et le passe à axe (WCAG 2.0/2.1 A et AA, plus les bonnes pratiques ;
résultats dans `docs/qa/accessibilite.md`). Les tests échouent sur un débordement horizontal, sur
une violation axe grave ou critique d’un site d’exemple publié, ou sur un focus clavier invisible.
Le code est dans `layout.spec.ts` et `flows.ts`.

```bash
npm run e2e:install   # une fois : télécharge Chromium pour Playwright
npm run e2e           # lance sa propre API (:3201) et son Vite (:3200), puis les tests
npx tsx e2e/summarize.ts [mobile-375|desktop-1280]   # tableaux Markdown (mise en page, axe)
npm run e2e:report    # rapport HTML (traces des échecs)
```

- Il faut la base PostgreSQL locale (`npm run db:up`, `DATABASE_URL` de `backend/.env`). Les comptes créés
  (`e2e-…@siteforge.test`) sont supprimés à la fin (`global-teardown.ts`), avec leurs sites.
- L’API de test force le générateur stub (`SITE_GENERATOR=stub`) : aucun appel Gemini. Le domaine
  est vérifié avec la simulation de développement « libre » (pas d’appel RDAP).
- Les fichiers envoyés vont dans `e2e/.data/`, les captures et rapports dans `e2e/.output/`
  (non versionnés, vidés à chaque passage).
- Pour comparer l’ancien et le nouvel affichage, les jeux de captures à garder sont copiés dans
  `e2e/.baseline/<nom>/` (non versionné, jamais vidé par les tests). `before-step-35/` contient
  les captures d’avant le nouveau design des sites (étape 35), générées avec le stub (`stub/`) et
  avec Gemini (`gemini/`) ; l’étape 36 y ajoute `after-step-35/` et les étapes 38 et 39
  `after-step-38/` (mêmes sous-dossiers).
- `npm run e2e:compare -- <avant> <après>` (par exemple `before-step-35/stub after-step-35/stub`)
  écrit `e2e/.output/compare/index.html` : chaque écran des deux jeux côte à côte, par largeur,
  avec les pastilles de leur audit (débordement, cibles, texte, axe) et la liste des écrans
  présents d’un seul côté. Les images ne sont pas copiées : la page pointe vers `e2e/.baseline/`.
  `--out <dossier>` change l’emplacement de la page.
- Peut tourner pendant `npm run dev` (ports différents ; Vite est lancé avec `--bypass-lock`).
- `themes.spec.ts` publie le site vitrine dans les 10 thèmes (deux mises en page chacun, écrans
  `t-<thème>-1|2`) puis, depuis l’étape 38 (T080), une boutique Pack 2 dans les 10 thèmes : accueil,
  boutique, produit, panier, `/connexion` (déconnecté), `/commande` pré-remplie, `/compte` et ses
  « Détails du compte » (connecté), écrans `t-shop-<thème>-<page>`, audités comme les sites
  d’exemple (aucune violation axe grave ou critique).

## Panneau d’administration (étape 40, T075)

`admin.spec.ts` parcourt `/admin` aux deux tailles : connexion (mauvais mot de passe puis le bon),
vue d’ensemble, clients, fiche client, dialogue « Dépublier » avec motif, restauration d’un site et
d’un compte, export RGPD (fichier téléchargé), sites, journal filtré, « Mot de passe », déconnexion.
Écrans `a01` à `a09`, audités comme les autres, et **aucune violation axe grave ou critique**
n’est admise. Les données passent par l’API (deux comptes `e2e-admin-…@siteforge.test`) ;
l’administrateur est écrit directement en base (aucune route n’en crée), avec `e2e/db.ts`, et
supprimé à la fin avec ses entrées du journal (`global-teardown.ts`). La connexion administrateur
est limitée à 5 essais par 15 minutes (adresse IP + e-mail) : chaque projet se connecte une fois,
avec sa propre adresse (`X-Forwarded-For`).

```bash
npx playwright test e2e/admin.spec.ts   # le panneau seul, ~1,5 min
```

## Abonnement (étape 45, T091 à T093)

- `billing-trial.spec.ts` : la première publication commence l’essai gratuit, sa date de fin est la
  même à l’étape 8 et dans « Mes sites », republier ne le relance pas (écrans `b08`, `b09`).
- `billing-block.spec.ts` : bandeau du dernier jour, page HTTP 503 à la fin de l’essai, lien du
  propriétaire jusqu’à l’étape 8, site de retour après le paiement (écrans `b20` à `b23`). Les dates
  et le statut payé sont écrits en base : ce test n’appelle Stripe que pour lire les prix.
- `pay-modal.spec.ts` (étape 50, T100) : la fenêtre de paiement de SiteForge avec une vraie
  session Checkout en mode test (il faut les clés de test et `STRIPE_PUBLISHABLE_KEY` ; sauté
  sinon) : récapitulatif et total lus chez Stripe, « Annuel » qui change le total, clavier (focus,
  Tab gardé dans la fenêtre, Échap, focus rendu), carte refusée `4000 0000 0000 0002` (message en
  français, sans quitter le créateur), Stripe.js bloqué (« Payer sur la page Stripe ») et le
  « Payer » de « Mes sites » (écrans `50-pay-modal`, `50-pay-error`, `50-pay-fallback`,
  `50-pay-modal-dashboard`, plus `…-ecran.png`, l’écran visible seulement). Il n’achète rien : les
  paiements acceptés sont dans `billing-payment.spec.ts`. Les deux fichiers tournent avec un rapport
  de pixels de 1 : à 2, l’émulation mobile de Chromium donne aux iframes de Stripe la moitié de leur
  largeur intérieure (171 px dans 341 px), ce qu’un simple iframe d’un autre site n’a pas. Axe
  ignore les iframes de Stripe (leur balisage n’est pas le nôtre).
- Sur les écrans `b..` et `50-pay-…`, une violation axe grave ou critique fait échouer le test.
- `billing-payment.spec.ts` : **vrai paiement en mode test** de Stripe, sauté sans
  `STRIPE_PAYMENT=1`. Il faut les clés de test de `backend/.env` et la CLI Stripe :

```bash
stripe listen --all-snapshot --forward-to localhost:3201/api/webhooks/billing   # autre terminal
STRIPE_PAYMENT=1 STRIPE_WEBHOOK_SECRET=$(stripe listen --print-secret) \
  npx playwright test billing-payment
```

Depuis l’étape 50 (T100), il paie dans la **fenêtre de paiement de SiteForge** (Payment Element de
Stripe, jamais `checkout.stripe.com`) : carte 3-D Secure `4000 0027 6000 3184` d’abord refusée
(« Fail » sur la page de test de la banque, message de Stripe en français dans la fenêtre), puis
acceptée (« Complete », écrans `50-pay-3ds-echec`, `50-pay-success`), puis ouvre le portail client (« Résilier l’offre », « Réactiver
l’offre ») et supprime le site, ce qui résilie l’abonnement de test à la fin de sa période. Le
portail doit avoir été enregistré une fois dans le tableau de bord de test, suspension désactivée
(`docs/spec/abonnement.md`, § 6). Les clients Stripe de test `e2e-…@siteforge.test` restent chez
Stripe : les supprimer de temps en temps dans le tableau de bord de test.

Le même fichier vérifie aussi les **designs IA supplémentaires** (étape 47, T095 ; il faut aussi
`STRIPE_PRICE_EXTRA_DESIGN`) : 2 designs pendant l’essai, puis « Payer » montre l’abonnement et les
designs en un seul total (ligne « Design IA supplémentaire » × 2, première facture payée en une
fois) ; un 3e design avec l’abonnement actif devient une ligne en attente, présente sur la facture à
venir (`invoices.createPreview`). Le renouvellement et la dernière facture d’un abonnement résilié
en fin de période se vérifient avec des horloges de test, sans navigateur :

```bash
npx tsx e2e/stripe-extra-design-probe.ts   # ~1 min, supprime ses horloges et clients de test
```

## Changements d’étape rapides (T073)

`wizard-steps.spec.ts` vérifie que l’étape affichée (« Étape N sur 8 ») est toujours celle que la
barre des étapes indique : « Créateur » puis « Aperçu direct » sans attendre (8 fois), cinq clics
d’étape à la suite (4 fois), puis rechargement de la page sur une étape (4 fois). Un compte
`e2e-steps-…@siteforge.test` avec un site Pack 2 généré par l’API.

```bash
npx playwright test e2e/wizard-steps.spec.ts   # ~3 min par taille
```

## Liste de vérification complète (étape 19, T029)

`e2e/checklist/*.check.ts` déroule la liste `docs/qa/checklist-backend.md` (109 points ; le point
10.4, qui demande le vrai Gemini, se vérifie à part) aux deux tailles et enregistre un résultat par
point dans `e2e/.output/checklist/<projet>.json`, sans s’arrêter au premier échec (capture d’écran
de chaque échec à côté).

```bash
npm run e2e:checklist                 # ou : npx playwright test -c playwright.checklist.config.ts --project desktop-1280
npx tsx e2e/checklist/report.ts       # un point par ligne : ordinateur | mobile | note
```

- Même pile que `npm run e2e` (API :3201 stub, Vite :3200), réutilisée si elle tourne déjà. Compter
  une quinzaine de minutes pour les deux tailles.
- Interroge les vrais registres RDAP (points 3.3 à 3.7) et reconstruit `frontend/dist` (point 9.2).
- Chaque test prend sa propre adresse IP (`X-Forwarded-For`, de confiance derrière le proxy de Vite)
  pour ne pas épuiser les limites de débit des autres.
- Comptes `e2e-ck-…@siteforge.test`, supprimés à la fin comme les autres.
- La sortie de l’API lancée par le passage va dans `e2e/.api.log` (non versionné) : le point 4.7 y
  lit le nom du générateur.
- `10-design.check.ts` (étape 36) couvre le design des sites (étape 35) : onglet Design, secteurs, les
  10 thèmes, chaque mise en page sur le site publié, boutique au thème, ancien instantané.

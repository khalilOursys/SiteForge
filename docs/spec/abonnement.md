# Abonnement SiteForge : essai gratuit, paiement, blocage

Étape 45 (tickets T091, T092, T093). Rédigé le 2026-12-14. Décisions : `subscription-billing-step`, `billing-price`, `billing-trial-length`, `billing-scope`, `billing-block-page`, `billing-existing-sites`, `billing-provider`, `billing-test-account`, `billing-admin-extend` ; pour les designs IA supplémentaires (§ 7, étape 47, ticket T095, rédigé le 2026-12-15) : `paid-designs-step`, `paid-design-price`, `paid-design-free-count`, `paid-design-trial`, `paid-design-states`, `paid-design-display`, `paid-design-admin` (`docs/steps/decisions.md`).

Ce document décrit ce que **le client paie à SiteForge** pour son site. Il ne concerne pas les paiements des boutiques à leurs propres visiteurs (étapes 27 et 28, décision `step27-wait`).

## 1. Le prix

- Un abonnement **par site publié**, au choix **mensuel ou annuel**, avec un prix **différent pour le Pack 1 (vitrine) et le Pack 2 (boutique)** : quatre prix en tout.
- Les montants TTC **ne sont pas encore fixés**. Le développement utilise quatre prix créés dans le **mode test** de Stripe ; leurs identifiants sont dans `backend/.env` :

  | Variable | Prix |
  |---|---|
  | `STRIPE_PRICE_SHOWCASE_MONTHLY` | Pack 1, par mois |
  | `STRIPE_PRICE_SHOWCASE_YEARLY` | Pack 1, par an |
  | `STRIPE_PRICE_SHOP_MONTHLY` | Pack 2, par mois |
  | `STRIPE_PRICE_SHOP_YEARLY` | Pack 2, par an |

- Les montants affichés dans le constructeur viennent de Stripe (lecture des prix), jamais d'une constante du code : changer un prix ne demande pas de déploiement.
- **À fixer avant la mise en ligne** : les quatre montants TTC, dans le compte Stripe réel.

## 2. L'essai gratuit

- Durée : **2 jours** (`TRIAL_DAYS = 2`), à partir de la **première publication** du site.
- Republier, dépublier ou modifier le site ne le relance jamais.
- **Un seul essai par compte client et par nom d'entreprise** : supprimer un site puis le recréer avec le même nom d'entreprise ne donne pas de nouvel essai. Le nouveau site reprend la date de fin de l'essai précédent (souvent déjà passée : le site est alors bloqué dès sa publication, avec le lien pour payer). Le nom est comparé après normalisation (minuscules, sans accents ni espaces superflus).
- Restaurer un site supprimé pendant les 30 jours de récupération (étape 22) garde son essai et son abonnement : rien n'est remis à zéro.
- L'essai est géré par SiteForge, **pas par Stripe** : aucune carte n'est demandée pour l'essai, et l'abonnement Stripe commence au paiement.
- Sites déjà publiés au moment de la mise en place (données de test uniquement) : leur essai de 2 jours commence **à la migration**.

## 3. Les états d'un site

L'état est **calculé** à partir des dates et du statut Stripe enregistrés (`siteBillingState(row, now)` dans `shared/src/billing.ts`) : aucune tâche planifiée n'est nécessaire pour bloquer un site à la fin de l'essai.

| État | Condition | Site public | Constructeur |
|---|---|---|---|
| `none` | jamais publié | (brouillon, « Site introuvable ») | rien à payer |
| `trial` | essai en cours, pas d'abonnement actif | en ligne | « Essai gratuit jusqu'au … », bouton « Payer » |
| `active` | abonnement Stripe `active`, période en cours | en ligne | « Abonnement actif », bouton « Gérer mon abonnement » |
| `past_due` | paiement d'un renouvellement refusé, Stripe réessaie | en ligne | bandeau « Le dernier paiement a échoué », bouton « Gérer mon abonnement » |
| `canceled` | résiliation demandée, période payée pas encore finie | en ligne jusqu’à la fin de la période | « Abonnement résilié, site en ligne jusqu’au … », bouton « Gérer mon abonnement » pour le reprendre (« Renouveler » dans le portail Stripe, sans second paiement) |
| `blocked` | essai fini sans abonnement actif, ou abonnement terminé / impayé (`canceled` après la fin de période, `unpaid`, `incomplete_expired`) | page « momentanément indisponible » (HTTP 503) | bandeau « Votre site est suspendu : réactivez-le en payant l'abonnement », bouton « Payer » |

Transitions :

- `none` → `trial` : première publication (`POST /api/sites/:id/publish`).
- `trial` → `active` : paiement réussi (webhook signé de Stripe).
- `trial` → `blocked` : la date de fin d'essai est passée (calcul, pas de tâche).
- `active` → `past_due` : renouvellement refusé (`invoice.payment_failed`, abonnement `past_due`).
- `past_due` → `active` : paiement réussi lors d'une nouvelle tentative ou après changement de carte dans le portail.
- `past_due` → `blocked` : Stripe abandonne après ses relances (réglage du compte Stripe : « résilier l'abonnement » ou « le marquer impayé » après la dernière tentative).
- `active` → `canceled` → `blocked` : résiliation dans le portail Stripe, effective à la fin de la période payée.
- `blocked` → `active` : paiement (« Payer » ouvre une nouvelle page de paiement Stripe). Le site revient **immédiatement**, sans republication.

## 4. Ce que chaque état permet

- Le blocage **ne supprime jamais rien** : le site, son plan, ses images, son catalogue, ses commandes et ses comptes clients restent intacts. Seule la suppression de l'étape 22 supprime des données.
- Le propriétaire garde l'accès complet au constructeur dans tous les états (modifier, prévisualiser, publier, dépublier). Un site bloqué peut être republié, mais reste bloqué jusqu'au paiement.
- Site bloqué : chaque page publique (accueil, pages, boutique, produit, panier, compte client, mentions légales…) sert la page de blocage ; les routes publiques par identifiant de site (contact, catalogue, commandes, comptes clients) répondent 404 comme pour un site non publié, sauf pour la session du propriétaire (aperçu dans le constructeur).
- Supprimer un site (étape 22) demande à Stripe de **résilier l'abonnement à la fin de la période** ; le restaurer dans les 30 jours annule cette résiliation si la période n'est pas finie, sans nouvel essai. La purge définitive résilie immédiatement ce qui resterait, sans remboursement. Une résiliation demandée par le client dans le portail n'est jamais annulée par une restauration.
- Si Stripe ne répond pas, la suppression et la restauration se font quand même : une résiliation manquée est refaite par la tâche quotidienne (3 h), avant la purge ; un site dont l'abonnement continuerait à être renouvelé n'est pas purgé tant que Stripe n'a pas répondu. Une reprise d'abonnement manquée laisse l'abonnement « résilié » : le client peut le reprendre dans le portail (jamais de prélèvement inattendu).
- **« Prolonger l'essai »** (panneau d'administration, décision `billing-admin-extend`) : un administrateur ajoute 1 à 30 jours avec un motif obligatoire, inscrit dans le journal. L'essai se termine ce nombre de jours après maintenant, ou après sa fin actuelle si elle est plus tardive : un site bloqué revient aussitôt. Impossible si le site n'a jamais été publié ou si un abonnement est en cours. Le panneau montre sinon l'état, les dates et la référence Stripe, en lecture seule.
- Bandeau du constructeur (tableau de bord et étapes 6 à 8) : dans les dernières 24 heures de l'essai, après un paiement refusé et quand le site est suspendu.

## 5. La page de blocage

- Page **neutre** en français : « Ce site est momentanément indisponible », avec un petit lien « Vous êtes le propriétaire ? Réactiver le site » vers la page de paiement du site dans le constructeur (connexion d'abord). Les visiteurs ne voient jamais la facturation du client.
- Réponse **HTTP 503** avec `Retry-After: 86400`, pour que les moteurs de recherche ne retirent pas le site tout de suite. `noindex` sur la page.
- Servie par Vite en développement (`frontend/vite.public-site.ts`) et par le backend en production (`public-site-pages.ts`), même CSP stricte que les autres pages publiques.

## 6. Le prestataire : Stripe Billing

Choisi le 2026-12-14 après comparaison (sources consultées ce jour-là, chiffres à revérifier sur chaque page de tarifs avant la mise en ligne) :

| | Stripe Billing | Mollie | Marchand officiel (Paddle, Stripe Managed Payments) |
|---|---|---|---|
| Page de paiement hébergée | Checkout (et, depuis l'étape 50, son formulaire intégrable : Payment Element) | oui | oui |
| Portail client (carte, résiliation, factures) | oui, prêt à l'emploi | non, à construire | oui |
| Frais carte EEE | ≈ 1,5 % + 0,25 € + 0,7 % Billing | ≈ 1,8 % + 0,25 € | ≈ 5 % + 0,50 $ (Paddle) ; ≈ + 3,5 % (Managed Payments) |
| TVA et factures | à notre charge (simple : clients français) | à notre charge | gérées par le prestataire, qui est le vendeur |
| Webhooks signés, mode test, CLI | oui | oui (pas de signature HMAC) | oui |

Sources : [tarifs Stripe France](https://stripe.com/fr/pricing), [tarifs Stripe Billing](https://stripe.com/billing/pricing), [changements Stripe Billing de juillet 2024](https://support.stripe.com/questions/july-2024-changes-to-stripe-billing), [Mollie, tarifs](https://www.mollie.com/pricing), [Mollie, paiements récurrents](https://mollie.com/products/recurring), [Wise, Stripe ou Mollie en France (octobre 2025)](https://wise.com/en-fr/blog/stripe-mollie-online-payments-france), [Stripe Managed Payments, tarifs](https://stripe.com/fr/managed-payments/pricing), [Paddle vs Lemon Squeezy 2026](https://dodopayments.com/blogs/paddle-vs-lemon-squeezy/).

Fonctionnement retenu :

- **Paiement par carte uniquement** pour l'instant (cartes bancaires CB, Visa, Mastercard ; les cartes co-badgées CB passent par le réseau CB). Pas de prélèvement SEPA pour le moment.
- « Payer » crée côté serveur une **session Checkout en mode abonnement** pour le prix du pack du site et la période choisie (mois ou an), avec l'identifiant du site en métadonnées. L'authentification forte (3-D Secure, DSP2) est gérée par Stripe.
- **Depuis l'étape 50 (T100), le paiement se fait dans SiteForge, sans redirection** (décisions `custom-payment-form-step`, `pay-form-*`) : « Payer » (étape 8, carte du tableau de bord, bandeau, lien « Réactiver le site » d'un site suspendu) ouvre une **fenêtre de paiement au design du créateur**. La session est créée en mode `ui_mode: 'elements'` (« Elements avec l'API Checkout Sessions ») ; le serveur renvoie son secret client, la clé publiable (`STRIPE_PUBLISHABLE_KEY`, seule clé envoyée au navigateur) et les **lignes et le total calculés par Stripe**. La fenêtre charge Stripe.js depuis `js.stripe.com` à son ouverture seulement et affiche le **Payment Element** de Stripe (cartes seulement ; nom et e-mail de la facture : ceux du compte) aux couleurs du créateur : les champs de la carte restent des iframes de Stripe, aucune donnée de carte ne passe par SiteForge (PCI DSS SAQ A). Le choix mensuel / annuel se fait dans la fenêtre, au-dessus du total ; le changer recrée la session. Les refus (carte refusée, 3-D Secure échoué) s'affichent en français dans la fenêtre et le client peut réessayer ; le défi 3-D Secure de Stripe s'ouvre par-dessus la fenêtre. Si une banque redirige pour le 3-D Secure, le retour se fait à l'étape 8 (`?paiement=retour`), qui lit l'état de la session chez Stripe par le serveur. Si Stripe.js ne se charge pas (bloqueur, connexion), la fenêtre le dit et propose « Payer sur la page Stripe », la page hébergée de Checkout de l'étape 45 (retour `?paiement=succes|annule`). Chaque ouverture ou changement de période **expire d'abord la session ouverte précédente** : rouvrir la fenêtre ne facture jamais deux fois ; une session déjà payée dont le webhook n'est pas encore arrivé répond 409 « Votre paiement a déjà été reçu… ». L'abonnement devient actif **seulement par le webhook signé**, comme avant.
- Un **client Stripe par compte client SiteForge**, un **abonnement Stripe par site**.
- « Gérer mon abonnement » ouvre le **portail client Stripe** (changement de carte, résiliation, factures). Réglages du portail (Paramètres › Billing › Portail client, à enregistrer une fois par compte Stripe) : résiliation **à la fin de la période**, changement de moyen de paiement et historique des factures activés ; **suspension (« Pause subscriptions ») désactivée** et changement de formule désactivé. SiteForge ne gère pas l’état `paused` de Stripe : un abonnement suspendu bloquerait le site et le client pourrait payer un second abonnement, alors que le premier reprendrait seul (double prélèvement). Désactivée dans le compte de test le 2026-12-15.
- **Webhooks** sur `POST /api/webhooks/billing` : corps brut, signature vérifiée avec `STRIPE_WEBHOOK_SECRET`, chaque événement enregistré une seule fois (table `billing_event`, identifiant d'événement unique) pour qu'un renvoi ne change rien, réponse rapide. Événements utilisés : `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Comme Stripe ne garantit pas l'ordre des événements, le serveur relit l'abonnement chez Stripe avant de mettre l'état à jour.
- Les clés ne viennent que de `backend/.env` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, les quatre prix) ; `backend/.env.example` les liste, vides. Jamais de donnée de carte chez SiteForge.
- En développement, la **CLI Stripe** transfère les webhooks du mode test vers l'API locale (`stripe listen --all-snapshot --forward-to localhost:3001/api/webhooks/billing`).
- Suivre la documentation officielle et le SDK `stripe` à jour au moment de l'implémentation (par exemple, depuis la version d'API 2025-03-31, la fin de période se lit sur les éléments de l'abonnement et non plus sur l'abonnement lui-même).

## 7. Designs IA supplémentaires

Étape 47 (ticket T095). Les **3 premiers designs IA réussis** d'un site sont gratuits (décision `custom-design-access`) ; chaque design réussi suivant coûte **1,00 € TTC** et s'ajoute à la **prochaine facture de l'abonnement du site** : jamais de paiement séparé (décision `paid-designs-step`). Un paiement de 1 € à lui seul perdrait environ 27 % en frais fixes (§ 6) et ferait passer le client par une page de paiement à chaque design.

Ce n'est pas une surcharge pour paiement par carte : le prix rémunère un service (un design écrit par l'IA) et ne dépend pas du moyen de paiement, donc l'interdiction des frais de carte (DSP2 art. 62(4), Code monétaire et financier L112-12) ne s'applique pas. Le prix de l'abonnement n'est pas augmenté pour répercuter les frais de Stripe.

### Le prix

- Un **prix Stripe ponctuel** (non récurrent) de 1,00 € TTC, TVA 20 % incluse (§ 8), dont l'identifiant (`price_…` ou `prod_…`, comme les quatre prix de l'abonnement) est dans `backend/.env` : `STRIPE_PRICE_EXTRA_DESIGN`. Le montant et la devise sont **lus chez Stripe** (avec le même cache que les prix de l'abonnement), jamais écrits dans le code : on change le prix dans Stripe sans redéployer.
- Sans ce prix configuré (ou si Stripe ne répond pas pour le lire), le 4e design est refusé avec un message français : aucun design n'est fait sans prix connu.

### Quand un design est facturé

- Seul un design **réussi** compte : il est facturé quand il devient `ready` (contrôlé à 375 et 1280 px et proposé au client). Un essai qui échoue aux contrôles ou une erreur ne coûtent rien et ne comptent pas.
- Le 4e essai et les suivants ouvrent la fenêtre de confirmation, qui affiche le prix lu chez Stripe : « 1,00 € ajouté à votre prochaine facture », bouton « Confirmer et générer ». La confirmation ne facture rien tant que le design n'a pas réussi.
- Revenir au thème du secteur ou à un design précédent reste gratuit. Supprimer puis restaurer un site ne remet pas le compteur à zéro.
- Les designs gratuits de la bêta (lignes déjà confirmées avant l'étape 47) restent gratuits.

### États de facturation d'un design supplémentaire

| État | Sens |
|---|---|
| `free` | un des 3 designs gratuits (ou un design confirmé pendant la bêta, avant l'étape 47) |
| `pending` | réussi, « à facturer » : attend le premier paiement (site jamais payé) ou la création de sa ligne chez Stripe |
| `invoiced` | ligne de facture Stripe créée sur l'abonnement du site, en attente de la prochaine facture |
| `paid` | payé, avec la première page de paiement ou dans une facture de renouvellement réglée |

### Selon l'état du site (§ 3)

- `none` (jamais publié) et `trial` : le design supplémentaire est **autorisé** et reste `pending`. « Payer » (étape 8 ou tableau de bord) ajoute les designs `pending` du site à la session Checkout de l'abonnement, comme **ligne ponctuelle** (quantité = leur nombre) : la fenêtre de paiement (la page Stripe avant l'étape 50) montre l'abonnement et les designs en **un seul total** (par exemple 600 € + 5 × 1 € = 605 €), et la première facture porte les deux lignes. Un client qui ne paie jamais n'est jamais facturé pour ses designs.
- `active` : dès qu'il réussit, le serveur crée une **ligne de facture en attente** (invoice item) chez Stripe, rattachée au client et à l'abonnement du site, au prix `STRIPE_PRICE_EXTRA_DESIGN` : Stripe l'ajoute à la **prochaine facture de renouvellement** (une facture, un prélèvement, deux lignes). Le design passe `invoiced`, puis `paid` quand cette facture est payée.
- `past_due`, `canceled` et `blocked` : le design supplémentaire est **refusé** avant toute génération, avec un message français et le lien « Payer » (site suspendu) ou « Gérer mon abonnement » (paiement refusé, résiliation demandée). Ainsi aucune ligne n'arrive sur un abonnement qui ne sera peut-être jamais renouvelé. Les designs gratuits restent possibles dans tous les états.
- Un site bloqué après un essai non payé garde ses designs `pending` : ils sont ajoutés à son « Payer » de réactivation.

### Jamais facturé deux fois

- Chaque design porte au plus **une** référence Stripe : l'identifiant de la session Checkout qui l'a emporté, ou celui de sa ligne de facture.
- La ligne de facture est créée avec une **clé d'idempotence** tirée de l'identifiant du design et l'identifiant du design en métadonnées. Stripe ne garde les clés qu'au moins 24 heures : avant de recréer une ligne pour un design resté `pending`, le serveur cherche d'abord chez Stripe une ligne en attente portant ce design en métadonnées.
- Si Stripe ne répond pas, le design reste `pending` et la création est réessayée : au design suivant, à la prochaine lecture de la facturation du site (`GET /api/sites/:id/billing`) et par la tâche quotidienne de 3 h (étape 45).
- Les webhooks sont déjà enregistrés une seule fois (`billing_event`, § 6) : renvoyer un événement ne change rien.
- Une session Checkout abandonnée ou expirée ne facture rien : ses designs restent `pending` et la prochaine session les reprend (fenêtre de paiement fermée puis rouverte, ou période changée : la session précédente est expirée d'abord, étape 50). Un design réussi **après** l'ouverture de la session n'y figure pas : il reste `pending` et part sur la facture suivante.

### Webhooks

- `checkout.session.completed` (déjà suivi) : les designs enregistrés avec **cette** session passent `paid`, et seulement eux.
- `invoice.paid` (déjà suivi) : les designs dont la ligne de facture figure sur la facture payée (champ `parent.invoice_item_details.invoice_item` des lignes, depuis la version d'API 2025-03-31) passent `paid`.
- `invoice.payment_failed` : rien ne change pour les designs (ils restent `invoiced`, Stripe réessaie ; le site passe `past_due`).

### Suppression, restauration et purge (étape 22)

- Supprimer un site demande déjà la résiliation de l'abonnement **à la fin de la période**. Stripe garde alors les lignes en attente et les facture sur la **dernière facture** de l'abonnement, émise à la fin de la période avec ces seules lignes et prélevée sur la carte enregistrée (vérifié en mode test) : les designs déjà faits (service rendu) sont dus, comme lors d'une résiliation dans le portail. Restaurer le site dans les 30 jours ne change rien pour eux.
- La **purge** résilie l'abonnement immédiatement, sans facture finale : le serveur **supprime chez Stripe** les lignes encore en attente du site (jamais facturées) et ses designs `pending` ne seront jamais payés.
- Un abonnement terminé sans que ses lignes en attente aient été payées (`blocked`) : au « Payer » de réactivation, le serveur **supprime ces lignes chez Stripe** et remet leurs designs `pending`, pour qu'ils partent dans la session Checkout du nouvel abonnement (une ligne de facture ne passe pas d'un abonnement à l'autre) ; sinon la purge les supprime.

### Ce que voit le client

- La fenêtre de confirmation (onglet « Design » de l'étape 6 et design à la création de l'étape 5) : le prix lu chez Stripe, « ajouté à votre prochaine facture », « Confirmer et générer » ; dans les états refusés, le message et le lien.
- L'étape 8 et la carte du site sur le tableau de bord : « Designs IA à facturer : 3 × 1,00 € » (designs `pending` et `invoiced`), sans total de la prochaine facture (décision `paid-design-display`).
- La fenêtre de paiement de SiteForge (étape 50 ; avant : la page Stripe Checkout) et les factures (e-mail, portail client) : la ligne « Design IA supplémentaire × N » avec son montant, et le total lus dans la session Checkout de Stripe. Le portail Stripe montre l'historique des factures, pas la prochaine facture en préparation : c'est l'étape 8 qui annonce les designs à facturer.
- Le panneau d'administration montre, en lecture seule, les designs supplémentaires facturés et en attente de chaque site (décision `paid-design-admin`).

### Point juridique (T066)

- Les **CGV de l'abonnement** listent le prix d'un design IA supplémentaire (1,00 € TTC au-delà de 3 designs réussis par site), qu'il est ajouté à la prochaine facture de l'abonnement, qu'un échec n'est jamais facturé et que les designs déjà faits restent dus après une résiliation (§ 9).

Sources (documentation officielle de Stripe, consultée le 2026-12-15) : [Créer une session Checkout](https://docs.stripe.com/api/checkout/sessions/create) (mode abonnement : jusqu'à 20 prix ponctuels, présents sur la première facture seulement), [Abonnements avec Checkout](https://docs.stripe.com/payments/subscriptions), [Factures d'abonnement](https://docs.stripe.com/billing/invoices/subscription) (lignes en attente reprises par la prochaine facture, paramètre `subscription`, comportement à la résiliation), [Lignes de facture (Invoice Items)](https://docs.stripe.com/api/invoiceitems), [Résilier un abonnement](https://docs.stripe.com/billing/subscriptions/cancel) et [son API](https://docs.stripe.com/api/subscriptions/cancel) (fin de période : lignes facturées sur la dernière facture ; immédiate : non facturées sauf `invoice_now`, à supprimer pour ne pas facturer), [Requêtes idempotentes](https://docs.stripe.com/api/idempotent_requests) (clés gardées au moins 24 h), [Ligne de facture : champ `parent`](https://docs.stripe.com/api/invoice-line-item/object) et [changelog 2025-03-31](https://docs.stripe.com/changelog/basil/2025-03-31/adds-new-parent-field-to-invoicing-objects). Vérifié en mode test le 2026-12-15 avec des horloges de test (`e2e/stripe-extra-design-probe.ts`) : la facture de renouvellement porte l'abonnement et le design (51,00 €, un seul prélèvement) ; un abonnement résilié en fin de période facture le design en attente sur une dernière facture à la fin de la période (1,00 €, prélevée automatiquement), puis se termine. Le paiement réel par Checkout (abonnement + 2 designs en un total de 52,00 €, puis un design sur la facture à venir) est le test `billing-payment.spec.ts` (étape 47).

## 8. TVA et factures

- Les prix sont **TTC**, TVA française à **20 %** incluse (prix Stripe en `tax_behavior: inclusive` avec un taux fixe de 20 %, sans Stripe Tax tant que les clients sont des entreprises françaises).
- Stripe émet une **facture** à chaque paiement, envoyée par e-mail et disponible dans le portail. Elle doit porter les mentions obligatoires de SiteForge (dénomination, forme juridique, adresse, SIREN, numéro de TVA intracommunautaire, numérotation continue) : **en attente** des informations de la société (décision `legal-entity`, ticket T066).
- Clients d'autres pays de l'UE (autoliquidation) : hors périmètre tant que SiteForge ne vend qu'en France ; à revoir si cela change (Stripe Tax ou taux par pays).

## 9. Points juridiques à confirmer (T066, avant la bêta)

- **CGV de l'abonnement** : prix, durée et renouvellement tacite (mensuel ou annuel), essai de 2 jours, résiliation à tout moment effective à la fin de la période payée, pas de remboursement au prorata (à confirmer), suspension du site en cas d'impayé, conservation des données pendant la suspension, prix des designs IA supplémentaires (§ 7).
- **Droit de rétractation** : les clients sont des professionnels, en principe sans droit de rétractation ; à vérifier pour les très petites entreprises (article L221-3 du Code de la consommation) avec l'avocat.
- **Facturation électronique** : la réforme française impose l'émission de factures électroniques entre entreprises via une plateforme agréée (échéance annoncée pour les PME et micro-entreprises : 1er septembre 2027) ; vérifier comment les factures Stripe s'y intègrent.
- **Politique de confidentialité** : Stripe y figure comme prestataire de paiement depuis la version `2026-12-14-projet` (données transmises, carte jamais reçue par SiteForge, factures gardées 10 ans) ; à faire relire avec le reste (T066), dont les garanties de transfert hors UE.
- **Effacement des données chez Stripe** : la purge d'un compte résilie ses abonnements mais ne supprime pas le client Stripe (nom, e-mail, factures), à cause de l'obligation de conservation des pièces comptables ; à confirmer et à écrire dans la politique de confidentialité.
- Ce qu'il advient des données d'un site bloqué longtemps : rien n'est supprimé par le blocage ; une durée maximale de suspension avant suppression peut être décidée plus tard (non prévue aujourd'hui).

## 10. Mise en ligne

- Étape 15 (hébergement, domaine de base, HTTPS) : l'adresse publique du webhook `https://<domaine>/api/webhooks/billing` déclarée dans le compte Stripe réel, son secret dans l'environnement de production.
- Avant la bêta (étape 20) : les clés **réelles** de Stripe, les quatre prix réels et celui du design IA supplémentaire (§ 7), le portail client enregistré avec les réglages du § 6 (suspension désactivée), les informations de la société sur les factures, les CGV (T066), le réglage des relances et de la fin des abonnements impayés dans Stripe.
- **Pays du compte Stripe** : le compte de test utilisé en développement est un compte **américain** (devise par défaut USD, sans la capacité « Cartes Bancaires » ; constaté le 2026-12-14). Il suffit pour les tests, mais la mise en ligne demande un compte Stripe **France** au nom de la société : réseau CB, virements en euros, factures conformes. Les produits, les cinq prix, le portail client et le webhook sont à recréer dans ce compte.

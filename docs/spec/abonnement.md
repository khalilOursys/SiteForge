# Abonnement SiteForge : essai gratuit, paiement, blocage

Étape 45 (tickets T091, T092, T093). Rédigé le 2026-12-14. Décisions : `subscription-billing-step`, `billing-price`, `billing-trial-length`, `billing-scope`, `billing-block-page`, `billing-existing-sites`, `billing-provider`, `billing-test-account`, `billing-admin-extend` (`docs/steps/decisions.md`).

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
| Page de paiement hébergée | Checkout | oui | oui |
| Portail client (carte, résiliation, factures) | oui, prêt à l'emploi | non, à construire | oui |
| Frais carte EEE | ≈ 1,5 % + 0,25 € + 0,7 % Billing | ≈ 1,8 % + 0,25 € | ≈ 5 % + 0,50 $ (Paddle) ; ≈ + 3,5 % (Managed Payments) |
| TVA et factures | à notre charge (simple : clients français) | à notre charge | gérées par le prestataire, qui est le vendeur |
| Webhooks signés, mode test, CLI | oui | oui (pas de signature HMAC) | oui |

Sources : [tarifs Stripe France](https://stripe.com/fr/pricing), [tarifs Stripe Billing](https://stripe.com/billing/pricing), [changements Stripe Billing de juillet 2024](https://support.stripe.com/questions/july-2024-changes-to-stripe-billing), [Mollie, tarifs](https://www.mollie.com/pricing), [Mollie, paiements récurrents](https://mollie.com/products/recurring), [Wise, Stripe ou Mollie en France (octobre 2025)](https://wise.com/en-fr/blog/stripe-mollie-online-payments-france), [Stripe Managed Payments, tarifs](https://stripe.com/fr/managed-payments/pricing), [Paddle vs Lemon Squeezy 2026](https://dodopayments.com/blogs/paddle-vs-lemon-squeezy/).

Fonctionnement retenu :

- **Paiement par carte uniquement** pour l'instant (cartes bancaires CB, Visa, Mastercard ; les cartes co-badgées CB passent par le réseau CB). Pas de prélèvement SEPA pour le moment.
- « Payer » crée côté serveur une **session Checkout en mode abonnement** pour le prix du pack du site et la période choisie (mois ou an), avec l'identifiant du site en métadonnées ; le navigateur est redirigé vers la page Stripe, puis revient à l'étape 8 (succès ou annulation). L'authentification forte (3-D Secure, DSP2) est gérée par Checkout.
- Un **client Stripe par compte client SiteForge**, un **abonnement Stripe par site**.
- « Gérer mon abonnement » ouvre le **portail client Stripe** (changement de carte, résiliation, factures). Réglages du portail (Paramètres › Billing › Portail client, à enregistrer une fois par compte Stripe) : résiliation **à la fin de la période**, changement de moyen de paiement et historique des factures activés ; **suspension (« Pause subscriptions ») désactivée** et changement de formule désactivé. SiteForge ne gère pas l’état `paused` de Stripe : un abonnement suspendu bloquerait le site et le client pourrait payer un second abonnement, alors que le premier reprendrait seul (double prélèvement). Désactivée dans le compte de test le 2026-12-15.
- **Webhooks** sur `POST /api/webhooks/billing` : corps brut, signature vérifiée avec `STRIPE_WEBHOOK_SECRET`, chaque événement enregistré une seule fois (table `billing_event`, identifiant d'événement unique) pour qu'un renvoi ne change rien, réponse rapide. Événements utilisés : `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Comme Stripe ne garantit pas l'ordre des événements, le serveur relit l'abonnement chez Stripe avant de mettre l'état à jour.
- Les clés ne viennent que de `backend/.env` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, les quatre prix) ; `backend/.env.example` les liste, vides. Jamais de donnée de carte chez SiteForge.
- En développement, la **CLI Stripe** transfère les webhooks du mode test vers l'API locale (`stripe listen --all-snapshot --forward-to localhost:3001/api/webhooks/billing`).
- Suivre la documentation officielle et le SDK `stripe` à jour au moment de l'implémentation (par exemple, depuis la version d'API 2025-03-31, la fin de période se lit sur les éléments de l'abonnement et non plus sur l'abonnement lui-même).

## 7. TVA et factures

- Les prix sont **TTC**, TVA française à **20 %** incluse (prix Stripe en `tax_behavior: inclusive` avec un taux fixe de 20 %, sans Stripe Tax tant que les clients sont des entreprises françaises).
- Stripe émet une **facture** à chaque paiement, envoyée par e-mail et disponible dans le portail. Elle doit porter les mentions obligatoires de SiteForge (dénomination, forme juridique, adresse, SIREN, numéro de TVA intracommunautaire, numérotation continue) : **en attente** des informations de la société (décision `legal-entity`, ticket T066).
- Clients d'autres pays de l'UE (autoliquidation) : hors périmètre tant que SiteForge ne vend qu'en France ; à revoir si cela change (Stripe Tax ou taux par pays).

## 8. Points juridiques à confirmer (T066, avant la bêta)

- **CGV de l'abonnement** : prix, durée et renouvellement tacite (mensuel ou annuel), essai de 2 jours, résiliation à tout moment effective à la fin de la période payée, pas de remboursement au prorata (à confirmer), suspension du site en cas d'impayé, conservation des données pendant la suspension.
- **Droit de rétractation** : les clients sont des professionnels, en principe sans droit de rétractation ; à vérifier pour les très petites entreprises (article L221-3 du Code de la consommation) avec l'avocat.
- **Facturation électronique** : la réforme française impose l'émission de factures électroniques entre entreprises via une plateforme agréée (échéance annoncée pour les PME et micro-entreprises : 1er septembre 2027) ; vérifier comment les factures Stripe s'y intègrent.
- **Politique de confidentialité** : Stripe y figure comme prestataire de paiement depuis la version `2026-12-14-projet` (données transmises, carte jamais reçue par SiteForge, factures gardées 10 ans) ; à faire relire avec le reste (T066), dont les garanties de transfert hors UE.
- **Effacement des données chez Stripe** : la purge d'un compte résilie ses abonnements mais ne supprime pas le client Stripe (nom, e-mail, factures), à cause de l'obligation de conservation des pièces comptables ; à confirmer et à écrire dans la politique de confidentialité.
- Ce qu'il advient des données d'un site bloqué longtemps : rien n'est supprimé par le blocage ; une durée maximale de suspension avant suppression peut être décidée plus tard (non prévue aujourd'hui).

## 9. Mise en ligne

- Étape 15 (hébergement, domaine de base, HTTPS) : l'adresse publique du webhook `https://<domaine>/api/webhooks/billing` déclarée dans le compte Stripe réel, son secret dans l'environnement de production.
- Avant la bêta (étape 20) : les clés **réelles** de Stripe, les quatre prix réels, le portail client enregistré avec les réglages du § 6 (suspension désactivée), les informations de la société sur les factures, les CGV (T066), le réglage des relances et de la fin des abonnements impayés dans Stripe.
- **Pays du compte Stripe** : le compte de test utilisé en développement est un compte **américain** (devise par défaut USD, sans la capacité « Cartes Bancaires » ; constaté le 2026-12-14). Il suffit pour les tests, mais la mise en ligne demande un compte Stripe **France** au nom de la société : réseau CB, virements en euros, factures conformes. Les produits, les quatre prix, le portail client et le webhook sont à recréer dans ce compte.

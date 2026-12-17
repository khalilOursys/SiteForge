# Paiement des boutiques et affichage de la TVA (T056)

Étape 27, partie A — rédigé le 2026-12-17. Statut : **décidé le 2026-12-17** (partie B) : **Stripe Connect**, sans commission, et les règles de TVA du § 4 approuvées telles quelles (décisions `payment-provider` et `shop-vat-display`). Les points **[expert-comptable]** restent à confirmer.

Ce document concerne les **ventes des boutiques** (Pack 2) à leurs propres clients. L'argent va au commerçant, pas à SiteForge. L'abonnement que le client paie à SiteForge pour son site est un autre sujet, déjà traité (étapes 45, 47 et 50, Stripe Billing, `docs/spec/abonnement.md`).

Décisions déjà prises (`docs/steps/decisions.md`) :

- `shop-payment-modes` : les boutiques proposent **les deux** modes. Chaque commerçant active « Paiement en ligne » et/ou « Paiement à la livraison / au retrait » dans le créateur ; au moment de commander, le client de la boutique choisit parmi les modes activés. Un commerçant sans compte de paiement peut vendre avec le seul paiement en personne.
- `platform-fee` : **aucune commission** de SiteForge sur les ventes. Le commerçant ne paie que les frais du prestataire.

> **Avertissement.** Les tarifs ci-dessous viennent des pages des prestataires et de comparatifs tiers consultés le 2026-12-17 ; plusieurs sources tierces se contredisent. Chaque montant marqué « à vérifier » doit être relu sur la page officielle avant la mise en ligne. Les points juridiques et fiscaux marqués **[expert-comptable]** sont à confirmer par un professionnel : ce document n'est pas un avis juridique.

## 1. Le modèle nécessaire : une plateforme « connect »

Ce sont les commerçants qui vendent. Il faut donc que :

- chaque commerçant ait **son propre compte** chez le prestataire, avec sa vérification d'identité (KYC/KYB) faite par le prestataire, y compris pour un **micro-entrepreneur** (entrepreneur individuel) ;
- les paiements soient versés **directement sur le compte bancaire du commerçant** ;
- SiteForge crée les paiements pour le compte du commerçant (API), sans jamais détenir les fonds ;
- comme SiteForge ne prend pas de commission, le plus simple est que **le commerçant paie directement les frais au prestataire** et que la plateforme ne paie rien.

Un compte marchand unique au nom de SiteForge est exclu : SiteForge encaisserait l'argent de tiers, ce qui demande un statut d'établissement de paiement ou d'agent.

## 2. Comparaison des prestataires

Critères : modèle plateforme pour des commerçants français, inscription et KYC des micro-entrepreneurs, page de paiement hébergée, frais, délai de versement, moyens de paiement, webhooks, mode test, SCA (DSP2), coûts fixes, documentation.

| | Stripe Connect | Mollie Connect | PayPal (Complete Payments / multiparty) | SumUp | PayPlug | Lyra / PayZen |
|---|---|---|---|---|---|---|
| Modèle plateforme | Oui, complet : comptes connectés, inscription hébergée par Stripe, frais payés par le compte connecté possibles | Oui : application OAuth, Client Links API, `applicationFee` | Oui, mais **réservé aux partenaires approuvés** par PayPal | OAuth : le commerçant relie **son** compte SumUp ; pas de produit « marketplace » documenté | **Aucun mode plateforme documenté** : clés API par commerçant | Offre marketplace (Lyra Collect) **sur devis** |
| Micro-entrepreneurs | Oui (entrepreneur individuel accepté ; KYC fait par Stripe) | **Incertain** : l'inscription Connect « marketplace » ne vise que les personnes morales ; à confirmer auprès de Mollie | Comptes professionnels | Oui (SumUp cible les petits commerçants) | Oui, mais compte par compte | Oui, avec contrat |
| Page hébergée | Stripe Checkout (hébergée ou intégrée) | Page de paiement Mollie | Boutons / page PayPal | Checkout API, widget | Page hébergée | Page hébergée |
| Carte UE grand public | 1,5 % + 0,25 € (à vérifier) | 1,80 % + 0,25 € ; **CB : 1,20 % + 0,25 €** (à vérifier) | ≈ 2,9 % + 0,35 € (source tierce, à vérifier) | ≈ 2,5 % en ligne (fixe de 0,25 € incertain) | Starter ≈ 1,5 % + 0,25 € + 10 € HT/mois (à vérifier) | Contrat + forfait mensuel |
| Coût fixe | Aucun si « Stripe gère la tarification » | Aucun pour le commerçant ; conditions plateforme non publiées | Aucun | Aucun en ligne | 10 € HT/mois (Starter) | ≈ 17–35 € HT/mois + ≈ 155–174 € HT d'activation |
| Coût pour SiteForge | **0 €** (le commerçant paie Stripe) ; sinon 2 $/compte actif/mois + 0,25 % + 0,25 $ par versement | 0 € (frais standard payés par le commerçant) | 0 € | 0 € | — | — |
| Versements | Premier versement 7 à 14 jours, puis automatique | Automatique | Solde PayPal | Rapide (J+1/J+2 annoncé) | Automatique | Selon contrat |
| Moyens | CB (cartes co-badgées), Visa, Mastercard, Apple Pay, Google Pay, PayPal (selon pays), SEPA | CB, cartes, Apple Pay, PayPal, SEPA… | PayPal, cartes | Cartes, Apple/Google Pay | CB, cartes, Apple Pay | CB, cartes |
| Webhooks, mode test, SCA | Très complets ; CLI pour relayer les webhooks en local ; SCA géré par Checkout | Bons ; mode test | Bons | Moyens ; doc de l'encaissement pour un tiers peu claire | Corrects | Corrects |
| Déjà dans SiteForge | **Oui** (abonnement, étapes 45–50 : SDK, webhooks signés, Payment Element) | Non | Non | Non | Non | Non |
| Documentation | Excellente, maintenue (Accounts v2, propriétés « controller ») | Bonne | Bonne mais éligibilité par pays complexe (tableau France) | Moyenne | Moyenne | Correcte, en français |

Points clés :

- **Stripe Connect** : en laissant **Stripe gérer la tarification** (compte connecté qui paie lui-même les frais Stripe, `fees.payer = account`, pertes à la charge de Stripe, `losses.payments = stripe`, tableau de bord Stripe complet pour le commerçant, l'équivalent des anciens comptes « Standard »), la plateforme **ne paie rien** et n'est pas responsable des soldes négatifs. Les paiements sont des **paiements directs** sur le compte du commerçant, sans `application_fee` (décision `platform-fee`). Les frais Express/Custom (2 $/compte actif/mois…) ne s'appliquent que si la plateforme gère elle-même la tarification.
- **Mollie** est le moins cher sur les **cartes CB** (1,20 % + 0,25 €), mais son inscription Connect ne vise que les personnes morales : les micro-entrepreneurs, qui sont une bonne partie de la cible, ne sont peut-être pas acceptés. Il faudrait aussi un compte partenaire, une seconde intégration et un second système de webhooks.
- **PayPal** est utile comme **moyen de paiement en plus**, mais il est plus cher et son programme plateforme demande une approbation.
- **SumUp** est intéressant pour les commerçants qui ont déjà un terminal SumUp (paiement par carte au retrait), mais son encaissement en ligne pour le compte d'un tiers est peu documenté.
- **PayPlug** et **Lyra/PayZen** n'ont pas d'offre plateforme simple et publique ; Lyra impose des coûts fixes trop lourds pour une petite boutique.

### Recommandation — retenue le 2026-12-17

**Stripe Connect**, avec comptes connectés de type « Standard » (Stripe gère la tarification et la relation avec le commerçant), paiements directs, **Stripe Checkout** (page hébergée, ou intégrée comme la fenêtre de paiement de l'étape 50), sans commission. Raisons :

1. aucun coût pour SiteForge, aucune responsabilité sur les litiges du commerçant ;
2. micro-entrepreneurs acceptés, KYC entièrement fait par Stripe (inscription hébergée) ;
3. Stripe est déjà intégré (abonnement) : même SDK, même savoir-faire pour les webhooks signés et le mode test ;
4. CB, Apple Pay et Google Pay disponibles sans contrat supplémentaire.

Alternative à garder en tête : Mollie, si les commerçants vendent surtout par carte CB à petit montant et sont des sociétés, pour ses frais CB plus bas.

## 3. Paiement à la livraison ou au retrait

C'est le fonctionnement actuel des boutiques (« Bientôt disponible ») : la commande est enregistrée sans règlement et le commerçant recontacte le client. Avec `shop-payment-modes`, il reste un mode à part entière, à côté du paiement en ligne.

- **Ce que voit le client** : au récapitulatif de commande, un choix « Payer en ligne par carte » / « Payer à la livraison ou au retrait » (seulement les modes activés). Pour le paiement en personne, la boutique précise les moyens acceptés (espèces, carte, chèque : à choisir par le commerçant, question ouverte).
- **Travail du commerçant** : confirmer la commande, convenir de la livraison ou du retrait, encaisser, puis passer la commande à « Payée » / « Livrée » dans « Gérer » (étape 49).
- **Risques** : commandes jamais retirées ou refusées à la livraison, stock bloqué pendant ce temps. Atténuation : le commerçant annule la commande dans « Gérer » (le stock revient), et il peut désactiver ce mode.
- **Ce qu'il économise** : pas d'inscription chez un prestataire, pas de frais, disponible tout de suite.
- **Espèces** : un paiement en espèces d'un particulier résidant en France à un professionnel est **plafonné à 1 000 €** (art. D112-3 du Code monétaire et financier). La boutique doit l'indiquer et ne pas proposer les espèces au-delà **[expert-comptable]**.

### Combinaison des deux modes

| Commerçant | Ce que propose la boutique |
|---|---|
| Aucun compte Stripe | Paiement en personne seulement (comme aujourd'hui) |
| Compte Stripe en cours de vérification | Paiement en personne seulement ; le paiement en ligne s'active quand Stripe autorise les encaissements (`charges_enabled`) |
| Compte Stripe actif, les deux modes cochés | Le client choisit |
| Compte Stripe actif, en ligne seulement | Paiement en ligne obligatoire |

Une commande payée en ligne est réservée (stock décompté) pendant la durée de la session Checkout ; si elle expire sans paiement, la commande est annulée et le stock rendu (détails à l'étape 28).

## 4. TVA : règles d'affichage

### Règles proposées

1. **Les prix saisis et affichés sont les prix payés par le client** (le `priceCents` actuel ne change pas). Pour des consommateurs, un prix doit être affiché **en euros TTC** (art. L112-1 du Code de la consommation ; DGCCRF), quel que soit le mode de vente, internet compris.
2. **Commerçant assujetti à la TVA** : les prix portent la mention « TTC » ; le panier, le récapitulatif de commande et l'e-mail de confirmation affichent aussi le **détail de la TVA par taux** (« dont TVA 20 % : x € »). Le numéro de TVA intracommunautaire est déjà saisi dans les mentions légales (`site-legal.ts`).
3. **Commerçant en franchise en base** (la plupart des micro-entrepreneurs) : aucune TVA n'est facturée ; les prix sont affichés sans « TTC » ni détail de TVA, et le récapitulatif, l'e-mail et tout justificatif portent la mention **« TVA non applicable, art. 293 B du CGI »** **[expert-comptable]**. Seuils 2026 de la franchise (inchangés depuis 2025, le seuil unique de 25 000 € voté en 2025 ayant été abandonné) : 85 000 € pour la vente de marchandises, 37 500 € pour les services, seuils majorés 93 500 € et 41 250 € (à vérifier sur service-public.fr). SiteForge ne vérifie pas ces seuils : le commerçant déclare son régime.
4. **Taux par produit** (assujettis seulement) : 20 % (taux normal, par défaut), 10 % (restauration et plats à consommer tout de suite), 5,5 % (la plupart des denrées alimentaires, sauf confiserie, chocolat, margarine, caviar…), 2,1 % (cas particuliers, par exemple la presse). Le commerçant choisit le taux de chaque produit dans l'étape 7 ; SiteForge n'en déduit aucun tout seul (exemple : une boulangerie vend à 5,5 % ou à 10 % selon que le produit se conserve ou se mange sur place) **[expert-comptable]**.
5. **Frais de livraison** : s'ils existent, ils doivent être annoncés **avant la commande** (sinon le client n'est pas tenu de les payer, art. L112-1). Le modèle actuel n'a pas de frais de livraison : à ajouter avant de les facturer (question ouverte, étape 28).
6. Le calcul : la TVA d'une ligne est déduite du prix TTC, `tva = round(ttc × taux / (1 + taux))` en centimes, arrondie par ligne ; le total TVA est la somme des lignes **[expert-comptable : arrondi par ligne ou par taux]**.

### Factures

- Pour une **vente de biens à un particulier**, une facture n'est pas obligatoire, sauf si le client la demande ; pour certaines **prestations de services** à partir de 25 € TTC, une note est obligatoire **[expert-comptable : seuil et cas]**.
- **Proposition** : la plateforme n'émet **pas** de facture au nom du commerçant pour l'instant. Elle envoie un **récapitulatif de commande** (référence, lignes, détail TVA ou mention 293 B, mode de paiement). Le reçu de paiement de Stripe complète le paiement en ligne.
- **Facturation électronique** : depuis le 1er septembre 2026 toutes les entreprises doivent pouvoir **recevoir** des factures électroniques ; les PME et micro-entreprises devront **émettre** et faire l'**e-reporting** (dont les ventes B2C) à partir du **1er septembre 2027** (sources non officielles, à vérifier sur impots.gouv.fr). Un export des ventes par période et par taux aidera le commerçant ; générer des factures ou passer par une plateforme agréée serait un projet à part **[expert-comptable]**.

## 5. Conséquences sur le modèle de données (étape 28)

| Table | Ajout | Rôle |
|---|---|---|
| `site` | `vat_status` (`franchise` \| `subject`, défaut `franchise`) | Régime de TVA déclaré par le commerçant (onglet « Mentions légales » ou réglages de la boutique) |
| `site` | `payment_online_enabled`, `payment_in_person_enabled` (défaut : en personne seulement), `payment_in_person_methods` | Modes activés (`shop-payment-modes`) |
| `site` | `stripe_account_id`, `stripe_charges_enabled`, `stripe_payouts_enabled`, `stripe_details_submitted` | Compte connecté et état de l'inscription (mis à jour par les webhooks `account.updated`) ; montré aussi dans le panneau admin (décision `admin-panel-early`) |
| `produit` | `vat_rate_bp` (points de base : 2000, 1000, 550, 210 ; défaut 2000) | Taux de TVA du produit (ignoré en franchise) |
| `ligne_commande` | `vat_rate_bp`, `vat_cents` | Copie figée au moment de la commande |
| `commande` | `payment_method` (`online` \| `in_person`), `payment_status` (`unpaid` \| `pending` \| `paid` \| `refunded` \| `failed`), `vat_status`, `vat_total_cents`, `stripe_checkout_session_id`, `stripe_payment_intent_id`, `paid_at` | Suivi du paiement et de la TVA ; `payment_status` est distinct du statut de traitement (étape 49) |

Les montants restent en centimes entiers TTC. Le schéma partagé (`shared/src/catalogue.ts`, `shop-manage.ts`) porte les nouveaux champs et libellés en français.

## 6. Questions ouvertes

1. **Décision (partie B)** : prestataire du paiement en ligne (recommandé : Stripe Connect).
2. Moyens acceptés en personne (espèces, carte, chèque) : liste fixe ou choisie par le commerçant ?
3. Livraison et retrait : modes, zones et frais de livraison (absents du modèle actuel).
4. Remboursements et annulations d'une commande payée en ligne : depuis « Gérer » (remboursement Stripe) ou seulement depuis le tableau de bord Stripe du commerçant ? Rappel : droit de rétractation de 14 jours pour la vente à distance **[expert-comptable / juriste]**.
5. Points **[expert-comptable]** : mention 293 B sur le récapitulatif, arrondi de la TVA, factures et notes, e-reporting 2027, plafond des espèces.
6. Montants exacts des frais Stripe en France (cartes premium, hors UE) à relire sur la page officielle avant la mise en ligne.

## Sources (consultées le 2026-12-17)

- Stripe, tarifs Connect : https://stripe.com/connect/pricing ; « Monetizing payments with Stripe Connect » : https://support.stripe.com/questions/monetizing-payments-with-stripe-connect
- Stripe, propriétés « controller » et Accounts v2 : https://docs.stripe.com/connect/migrate-to-controller-properties ; https://docs.stripe.com/connect/accounts-v2/connected-account-configuration ; types de comptes : https://docs.stripe.com/connect/accounts?locale=fr-FR
- Stripe, versements : https://docs.stripe.com/payouts
- Comparatifs tiers des frais Stripe : https://victoire-digital.fr/blog/stripe-connect-marketplace-guide-2026/ ; https://snowpact.com/blog/frais-stripe
- Mollie Connect : https://docs.mollie.com/docs/connect-getting-started ; https://docs.mollie.com/docs/connect-onboard-merchants ; https://docs.mollie.com/docs/mirakl-seller-kyc ; tarifs (tiers) : https://www.ecomstream.eu/mollie-fees/ ; https://embeddedpayments.co/providers/mollie-connect
- PayPal multiparty : https://developer.paypal.com/docs/multiparty/ ; https://developer.paypal.com/docs/multiparty/seller-onboarding/ ; frais France (tiers) : https://platformdtc.com/fr/fees/paypal/france
- SumUp : https://developer.sumup.com/tools/authorization/oauth ; tarifs (tiers) : https://comptoa.com/sumup-tarifs/ ; https://pasqualepillitteri.it/en/news/39958/sumup-fees-in-store-online-2026-real-cost-per-payment
- PayPlug (tiers) : https://hubfi.fr/payplug-avis/ ; https://www.shunpo.fr/technologies/payplug ; API : https://docs.payplug.com/api/apiref.html
- Lyra / PayZen : https://www.lafabriquedunet.fr/logiciel/payzen ; https://docs.lyra.com/fr/collect/marketplace/marketplace-onboarding/s-authentifier.html
- Affichage des prix : https://entreprendre.service-public.gouv.fr/vosdroits/F34344 ; https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques-et-les-faq/linformation-sur-les-prix ; https://www.inc-conso.fr/content/linformation-sur-les-prix-generalites
- Taux de TVA : https://www.economie.gouv.fr/particuliers/impots-et-fiscalite/gerer-mes-autres-impots-et-taxes/tva-quels-sont-les-taux-de-votre-quotidien ; https://entreprendre.service-public.gouv.fr/vosdroits/F22399 ; https://www.justice.fr/fiche/taux-tva-produits-alimentaires-boissons
- Franchise en base (tiers) : https://www.pepit.eu/blog/franchise-en-base-tva/ ; https://abby.fr/guide/fiscalite/seuil-franchise-tva
- Facturation électronique (tiers) : https://www.legalplace.fr/guides/facture-electronique-micro-entreprise/ ; https://www.legifiscal.fr/reperes-fiscaux/facturation-electronique-calendrier-obligations.html
- Paiement en espèces : https://www.service-public.gouv.fr/particuliers/vosdroits/F10999

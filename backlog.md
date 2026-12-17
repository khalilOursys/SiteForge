# Créateur de site web IA : backlog des tickets

Phases : **MVP** (bêta du pack 1), **V1** (pack 1 complet et pack 2), **Plus tard**.
Estimations en jours de développeur seul, à temps plein. Priorité : Indispensable, Important, Souhaitable.

| Phase | Tickets | Jours |
|---|---|---|
| MVP | 50 | 61.85 |
| V1 | 15 | 29.1 |
| Plus tard | 15 | 38.5 |

## E01 Fondations

### T001 : Créer le dépôt à partir du template Atelier Web
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Partir du template React Atelier Web (Vite, TypeScript, Tailwind, Motion), ajouter un backend NestJS, et mettre en place le lint et le formatage partagés. Retirer le PDF parasite dans public/assets et la dépendance Express.
- **Critères d'acceptation :** npm run dev démarre le template et le backend NestJS sans erreur ; npm run build réussit.
- **Dépendances :** Aucune

### T002 : Créer le schéma de base de données v1
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Tables : client, site, page, section, verification_domaine. Schéma et migrations Prisma.
- **Critères d'acceptation :** Les migrations Prisma s'appliquent sans erreur sur une base vide.
- **Dépendances :** T001

### T003 : Inscription et connexion
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Comptes par e-mail et mot de passe.
- **Critères d'acceptation :** Mots de passe stockés uniquement sous forme de hachage ; e-mail en double refusé.
- **Dépendances :** T002

### T004 : Sessions et routes protégées
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Gestion des sessions ; les pages du créateur exigent une connexion.
- **Critères d'acceptation :** Un client déconnecté ne peut pas ouvrir le créateur.
- **Dépendances :** T003

### T005 : Limitation du débit sur l'authentification et la génération
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Limite les requêtes par client et par IP.
- **Critères d'acceptation :** Les requêtes en excès renvoient HTTP 429.
- **Dépendances :** T003

### T030 : Premier déploiement sur le VPS derrière Caddy
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** À faire
- **Description :** Mise en ligne d'une page de test sur le VPS avec HTTPS.
- **Critères d'acceptation :** Le sous-domaine de test s'affiche en HTTPS.
- **Dépendances :** T001

### T034 : Lancer PostgreSQL en local avec Docker Compose
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Conteneur de base de données pour le développement.
- **Critères d'acceptation :** docker compose up démarre la base ; le backend s'y connecte.
- **Dépendances :** T001

### T036 : Dockerfile pour le backend et le build du frontend
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Dockerfile du backend et étape de build du frontend React ; fonctionne de la même façon en local et sur le VPS.
- **Critères d'acceptation :** docker build crée une image fonctionnelle ; le conteneur démarre et passe son contrôle de santé.
- **Dépendances :** T001

## E02 Créateur

### T006 : Téléversement du logo
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Stocker le fichier dans /data ; enregistrer le chemin en base ; accepter PNG, JPG, SVG dans une limite de taille.
- **Critères d'acceptation :** Type non pris en charge ou fichier trop lourd refusé avec un message en français.
- **Dépendances :** T004

### T007 : Formulaire des informations de l'entreprise (français)
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Nom, activité, description, coordonnées.
- **Critères d'acceptation :** Champs obligatoires vérifiés ; valeurs enregistrées dans la fiche du site.
- **Dépendances :** T004

### T008 : Interface du module de génération
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Une fonction qui appelle Gemini ; la clé est lue uniquement depuis une variable d'environnement.
- **Critères d'acceptation :** La clé n'apparaît jamais dans le code frontend ni dans les journaux.
- **Dépendances :** T007

### T009 : Générateur provisoire
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Renvoie un plan d'exemple fixe tant que la clé Gemini n'est pas disponible.
- **Critères d'acceptation :** Le plan d'exemple passe la même validation que la sortie réelle.
- **Dépendances :** T008

### T010 : Valider la sortie du générateur
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Vérification par schéma JSON ; une nouvelle tentative si la sortie est invalide ; puis un message d'erreur clair.
- **Critères d'acceptation :** Une sortie invalide n'atteint jamais l'aperçu.
- **Dépendances :** T009

### T011 : Composants de sections
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Accueil (hero), à propos, services, formulaire de contact, pied de page.
- **Critères d'acceptation :** Chaque composant s'affiche à partir du JSON, sur ordinateur et sur mobile.
- **Dépendances :** T001

### T012 : Moteur de rendu des pages
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Transforme le plan du site en pages à partir des composants de sections.
- **Critères d'acceptation :** Un plan de quatre sections s'affiche comme une seule page.
- **Dépendances :** T010, T011

### T013 : Couleurs à partir du logo ou valeurs par défaut
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Proposer une palette à partir du logo ou utiliser des couleurs par défaut.
- **Critères d'acceptation :** Le client peut accepter la palette proposée ou en choisir une autre.
- **Dépendances :** T012

### T014 : Aperçu en direct
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Aperçu du site généré dans le créateur.
- **Critères d'acceptation :** L'aperçu se met à jour en moins de 2 secondes après une modification.
- **Dépendances :** T012

### T015 : Modifier le texte des sections
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Le client modifie le texte de chaque section.
- **Critères d'acceptation :** Le texte modifié est enregistré en base et affiché dans l'aperçu.
- **Dépendances :** T014

### T016 : Modifier les couleurs
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Le client change la palette.
- **Critères d'acceptation :** Le changement de couleur est enregistré et affiché dans l'aperçu.
- **Dépendances :** T013, T014

### T027 : Connecter la vraie clé Gemini et ajuster les consignes
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Remplacer le générateur provisoire par la génération réelle ; ajuster les consignes pour un texte en français.
- **Critères d'acceptation :** Les générations réelles passent la validation pour 10 entreprises de test.
- **Dépendances :** T008, T009

### T028 : Remplacer le localStorage et les mocks du template par l'API backend
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Déplacer comptes, sites, logos, catalogue, panier et commandes du localStorage vers des routes NestJS utilisant Prisma. Déplacer la recherche RDAP vers le backend. Brancher le générateur sur POST /api/generate-site. Aucune clé d'API dans le navigateur.
- **Critères d'acceptation :** Un site créé dans un navigateur est toujours là après une connexion depuis un autre navigateur.
- **Dépendances :** T001, T003, T008, T017, T006

## E03 Domaines

### T017 : Service de recherche RDAP pour .fr
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Interroger rdap.org ; convertir le résultat en libre, pris ou inconnu.
- **Critères d'acceptation :** Une réponse floue ou en erreur renvoie inconnu, jamais libre.
- **Dépendances :** T001

### T018 : Mettre en cache les résultats de domaine
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Stocker les résultats dans verification_domaine avec une courte durée de validité.
- **Critères d'acceptation :** Une nouvelle vérification pendant la durée de validité n'appelle pas RDAP.
- **Dépendances :** T002, T017

### T019 : Vérification du domaine dans le créateur
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Le client vérifie un nom avant de continuer.
- **Critères d'acceptation :** Le client voit libre, pris ou inconnu avant de continuer.
- **Dépendances :** T017, T007

### T020 : Étude : confirmer la prise en charge du RDAP pour .fr et les règles de l'AFNIC
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Tester le registre ; consigner les résultats dans la spécification.
- **Critères d'acceptation :** Résultats rédigés dans la spécification et questions ouvertes closes.
- **Dépendances :** Aucune

## E04 Publication

### T021 : Publier un site sur un sous-domaine
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Attribuer un sous-domaine unique ; passer le statut à publié.
- **Critères d'acceptation :** Le site publié reçoit son propre sous-domaine et le statut est publié.
- **Dépendances :** T012, T019

### T022 : Dépublier
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Le client met un site hors ligne.
- **Critères d'acceptation :** Un site dépublié renvoie 404 publiquement.
- **Dépendances :** T021

### T023 : Protection des brouillons
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Les sites en brouillon ne doivent pas être accessibles sur leur sous-domaine.
- **Critères d'acceptation :** Un site en brouillon renvoie 404 sur son sous-domaine.
- **Dépendances :** T021

### T039 : Servir les sites publiés
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** À faire
- **Description :** Enregistrement DNS générique ; Caddy route chaque sous-domaine vers son site, depuis la base.
- **Critères d'acceptation :** Chaque sous-domaine affiche son propre site en HTTPS.
- **Dépendances :** T030, T021

## E05 Bêta et exploitation

### T024 : Vérification de la mise en page mobile
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Créateur et sites d'exemple vérifiés sur téléphone.
- **Critères d'acceptation :** Le créateur et les sites d'exemple sont utilisables à 375 px de large.
- **Dépendances :** T012, T014

### T025 : Vérification d'accessibilité de base
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Contrôles de contraste et de texte alternatif sur les sites générés.
- **Critères d'acceptation :** Les contrôles passent sur les sites d'exemple.
- **Dépendances :** T012

### T026 : Conditions d'utilisation et politique de confidentialité en français
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Rédaction des documents (CGU, politique de confidentialité, mentions légales). La finalisation (informations de la société, relecture facultative par un juriste) est reportée au ticket T066 (décision du 2026-12-03).
- **Critères d'acceptation :** Projets de documents rédigés et liés depuis la page d'inscription.
- **Dépendances :** Aucune

### T066 : Finaliser les CGU, la politique de confidentialité et les mentions légales
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** À faire
- **Description :** Compléter les informations de la société (raison sociale, forme juridique, SIRET, adresse, directeur de publication, e-mail de contact, contact RGPD) et de l'hébergeur dans les trois documents rédigés en T026, retirer la mention « Projet » et augmenter la version des CGU. Relecture par un juriste en droit français facultative (recommandée) : si elle a lieu, appliquer ses modifications.
- **Critères d'acceptation :** Plus aucun champ « à compléter » ; mention « Projet » retirée ; fait avant l'arrivée des clients bêta réels (T041).
- **Dépendances :** T026

### T029 : Test manuel du frontend sur le backend terminé
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Exécuter la liste de tests en français du README du template (comptes, RDAP, reprise IA, aperçu, catalogue, panier, publication) sur le backend NestJS. Consigner chaque bogue dans un ticket.
- **Critères d'acceptation :** Tous les points de la liste passent sur ordinateur et sur une fenêtre de taille mobile ; les bogues sont consignés.
- **Dépendances :** T028

### T031 : Procédure de déploiement manuel
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** À faire
- **Description :** Notes étape par étape pour le déploiement sur le VPS.
- **Critères d'acceptation :** Une deuxième personne peut déployer à partir de ces notes.
- **Dépendances :** T030

### T032 : Sauvegardes quotidiennes de la base et des fichiers
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** À faire
- **Description :** Export de la base et des fichiers /data, copiés hors du VPS.
- **Critères d'acceptation :** Les sauvegardes existent et sont copiées hors serveur chaque jour.
- **Dépendances :** T002

### T033 : Alertes de disponibilité, disque et RAM
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.5 jours | **Statut :** À faire
- **Description :** Contrôle de disponibilité ; alerte si le disque dépasse 80 % ou si la RAM reste élevée.
- **Critères d'acceptation :** Une alerte est reçue quand le disque dépasse 80 %.
- **Dépendances :** T030

### T035 : Déploiement GitHub Actions par SSH
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** À faire
- **Description :** Un envoi sur main déploie le conteneur modifié avec une clé de déploiement restreinte.
- **Critères d'acceptation :** Un envoi sur main déploie sans intervention manuelle.
- **Dépendances :** T031

### T037 : CI : construire et envoyer l'image Docker sur Docker Hub
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** À faire
- **Description :** À chaque envoi sur main, GitHub Actions construit l'image et l'envoie sur Docker Hub avec le tag du commit.
- **Critères d'acceptation :** Un commit envoyé produit une image taguée sur Docker Hub.
- **Dépendances :** T036

### T038 : Limites de mémoire et de processeur des conteneurs
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Description :** Définir des limites de mémoire et de processeur par conteneur pour qu'un site très fréquenté ne prive pas les autres.
- **Critères d'acceptation :** Un conteneur qui dépasse sa limite de mémoire redémarre, et les autres continuent de fonctionner.
- **Dépendances :** T036, T030

### T040 : Test de restauration
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.5 jours | **Statut :** À faire
- **Description :** Restaurer une sauvegarde dans une base de test.
- **Critères d'acceptation :** La restauration réussit une fois et est consignée.
- **Dépendances :** T032

### T041 : Recruter trois clients bêta
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** À faire
- **Description :** Trouver trois entreprises prêtes à tester.
- **Critères d'acceptation :** Trois clients publient un site.
- **Dépendances :** T039

### T042 : Corriger les retours bêta
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** À faire
- **Description :** Marge pour les problèmes signalés par les clients bêta.
- **Critères d'acceptation :** Les problèmes bloquants de la bêta sont corrigés.
- **Dépendances :** T041

## E06 Pack 1 complet

### T043 : Ajouter, supprimer et réordonner les sections
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Le client gère la liste des sections d'un site.
- **Critères d'acceptation :** Le client peut ajouter, supprimer et réordonner les sections.
- **Dépendances :** T015

### T044 : Autres types de sections
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Galerie, horaires d'ouverture, lien vers une carte.
- **Critères d'acceptation :** Les nouveaux types de sections s'affichent sur ordinateur et sur mobile.
- **Dépendances :** T011

### T045 : Domaines personnalisés avec vérification et TLS
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** À faire
- **Description :** Le client prouve qu'il contrôle le domaine avant l'émission d'un certificat.
- **Critères d'acceptation :** Les domaines non vérifiés n'obtiennent aucun certificat.
- **Dépendances :** T039

### T046 : Tableau de bord client
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Liste des sites ; modifier et republier.
- **Critères d'acceptation :** Le client voit tous ses sites et peut en republier un.
- **Dépendances :** T021

### T047 : Suppression du compte et du site
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** La suppression efface les données en base et les fichiers après le délai de récupération.
- **Critères d'acceptation :** Les données supprimées disparaissent après le délai de récupération.
- **Dépendances :** T032

## E07 Boutique pack 2

### T048 : Modèle et gestion des catégories et sous-catégories
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Créer, masquer et réordonner les catégories (niveau 1) et les sous-catégories (niveau 2, une seule catégorie parente).
- **Critères d'acceptation :** Le client peut créer, masquer et réordonner catégories et sous-catégories ; une sous-catégorie ne peut pas avoir d'enfants.
- **Dépendances :** T002

### T049 : Modèle et gestion des produits avec téléversement d'images
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Nom, une seule catégorie ou sous-catégorie, prix en euros, stock, images.
- **Critères d'acceptation :** Produit enregistré avec une catégorie ou sous-catégorie, un prix en EUR et un stock.
- **Dépendances :** T048, T006

### T050 : Pages catégorie et sous-catégorie : listes, tri, filtre
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** La page catégorie affiche ses sous-catégories, puis ses produits. La page sous-catégorie affiche ses produits.
- **Critères d'acceptation :** Le tri par prix et par nouveauté fonctionne ; les filtres s'appliquent ; chaque sous-catégorie renvoie vers sa catégorie parente.
- **Dépendances :** T049, T012

### T051 : Page produit avec stock
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Images, prix, description, état du stock.
- **Critères d'acceptation :** Les produits en rupture ne peuvent pas être ajoutés au panier.
- **Dépendances :** T049

### T052 : Panier stocké dans le navigateur
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Ajouter, retirer, modifier les quantités.
- **Critères d'acceptation :** Le panier est conservé après un rechargement de la page.
- **Dépendances :** T051

### T053 : Formulaire de commande et enregistrement (sans paiement)
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Formulaire des coordonnées du client ; commande enregistrée en base.
- **Critères d'acceptation :** Commande enregistrée avec les coordonnées ; confirmation affichée.
- **Dépendances :** T052

### T054 : Liste des commandes dans le tableau de bord
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** Le client voit ses commandes et leur statut.
- **Critères d'acceptation :** Les changements de statut sont visibles par le client.
- **Dépendances :** T053, T046

### T055 : Types de sections boutique dans le générateur
- **Phase :** V1 | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Le générateur peut ajouter une liste de produits et un panier.
- **Critères d'acceptation :** Les plans générés avec une boutique s'affichent correctement.
- **Dépendances :** T010, T050

### T082 : Sites générés en plusieurs pages, bandeau de réassurance et réseaux sociaux
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Comme la référence « Boutique Lina » (décisions `showcase-pages` et `lina-reassurance-socials`), les sites générés (Pack 1 et pages non boutique du Pack 2) ne sont plus une seule page qui défile : « Accueil » (hero, aperçu « À propos » avec « En savoir plus », services, bandeau de réassurance, bandeau d'appel à l'action vers le contact), puis les pages `/a-propos`, `/services` et `/contact`, chacune avec le bandeau de page de la référence (fil d'Ariane, titre) ; le menu mène aux pages. Les pages viennent des types de sections du plan, sans changer sa forme. Un bandeau de réassurance de 3 à 4 éléments avec une icône, écrit par l'IA selon le secteur, modifiable à l'étape 6, avec un jeu fixe par secteur pour les anciens sites. Des liens vers les réseaux sociaux (Facebook, Instagram, TikTok, LinkedIn) et WhatsApp dans les informations de l'entreprise, en boutons ronds dans le pied de page et en carte WhatsApp sur la page contact.
- **Critères d'acceptation :** Chaque site publié a ses pages Accueil, À propos, Services et Contact (selon ses sections), le menu y mène et indique la page courante ; les sites déjà publiés s'affichent en pages sans republier ; l'aperçu de l'étape 6 navigue entre les pages et montre la page de la section modifiée ; le bandeau de réassurance s'affiche et se modifie ; les liens sociaux n'acceptent que des URL `https:` du bon réseau et un numéro de mobile français pour WhatsApp, et disparaissent quand ils sont vides ; chaque page a son titre et sa description ; les pages passent à 375 px et 1280 px sans débordement ni violation axe grave ou critique, dans les 10 thèmes.
- **Dépendances :** T072

### T081 : Pages légales, FAQ, recherche et mini-panier des sites générés
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Comme les pages `legal.html` et `faq.html` et l'en-tête de la référence « Boutique Lina » (décision `lina-extra-pages`), pour la France. Une page légale sur chaque site généré : « Mentions légales » et « Politique de confidentialité » (Pack 1 et 2), plus « Conditions générales de vente », « Livraison » et « Retours et droit de rétractation » (Pack 2) ; un texte modèle en français rempli avec les informations de l'entreprise et quelques champs que le commerçant saisit dans le créateur (forme juridique, SIRET…), affichés « à compléter » tant qu'ils manquent ; liée depuis le pied de page et le formulaire d'inscription des comptes clients (T080). Une page FAQ (questions en accordéons), affichée seulement si le site a des questions. Sur les boutiques, l'icône de recherche de l'en-tête ouvre une fenêtre de recherche (résultats sur `/boutique?q=`) et l'icône du panier ouvre un mini-panier latéral (lignes, sous-total, « Voir le panier », « Commander »).
- **Critères d'acceptation :** Chaque site publié a sa page légale, avec les sections de son pack, les informations de l'entreprise et « à compléter » pour les champs manquants ; le commerçant saisit ces champs dans le créateur ; la FAQ s'affiche quand le site a des questions et disparaît du menu et du pied de page sinon ; la recherche de l'en-tête mène aux résultats de la boutique ; le mini-panier affiche les lignes et le sous-total du panier, s'ouvre et se ferme au clavier (Échap, focus piégé puis rendu) ; les pages passent à 375 px et 1280 px sans débordement ni violation axe grave ou critique, dans les 10 thèmes ; l'aperçu de l'étape 6 y navigue.
- **Dépendances :** T072

### T080 : Comptes clients sur les boutiques : connexion, inscription et espace client
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 4.0 jours | **Statut :** Terminé
- **Description :** Sur chaque site boutique (Pack 2), les visiteurs créent un compte et s'y connectent, comme les pages `login.html` et `account.html` de la référence « Boutique Lina » (décision `shop-customer-accounts`) : page `/connexion` (« Connexion » et « Créer un compte » côte à côte : prénom, nom, e-mail, téléphone, mot de passe, accord avec la politique de confidentialité) et page `/compte` avec « Tableau de bord », « Mes commandes » (numéro, date, statut, total, articles, détail), « Adresses de livraison » (une adresse enregistrée, modifiable) et « Détails du compte » (nom, e-mail, téléphone, changement du mot de passe, suppression du compte), plus « Déconnexion ». Pour la France : euros, téléphones et codes postaux français. Un compte appartient à une seule boutique, avec sa propre session, distincte de celles du créateur et de l'administration. Le compte est facultatif pour commander (décision `customer-account-optional`) : un visiteur peut toujours commander sans compte ; connecté, le formulaire de commande est pré-rempli avec l'adresse enregistrée et la commande est liée au client. Tant que la plateforme n'envoie pas d'e-mails (étape 28), « Mot de passe oublié ? » invite à contacter la boutique, et le commerçant donne un mot de passe temporaire depuis une liste « Clients » du créateur (décision `customer-password-reset`).
- **Critères d'acceptation :** Un visiteur crée un compte, se connecte, se déconnecte, et ne voit que ses propres commandes et données ; un visiteur non connecté commande toujours sans compte, et `/commande` lui propose « Déjà client ? Se connecter », qui y revient après la connexion ; une commande passée connecté apparaît dans « Mes commandes », une commande sans compte n'est liée à aucun client ; l'adresse enregistrée pré-remplit le formulaire ; le commerçant voit ses clients et donne un mot de passe temporaire, à changer à la connexion suivante ; un client supprime son compte (ses commandes restent pour la boutique, sans lien vers lui) ; les mots de passe sont en Argon2id et les tentatives limitées ; les pages passent à 375 px et 1280 px sans débordement ni violation axe grave ou critique, dans les 10 thèmes ; l'export RGPD du commerçant inclut ses clients.
- **Dépendances :** T053, T072

### T098 : Espace « Gérer » d’un site boutique : clients et commandes
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Ajouté le 2026-12-16 (décision `shop-management-panel`, étape 49, avec T054). Aujourd’hui, le commerçant ne voit ses clients que dans un petit onglet « Clients » de l’étape 7 (liste et mot de passe temporaire, T080). Chaque site boutique (Pack 2) a un espace « Gérer », ouvert depuis sa carte du tableau de bord, avec un menu latéral comme le panneau d’administration, réservé au propriétaire du site (même connexion que le créateur) : « Vue d’ensemble », « Commandes » (T054) et « Clients ». La liste des clients se recherche (nom, e-mail, téléphone), se filtre (avec compte, sans compte) et se trie (plus récents, nom, nombre de commandes, total dépensé) ; la fiche d’un client montre ses coordonnées, son adresse enregistrée, sa date d’inscription, son nombre de commandes, son total dépensé et ses commandes. Le mot de passe temporaire de T080 passe sur la fiche du client.
- **Critères d'acceptation :** Seul le propriétaire du site accède à son espace (une autre session cliente reçoit une 404) ; la fiche d’un client ne montre que les données de ce site ; recherche, filtres et tri se combinent et restent après un rechargement ; le mot de passe temporaire fonctionne toujours ; un changement de statut de commande est visible dans l’espace, dans « Mes commandes » du client et dans le panneau d’administration ; aucune donnée client dans le navigateur ; les pages passent à 375 px et 1280 px sans débordement, sans cible de moins de 44 px ni violation axe grave ou critique.
- **Dépendances :** T053, T054, T075, T080

## E08 Paiement et plus tard

### T056 : Choisir le fournisseur de paiement et la TVA
- **Phase :** Plus tard | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Comparer les fournisseurs pour les commerçants français ; décider de l'affichage de la TVA.
- **Critères d'acceptation :** Décision consignée dans la spécification.
- **Dépendances :** T020

### T057 : Intégration de la page de paiement hébergée
- **Phase :** Plus tard | **Priorité :** Indispensable | **Estimation :** 4.0 jours | **Statut :** Terminé
- **Description :** Redirection vers la page de paiement du fournisseur.
- **Critères d'acceptation :** Un paiement test se termine et revient sur le site.
- **Dépendances :** T056, T053

### T058 : Webhooks de paiement et e-mails de confirmation
- **Phase :** Plus tard | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Confirmer les commandes à partir des événements du fournisseur ; envoyer les e-mails.
- **Critères d'acceptation :** Le statut des commandes se met à jour à partir des webhooks.
- **Dépendances :** T057

### T059 : Stockage objet pour les fichiers
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 2.0 jours | **Statut :** À faire
- **Description :** Déplacer les logos et images vers un service compatible S3.
- **Critères d'acceptation :** Les fichiers se chargent depuis le stockage objet ; les sauvegardes continuent.
- **Dépendances :** T006

### T060 : Interface en anglais
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 3.0 jours | **Statut :** À faire
- **Description :** Traduire le créateur et les options de texte générées.
- **Critères d'acceptation :** L'interface passe du français à l'anglais.
- **Dépendances :** Aucune

### T061 : Export React du pack 1
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 4.0 jours | **Statut :** Terminé
- **Description :** L'administrateur de la plateforme exporte un site du pack 1 en projet React avec ses données JSON, depuis le panneau d'administration (étape 31 ; le client n'a pas de bouton d'export, décision `export-admin-only` du 2026-12-16).
- **Critères d'acceptation :** Le projet exporté démarre avec npm install et npm run dev. Seul l'administrateur de la plateforme peut exporter, et chaque export est inscrit au journal des actions.
- **Dépendances :** T046, T075

### T062 : Export du pack 2 sans Docker
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 4.0 jours | **Statut :** Terminé
- **Description :** L'administrateur de la plateforme exporte le backend, la base initialisée et le frontend d'un site du pack 2, depuis le panneau d'administration, sans Docker (étape 31, décisions `export-admin-only` et `pack2-export-no-docker` du 2026-12-16). La version Docker Compose de cet export est l'étape 32, sans ticket.
- **Critères d'acceptation :** L'export démarre avec npm install et npm start, sans Docker, et la boutique fonctionne avec les données initialisées. Seul l'administrateur de la plateforme peut exporter, et chaque export est inscrit au journal des actions.
- **Dépendances :** T046, T053, T075

## E09 Nouveau template frontend

### T063 : Choisir le nouveau template frontend et le plan de migration
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 0.5 jours | **Statut :** À faire
- **Description :** Choisir le nouveau template (framework, licence). Décider s'il remplace le code dans frontend/ sur une branche, ou s'il passe par un dossier temporaire frontend-v2/. Lister les écrans à migrer.
- **Critères d'acceptation :** Décision consignée : template, licence, dossier, liste des écrans.
- **Dépendances :** T029

### T064 : Migrer le créateur vers le nouveau template
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 5.0 jours | **Statut :** À faire
- **Description :** Refaire les écrans du créateur avec le nouveau template (connexion, formulaire, aperçu, tableau de bord, boutique), en gardant la logique métier, les types partagés et les appels API existants.
- **Critères d'acceptation :** Tous les écrans de la liste fonctionnent avec l'API ; npm run build et le lint réussissent ; aucune logique métier n'est dupliquée dans les composants.
- **Dépendances :** T063

### T065 : Retirer l'ancien frontend et refaire le test complet
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** À faire
- **Description :** Supprimer l'ancien frontend (et la version vanilla s'il en reste une), mettre à jour la documentation, refaire le test manuel complet.
- **Critères d'acceptation :** Un seul frontend dans le dépôt ; le test manuel complet passe ; l'affichage à 375 px et l'accessibilité sont vérifiés.
- **Dépendances :** T064

## E10 Bogues du test complet (étape 19)

Consignés par le test complet du frontend sur le backend (T029, `docs/qa/checklist-backend.md`, décision `bug-tracking`). Gravité : Bloquante (empêche un parcours), Majeure (perte de données ou résultat faux), Mineure (gêne ou défaut d’affichage).

### T067 : Apostrophe droite dans le message d’échec de génération IA
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 4.9 de la liste, ordinateur et mobile)
- **Étapes :** Étape 5, « Simulation de sortie IA invalide (développement uniquement) » → « Sortie invalide persistante → 1 tentative puis message d’erreur », puis « Régénérer le plan ».
- **Résultat attendu :** « La génération n’a pas abouti. Veuillez réessayer dans quelques instants. », avec l’apostrophe typographique (’) comme le reste de l’interface.
- **Résultat obtenu :** HTTP 502 et plan conservé comme prévu, mais le message affiche « n'a pas abouti » avec une apostrophe droite (') : `backend/src/generation/generation.types.ts`, seul message français de l’API dans ce cas.
- **Critères d'acceptation :** Le message utilise « ’ » ; aucun autre message français de l’API n’a d’apostrophe droite.
- **Dépendances :** T029

### T068 : L’indicateur reste sur « Erreur d’enregistrement » quand on retape la valeur enregistrée
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.25 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 5.4, ordinateur et mobile ; les données restent justes)
- **Étapes :** Étape 6, onglet Textes, section Accueil : vider « Titre principal » (« Erreur d’enregistrement » s’affiche, c’est attendu), puis retaper exactement le titre d’avant.
- **Résultat attendu :** L’indicateur revient à « Enregistré » dès que le titre est corrigé.
- **Résultat obtenu :** L’indicateur reste sur « Erreur d’enregistrement » avec « Un champ obligatoire de la section est vide… », alors que le plan local et le serveur sont identiques. Il ne se corrige qu’à la modification suivante. Cause : dans `frontend/src/components/usePlanAutosave.ts`, l’effet « Every edit restarts the timer » s’arrête quand il n’y a aucune différence avec la copie enregistrée, sans remettre l’état à « Enregistré » ni annuler le minuteur en attente.
- **Critères d'acceptation :** Revenir à la valeur enregistrée après une erreur de validation affiche « Enregistré » ; le cas de la liste (5.4) passe.
- **Dépendances :** T029

### T069 : « Enregistré » s’affiche pendant l’envoi d’une image de section, qui peut être perdue
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Gravité :** Majeure (point 5.7, ordinateur et mobile : perte de l’image si l’on recharge ou ferme l’onglet trop tôt)
- **Étapes :** Étape 6, onglet Images : téléverser une image pour l’accueil sur une connexion lente (le test retarde `POST /api/sites/:id/images` de 1,5 s), regarder l’indicateur, puis recharger la page juste après l’apparition de l’image.
- **Résultat attendu :** L’indicateur passe à « Enregistrement… » dès le choix du fichier et ne revient à « Enregistré » qu’une fois l’adresse de l’image enregistrée dans la section ; l’image est toujours là après rechargement.
- **Résultat obtenu :** L’indicateur reste sur « Enregistré » pendant l’envoi, puis pendant les 800 ms d’attente de l’enregistrement automatique. Un rechargement dans cette fenêtre perd l’image : le fichier est bien dans `backend/data/images/<id du site>/` (fichier orphelin) mais la section ne la référence pas ; lors d’un passage, le navigateur B ne voyait que le logo. Cause : `handleSectionImageUpload` (`frontend/src/components/Step6PreviewEditor.tsx`) ne signale pas l’envoi à `usePlanAutosave`, et rien n’envoie les modifications en attente à la fermeture de la page (seul le départ de l’étape 6 les envoie).
- **Critères d'acceptation :** « Enregistrement… » pendant l’envoi et jusqu’à l’enregistrement de la section ; l’adresse de l’image est enregistrée sans attendre le délai de saisie ; le point 5.7 passe ; un fichier envoyé mais jamais référencé est supprimé ou signalé.
- **Dépendances :** T029

## E11 Design des sites générés

### T070 : Design moderne des sites générés
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 6.0 jours | **Statut :** Terminé
- **Description :** Refaire le rendu des sites générés, vitrine et e-commerce (composants de sections, pages publiques et boutique), avec un thème par secteur d'activité (10 secteurs : alimentation, mode, artisanat du bâtiment, beauté, conseil, santé, sport, tourisme, automobile, général) et 2 ou 3 mises en page (variantes) par type de section. L'IA déduit le secteur de l'activité et choisit une variante par section dans le plan ; le secteur et le thème sont enregistrés avec le site, et le client peut changer de thème à l'étape 6. L'IA continue de produire uniquement le plan JSON, jamais de HTML ni de CSS.
- **Critères d'acceptation :** 10 thèmes de secteur ; chaque type de section a au moins 2 variantes ; le secteur et le thème sont enregistrés avec le site et dans l'instantané publié, avec des valeurs par défaut pour les plans déjà enregistrés et les sites déjà publiés (`normalizePlan`) ; Gemini et le générateur provisoire choisissent le secteur et les variantes ; le client peut changer de thème à l'étape 6 ; les sites déjà publiés s'affichent sans erreur ; les sites d'exemple et chaque thème passent à 375 px et 1280 px sans violation axe grave ou critique.
- **Dépendances :** T012, T027, T029

### T071 : Design personnalisé par client, choisi par l'IA
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 8.0 jours | **Statut :** Terminé
- **Description :** Chaque client peut avoir **ses propres fichiers de design**, écrits par l'IA (décisions `site-design-files` et `custom-design-access`). Chaque site commence sur un modèle standard (thème de son secteur) ; **à la demande du client** (bouton « Créer un design sur mesure »), Gemini écrit un design pour le site sous la forme d'un `index.html` et d'un `style.css`. Le HTML contient des **marqueurs** (`{{hero.title}}`…) que le serveur remplit à partir du plan, pour que les textes et les images restent modifiables à l'étape 6 ; la mise en page et le style sont propres au client. Chaque demande écrit un design ; tous les designs réussis sont conservés. **3 designs sur mesure gratuits par site** : seules les générations réussies comptent, revenir au modèle standard ou à un design précédent est gratuit, supprimer ou restaurer le site ne remet pas le compteur à zéro. À partir du 4e, chaque nouvel essai ouvre une fenêtre de confirmation ; « Confirmer » le génère et le compte. Gratuit pendant la bêta, avec une limite serveur de 10 générations de design par site et par jour ; avec l'étape 27, la fenêtre affiche le prix et « Payer et générer ». L'IA n'écrit **jamais de JavaScript** : le HTML déclenche une bibliothèque JS fixe et testée de la plateforme par des attributs (`data-sf="menu"`, `"slider"`, `"reveal"`, `"accordion"`…), et le formulaire de contact, la boutique et le panier (Pack 2) restent du code de la plateforme inséré à des emplacements fixes. Sur un site e-commerce (Pack 2), l'adresse `/checkout` redirige (301) vers `/commande` (décision `checkout-alias`).
- **Critères d'acceptation :** Le serveur nettoie chaque fichier généré avant de l'enregistrer (aucun `<script>`, aucun attribut `on*`, aucune URL externe, polices uniquement dans la liste auto-hébergée) et vérifie que les marqueurs obligatoires sont présents ; chaque design passe des vérifications automatiques à 375 px et 1280 px (pas de débordement, contraste WCAG AA, aucune violation axe grave ou critique) ; un design qui échoue encore après une nouvelle tentative n'est pas utilisé et le site garde le thème de son secteur ; les fichiers sont enregistrés par site sous `DATA_DIR`, dans `designs/<siteId>/<designId>/` (`index.html` et `style.css`, jamais modifiés ni servis tels quels), avec leur chemin dans la table `site_design` (décision `design-storage`) ; l'instantané publié garde les fichiers de la version publiée jusqu'à la publication suivante ; à l'étape 6, le client modifie les textes et les images, passe du modèle standard à n'importe lequel de ses designs générés et inversement ; le compteur de designs gratuits suit les règles ci-dessus (seuls les succès comptent, la fenêtre de confirmation à partir du 4e, 429 au-delà de 10 générations par site et par jour) ; le générateur provisoire produit un design de façon déterministe ; des sites d'un même secteur ont un rendu nettement différent ; le formulaire de contact et la boutique fonctionnent dans le design généré ; `/checkout` redirige en 301 vers `/commande` sur un site du Pack 2 et donne la page 404 « Site introuvable » sur un site du Pack 1.
- **Dépendances :** T070

### T072 : Nouveau rendu des sites générés, d'après des sites de référence
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 7.0 jours | **Statut :** Terminé
- **Description :** Le rendu des sites générés livré par T070 ne convient pas au client. Refaire l'apparence générale des sites générés, vitrine et e-commerce (sections, pages publiques et boutique), en s'inspirant des sites de référence fournis par le client (un pour commencer, en HTML/CSS/JS ; d'autres pourront s'ajouter) : mise en page, typographie, espacements, images, composants et animations. Le texte, les images, les logos et la marque de ces sites ne sont jamais copiés, et leur code n'est repris que si sa licence le permet. **Les 10 modèles standard deviennent des fichiers HTML + CSS avec marqueurs** (décision `standard-templates-html`), rangés dans le dépôt et livrés avec l'application, rendus par le même système que les designs sur mesure de T071 : remplissage des marqueurs (fonction dans `shared/`, utilisée par l'aperçu de l'étape 6 et par le serveur), bibliothèque JS de la plateforme (`data-sf`), formulaire de contact et boutique insérés par la plateforme, page HTML complète envoyée par le serveur. Les thèmes React de T070 sont remplacés ; le secteur, le plan JSON, l'onglet « Design » de l'étape 6 et l'instantané publié restent.
- **Critères d'acceptation :** Le client valide le nouveau rendu sur les sites d'exemple, en regard des sites de référence ; chaque thème et les sites d'exemple passent à 375 px et 1280 px sans violation axe grave ou critique et avec un contraste WCAG AA ; les points 5.10, 5.11, 7.6, 8.4b et 10.1 à 10.4 de `docs/qa/checklist-backend.md` passent ; le site publié est servi en HTML complet par le serveur ; l'aperçu de l'étape 6 et le site publié donnent le même rendu ; les sites déjà publiés s'affichent toujours.
- **Dépendances :** T070, T071

### T079 : Nouveau modèle d'après un nouveau site de référence
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 1.5 jours | **Statut :** À faire
- **Description :** Quand le client envoie un nouveau site de référence, en faire un nouveau modèle des sites générés, dans son propre dossier `shared/templates/<id>/` (décisions `template-folders` et `new-templates`), au même format et avec les mêmes marqueurs que le modèle `classic` de T072 : HTML et CSS seulement, rendus par le système partagé (moteur de marqueurs, bibliothèque JS `data-sf`, page HTML complète du serveur, aperçu de l'étape 6). Le premier de ces tickets ajoute aussi le champ facultatif `template` au plan (`classic` par défaut) et le choix « Modèle » dans l'onglet « Design » de l'étape 6. Chaque nouvelle référence suivante a son propre ticket (T083…), copié de celui-ci. Le texte, les images, les logos et la marque de la référence ne sont jamais copiés, et son code seulement s'il appartient au client ou si sa licence le permet.
- **Critères d'acceptation :** Le client valide le modèle sur les sites d'exemple, en regard de la référence ; chaque type de section et ses deux mises en page existent dans le modèle ; il passe à 375 px et 1280 px sans violation axe grave ou critique et avec un contraste WCAG AA, dans chaque secteur où il est proposé ; les points 5.10, 5.11, 7.6, 8.4b et 10.1 à 10.3 de `docs/qa/checklist-backend.md` passent avec lui ; les sites et instantanés publiés sans champ `template` s'affichent toujours avec `classic`.
- **Dépendances :** T072

### T088 : Designs sur mesure tous différents, même avec des centaines de boutiques
- **Phase :** Plus tard | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Deux boutiques du secteur alimentation ont reçu des designs sur mesure qui se ressemblent (2026-12-12) : la direction de mise en page de T087 dépend du nombre de toutes les demandes du secteur, échecs compris, et 6 directions ne suffisent pas pour des centaines de sites (environ 167 sites par mise en page pour 1 000 boutiques). Remplacer les 6 directions par une **recette** de choix indépendants (en-tête, héros, carte produit, rythme des sections, formes, ambiance claire / foncée / colorée ; environ 5 760 combinaisons), enregistrée avec chaque design ; chaque nouvelle demande reçoit la combinaison la plus éloignée des recettes des designs réussis du même secteur et du même pack, jamais une recette déjà utilisée par le site. Le souhait du client l'emporte toujours. Étape 44, partie A (décision `design-scale-step`).
- **Critères d'acceptation :** La recette est enregistrée dans `site_design` (migration) et envoyée à Gemini à la place de la direction ; les demandes échouées ne changent pas le choix suivant ; deux designs réussis d'un même secteur et d'un même pack n'ont jamais la même recette tant qu'il reste des combinaisons (test de 1 000 tirages) ; deux boutiques du même secteur, avec un échec entre les deux, reçoivent des recettes qui diffèrent sur au moins 3 choix ; le client valide des designs Gemini réels d'un même secteur, côte à côte.
- **Dépendances :** T071, T087

### T089 : Gemini écrit aussi le HTML des parties actives (formulaires, panier, commande, compte)
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 3.0 jours | **Statut :** À faire
- **Description :** Aujourd'hui, un design sur mesure est tout entier écrit par Gemini, sauf le balisage des parties actives, écrit par la plateforme et seulement stylé par le design : formulaire de contact, « Ajouter au panier », panier, commande, connexion et « Mon compte ». Le client veut un design complet par Gemini, sans fichier des modèles du projet. Gemini écrit aussi ces parties, avec les champs et les attributs `data-sf` dont la bibliothèque JS de la plateforme a besoin, vérifiés par le serveur. Le JavaScript reste celui de la plateforme (sécurité des commandes, adresses et comptes clients) ; la feuille `platform.css` reste (comportements seulement). À décider par le client au début de l'étape 44 (question `design-parts-by-ai`).
- **Critères d'acceptation :** Un contrat par partie (champs `name`, attributs `data-sf…`, zones `aria-live`) ; le serveur refuse un design dont une partie en manque ; la bibliothèque JS ne dépend que de ces attributs ; les vérifications dans le navigateur envoient le formulaire de contact, ajoutent au panier et passent une commande sans compte sur chaque nouveau design ; contact, panier, commande et compte client fonctionnent à 375 px et 1280 px ; les designs déjà enregistrés s'affichent toujours avec les parties de la plateforme.
- **Dépendances :** T071, T080

### T090 : Choisir un design sur mesure par l'IA dès la création du site
- **Phase :** Plus tard | **Priorité :** Souhaitable | **Estimation :** 2 jours | **Statut :** Terminé
- **Description :** Aujourd'hui, un site commence toujours sur le modèle standard de son secteur, et le design sur mesure se demande ensuite dans l'onglet « Design » de l'étape 6. À la fin de l'assistant, proposer « Design standard » ou « Design sur mesure par l'IA » : avec le second, le site est créé directement avec son propre design Gemini. Ajouté le 2026-12-12 : le client peut aussi décrire le design voulu dans un vrai texte, comme dans Google AI Studio (aujourd'hui un souhait de 300 caractères au plus ; proposé : 2 000), avec des exemples de textes. À décider par l'utilisateur au début de l'étape 44 (questions `design-at-creation` et `design-long-brief`).
- **Critères d'acceptation :** Le choix apparaît dans l'assistant aux deux tailles ; avec « Design sur mesure par l'IA », le plan puis le design sont générés et le design devient le design actif quand il est prêt ; un écran d'attente, et le client peut passer à l'étape 6 pendant la génération ; le compteur de designs gratuits et la limite par jour s'appliquent ; si Gemini échoue ou si le quota est atteint, le site garde le modèle standard avec un message en français ; la liste de vérification manuelle de `frontend/README.md` est mise à jour.
- **Dépendances :** T071

### T102 : Modèles de sections au choix du client
- **Phase :** V1 | **Priorité :** Important | **Estimation :** 4.0 jours | **Statut :** Terminé
- **Description :** Ajouté le 2026-12-17 (décision `section-models-step`, étape 51). Le client a créé 20 modèles de sections dans un autre compte Claude : 10 pour le bandeau d’accueil (`hero.arch-showcase`, `hero.bento-mosaic`, `hero.centered-gradient`, `hero.diagonal-split`, `hero.editorial-framed`, `hero.floating-card`, `hero.fullbleed-overlay`, `hero.playful-blobs`, `hero.split-image`, `hero.typo-minimal`) et 10 pour un bloc « atouts / services » (`features.alternating-rows`, `features.arch-gallery`, `features.bento-asymmetric`, `features.cards-grid`, `features.gradient-showcase`, `features.horizontal-carousel`, `features.minimal-table`, `features.numbered-steps`, `features.playful-stickers`, `features.sticky-split`), déposés tels quels dans `docs/section-models/<type>.<nom>/`. Chaque modèle devient une mise en page (`variant`) de sa section dans le modèle standard `shared/templates/classic/`, au même format et avec les mêmes marqueurs que les mises en page existantes, avec seulement le contenu existant de la section et les variables du thème. Dans l’onglet « Design » de l’étape 6, le client choisit pour chaque section entre les mises en page déjà créées et ces nouveaux modèles.
- **Critères d'acceptation :** Le client valide chaque modèle dans le modèle standard, en regard de l’original, sur les sites d’exemple ; le choix de mise en page de chaque section (anciennes et nouvelles) se fait dans l’étape 6, est enregistré et publié ; chaque mise en page passe à 375 px et 1280 px dans les 10 thèmes sans débordement, sans cible de moins de 44 px, avec un contraste WCAG AA et sans violation axe grave ou critique ; le sélecteur s’utilise au clavier ; les sites et instantanés publiés existants s’affichent comme avant ; sous un design sur mesure (étape 37), le sélecteur indique que les mises en page appartiennent au design standard.
- **Dépendances :** T072, T044

## E12 Bogues du test complet (étape 36)

Trouvés en rejouant la liste `docs/qa/checklist-backend.md` après le nouveau design des sites (étape 36). T067 à T069 (étape 19) échouent toujours de la même façon : l'étape 35 ne les a pas changés.

### T073 : L’assistant reste parfois affiché sur l’étape 2 alors que la barre indique l’étape 6
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.5 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 5.11, ordinateur ; vu une fois à l’étape 36, non reproduit en 25 essais ciblés ; revu à l’étape 41, point 6.2 à 1280 px : après `page.reload()` sur l’étape 7, la barre indique « Catalogue » et le contenu reste sur « Étape 2 sur 8 · Choix du pack », ce qui a fait échouer à la suite 6.3 à 6.5, 8.1, 8.2 et 8.7 à 8.10 ; tous passent au passage suivant. Le rechargement montre que la cause n’est pas seulement un double clic rapide : l’étape affichée peut aussi rester en retard pendant la restauration de la session)
- **Étapes :** Connecté avec un site généré, ouvrir `http://localhost:3000/`, cliquer sur « Créateur » puis aussitôt sur « Aperçu direct » dans la barre des étapes.
- **Résultat attendu :** L’étape 6 « Aperçu en direct » s’affiche.
- **Résultat obtenu :** La barre des étapes met « 6 Aperçu direct » en avant, mais le contenu reste sur « Étape 2 sur 8 · Choix du pack » (plus de 15 s, capture du passage). Changer d’étape puis revenir affiche la bonne. Cause probable : `<AnimatePresence mode="wait">` autour du contenu de l’assistant (`frontend/src/App.tsx`, clé `wizard-${wizardStep}`) garde l’écran sortant quand l’étape change de nouveau pendant son animation de sortie.
- **Critères d'acceptation :** Des changements d’étape rapides (y compris pendant le chargement de la session) affichent toujours l’étape indiquée par la barre ; un test qui enchaîne « Créateur » et une étape sans attendre passe de façon répétée.
- **Dépendances :** T029

### T074 : Bouton du nom de produit de moins de 44 px de large quand le nom est court
- **Phase :** V1 | **Priorité :** Souhaitable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 7.6, mobile 375 px)
- **Étapes :** Site Pack 2 publié avec un produit nommé « Gilet » ; à 375 px, ouvrir l’accueil (bloc « Sélection boutique ») ou la catégorie, mesurer le bouton du nom du produit.
- **Résultat attendu :** Toutes les cibles tactiles du site font au moins 44 × 44 px (T025).
- **Résultat obtenu :** Le bouton « Gilet » mesure 40 × 44 px : il a une hauteur minimale (`min-h-11`) mais pas de largeur minimale (`renderProductCard`, `frontend/src/components/GeneratedSiteView.tsx`, vers la ligne 314).
- **Critères d'acceptation :** Le bouton du nom a aussi une largeur minimale de 44 px (`min-w-11`) ; le point 7.6 passe à 375 px.
- **Dépendances :** T070

## E13 Administration de la plateforme

### T075 : Panneau d’administration de la plateforme
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 2.5 jours | **Statut :** Terminé
- **Description :** Un espace réservé à l’exploitant de la plateforme, séparé des comptes clients, pour le support, la modération et les demandes RGPD. Comptes administrateurs dans une table `admin` à part (mot de passe Argon2id), sans inscription publique : le premier est créé au démarrage du backend à partir de `ADMIN_EMAIL` et `ADMIN_PASSWORD` dans `backend/.env` quand la table est vide, sans aucune valeur par défaut ; sessions dans `admin_session`, avec leur propre cookie limité à `/api/admin` ; chaque action et chaque consultation de données d’un client consignée dans `admin_action`, sans lien en cascade avec `client` pour que le journal survive à la purge. Le panneau lit les tables existantes (clients, sites, commandes) et agit via les services existants (dépublier, restaurer, exporter), sans contourner leurs règles.
- **Critères d'acceptation :** Au premier démarrage avec la table vide, l’administrateur est créé depuis `backend/.env`, et plus jamais ensuite ; il peut changer son mot de passe dans le panneau ; un administrateur se connecte sur un écran dédié ; une session client ne donne accès à aucune route `/api/admin` et une session administrateur à aucune route client ; liste des clients (e-mail, date d’inscription, nombre de sites, état de suppression) et des sites (statut, sous-domaine, propriétaire, dernière publication), sans jamais afficher d’empreinte de mot de passe ; fiche d’un client avec ses sites et commandes ; actions : dépublier un site, restaurer un site ou un compte supprimé dans le délai de récupération, export RGPD d’un client ; chaque action et chaque ouverture de fiche client est inscrite dans `admin_action` et reste après la purge ; tests e2e et contrôles à 375 px et 1280 px.
- **Dépendances :** T005, T028, T046, T047 (avancé le 2026-12-04 : les commandes s’affichent telles qu’elles sont à ce moment-là ; T054, T057–T058 et T064 mettent ensuite le panneau à jour)

## E14 Bogues du test complet (étape 41)

Trouvés en testant le panneau d’administration (étape 41, liste `docs/qa/checklist-backend.md`, section 11). Aucun ne touche à la sécurité ni aux données : la partie A n’a trouvé aucun échec. Corrigés le 2026-12-04 (branche `fix-t076-t078`, décision `step41-bugs`) : le lien d’évitement n’a de remplissage qu’au focus ; les noms (vue d’ensemble, fiche, listes, fil d’Ariane) et les titres des dialogues reviennent à la ligne n’importe où (`[overflow-wrap:anywhere]`, `min-w-0`) ; le point 11.15 ouvre un dialogue avec l’e-mail de 254 caractères et vérifie que le titre reste dans le dialogue (il échoue sans la correction). La section 11 passe aux deux tailles.

### T076 : Lien « Aller au contenu » du panneau d’administration mesuré comme une cible de 32 × 24 px
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 11.12, ordinateur et mobile 375 px ; invisible pour l’utilisateur)
- **Étapes :** Se connecter à `/admin`, ouvrir n’importe quel écran sauf la connexion, lancer `npm run e2e` (mesure des cibles tactiles) ou mesurer le lien « Aller au contenu » sans lui donner le focus.
- **Résultat attendu :** Aucune cible de moins de 44 px sur les écrans du panneau ; le lien d’évitement masqué ne compte pas (1 × 1 px tant qu’il n’a pas le focus, comme dans le créateur).
- **Résultat obtenu :** Le lien masqué mesure 32 × 24 px sur les écrans a02 à a09 : `frontend/src/admin/AdminApp.tsx` (vers la ligne 189) met `px-4 py-3` sur le lien `sr-only` sans préfixe `focus:`, alors que le créateur (`App.tsx`) et les sites (`GeneratedSiteView.tsx`) ne donnent leur remplissage qu’au focus.
- **Critères d'acceptation :** Le remplissage (et le fond) du lien ne s’appliquent qu’au focus (`focus:px-4 focus:py-3`…), le lien visible au focus fait toujours au moins 44 px de haut ; 0 cible < 44 px sur les écrans a01 à a09 et le point 11.12 passe aux deux tailles.
- **Dépendances :** T075

### T077 : Un nom long sans espace déborde de la vue d’ensemble et de la fiche client (mobile)
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 11.15, mobile 375 px)
- **Étapes :** Un client dont le nom (ou le nom de son site publié) contient un long mot sans espace (par exemple 60 caractères) ; à 375 px, ouvrir `/admin` (« Vue d’ensemble »), puis la fiche de ce client.
- **Résultat attendu :** Le nom revient à la ligne, comme l’e-mail ou le sous-domaine juste en dessous ; la page garde la largeur de l’écran.
- **Résultat obtenu :** Dans « Inscriptions récentes » et « Publications récentes », le nom dépasse le bord droit de la carte et passe sous la date ; sur la fiche, le titre `h1` dépasse et toute la page s’élargit (fenêtre mobile élargie à 423 px sur la vue d’ensemble, 767 px sur la fiche ; captures `c11-vue-ensemble-long` et `c11-fiche-longue`). Ces noms n’ont pas `[overflow-wrap:anywhere]` (`frontend/src/admin/OverviewPage.tsx`, lignes 267 et 288 ; `frontend/src/admin/ClientPage.tsx`, ligne 176), contrairement aux lignes de l’e-mail.
- **Critères d'acceptation :** Les noms des deux listes et le titre de la fiche reviennent à la ligne (vérifier aussi les autres noms affichés : listes Clients et Sites, journal) ; avec les valeurs longues du point 11.15, aucune page du panneau ne s’élargit, aux deux tailles.
- **Dépendances :** T075

### T078 : Titre des dialogues de confirmation coupé avec un e-mail long (mobile)
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 11.14, mobile 375 px)
- **Étapes :** À 375 px, ouvrir la fiche d’un client dont l’e-mail est long (par exemple `e2e-ck-mobile-375-adm-owner-mx8z0o7187ix@siteforge.test`) et cliquer sur « Export RGPD ».
- **Résultat attendu :** Le titre « Export RGPD de <e-mail> ? » revient à la ligne dans le dialogue.
- **Résultat obtenu :** La fin de l’e-mail et le « ? » sont coupés au bord droit du dialogue (« …@siteforge.t »). Le titre `h2` de `frontend/src/admin/ConfirmDialog.tsx` a `break-words`, mais il est un élément flex sans `min-w-0`, donc il ne rétrécit pas et ne coupe pas le mot.
- **Critères d'acceptation :** Le titre a `min-w-0` et `[overflow-wrap:anywhere]` (ou équivalent) ; un e-mail de 254 caractères reste entièrement lisible dans les quatre dialogues, aux deux tailles.
- **Dépendances :** T075

### T083 : Lien d’un nom court trop étroit dans « Suppressions en cours » et le journal du panneau d’administration
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.05 jours | **Statut :** Terminé
- **Gravité :** Mineure (point 11.12, aux deux tailles ; trouvé par l’étape 38 le 2026-12-09)
- **Étapes :** Supprimer un site nommé « test » (sans sous-domaine), puis ouvrir `/admin` (« Vue d’ensemble »).
- **Résultat attendu :** Le lien du nom, dans « Suppressions en cours », est une cible d’au moins 44 × 44 px, quelle que soit la longueur du nom.
- **Résultat obtenu :** Le lien mesure 24 × 44 px (`c11-vue-ensemble : cible 24×44 « test »`) : il a `min-h-11` mais aucune largeur minimale (`frontend/src/admin/OverviewPage.tsx`) ; même motif pour le nom de la cible dans le journal (`JournalPage.tsx`).
- **Critères d'acceptation :** Les deux liens ont `min-w-11` ; 11.12 repasse à 0 cible sous 44 px avec un nom de 4 caractères dans la base.
- **Dépendances :** T075

### T084 : Le dialogue de confirmation du créateur ne prend pas le focus et ne le rend pas
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.2 jours | **Statut :** À faire
- **Gravité :** Mineure (point 10.7, aux deux tailles ; trouvé par l’étape 37 le 2026-12-11 ; accessibilité clavier, aucune donnée en jeu)
- **Étapes :** À l’étape 6, onglet « Design », avec 3 designs gratuits utilisés, cliquer « Générer un design avec l’IA » au clavier (Entrée), puis appuyer sur Tab ; recommencer et cliquer « Annuler ». Même chose avec les autres confirmations du créateur (suppression d’un site, d’une section…).
- **Résultat attendu :** À l’ouverture, le focus entre dans le dialogue (« Annuler » ou « Confirmer ») et Tab / Maj+Tab y restent ; à la fermeture (« Annuler », « Confirmer », Échap ou clic à côté), le focus revient au bouton qui l’a ouvert, comme les dialogues du panneau d’administration (point 11.14).
- **Résultat obtenu :** Le dialogue commun du créateur (`frontend/src/App.tsx`, `confirmModal`, un `div role="dialog" aria-modal`) ne déplace pas le focus : il reste sur le bouton derrière le voile, Tab parcourt la page derrière, et rien ne le rend après la fermeture.
- **Critères d'acceptation :** Focus mis sur le premier bouton à l’ouverture, piégé dans le dialogue, rendu au bouton d’origine à la fermeture (ou un `<dialog>` natif avec `showModal()`) ; 10.7 vérifie le focus rendu ; aucune régression des autres confirmations.
- **Dépendances :** T071

### T085 : Texte « Aucun logo » de l’étape 4 trop peu contrasté
- **Phase :** MVP | **Priorité :** Souhaitable | **Estimation :** 0.05 jours | **Statut :** Terminé
- **Gravité :** Mineure (écran `v04-activite` de `npm run e2e`, à 1280 px ; trouvé par l’étape 37 le 2026-12-11 ; présent depuis l’étape 05)
- **Étapes :** À l’étape 4 du créateur, sans logo (ou juste après l’envoi, avant que l’aperçu s’affiche), lancer axe sur la page.
- **Résultat attendu :** Le texte « Aucun logo » de la case d’aperçu a un contraste d’au moins 4,5:1 (WCAG AA, texte de 12 px).
- **Résultat obtenu :** Violation axe « color-contrast » (grave) : #90a1b9 (`text-slate-400`) sur #f8fafc, contraste 2,51:1 (`frontend/src/components/WizardSteps.tsx`).
- **Critères d'acceptation :** `text-slate-500` (environ 4,6:1) ; aucune violation axe grave ou critique sur `v04-activite`.
- **Correction :** 2026-12-11, `text-slate-400` → `text-slate-500`.
- **Dépendances :** T006

### T086 : Cases d’image noires et icônes pleines sous un design sur mesure
- **Phase :** Later | **Priorité :** Indispensable | **Estimation :** 0.2 jours | **Statut :** Terminé
- **Gravité :** Majeure (designs Gemini réels de l’étape 43, sites 2 à 4, toutes les pages ; trouvé par l’étape 43 le 2026-12-12 ; présent depuis l’étape 37)
- **Étapes :** Générer un design sur mesure pour un site sans images, sans que le CSS du design ne règle le remplissage des SVG ; publier ; ouvrir l’accueil et la boutique.
- **Résultat attendu :** Les cases sans image montrent l’illustration de remplacement ; les icônes de la plateforme (en-tête, panier, compte, bandeau de réassurance) sont des dessins au trait.
- **Résultat obtenu :** Cases d’image entièrement noires et icônes en formes pleines (la loupe devient un disque) : sous un design sur mesure, ni `base.css` ni le CSS du thème ne sont chargés, et une forme SVG sans `fill` est noire. Le site 1 y échappait seulement grâce à sa règle `svg{fill:none}`.
- **Critères d'acceptation :** `platform.css` donne aux SVG de la plateforme un style neutre (`currentColor`, transparent, à spécificité nulle, que le design peut remplacer) ; les SVG propres d’un design gardent leurs couleurs ; la feuille d’exemple envoyée à Gemini nomme les classes de l’illustration.
- **Correction :** 2026-12-12, `:where(.sf-ph__…)` et `:where(svg.sf-svg, svg.sf-icon)` dans `shared/templates/platform.css`, classe `sf-svg` sur toutes les icônes de la plateforme (`site-parts.ts`, `account-parts.ts`, `site-runtime/shop.ts`), classes `.sf-ph__…` dans `stub-parts.ts`.
- **Dépendances :** T071

### T087 : Plusieurs sites du même secteur reçoivent la même mise en page sur mesure
- **Phase :** Later | **Priorité :** Indispensable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Majeure (étape 43, designs Gemini réels des 4 commerces fictifs ; trouvé le 2026-12-12 ; présent depuis l’étape 37)
- **Étapes :** Demander un design sur mesure pour plusieurs sites du même secteur.
- **Résultat attendu :** Des mises en page différentes (décision `design-full` : chaque design est unique, et différent des autres).
- **Résultat obtenu :** La direction de mise en page venait d’un hachage de l’identifiant du site modulo 6 : 3 des 4 sites de test ont reçu « Écran partagé », et les sites 1 et 2 ne différaient que par les couleurs et les polices.
- **Critères d'acceptation :** les demandes successives d’un même secteur parcourent les 6 directions ; une nouvelle demande pour le même site passe à la suivante.
- **Correction :** 2026-12-12, `DesignInput.directionIndex` = nombre de designs déjà demandés pour des sites du même secteur, `designDirection()` = direction `directionIndex % 6`. Remplacé à l’étape 44 par les recettes de mise en page (T088), choisies d’après les seuls designs réussis du secteur et du pack.
- **Dépendances :** T071

## E15 Abonnement à la plateforme

Ajouté le 2026-12-14 (décision `subscription-billing-step`, étape 45). Le client paie SiteForge pour son site : c’est l’inverse des étapes 27 et 28 (T056 à T058), où les boutiques des commerçants encaissent leurs propres visiteurs. Prix, durée de l’essai et fournisseur à décider au début de l’étape 45.

### T091 : Essai gratuit après la publication
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** La première publication d’un site lance un essai gratuit de 1 à 2 jours (durée exacte à décider). La date de fin est affichée à l’étape 8 « Publication » et sur le tableau de bord.
- **Critères d'acceptation :** L’essai commence à la première publication seulement (dépublier, republier ou modifier ne le relance jamais) ; la date de fin s’affiche aux deux endroits, à 375 et 1280 px.
- **Dépendances :** T021, T046

### T092 : Bouton « Payer » et abonnement
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 3.0 jours | **Statut :** Terminé
- **Description :** Un bouton « Payer » à la dernière étape du créateur (étape 8) et sur la carte du tableau de bord ouvre la page de paiement hébergée du fournisseur ; les webhooks du fournisseur mettent l’abonnement à jour. Le client gère ou résilie son abonnement depuis le portail du fournisseur.
- **Critères d'acceptation :** Un paiement test se termine et revient dans le créateur ; l’abonnement devient actif à partir du webhook signé ; rejouer un événement ne change rien ; « Gérer mon abonnement » ouvre le portail.
- **Dépendances :** T091

### T093 : Blocage du site à la fin de l’essai sans paiement
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 1.5 jours | **Statut :** Terminé
- **Description :** À la fin de l’essai sans paiement (ou quand un abonnement se termine impayé), le site public est bloqué et un lien mène au paiement.
- **Critères d'acceptation :** Les visiteurs voient une page française « site suspendu » à la place du site, et les routes publiques de la boutique (contact, commandes, comptes clients) sont refusées ; le propriétaire voit le blocage dans le créateur et le tableau de bord, avec le lien pour payer ; après le paiement, le site revient aussitôt, sans republier.
- **Dépendances :** T091, T092, T022

### T094 : Cartes sombres du créateur sans fond : texte blanc sur fond clair
- **Phase :** MVP | **Priorité :** Indispensable | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Majeure (étapes 1, 5 et 8 du créateur ; trouvé par l’étape 45 le 2026-12-14 ; présent depuis le premier commit du prototype React)
- **Étapes :** Publier un site, puis regarder la carte « Statut de publication » de l’étape 8 (aussi : les deux cartes de droite de l’étape 1 et la carte du plan généré à l’étape 5).
- **Résultat attendu :** Une carte sombre avec un texte clair lisible.
- **Résultat obtenu :** La classe `studio-dark-panel` (`frontend/src/components/WizardSteps.tsx`, 4 endroits) n’est définie dans aucune feuille de style : la carte n’a pas de fond, et son texte blanc, l’adresse du site et les boutons « Republier » / « Dépublier » sont presque invisibles sur le fond clair. axe ne le signale pas.
- **Critères d'acceptation :** la classe a un fond sombre dans `frontend/src/index.css` ; textes et boutons des 4 cartes à au moins 4,5:1, vérifiés sur les captures à 375 et 1280 px.
- **Correction :** 2026-12-14, `.studio-dark-panel` définie dans `frontend/src/index.css` (fond #0f172a, bordure claire, anneau de focus clair) ; contraste mesuré à 375 et 1280 px : au moins 5,97:1.
- **Dépendances :** T006

### T095 : Designs IA supplémentaires payants, ajoutés à la facture de l’abonnement
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 2.0 jours | **Statut :** Terminé
- **Description :** Ajouté le 2026-12-15 (décision `paid-designs-step`, étape 47). Après les 3 designs sur mesure gratuits d’un site (décision `custom-design-access`), chaque nouveau design généré par l’IA coûte 1 € TTC (montant à confirmer au début de l’étape). Il n’y a pas de paiement séparé : chaque design supplémentaire est ajouté à la **prochaine facture de l’abonnement** du site, et le client paie le tout en une seule fois (par exemple 600 € d’abonnement + 5 designs = 605 €, une facture avec deux lignes). Pendant l’essai, les designs supplémentaires s’ajoutent au premier paiement (« Payer » à l’étape 8). Le prix vient de Stripe, jamais d’une constante du code.
- **Critères d'acceptation :** La fenêtre de confirmation du 4e design et des suivants affiche le prix et « ajouté à votre prochaine facture » ; seul un design réussi est facturé (un essai échoué ou une erreur ne coûte rien) ; pendant l’essai, la page de paiement Stripe montre l’abonnement et les designs supplémentaires dans un seul total ; avec un abonnement actif, chaque design est ajouté à la facture de renouvellement suivante (une seule facture, un seul prélèvement) ; un même design n’est jamais facturé deux fois (webhook rejoué, nouvelle tentative) ; l’étape 8 et le tableau de bord montrent les designs en attente de facturation ; vérifié avec un paiement réel en mode test de Stripe, à 375 et 1280 px.
- **Dépendances :** T071, T092

### T096 : Aperçu « Grand écran » à l’étape 6
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 1.0 jours | **Statut :** Terminé
- **Description :** Ajouté le 2026-12-15 (décision `preview-pc-step`, étape 48). À l’étape 6, l’onglet « Ordinateur » de l’aperçu ne prend que la largeur du panneau (environ 840 px) : le site s’affiche dans sa mise en page tablette (icône de menu, mise en page étroite), pas comme sur un vrai PC. Un troisième onglet « Grand écran » affiche le site à une vraie largeur d’ordinateur (1440 px, à confirmer) réduite pour tenir dans le panneau ; l’onglet « Ordinateur » devient « Tablette » ; « Mobile » ne change pas.
- **Critères d'acceptation :** Les onglets « Grand écran », « Tablette » et « Mobile » (`aria-pressed`, 44 px de haut au moins) ; « Grand écran » montre l’en-tête et la mise en page d’ordinateur du site, réduits à la largeur du panneau, sans défilement horizontal ; les liens, ancres, formulaires, le diaporama, le panier et la position de défilement après une modification fonctionnent dans chaque onglet ; l’échelle suit le redimensionnement de la fenêtre ; vérifié à 375 et 1280 px, sans débordement ni nouvelle violation axe.
- **Dépendances :** T014

### T097 : Design « nuit » du générateur de test : logo trop étroit sur ordinateur
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Mineure (designs sur mesure du générateur de test `SITE_GENERATOR=stub`, jamais montrés aux clients avec Gemini ; trouvé par l’étape 47 le 2026-12-15 ; présent depuis l’étape 37)
- **Étapes :** Avec `SITE_GENERATOR=stub`, créer un site avec un logo carré, puis demander des designs sur mesure jusqu’à tomber sur le design « nuit » (choisi d’après l’identifiant du site).
- **Résultat attendu :** Le design passe les contrôles du navigateur et est proposé au client.
- **Résultat obtenu :** Le design échoue (« 1 link(s) or button(s) smaller than 44 × 44 px: a.nt-head__brand (40 × 44 px) ») : à partir de 992 px, le lien du logo ne s’étire plus et le logo carré limité à 2,5rem lui donne 40 px de large. Les tests e2e des designs passaient seulement quand un autre design était choisi.
- **Critères d'acceptation :** le lien du logo du design « nuit » fait au moins 44 px de large à toutes les largeurs ; le test de paiement réel des designs supplémentaires (étape 47) obtient des designs réussis.
- **Correction :** 2026-12-15, `min-width:44px` sur `.nt-head__brand` à partir de 992 px (`backend/src/designs/stub/design-nuit.ts`).
- **Dépendances :** T071

### T099 : Aperçu « Grand écran » : le lien « Accueil » du site ne change pas de page depuis la FAQ
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.3 jours | **Statut :** À faire
- **Gravité :** Mineure (aperçu de l’étape 6 à 1280 px seulement, le site publié n’est pas touché ; trouvé par l’étape 24 le 2026-12-16 ; probablement présent depuis l’étape 48, qui a fait de « Grand écran » l’onglet par défaut sur ordinateur)
- **Étapes :** À 1280 px, dans l’étape 6 d’un site e-commerce avec l’onglet « Grand écran » (la page de 1440 px réduite au panneau) : ouvrir « Questions fréquentes » par le pied de page de l’aperçu (la page `/faq` s’affiche, défilée jusqu’à ses questions), puis cliquer « Accueil » dans le menu principal du site. C’est l’élément 5.6d de la liste de tests (`e2e/checklist/05-site.check.ts`).
- **Résultat attendu :** L’aperçu revient à la page d’accueil.
- **Résultat obtenu :** Le titre reste « Questions fréquentes » après 15 s (3 essais sur 3 le 2026-12-16 ; à 375 px, avec l’onglet « Mobile » et le menu, l’élément passe). Reste à savoir si le clic se perd dans le cadre réduit (application) ou si le test clique sans réessayer quand le cadre est réécrit (test).
- **Critères d'acceptation :** dans l’onglet « Grand écran », les liens du menu du site changent la page de l’aperçu ; l’élément 5.6d passe aux deux largeurs.
- **Dépendances :** T096

### T100 : Formulaire de paiement de l’abonnement intégré au créateur
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 2.5 jours | **Statut :** Terminé
- **Description :** Ajouté le 2026-12-16 (décision `custom-payment-form-step`, étape 50). Aujourd’hui, « Payer » (étape 8 et tableau de bord) redirige le navigateur vers la page de paiement hébergée de Stripe (Checkout). À la place, « Payer » ouvre une fenêtre (modale) au design de SiteForge, sans quitter le créateur : le site et son pack, la période (mois ou année), les lignes (abonnement, « Design IA supplémentaire » × n) et le total TTC lus dans la session Stripe, puis le formulaire de carte (Payment Element de Stripe, aux couleurs du créateur) et « Payer <total> ». La session Checkout des étapes 45 et 47 est gardée (mode d’interface personnalisé) : mêmes lignes, même webhook, 3-D Secure géré par Stripe. Les champs de carte restent des cadres Stripe : aucun numéro de carte ne passe par SiteForge. « Gérer mon abonnement » ouvre toujours le portail Stripe.
- **Critères d'acceptation :** Un paiement test se termine sans redirection vers `checkout.stripe.com` ; une carte refusée et une carte 3-D Secure affichent des messages en français dans la fenêtre, et le client peut réessayer ; les lignes et le total de la fenêtre sont ceux de la facture Stripe, designs supplémentaires compris ; fermer puis rouvrir la fenêtre ne facture jamais deux fois ; l’abonnement devient actif à partir du webhook signé, comme avant ; la fenêtre s’utilise au clavier (focus piégé puis rendu, Échap) et passe à 375 et 1280 px sans débordement, sans cible de moins de 44 px ni violation axe grave ou critique ; seule la clé publiable de Stripe arrive dans le navigateur.
- **Dépendances :** T092, T095

### T101 : Fenêtre de paiement : recouverte par le bloc suivant de l’étape 8
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.1 jours | **Statut :** Terminé
- **Gravité :** Majeure (la fenêtre de paiement de l’étape 8 inutilisable en partie ; trouvé par l’étape 50, partie C, le 2026-12-16, avant toute mise en ligne ; présent depuis la partie B)
- **Étapes :** À 1280 px, ouvrir l’étape 8 d’un site publié en essai, « Payer », puis bloquer Stripe.js pour faire apparaître « Payer sur la page Stripe » (`e2e/pay-modal.spec.ts`).
- **Résultat attendu :** La fenêtre et son fond couvrent toute la page ; tous ses boutons se cliquent.
- **Résultat obtenu :** La fenêtre était rendue dans l’encadré « Abonnement », lui-même dans un bloc animé (`MotionBlock`, une transformation crée son propre contexte d’empilement) : l’en-tête, le pied de page et le bloc suivant de l’étape 8 (« Retour », « Voir tous mes sites ») passaient par-dessus, et « Payer sur la page Stripe » ne recevait pas le clic.
- **Critères d'acceptation :** la fenêtre couvre la page à 375 et 1280 px depuis l’étape 8 et « Mes sites » ; `pay-modal.spec.ts` clique tous ses boutons.
- **Correction :** 2026-12-16, la fenêtre est rendue dans `body` par un portail React (`createPortal`, `frontend/src/components/PaymentModal.tsx`).
- **Dépendances :** T100

### T103 : Confirmation de commande : la mention de franchise de TVA déborde à 375 px
- **Phase :** MVP | **Priorité :** Important | **Estimation :** 0.1 jours | **Statut :** À faire
- **Gravité :** Mineure (page de confirmation d’une boutique au design standard, sur mobile ; trouvé par l’étape 51, partie E, le 2026-12-17 ; présent depuis l’étape 28, partie A)
- **Étapes :** À 375 px, sur une boutique Pack 2 en franchise de TVA, passer une commande puis lire la page de confirmation. C’est l’élément 7.6 de la liste de tests (`e2e/checklist/10-design.check.ts`).
- **Résultat attendu :** Pas de défilement horizontal ; la mention « TVA non applicable, art. 293 B du CGI » passe à la ligne.
- **Résultat obtenu :** La page fait 383 px de large (3 essais sur 3). La ligne de la mention, ajoutée au pied du tableau « Détails des articles commandés » par `confirmationOf()` (`frontend/src/site-runtime/shop.ts`), est une cellule `th.is-num` sur 4 colonnes ; `.sf-ordertable .is-num` (`shared/templates/classic/base.css`) met `white-space: nowrap`, donc la phrase ne se coupe pas.
- **Critères d'acceptation :** l’élément 7.6 passe aux deux largeurs ; la mention se coupe sur mobile, les montants restent sur une ligne.
- **Dépendances :** T057


# La boutique « {{SHOP_NAME}} », exportée depuis SiteForge

Ce dossier contient votre boutique en ligne complète : le site (mêmes pages, même design que sur
SiteForge), le catalogue, le panier, les commandes, les comptes de vos clients et l’espace
**« Gérer la boutique »** pour suivre les commandes et modifier les produits. Tout tourne dans
un seul programme Node.js, avec une base de données PostgreSQL. Docker n’est pas nécessaire.

## Ce qu’il faut installer

1. **Node.js 22.12 ou plus récent** : <https://nodejs.org> (version « LTS »).
2. **PostgreSQL 16** :
   - Windows et macOS : l’installateur de <https://www.postgresql.org/download/> (retenez le mot
     de passe choisi pour l’utilisateur `postgres`).
   - Debian / Ubuntu : `sudo apt install postgresql` (ou la version 16 depuis le dépôt
     <https://apt.postgresql.org>).
   - Ou une base PostgreSQL 16 hébergée (OVH, Scaleway, Neon…) : son adresse de connexion va
     directement dans `DATABASE_URL`.

## Installer PostgreSQL : créer la base de la boutique

Dans `psql` (connecté en `postgres`), avec un mot de passe que vous choisissez :

```sql
CREATE ROLE boutique LOGIN PASSWORD 'votre-mot-de-passe';
CREATE DATABASE boutique OWNER boutique;
```

Vous n’avez rien d’autre à charger à la main : au premier démarrage, la boutique crée ses tables
et y importe ses données (`seed/site.json`).

## Démarrer la boutique

1. Copiez `.env.example` en **`.env`** et remplissez-le : `DATABASE_URL` (la base créée
   ci-dessus), `OWNER_EMAIL` et `OWNER_PASSWORD` (votre connexion à l’espace « Gérer »).
2. Dans ce dossier :

   ```bash
   npm install
   npm start
   ```

`npm start` construit la boutique (1 à 2 minutes), met à jour les tables, importe les données au
premier démarrage, puis affiche :

- la boutique : <http://localhost:3000> ;
- l’espace « Gérer la boutique » : <http://localhost:3000/gerer>, avec `OWNER_EMAIL` et
  `OWNER_PASSWORD`.

`npm run serve` redémarre sans reconstruire (après un premier `npm start`). Pour changer le mot de
passe du propriétaire, modifiez `OWNER_PASSWORD` dans `.env` et redémarrez.

## Ce que contient le dossier

- **`seed/site.json`** : les données de la boutique au moment de l’export (pages, textes, design,
  catégories, produits, prix, stock, comptes clients, commandes). Elles ne sont importées qu’une
  fois, au premier démarrage : ensuite, la base de données fait foi.
- **`storage/`** : les images (produits, catégories, logo, photos du site). Gardez ce dossier avec
  la boutique et sauvegardez-le avec la base.
- **`backend/`** : le serveur (NestJS), **`frontend/`** : l’espace « Gérer » et les scripts des
  pages, **`shared/`** : le moteur d’affichage commun. C’est le code de SiteForge, limité à
  votre seule boutique (`SINGLE_SITE_SUBDOMAIN`).

## Données personnelles de vos clients (RGPD)

Cet export contient des **données personnelles** : les comptes de vos clients (nom, e-mail,
téléphone, adresse, mot de passe chiffré) et leurs commandes. Dès que vous faites tourner cette
boutique vous-même, **vous êtes responsable de ces données** (responsable de traitement au sens
du RGPD) : hébergez-les en sécurité, ne partagez pas le dossier ni le fichier `.env`, sauvegardez
la base, et répondez aux demandes de vos clients (accès, rectification, suppression). Les comptes
gardent leurs mots de passe : vos clients se connectent comme avant. Pensez à mettre à jour la
politique de confidentialité de la boutique (hébergeur, contact).

## Mettre la boutique en ligne

Sur un serveur (VPS) ou un hébergement Node.js :

1. Installez Node.js et PostgreSQL comme ci-dessus, copiez ce dossier, remplissez `.env` avec
   `SITES_BASE_URL=https://www.votre-domaine.fr` et `NODE_ENV=production`.
2. Lancez `npm install` puis `npm start`, et gardez le programme actif avec un gestionnaire de
   services (`systemd`, `pm2`…).
3. Placez devant un serveur web en HTTPS sur la même machine (Caddy, nginx) qui transmet les
   requêtes au port `PORT`. Exemple Caddy : `www.votre-domaine.fr { reverse_proxy localhost:3000 }`.
   Avec `NODE_ENV=production`, la connexion ne fonctionne qu’en HTTPS.

Sauvegardez régulièrement la base (`pg_dump`) et le dossier `storage/`.

## Licence

Voir [LICENCE.md](LICENCE.md) : vous pouvez utiliser, modifier et héberger ce code pour votre
propre activité, mais pas le revendre ni le redistribuer.

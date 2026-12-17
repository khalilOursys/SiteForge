# Votre site, exporté depuis SiteForge

Ce dossier contient votre site vitrine sous la forme d’un projet **React** (Vite + TypeScript). Il
s’affiche exactement comme le site publié sur SiteForge : mêmes textes, mêmes couleurs, même
design, mêmes pages.

## Démarrer le site sur votre ordinateur

Il faut **Node.js 22 ou plus récent** (<https://nodejs.org>). Dans ce dossier, lancez :

```bash
npm install
npm run dev
```

Puis ouvrez l’adresse affichée (en général <http://localhost:5173>). Chaque modification
enregistrée s’affiche aussitôt.

## Modifier le contenu

- **`src/site.json`** : toutes les données du site. `plan.businessName` (le nom), `plan.tagline`
  (le slogan), `plan.palette` (les trois couleurs, au format `#rrggbb`), puis
  `plan.pages[0].sections` : chaque bloc de la page (accueil, à propos, services, contact…) avec
  ses textes. Si une valeur ne respecte pas les règles (texte trop long, couleur invalide…), la
  page affiche la liste des erreurs à corriger.
- **`public/api/files/images/`** : les photos et le logo. Pour changer une photo, remplacez le
  fichier en gardant son nom, ou ajoutez-en une et indiquez son adresse
  (`/api/files/images/mon-image.jpg`) dans `src/site.json`. Une adresse `https://…` fonctionne
  aussi. Pour des raisons de sécurité, le moteur du site n’affiche que ces deux sortes d’adresses.
- **`src/design/`** (seulement si votre site utilise un design sur mesure) : `index.html` et
  `style.css`, le design de votre site. Sans ce dossier, le site utilise le modèle standard
  (`templateId`).
- **`origin`** dans `src/site.json` : l’adresse de votre site une fois en ligne
  (`https://www.exemple.fr`), pour les aperçus lors des partages sur les réseaux sociaux.

Le dossier **`src/engine/`** est le moteur d’affichage de SiteForge (le même que pour le site
publié) : il transforme `site.json` en pages. Vous n’avez pas besoin d’y toucher.

## Formulaire de contact

Sans serveur, le formulaire de contact ouvre la messagerie du visiteur avec son message, adressé à
l’e-mail de contact indiqué sur le site : le visiteur n’a plus qu’à l’envoyer. Pour recevoir les
messages autrement (un service de formulaires, votre propre serveur), il faut adapter
`src/engine/runtime/index.ts`.

## Mettre le site en ligne

```bash
npm run build
```

Le dossier **`dist/`** contient alors le site prêt à publier sur n’importe quel hébergement de
fichiers statiques (Netlify, Vercel, OVH, o2switch, GitHub Pages…). Une seule règle : chaque adresse
du site (`/a-propos`, `/contact`…) doit renvoyer le fichier `index.html`. Selon l’hébergeur :

- **Netlify** : un fichier `public/_redirects` contenant `/* /index.html 200`.
- **Vercel** : un fichier `vercel.json` contenant
  `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`.
- **Apache** (la plupart des hébergements mutualisés) : un fichier `public/.htaccess` contenant
  ```
  FallbackResource /index.html
  ```
- **nginx** : `try_files $uri /index.html;` dans le bloc `location /`.

`npm run preview` montre le résultat de `npm run build` en local avant de le publier.

## Licence

Voir [LICENCE.md](LICENCE.md) : vous pouvez utiliser, modifier et héberger ce code pour votre
propre activité, mais pas revendre ni redistribuer les modèles.

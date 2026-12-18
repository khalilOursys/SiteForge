# Prompt for Google AI Studio: SiteForge's new builder design (step 33)

Scope: the home page and the 8 wizard steps only. Paste everything below the line into Google AI Studio (Build mode, React + TypeScript). Download the result as a zip and put it, unchanged, in `docs/fe-template/` before running `/step 33`.

---

You are a senior product designer and front-end engineer. Design and build a complete, new **UI template** for **SiteForge**, a French SaaS where small French businesses (bakeries, hairdressers, plumbers, small shops…) create their website with AI in 8 guided steps.

This is a **design template**, not the real app: I will port your screens into an existing React app that already has all the business logic, API calls and data. So build **presentational screens only**, with realistic fake data, clean props and no backend.

## 1. Tech stack (mandatory, so I can port it)

- React 19 + TypeScript (strict), Vite.
- Tailwind CSS v4 (utility classes; design tokens in CSS variables via `@theme`). No other CSS framework, no CSS-in-JS.
- Icons: `lucide-react` only. Animations: `motion` (`motion/react`), subtle and short, and respect `prefers-reduced-motion`.
- Fonts: Google Fonts available as `@fontsource` packages (name the 1 or 2 families you choose).
- No UI library (no MUI, shadcn CLI, Chakra…): write your own small components.
- No router library: one `App.tsx` that shows the home page, and a « Créer mon site » button that opens the wizard; the stepper lets me jump to any of the 8 steps so I can see them all.
- Folder layout:
  - `src/ui/`: the reusable kit (Button, IconButton, Input, Textarea, Select, Checkbox, Toggle, Tabs, SegmentedControl, Card, Badge, Table, Modal, Drawer, Toast, Stepper, EmptyState, Skeleton, ConfirmDialog, Dropzone, ColorSwatch, Tooltip).
  - `src/layouts/`: the home page layout and the wizard layout.
  - `src/screens/`: `HomePage.tsx` and one file per step (`Step1Account.tsx` … `Step8Publish.tsx`), each a component that takes its data as typed props.
  - `src/mock/`: the fake data, typed.
  - `src/theme.css`: all tokens (colours, radius, shadows, spacing, fonts) in one place.

## 2. Design direction

<!-- Edit this paragraph to steer the look. -->
Modern, **soft & premium** SaaS: calm, warm and trustworthy for non-technical shop owners, not a developer tool. Lots of white space, rounded cards (12–16 px), pill buttons, soft layered shadows, a refined neutral palette with **one** confident accent colour plus success / warning / danger colours, clear hierarchy, big readable headings. It must feel crafted and specific, not a generic AI template: no purple-blue gradients everywhere, no glassmorphism overload, no emoji icons. Light theme only.

Give me a short **design rationale** (palette with hex values, fonts, radius, shadow scale, spacing scale) at the top of `theme.css` in a comment.

## 3. Layouts

1. **Home page layout**: top bar with the SiteForge logo (a simple wordmark you draw), links « Comment ça marche », « Tarifs », « FAQ », a « Se connecter » link and a « Créer mon site » button; a footer.
2. **Wizard layout**: top bar with the logo and the user menu (e-mail, « Se déconnecter »); a horizontal **8-step stepper** — « Compte », « Pack », « Domaine », « Logo & Activité », « Génération IA », « Aperçu direct », « Catalogue », « Publication » — with active, done and locked states (« Catalogue » marked « Pack 2 »); above the content, the current site's name and its pack badge; at the bottom of each step, « Retour » and « Continuer » buttons.

At 375 px the top bar links go into a menu button that opens a drawer, and the stepper becomes « Étape 3 sur 8 · Domaine » with a progress bar.

## 4. Screens to design

All visible text **in French** (correct typography: « guillemets », espace insécable before « : ; ? ! », prices like `24,90 €`, dates like `18 déc. 2026`). Code, file names and identifiers in English.

1. **Accueil** (home page): hero with the promise « Votre site professionnel créé par l'IA en quelques minutes » and a visual of a generated site; how it works (the 8 steps); the two packs side by side — **Pack 1 : Site vitrine** and **Pack 2 : Site e-commerce** (use placeholder prices `XX €/mois`); reassurance (hébergé en France, RGPD, sans engagement); FAQ (accordion); a final call to action; footer with « Mentions légales », « CGU », « Confidentialité ».
2. **Étape 1 Compte**: tabs « Connexion » / « Inscription » (e-mail, mot de passe with a strength hint, checkbox « J'accepte les CGU et la politique de confidentialité »), inline errors, loading state; and the logged-in state « Connecté en tant que … » with « Continuer ».
3. **Étape 2 Pack**: choose Pack 1 or Pack 2 (two big selectable cards with their features and a selected state).
4. **Étape 3 Domaine**: a name field with an extension select (.fr, .com, .eu…), a « Vérifier » button, then the results: disponible (green), déjà pris (red, with 3 suggestions), erreur / « Réessayer »; a notice box for the .fr eligibility text (AFNIC).
5. **Étape 4 Logo & Activité**: business form (nom, secteur select with 10 sectors, description, adresse, téléphone, e-mail, horaires, réseaux sociaux) and a logo **dropzone** with preview and an « Aucun logo » state; the 3 colours extracted from the logo shown as swatches.
6. **Étape 5 Génération IA**: a « Générer mon site » screen, then a **generating** state (animated progress through « Analyse de votre activité », « Rédaction des textes », « Choix des couleurs », « Mise en page »), then success and error (« Réessayer ») states.
7. **Étape 6 Aperçu direct** (the most important screen, make it excellent): on the left an **editor panel** with tabs « Design », « Couleurs », « Textes », « Images », « Mentions légales »; on the right a **live preview** area (just a framed placeholder box: the real site is rendered in an iframe I already have) with a device switch « Mobile » / « Tablette » / « Grand écran » and an autosave indicator (« Enregistré », « Enregistrement… », « Erreur d'enregistrement »). On mobile, the editor and the preview become two tabs. Show:
   - « Design »: choice « Thème du secteur » vs « Design personnalisé »; the AI designs as cards with a thumbnail, « Utiliser » and an active badge; a textarea « Décrivez le style souhaité » (max 2 000 caractères, with a counter) and « Créer un design » with the note « 3 designs offerts, puis 1,00 € TTC par design »; a **section layout picker** for « Bandeau d'accueil » and « Services » (a grid of small layout thumbnails, one selected).
   - « Couleurs »: 3 colour pickers (Principale, Secondaire, Accent) with a contrast warning.
   - « Textes »: the site's sections (Accueil, Services, À propos, Galerie, Horaires, Plan, FAQ, Contact, Pied de page) that can be reordered (drag handle + up/down buttons), added and deleted (with a confirm dialog), each opening its text fields.
   - « Images »: image slots with upload / replace / remove.
   - « Mentions légales »: the company details form (raison sociale, SIRET, adresse, directeur de la publication).
8. **Étape 7 Catalogue** (Pack 2 only; for Pack 1 show a short « Étape réservée au Pack 2 » state): tabs « Catégories (4) », « Produits (12) », « Paiement et TVA ». Categories list with reorder; products as a table on desktop and cards on mobile (image, nom, catégorie, prix, stock, a « Visible » toggle), with the product form in a drawer (images, prix TTC, taux de TVA, stock); payment tab: a toggle « Paiement en ligne (Stripe) » with a « Connecter mon compte Stripe » state, a toggle « Paiement à la livraison ou au retrait » with espèces / carte / chèque, and the VAT status (« Prix TTC avec TVA » / « Franchise en base de TVA »).
9. **Étape 8 Publication**: domain re-check, « Publier mon site » button, then the published state with the site's address, « Voir mon site », « Republier », « Dépublier »; a **subscription block** (« Essai gratuit : il reste 1 jour », « Payer », « Gérer mon abonnement »); and the **payment modal** opened by « Payer »: order summary (abonnement + designs supplémentaires, total TTC), a placeholder box where Stripe's card fields go, « Payer XX € », loading and error states.

Also: toasts for success and errors.

## 5. Quality rules (I will test them automatically)

- Responsive and checked at **375 px** and **1280 px**: no horizontal overflow anywhere; tables turn into cards or scroll inside their own box on mobile.
- Every tap target at least **44 × 44 px**; no text under **12 px** (body 15–16 px).
- **WCAG 2.2 AA**: text contrast ≥ 4.5:1 (3:1 for large text and UI borders), real `<button>`, `<label for>`, `aria-*` on tabs, dialogs (`role="dialog"`, `aria-modal`, focus trapped and returned), the stepper (`aria-current="step"`), and a **clearly visible keyboard focus** ring on everything.
- Every form field has a label, a hint and an error state; every list has an empty and a loading (skeleton) state; every button that calls the server has a loading state.
- Components stay **dumb**: no fetch, no validation rules, no price or VAT calculation inside them; they receive values and callbacks (`onSubmit`, `onChange`…) as props.
- No external images: use neutral placeholder blocks or inline SVG.

## 6. Deliverable

The full project (all files), runnable with `npm install && npm run dev`, then a short README (in English) listing: the screens and their file, the kit components, the tokens, the fonts and their licences.

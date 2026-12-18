# Prompt for Google AI Studio: SiteForge's new builder design (step 33)

Scope: every page of the builder app except the platform admin panel (`/admin`), which keeps its own design. The generated customer sites are not part of it either. Paste everything below the line into Google AI Studio (Build mode, React + TypeScript). If the answer stops before the end, continue in the same chat with « Continue with the next screens of § 4, from where you stopped ». Download the result as a zip and put it, unchanged, in `docs/fe-template/` before running `/step 33`.

---

You are a senior product designer and front-end engineer. Design and build a complete, new **UI template** for **SiteForge**, a French SaaS where small French businesses (bakeries, hairdressers, plumbers, small shops…) create their website with AI in 8 guided steps, publish it, and, for online shops, manage their orders and customers.

This is a **design template**, not the real app: I will port your screens into an existing React app that already has all the business logic, API calls and data. So build **presentational screens only**, with realistic fake data, clean props and no backend.

## 1. Tech stack (mandatory, so I can port it)

- React 19 + TypeScript (strict), Vite.
- Tailwind CSS v4 (utility classes; design tokens in CSS variables via `@theme`). No other CSS framework, no CSS-in-JS.
- Icons: `lucide-react` only. Animations: `motion` (`motion/react`), subtle and short, and respect `prefers-reduced-motion`.
- Fonts: Google Fonts available as `@fontsource` packages (name the 1 or 2 families you choose).
- No UI library (no MUI, shadcn CLI, Chakra…): write your own small components.
- No router library: one `App.tsx` with a floating « Écrans » menu (a button opening a list grouped as in § 4) so I can open every screen and every state.
- Folder layout:
  - `src/ui/`: the reusable kit (Button, IconButton, Input, Textarea, Select, Checkbox, Radio, Toggle, Tabs, SegmentedControl, Card, StatCard, Badge / StatusPill, Table, Pagination, SearchField, FilterBar, Modal, Drawer, Toast, Stepper, Timeline, EmptyState, Skeleton, ConfirmDialog, Dropzone, ColorSwatch, Tooltip, Accordion).
  - `src/layouts/`: `PublicLayout`, `BuilderLayout`, `ManageLayout` (see § 3).
  - `src/screens/public/`, `src/screens/wizard/`, `src/screens/sites/`, `src/screens/manage/`: one file per screen, each a component that takes its data as typed props.
  - `src/mock/`: the fake data, typed.
  - `src/theme.css`: all tokens (colours, radius, shadows, spacing, fonts) in one place.

## 2. Design direction

<!-- Edit this paragraph to steer the look. -->
Modern, **soft & premium** SaaS: calm, warm and trustworthy for non-technical shop owners, not a developer tool. Lots of white space, rounded cards (12–16 px), pill buttons, soft layered shadows, a refined neutral palette with **one** confident accent colour plus success / warning / danger colours, clear hierarchy, big readable headings. It must feel crafted and specific, not a generic AI template: no purple-blue gradients everywhere, no glassmorphism overload, no emoji icons. Light theme only. One design language across the three layouts.

Give me a short **design rationale** (palette with hex values, fonts, radius, shadow scale, spacing scale) at the top of `theme.css` in a comment.

## 3. Layouts

1. **PublicLayout** (home and legal pages): top bar with the SiteForge logo (a simple wordmark you draw), links « Comment ça marche », « Tarifs », « FAQ », « Se connecter » and a « Créer mon site » button; a footer with « Mentions légales », « CGU », « Confidentialité ».
2. **BuilderLayout** (the wizard and « Mes sites »): top bar with the logo, nav « Accueil », « Créer un site », « Mes sites », the user menu (e-mail, « Se déconnecter »). In the wizard: a horizontal **8-step stepper** — « Compte », « Pack », « Domaine », « Logo & Activité », « Génération IA », « Aperçu direct », « Catalogue », « Publication » — with active, done and locked states (« Catalogue » marked « Pack 2 »); above the content, the current site's name and its pack badge; at the bottom of each step, « Retour » and « Continuer ».
3. **ManageLayout** (« Gérer », one shop's back office): a left sidebar with the shop's name and address at the top, « Vue d'ensemble », « Commandes », « Clients », « Produits », « Catégories », and at the bottom « Retour à mes sites » and the user's e-mail; a page header with the title, a breadcrumb (« Commandes › n° 1042 ») and actions.

At 375 px: the top bar links and the sidebar go into a menu button that opens a drawer, and the stepper becomes « Étape 3 sur 8 · Domaine » with a progress bar.

## 4. Screens to design (all of them, with their states)

All visible text **in French** (correct typography: « guillemets », espace insécable before « : ; ? ! », prices like `24,90 €`, dates like `18 déc. 2026`). Code, file names and identifiers in English. Use one coherent fake shop for the mock data, for example « Terres d'Ardèche – Épicerie fine » (Pack 2) and one showcase site « Le Fournil des Pentes » (Pack 1).

### A. Public pages
1. **Accueil** (home page): hero with the promise « Votre site professionnel créé par l'IA en quelques minutes » and a visual of a generated site; how it works (the 8 steps); the two packs side by side — **Pack 1 : Site vitrine** and **Pack 2 : Site e-commerce** (placeholder prices `XX €/mois`, « 2 jours d'essai gratuit »); reassurance (hébergé en France, RGPD, sans engagement); FAQ (accordion); a final call to action.
2. **Mentions légales**, **CGU**, **Politique de confidentialité**: one long-text page template (title, « Dernière mise à jour », table of contents, numbered sections, « Retour »). Use lorem-style French placeholder paragraphs.
3. **Page introuvable** (404) with « Retour à l'accueil ».

### B. The wizard (8 steps)
4. **Étape 1 Compte**: tabs « Connexion » / « Inscription » (e-mail, mot de passe with a strength hint, checkbox « J'accepte les CGU et la politique de confidentialité »), inline errors, loading state; and the logged-in state « Connecté en tant que … » with « Continuer ».
5. **Étape 2 Pack**: choose Pack 1 or Pack 2 (two big selectable cards with their features and a selected state).
6. **Étape 3 Domaine**: a name field with an extension select (.fr, .com, .eu…), a « Vérifier » button, then the results: disponible (green), déjà pris (red, with 3 suggestions), erreur / « Réessayer »; a notice box for the .fr eligibility text (AFNIC).
7. **Étape 4 Logo & Activité**: business form (nom, secteur select with 10 sectors, description, adresse, téléphone, e-mail, réseaux sociaux: Facebook, Instagram, TikTok, LinkedIn) and a logo **dropzone** with preview and an « Aucun logo » state; the 3 colours extracted from the logo shown as swatches; an optional « Décrivez le style souhaité » textarea (max 2 000 caractères, counter, 3 clickable example chips).
8. **Étape 5 Génération IA**: a « Générer mon site » screen, then a **generating** state (animated progress through « Analyse de votre activité », « Rédaction des textes », « Choix des couleurs », « Création du design »), then success and error (« Réessayer ») states.
9. **Étape 6 Aperçu direct** (the most important screen, make it excellent): on the left an **editor panel** with tabs « Design », « Couleurs », « Textes », « Images », « Mentions légales »; on the right a **live preview** area (just a framed placeholder box: the real site is rendered in an iframe I already have) with a device switch « Mobile » / « Tablette » / « Grand écran » and an autosave indicator (« Enregistré », « Enregistrement… », « Erreur d'enregistrement »). On mobile, the editor and the preview become two tabs. Show:
   - « Design »: choice « Thème du secteur » vs « Design personnalisé »; the AI designs as cards with a thumbnail, « Utiliser » and an active badge; a textarea « Décrivez le style souhaité » (max 2 000 caractères, counter) and « Créer un design » with the note « 3 designs offerts, puis 1,00 € TTC par design » and a confirmation modal for a paid one; a design being created (progress) and a failed one; a **section layout picker** for « Bandeau d'accueil » and « Services » (a grid of small layout thumbnails, one selected).
   - « Couleurs »: 3 colour pickers (Principale, Secondaire, Accent) with a contrast warning.
   - « Textes »: the site's sections (Accueil with up to 3 slides, Services, À propos, Galerie, Horaires, Plan, FAQ, Contact, Pied de page) that can be reordered (drag handle + up/down buttons), added (a menu of the section types not yet used) and deleted (with a confirm dialog), each opening its fields; special editors: « Horaires » (a row per day: ouvert/fermé, 2 time ranges), « FAQ » (question/answer pairs), « Bandeau de réassurance » (4 items: icon + short text), « Marques partenaires » (Pack 2: logos with name and link).
   - « Images »: image slots with upload / replace / remove and an alt-text field.
   - « Mentions légales »: the company details form (raison sociale, forme juridique, SIRET, adresse, directeur de la publication, hébergeur).
10. **Étape 7 Catalogue** (Pack 2 only; for Pack 1 a short « Étape réservée au Pack 2 » state): tabs « Catégories (4) », « Produits (12) », « Paiement et TVA ». Categories list with reorder, rename and delete; products as a table on desktop and cards on mobile (image, nom, catégorie, prix, stock, a « Visible » toggle, « Rupture » badge), with the product form in a drawer (images, nom, description, catégorie, prix TTC, taux de TVA, stock); « Paiement et TVA »: a toggle « Paiement en ligne (Stripe) » with its account states (« Non connecté » → « Connecter mon compte Stripe », « Configuration à terminer », « Actif »), a toggle « Paiement à la livraison ou au retrait » with espèces (plafond 1 000 €) / carte / chèque, and the VAT status (« Prix TTC avec TVA » / « Franchise en base de TVA – TVA non applicable, art. 293 B du CGI »).
11. **Étape 8 Publication**: domain re-check, « Publier mon site » button, then the published state with the site's address, « Voir mon site », « Republier » (with « Modifications non publiées »), « Dépublier »; a **subscription block** with its states (« Essai gratuit : il reste 1 jour », « Abonnement actif – prochain prélèvement le … », « Paiement en retard – votre site est suspendu »), « Payer », « Gérer mon abonnement », and the count of paid extra designs.
12. **Paiement (modal)** opened by « Payer »: order summary (abonnement + « 2 designs supplémentaires × 1,00 € », total TTC), a placeholder box where Stripe's card fields go, « Payer XX € », loading, success and error states.

### C. Mes sites
13. **Mes sites** (dashboard): site cards (thumbnail, name, address, pack badge, status « Brouillon » / « En ligne » / « Essai gratuit » / « Impayé – suspendu »), actions « Modifier », « Voir le site », « Gérer » (Pack 2 only), « Payer » when needed, « Supprimer » (confirm dialog explaining the 30-day recovery); a « Sites supprimés » block (« Restauration possible jusqu'au 17 janv. 2027 », « Restaurer »); an empty state « Créez votre premier site »; an account block « Mon compte » with « Exporter mes données (RGPD) » and « Supprimer mon compte » (danger, confirm dialog).

### D. « Gérer » (one shop's back office, ManageLayout)
14. **Connexion** to the « Gérer » space (same account as the builder, simple centred card) and the « Cet espace est réservé aux sites boutique (Pack 2) » state.
15. **Vue d'ensemble**: 4 stat cards (commandes à traiter, commandes du jour, chiffre d'affaires du mois, clients), the latest orders table, products out of stock.
16. **Commandes**: table with the number, date, client, total, status pill (Nouvelle, Confirmée, En préparation, Expédiée, Prête au retrait, Livrée, Annulée) and payment pill (Non payée, En attente, Payée, Remboursée, Échouée); search, filters (statut, paiement, période), sort, pagination (25 per page), empty and loading states.
17. **Détail de commande**: order lines with images, subtotal, delivery, total TTC with « dont TVA 5,5 % » and « dont TVA 20 % » (or the franchise mention), payment method and status, customer and delivery address, a status history **timeline**, the next-status action buttons (« Confirmer », « Marquer comme expédiée »…, « Annuler la commande » with a confirm dialog), and « Rembourser » for a paid online order.
18. **Clients**: table (nom, e-mail, téléphone, « Compte » or « Invité », commandes, total dépensé, dernière commande) with search, filters, sort, pagination.
19. **Fiche client**: details, addresses, stats, order history table, and « Envoyer un lien de réinitialisation du mot de passe » for an account.
20. **Produits** and **Catégories**: the same patterns as Étape 7, in this layout.

Also everywhere: toasts for success and errors.

## 5. Quality rules (I will test them automatically)

- Responsive and checked at **375 px** and **1280 px**: no horizontal overflow anywhere; tables turn into cards or scroll inside their own box on mobile.
- Every tap target at least **44 × 44 px**; no text under **12 px** (body 15–16 px).
- **WCAG 2.2 AA**: text contrast ≥ 4.5:1 (3:1 for large text and UI borders), real `<button>`, `<label for>`, `aria-*` on tabs, dialogs and drawers (`role="dialog"`, `aria-modal`, focus trapped and returned), the stepper (`aria-current="step"`), the sidebar (`aria-current="page"`), and a **clearly visible keyboard focus** ring on everything.
- Every form field has a label, a hint and an error state; every list has an empty and a loading (skeleton) state; every button that calls the server has a loading state.
- Components stay **dumb**: no fetch, no validation rules, no price, VAT or status-transition logic inside them; they receive values and callbacks (`onSubmit`, `onChange`…) as props.
- No external images: use neutral placeholder blocks or inline SVG.

## 6. Deliverable

The full project (all files), runnable with `npm install && npm run dev`, then a short README (in English) listing: the screens and their file, the kit components, the tokens, the fonts and their licences.

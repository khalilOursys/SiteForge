# Design of the platform admin panel (step 40, T075)

Approved by the user on 2026-12-04 (decision `admin-ui-design`). This file is the reference for step 40's part C (screens) and for the routes part B adds to feed them.

**Mockup:** https://claude.ai/artifact/7QN9EEQAkSANDkResK9smA, a clickable design canvas in the owner's claude.ai account. Open it with the Artifact tool. To see a screen's exact markup, `read` it with `path` set to `project/<Board>.dc.html`. The boards are `Login`, `Main` (overview), `Clients`, `Client`, `Sites`, `Journal`, `Confirm`, and `MobileOverview` / `MobileClient` (the same pages at 375 px). The mockup's names, `.test` e-mails and figures are invented. Every field it shows exists in the database at step 40: orders only have the status « nouvelle » and no payment.

## Look

The panel uses the builder's own fonts and Tailwind palette, so it needs no new dependency.

- **Fonts:** Urbanist for headings (600–700), Plus Jakarta Sans for text, IBM Plex Mono for subdomains, order references and ids. `frontend/index.html` already loads all three.
- **Icons:** `lucide-react`, 1.8 px stroke, `aria-hidden`: `ShieldCheck` (logo), `LayoutGrid`, `Users`, `Globe`, `List` (menu), `LogOut`, `Search`, `RotateCcw` (restore), `Download` (export), `EyeOff` (unpublish), `Clock` (purge), `ShoppingBag` (orders), `ChevronRight`, `ExternalLink`, `Lock`, `Eye` (the "page opened is logged" strip).
- **Surfaces:**
  - Page `slate-50`.
  - Cards white with a `slate-200` border, 16 px radius, and a faint shadow (`0 1px 2px rgb(15 23 42 / 0.04)`).
  - The client header card and the dialogs use a 20 px radius.
- **Text:**
  - Headings `slate-900`, body `slate-700`.
  - Secondary text `slate-600`, never lighter on white, to keep WCAG AA contrast.
  - Minimum size 12 px.
  - Page title: Urbanist 34 px bold with −0.02 em tracking. Section titles: 20–22 px.
- **Accent:** `blue-700` for primary buttons and links. `blue-50` with `blue-800` text for info strips.
- **Sidebar:**
  - Background `slate-900`.
  - Links `slate-300`. The current link gets a `slate-800` background and white semibold text.
  - Secondary text `slate-400`.
  - At the top: a `blue-700` logo tile, « Atelier Web » and « Administration ».
- **Badges** (rounded pills, 12 px semibold):

  | Badges | Background | Text |
  |---|---|---|
  | Actif, Publié, Restauration | `emerald-50` | `emerald-800` |
  | Brouillon, Hors ligne, Vitrine, E-commerce, Site, Compte, Connexion, Fiche consultée | `slate-100` | `slate-700` |
  | Supprimé, Site dépublié | `rose-50` | `rose-800` |
  | Purge date | `amber-50` | `amber-800` |
  | Nouvelle (order), Export RGPD | `blue-50` | `blue-800` |

- **Buttons:** at least 44 px tall, 10–12 px radius.
  - Primary: `blue-700`, white bold text.
  - Outline: white with a `slate-300` border.
  - Danger outline: `rose-50` with a `rose-300` border and `rose-800` text.
  - Danger solid: `rose-700`, only for the confirm button of a destructive dialog.
- **Filter chips:** pill buttons with `aria-pressed` and a count. The selected chip has a `slate-900` background and white text.
- **Info strip:** `blue-50` background, `blue-800` 13 px text with an icon. The overview says « Chaque fiche client ouverte et chaque action sont inscrites dans le journal… ». The client page says when the visit was logged.
- **Overview figure tiles:** label, Urbanist 36 px figure, one line of context. The « En attente de purge » tile is amber (`amber-50` background, `amber-200` border).

## Layout

- **Sidebar and content:** a wrapping row with a 256 px sidebar and the content (`flex: 999 1 560px`). Below about 820 px the sidebar stacks on top, and its four links go two per row.
  - Content padding: 32 px vertical, 24 px horizontal.
  - Inner column: at most 1160 px wide, centred.
  - Space between blocks: 20–24 px.
- **Sidebar contents:**
  - The logo.
  - The menu: Vue d'ensemble, Clients, Sites, Journal, with `aria-current="page"` on the current one.
  - At the bottom: « Connecté en tant que », the admin e-mail, and « Se déconnecter ». The « Mot de passe » link goes here too.
- **Lists:** in the app, use a real `<table>` with `<th scope="col">`. The mockup draws lists as grids only because of the canvas format.
  - Put each list in an `overflow-x-auto` box with a minimum width (720–900 px), so a phone scrolls the list, not the page.
  - Header row: `slate-50`, 12 px uppercase `slate-600` with 0.04 em tracking.
  - Each row of the clients and sites lists opens the client page.
- **Pagination:** « 1 à 25 sur 128 clients » with « Précédent » and « Suivant ». The mockup shows 8 rows; use 25 per page in the app.

## Screens

1. **Connexion.** A dark `slate-900` page with the logo above a centred white card (at most 420 px wide). The card holds:
   - « Espace administrateur », and a line saying client accounts don't work here.
   - E-mail and password fields with visible labels.
   - « Se connecter ».
   - A note on limited attempts and the session length, worded per decision `admin-2fa`.

   Below the card: « Chaque connexion et chaque action sont inscrites dans le journal. »
2. **Vue d'ensemble.** The landing page after login, top to bottom:
   - The date and a client e-mail search, which opens Clients with the query.
   - The info strip.
   - Four tiles:
     - Clients, with the number of new ones in the last 7 days.
     - Sites publiés, out of the total, with the number of drafts.
     - Commandes over 30 days, with the number of shops and today's orders.
     - En attente de purge: sites and accounts still restorable.
   - Two columns, which stack on a phone:
     - « Suppressions en cours »: soonest purge first. Each row shows a Site or Compte badge, the name or e-mail, details, the purge date and « Restaurer », which opens a dialog. The block ends with a link to see them all.
     - « Dernières actions »: the 5 newest log entries, with a link to the Journal.
   - Two more columns:
     - « Inscriptions récentes »: the 4 newest clients, each linking to their page.
     - « Publications récentes »: the 4 newest by `lastPublishedAt`, with the pack badge.
3. **Clients.**
   - A line with the number of accounts, noting that password hashes are never shown.
   - Search by e-mail or name.
   - Chips: Tous, Actifs, Supprimés, with counts.
   - Rows: initials avatar, name and e-mail, sign-up date, number of sites, state badge (with « Purge le … » under it for a deleted account), chevron.
4. **Fiche client.**
   - A breadcrumb back to Clients.
   - The header card: initials, name, account badge, e-mail, sign-up date and CGU acceptance date. Its main action is « Export RGPD » (primary).
   - If the account is deleted: a rose banner with the deletion date, the purge date and the days left, and « Restaurer le compte ».
   - The info strip: « Ouverture de cette fiche inscrite dans le journal aujourd'hui à HH:MM », the `client.view` entry the page just wrote.
   - **Left column, sites:** one card per site with:
     - Status and pack badges, the name, and the subdomain or « Pas encore de sous-domaine ».
     - Creation date, last publication, chosen domain, number of orders.
     - Actions: « Voir le site » (published sites only, new tab), plus « Dépublier » for a published site, « Restaurer le site » for a deleted site still in its window, or « Aucune action possible sur un brouillon. » for a draft.
   - **Left column, orders** (« Commandes » with count and total): reference, date, buyer name, number of items, total, status. Show the 6 newest, then « Afficher les N autres ».
   - **Right column:**
     - « Compte »: short id, sign-up date, CGU acceptance, deletion state, and « Mot de passe : Jamais affiché ». Under it, a line on what the GDPR export contains.
     - « Journal de ce client »: the newest `admin_action` entries about this client.
5. **Sites.**
   - A line with the counts.
   - Search by name or subdomain.
   - Chips: Tous, Publiés, Brouillons, Supprimés, with counts.
   - Rows: name and subdomain, owner e-mail, pack, status badge, last publication, with a short note under it when there is one (« Dépublié aujourd'hui », « Restauré hier », « Purge le … »). Each row opens the owner's client page.
6. **Journal des actions.**
   - Filters with visible labels: action (select), administrator (select), and client or site (search).
   - Rows: date and time, admin e-mail, action badge, target, details (reason, type of request).
   - The target is an e-mail or subdomain, with the name or owner under it. Once a client is purged, it shows « Client purgé » and the short id.
   - Newest first.
7. **Confirmation dialogs**, one per action. Each holds:
   - An icon and the question, naming the target (« Dépublier boulangerie-dupont ? »).
   - What will happen, in plain words.
   - An optional « Motif » field, saved in the log entry's details.
   - « Annuler » and the action button: danger solid for « Dépublier », primary for « Restaurer » and « Export RGPD ».

   Use a real `<dialog>`: focus moves into it, Escape closes it, and focus returns to the button that opened it.

## What part B adds for these screens

- `GET /api/admin/overview`: the four figures, the 5 soonest purges, the 5 newest log entries, the 4 newest sign-ups and the 4 newest publications.
- **Clients list:** filter by state and search. Each row has name, e-mail, sign-up date, number of sites, and deletion date with purge date. The response includes the count for each chip.
- **Sites list:** filter by status and search by name or subdomain. Each row has name, subdomain, owner e-mail, pack, status, `lastPublishedAt` and deletion date. The response includes the count for each chip.
- **Client page:** the client, their sites with order counts, orders (paged), and this client's log entries. Opening it writes `client.view`.
- `GET /api/admin/actions`: the journal, newest first, filtered by action, admin and target.
- **Optional `reason`:** the unpublish and restore actions take an optional `reason` (500 characters at most), stored in the `admin_action` details.

## Not in the mockup

- « Changer mon mot de passe » (part A, decision `admin-accounts`): build it in the login card's style, on a page reached from the sidebar footer.
- Loading and error states: reuse the builder's patterns. Each list's empty state is a centred `slate-600` line, for example « Aucun client ne correspond à cette recherche. ».
- Later steps add to these screens: step 25 adds order statuses and their history, step 28 adds payment status, and step 33 moves the screens to the new template.

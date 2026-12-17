# Design plan of the generated sites (step 35, T070)

Written on 2026-12-03 for part B (themes and section variants) and part C (shop pages and the AI). There are no reference sites: Claude set the direction (decision `site-design-reference`), so the user reviews this plan and the part B screens. It covers only the **generated customer sites** (vitrine and e-commerce); the builder's own UI is step 33. A design tuned per client by the AI is T071 (step 37).

## Direction

Today's sites are one neutral layout (slate text, white cards, the same corners everywhere), with only the three palette colors changing. The new look follows what good small-business sites do in 2026:

- **Big, confident typography.** A display font for the headings, a readable sans for the text, larger heading sizes (hero title 2.25 rem on mobile, 3.5–4 rem on desktop), short lines (`max-w-prose`).
- **More air.** Sections 64 px tall padding on mobile, 96–128 px on desktop, depending on the theme.
- **Real photos first**, else an abstract illustration drawn from the palette (decision `site-placeholder`). Never a grey box.
- **A clear rhythm.** Sections alternate between the page surface and a tinted surface, so the page doesn't read as one long white column.
- **One strong call to action per screen**, at least 44 × 44 px, in the primary color.
- **Calm motion only**: a short fade and rise on entry (the existing `MotionBlock`), none when `prefers-reduced-motion` is set.

The sector gives the character (fonts, corners, surfaces, image shapes, header). The variants change the layout of each section. The palette (from the logo or Step 6) gives the colors. These three are independent, so the same bakery can be `food` + `split` hero + its own browns, or the `beauty` theme if the owner prefers it.

## Theme tokens

Each theme is one set of CSS variables, set on the site root (the `@container` element of `GeneratedSiteView` and the public site), never on `:root`, so the builder UI is untouched. The data lives in `frontend/src/components/sections/themes.ts` (`SITE_THEME_TOKENS: Record<SiteTheme, ThemeTokens>`); a helper turns it into an inline `style` object with `data-site-theme` on the root. The components use them through Tailwind arbitrary values (`rounded-[var(--site-radius)]`, `font-[family-name:var(--site-font-heading)]`, `py-[var(--site-space)]`).

| Variable | Use |
|---|---|
| `--site-font-heading`, `--site-font-body` | Font stacks (the self-hosted font, then a system fallback of the same kind) |
| `--site-heading-weight`, `--site-heading-tracking`, `--site-heading-case` | Weight, letter-spacing and `text-transform` of h1–h3 |
| `--site-radius` | Cards, inputs, panels |
| `--site-radius-button` | Buttons (a pill is `999px`) |
| `--site-radius-image` | Pictures (an arch is set by a class, see beauty) |
| `--site-space` | Vertical padding of a section on desktop (mobile is 2/3 of it, through `calc`) |
| `--site-shadow` | Cards and floating panels (`none` for flat themes) |
| `--site-surface`, `--site-surface-alt` | Page background and the alternate section background |
| `--site-border` | Hairlines and card borders |
| `--site-ink`, `--site-ink-muted` | Body text and secondary text (fixed per theme, dark, ≥ 7:1 and ≥ 4.5:1 on both surfaces) |
| `--site-band`, `--site-on-band` | Dark band used by some themes for the hero or footer, and the text on it (≥ 7:1) |

Non-CSS tokens in the same object: `header` (`bar` or `centered`, see below), `productRatio` (shop image ratio), `illustration` (the placeholder's motif), `fontImport` (the lazy import of its fonts).

### Contrast rule (T025)

`renderablePalette()` darkens the palette's text colors to 4.5:1 against `SITE_LIGHT_BACKGROUND` (`#f8fafc`). Most tinted surfaces above are a little darker than that (cream `#fdf5ea`, stone `#f8f7f4`…), so the renderer passes **the darker of the theme's two surfaces** as the background (`renderablePalette(palette, fallback, background)`, `ensureContrast` already takes one). A color with 4.5:1 against that surface also has 4.5:1 against the lighter one and against white, so white text on primary buttons stays valid. A unit test checks, for every theme, that a pale palette comes out at 4.5:1 on both surfaces. Palette colors are never used as text on a dark band: there, text uses `--site-on-band`, and primary buttons keep white text on the primary color (already 4.5:1). The hero image overlay (centered variant) is a black gradient strong enough for white text at 4.5:1 on any photo (`rgba(0,0,0,.55)` minimum under the text).

### Fonts (decision `site-fonts`)

Self-hosted `@fontsource` / `@fontsource-variable` packages, latin subset only (it has the French accents, `œ` and `«»`), `font-display: swap`. A site loads **only its theme's two fonts**: `fontImport` is a dynamic `import()` of the font CSS, so Vite splits it out. The Step 6 theme picker loads a theme's fonts when it's previewed. All are under the SIL Open Font License.

## The 10 themes

| Theme | Example activities | Mood | Headings / text | Corners (card · button · image) | Space | Shadow | Surfaces | Header | Images | Placeholder motif |
|---|---|---|---|---|---|---|---|---|---|---|
| `food` | boulangerie, restaurant, traiteur, épicerie fine, café | Chaleureux, gourmand | Fraunces 600 / Source Sans 3 | 16 · pill · 20 | 112 | Soft, warm | Cream `#fffbf5` / `#fdf5ea` | bar | Rounded, slight warm shadow | Organic blobs |
| `fashion` | boutique de vêtements, créatrice de bijoux, maroquinerie | Éditorial, épuré | Bodoni Moda 500, uppercase tracking / Jost | 0 · 0 · 0 | 128 | none | White / `#f7f7f5` | centered | Tall (3:4), full bleed on mobile | Thin lines and arcs |
| `craft` | menuisier, plombier, électricien, maçon, ébéniste | Solide, concret | Archivo 700 (wide) / Inter | 4 · 4 · 4 | 96 | none, 1 px borders | White / stone `#f8f7f4` | bar | Square, thick accent rule beside them | Stacked blocks |
| `beauty` | institut, coiffeur, spa, onglerie, esthéticienne | Doux, apaisant | DM Serif Display 400 / DM Sans | 24 · pill · arch | 112 | Very soft | Blush `#fefaf8` / `#fcf4f1` | centered | Arch tops (`rounded-t-full`) | Arches and circles |
| `advisory` | expert-comptable, avocat, consultant, agence | Sérieux, clair | Manrope 700 / Inter | 8 · 8 · 8 | 96 | Hairline borders | White / `#f8fafc` | bar | 16:10, plain | Grid and bars |
| `health` | kiné, ostéopathe, dentiste, infirmier, psychologue | Rassurant, lisible | Lexend 600 / Atkinson Hyperlegible | 16 · 12 · 16 | 104 | Soft | White / mint `#f7fbfa` | bar | Rounded, calm | Soft overlapping circles (no medical cross) |
| `sport` | salle de sport, coach, yoga, club, école de danse | Énergique | Oswald 600, uppercase / Inter | 6 · 6 · 6 | 96 | Medium | White / `#f8f9fa`, dark band `#111827` | bar | Diagonal cut on the hero image | Diagonal stripes |
| `tourism` | hôtel, gîte, chambre d'hôtes, camping, guide | Évasion | Playfair Display 600 / Mulish | 20 · pill · 24 | 120 | Soft, large | White / sand `#fbf9f5` | centered | Wide (16:9), large | Horizon, sun, waves |
| `auto` | garage, carrosserie, auto-école, contrôle technique | Technique, fiable | Barlow Condensed 700, uppercase / Barlow | 4 · 4 · 4 | 96 | Medium | White / `#f7f8f9`, dark band `#0f172a` | bar | Square, angled accent corner | Angled lines |
| `general` | fleuriste, librairie, pressing, services à domicile | Moderne, accessible | Plus Jakarta Sans 700 / Inter | 12 · 10 · 16 | 104 | Soft | White / `#f8fafc` | bar | Rounded | Rounded shapes |

Hex values are starting points; part B tunes them on screen, inside the luminance rule above. The dark bands (sport, auto) are used for the hero of the `centered` variant and for the footer of both variants.

## Section variants

Ids fixed in `SECTION_VARIANTS` (`shared/src/plan.ts`); the first is the default for missing or unknown values. Two per section type (decision `site-variants`). Each works in every theme, because the theme only changes tokens.

| Section | Variant 1 (default) | Variant 2 |
|---|---|---|
| **hero** (with its highlights) | `split`: text and CTA on one side, the picture or illustration on the other (stacked on mobile, picture second); highlights below as a row of 2–3 small cards with an accent mark. | `centered`: centered title, subtitle and CTA over a full-width picture with a dark overlay, or over the tinted surface or the theme's band when there's no picture; highlights in a bordered strip under it. |
| **about** | `split`: picture beside the story (alternating side from the hero), values as a short list with accent marks. | `stacked`: title and story in a centered narrow column, a wide picture under it, values as a grid of cards. |
| **services** | `cards`: grid of cards (1 / 2 / 3 columns by width), title, description, price hint as a chip. | `list`: a price-list layout, one row per item, title and description on the left, price hint on the right, rows separated by hairlines (menus, beauty price lists). |
| **contact** | `split`: details (address, phone, e-mail, hours, each with an icon and a tap target) on one side, the form on the other. | `stacked`: the details as a row of tiles, the form centered under them. |
| **footer** | `simple`: one block, the business name, the footer text, the legal links and the copyright. | `columns`: three columns (name and text, the page's sections, contact details), then a row with the legal links and the copyright. |

Not variants of the plan (no new schema fields):

- **Header**: comes from the theme (`header` token). `bar`: logo and name on the left, navigation on the right. `centered`: logo and name centered, navigation under them. Both are sticky with a translucent background, and become a menu button (44 px) with a panel on mobile, as today.
- **Shop pages** (Pack 2): one layout, styled by the theme tokens (part C). Product grid of 2 columns on mobile, 3 or 4 on desktop, image ratio from `productRatio` (food 1:1, fashion 3:4, tourism 16:9, others 4:3), name in the heading font, price in bold; category pages with chips; the product page as picture and details side by side (stacked on mobile); the cart and order form on a card of `--site-surface-alt`. The cart button and stock messages keep their current behavior.

## Placeholder illustration (decision `site-placeholder`)

`EditorialSvg.tsx` is replaced by a `SiteIllustration` that draws the theme's motif in the palette (accent and primary at low opacity on the tinted surface). Deterministic (seeded by the section id, so it doesn't change between renders), `aria-hidden`, no text. It fills the same box as the picture would, with the theme's image corners.

## Role of the step 4 style (decision `site-style-role`)

The style (moderne, éditorial, chaleureux, minimaliste) doesn't change the theme. It guides the AI's texts and its choice of variants, and the stub uses the same table so both behave alike:

| Style | hero | about | services | contact | footer |
|---|---|---|---|---|---|
| moderne | split | split | cards | split | columns |
| éditorial | centered | stacked | list | stacked | simple |
| chaleureux | split | split | cards | stacked | columns |
| minimaliste | centered | stacked | list | split | simple |

Gemini gets it as a suggestion ("préfère…"), and may deviate when the content fits another layout better (a `list` services section for a 10-item price list, `cards` for 3 services). The stub follows the table exactly.

## Step 6 editor

- **Thème du site**: 10 tiles (label from `SECTOR_LABELS`, the two fonts in a sample « Aa », a swatch of the surfaces), the sector's own marked « Recommandé ». Choosing one calls `PATCH /api/sites/:id/theme`; choosing the recommended one sends `null`.
- **Mise en page** per section: a two-option segmented control (French labels: « Image à côté » / « Centré » (the hero's, removed on 2026-12-10 with `split`, decision `lina-hero-banner`: a type with one layout has no control), « Côte à côte » / « Empilé », « Cartes » / « Liste », « Côte à côte » / « Empilé », « Simple » / « Colonnes »), saved with `PATCH /api/sites/:id/sections/:sectionId` `{ variant }` through the step 08 autosave.
- Changes show at once in the preview; they stay in draft until « Republier » (decision `publish-model`).

## Checks (parts B and D)

Every theme × both widths (375 and 1280 px): no horizontal overflow, tap targets ≥ 44 px, text ≥ 12 px, axe with no serious or critical violation, keyboard focus visible in the theme's colors. Unit test: for every theme, a pale palette made renderable reaches 4.5:1 on both surfaces. An old snapshot (no sector, theme or variant) renders with the activity's sector and the default variants.

---

# Étape 38 (T072): the new look, as HTML + CSS templates

Written on 2026-12-07 for step 38 (part A). Step 35's look was rejected by the user (decision `site-redesign`). The new look follows the user's reference site « Boutique Lina » (`docs/reference-sites/`, decision `redesign-references`), and the rendering moves from React components to **HTML + CSS files with markers** (decision `standard-templates-html`): one skeleton shared by the 10 sectors, one CSS file per sector (decision `redesign-scope`), no Bootstrap or jQuery (decision `template-libs`). Sections 1–9 above stay as the record of step 35; where they disagree with this part, this part wins.

## What the reference gives (study of 2026-12-07)

Screens taken with Playwright at 375 and 1280 px (home, about, contact, category, product). What to take, as layout and style only: never Lina's name, texts, photos (Unsplash URLs), the Tunisian market details (TND, cash on delivery, governorates), nor its account, login, quick view, size guide, newsletter, search or brand carousel, which have no counterpart in our plan.

| Element | In the reference | What our templates take |
|---|---|---|
| Overall feel | Minimal fashion house: black ink on white, warm beige surfaces, hairlines instead of shadows, lots of air, small corners (2–4 px) | The same calm, editorial base for every sector; the sector CSS changes fonts, surfaces, corners and accents |
| Announcement bar | A thin black band (12 px text, 0.05em tracking) over the header with one centered message | Kept as an optional band: the phone number and city from the plan's contact section; hidden when there is none. No invented business facts |
| Header | White, sticky, 1 px bottom hairline (a soft shadow once scrolled), 72 px tall; wordmark logo left (uppercase, wide tracking), navigation centered in uppercase 0.875 rem with 0.08em tracking and a 2 px underline on the current item, icons right (cart with a count badge). Mobile: menu button left, logo centered, icons right, a panel sliding from the left | Kept as **the one header** of every sector (step 35's `header` token `bar` / `centered` is dropped). The logo picture when there is one, else the business name as the wordmark. Navigation = the page's sections (Accueil, À propos, Services, Contact) and « Boutique » for Pack 2; panel = `data-sf="menu"` |
| Hero | Full-bleed photo, 75 vh (540 px on mobile), dark gradient from the left (from the top on mobile), content left-aligned in the container: a small light chip, an uppercase eyebrow (0.8125 rem, 0.2em tracking), a large light-weight title (2.25 → 3.5 → 3.75 rem, weight 400, line height 1.15), the subtitle, a solid light button and an outline light button; 3 slides with bar indicators (32 × 4 px) and round arrows | The `centered` variant becomes this banner (one slide: our plan has one hero picture; the slider stays in the library for the shop selection). The arrows overlap the text at 375 px in the reference: ours have none on mobile |
| Section heading | Eyebrow (uppercase, 0.2em tracking, muted) + h2 (≈ 2 rem, weight 600–700, −0.02em) + a muted intro; centered above grids, left-aligned with an action link on the right above carousels | The heading pattern of every section; the eyebrow is a fixed French label per section type (« Notre histoire », « Nos services », « Nous contacter »…), not plan content |
| Surfaces | White and warm off-white (`#faf8f5`, `#f5f2eb`) alternating, 1 px hairlines between bands | Sections alternate `--sf-surface` and `--sf-surface-alt`, with hairlines |
| Reassurance tiles | 3 bordered boxes, a line icon, an uppercase tracked title, muted text, centered | The hero's highlights (both variants) |
| About page | A beige title band with breadcrumb; then picture beside the text: eyebrow, bold h2, muted paragraphs (line height 1.7), a pull quote with a 2 px left rule in italic serif | The `split` about; the values as a list with hairlines (the first one can take the pull-quote style) |
| Contact page | Left: details as beige cards (40 px white icon box, uppercase label, bold value, muted note); right: the form in a bordered white card (48 px padding), bold small labels, 48 px fields with 1 px borders and square corners | The `split` contact, with the platform's contact form |
| Product card | 3:4 picture, badges top-left, two buttons appearing at the bottom on hover, then category (uppercase, small, muted), name, price (sale in red with the old price struck), color dots | The shop grid (part E) and the services `cards` style (without picture: a number « 01 », title, text, price chip) |
| Buttons | Uppercase 0.875 rem, 0.08em tracking, 12 × 28 px padding, 2 px corners; solid black or black outline, inverting on hover | The base button; the sector sets the corners and whether the label is uppercase |
| Footer | Off-white band, up to 5 columns with uppercase tracked titles, muted links, round 36 px social buttons, a hairline, then the copyright left and small info right | The `columns` footer: name and footer text, the sections, the contact details, then the legal links and the copyright. `simple`: one centered block |
| Motion | 0.25 s `cubic-bezier(0.16, 1, 0.3, 1)`, a shadow on the scrolled header, soft reveal of sections | `data-sf="reveal"`, nothing with `prefers-reduced-motion` |
| Mobile | One column, full-width buttons in the hero, 44 px toggles | Same; tap targets ≥ 44 px, text ≥ 12 px (checks of step 18) |

## Files and format

```
shared/templates/classic/   one folder per template (decision `template-folders`); `classic` is the first,
                            from the reference; step 42 adds others next to it
  site.html          the skeleton: <head> slots, announcement bar, header, {{> sections}}, footer, and one
                     {{#define <type>}}…{{/define}} block per section type, with its variants inside
  base.css           layout, components and states, all through the --sf-* variables (from the reference's CSS)
  themes/<theme>.css one per sector: sets the --sf-* variables, plus a few sector rules (image shapes, motif)
  themes/<theme>.json label, the two fonts, the swatches (for the « Design » tab tiles)
  shop-*.html        the shop pages (part E)
```

Code reaches a template through its id (`DEFAULT_TEMPLATE = 'classic'` until step 42 adds a `template` field to the plan and the « Modèle » choice), never through a fixed path. A build script turns these files into a generated TypeScript module of `shared` (strings), so the server, the Vite preview and Jest import them the same way; the files stay plain HTML and CSS for editing. Step 37's custom designs use **the same format** (one `index.html` with its `define` blocks + one `style.css`), stored per site under `DATA_DIR` instead of in the repo.

### Markers (`shared/src/template.ts`)

A small engine written for us (no dependency), a strict subset of Mustache:

| Marker | Meaning |
|---|---|
| `{{site.name}}`, `{{hero.title}}`, `{{this.title}}` | A value from the view built from the plan; always HTML-escaped (quotes too, so it is safe in attributes). No raw-HTML marker exists |
| `{{url hero.image}}` | A URL attribute: only our own files (`/api/…`) and `https:` pictures pass; anything else (`javascript:`, `data:`) gives an empty string |
| `{{#if about.image}}…{{else}}…{{/if}}` | Condition on a present, non-empty value |
| `{{#each hero.highlights}}…{{/each}}` | Loop, with `{{this.…}}` and `{{@index}}` / `{{@number}}` (« 01 ») |
| `{{#define hero}}…{{/define}}` | The block of a section type, rendered for each section of that type |
| `{{#variant split}}…{{/variant}}` | Inside a `define`: kept only for the section's variant |
| `{{> sections}}` | The page's sections, in plan order |
| `{{> contact-form}}`, `{{> cart}}`, `{{> shop-selection}}`, `{{> placeholder}}` | Platform parts, filled by the platform's own code, never by the template (the form, the cart button, the shop block, the illustration when there is no picture) |

Unknown markers and unknown variants are errors (caught by the unit tests for the standard templates, and by the server's checks for step 37's files). The view is built from the plan by one shared function (`planToTemplateView()`), with the French labels (eyebrows, navigation, legal links) in it.

### Variables

Palette (from the logo or Step 6, made renderable by the contrast rule, moved to `shared/`): `--sf-primary`, `--sf-secondary`, `--sf-accent`, `--sf-on-primary`. Sector: `--sf-font-heading`, `--sf-font-body`, `--sf-heading-weight`, `--sf-heading-tracking`, `--sf-heading-case`, `--sf-ink`, `--sf-ink-muted`, `--sf-surface`, `--sf-surface-alt`, `--sf-border`, `--sf-band`, `--sf-on-band`, `--sf-radius`, `--sf-radius-button`, `--sf-radius-image`, `--sf-button-case`, `--sf-button-tracking`, `--sf-space`, `--sf-shadow`. The contrast rule of section « Contrast rule (T025) » stays: palette colors are checked against the darker of the two surfaces.

## The sectors in the new look

The base is the reference's (white and warm off-white, hairlines, small corners, uppercase tracked navigation and buttons, a light-weight large hero title). Each sector keeps step 35's self-hosted font pairing (table « The 10 themes ») and its character through a few variables; parts B and D tune the values on screen.

| Theme | Changes from the base |
|---|---|
| `fashion` | Closest to the reference: white / `#faf8f5`, 0–2 px corners, uppercase headings with tracking, tall 3:4 pictures |
| `food` | Cream surfaces, 8 px corners, pill buttons kept lowercase, rounded pictures, warmer ink |
| `craft` | 2 px corners, heavy headings, a thick accent rule beside pictures, stone off-white |
| `beauty` | Blush off-white, arch-topped pictures, soft 12 px corners, lowercase buttons |
| `advisory` | Plain white / slate off-white, 4 px corners, no uppercase headings, 16:10 pictures |
| `health` | Mint off-white, 12 px corners, large readable body text, calm |
| `sport` | Dark band for the hero and footer, uppercase condensed headings, a diagonal cut on the hero picture |
| `tourism` | Sand off-white, wide 16:9 pictures, larger section spacing |
| `auto` | Dark band, condensed uppercase headings, an angled accent corner on pictures |
| `general` | The base as is, with 6 px corners |

## Section variants in the new look

Same ids as step 35 (`SECTION_VARIANTS`), so saved plans and snapshots keep working; only the « Design » tab's labels may change.

| Section | Variant 1 (default) | Variant 2 |
|---|---|---|
| hero | `split`: text on the off-white surface on one side (eyebrow, title, subtitle, buttons), the picture full height on the other; stacked on mobile, picture first. **Retired on 2026-12-10** (decision `lina-hero-banner`): saved `split` heroes render as the banner | `centered`, **the only hero layout since 2026-12-10**: the reference's full-bleed banner (picture, gradient, left-aligned content, white text, white and outlined white buttons, white bar dots); without a picture, the sector's dark band with its motif faint on top, same white text |
| highlights (in the hero) | The reassurance tiles, under the hero, on a hairline band | Same |
| about | `split`: the reference's about (picture beside the text, values with hairlines, the first as a pull quote) | `stacked`: centered narrow heading and story, a wide picture, values as tiles |
| services | `cards`: bordered cards « 01 », title, text, price chip, 1 / 2 / 3 columns | `list`: a price list, one row per item, hairlines, price right-aligned |
| contact | `split`: the reference's contact (detail cards left, form card right) | `stacked`: detail tiles in a row, the form centered under them |
| footer | `simple`: one centered block (name, text, legal links, copyright) | `columns`: the reference's footer |

**No photo**: the platform's `{{> placeholder}}` draws step 35's motif of the sector (ported from `SiteIllustration.tsx` to a string function in `shared/`) in the palette, deterministic per section, `aria-hidden`, in the picture's box and shape. Never a grey box.

## Platform library (`data-sf`)

Vanilla TypeScript, its own Vite entry (`frontend/src/site-runtime/`), served with the site's assets; the only script on a generated page. `data-sf="menu"` (mobile panel, Escape, focus trap, `aria-expanded`), `"slider"` (arrows ≥ 44 px, swipe, indicators, pauses on hover and focus, none with reduced motion), `"reveal"`, `"accordion"`, `"header"` (shadow once scrolled), `"contact-form"` (posts to the existing contact route, French messages), and for Pack 2 the cart and order form (part E). In the Step 6 preview the library runs in preview mode: the form sends nothing, links don't leave the frame.

## Rendering flow

- **Published site**: `GET /` on `<sub>.<base>` → the resolver → the snapshot → `renderSitePage()` (shared) → a complete HTML page: `<title>`, description and Open Graph from the plan, the theme's font CSS and the site CSS (base + theme) linked or inlined, the palette variables, the filled template, the runtime script. A strict Content-Security-Policy on these pages (scripts from our own origin only). Vite's dev middleware (`vite.public-site.ts`) does the same, so dev and production match. « Site introuvable » unchanged.
- **Step 6 preview**: the same `renderSitePage()` on the current (autosaved) plan, in an `<iframe sandbox="allow-scripts allow-same-origin allow-forms" srcdoc>` (`SitePreviewFrame.tsx`; same origin so the runtime and fonts load from the builder without CORS and the scroll is kept; safe because the only script is our runtime and every value is escaped), at the frame's width (so the mobile layout shows in the mobile preview). The `<main>` HTML is the published page's.
- **Old snapshots**: any plan v2 renders: `resolvePlanDesign()` fills the sector, theme and variants first, as today.
- **Pack 2 shop** (decision `shop-rendering` (a), part E): server-rendered pages with real URLs, `/boutique`, `/categorie/<slug>`, `/produit/<id>`, `/panier` (`parseSitePath()`, filters `?q=&tri=&stock=`), live prices and stock (`PublicSiteResolver.catalogueOf()`), the « Sélection boutique » slider after the hero on the home page; the cart (`localStorage`, same key as before) and the order form are in the runtime (`shop.ts`) and post to the existing order route. In the Step 6 frame the shop is browsable (the runtime posts `sf-preview-navigate` to the builder, which re-renders that path) and the order form sends nothing.
- **Result** (part F, 2026-12-08): the React rendering of the generated sites (`GeneratedSiteView.tsx`, the section components, `themes.ts`, the `.site-*` CSS, the public React bundle) is gone; the 10 themes are `shared/templates/classic/themes/<theme>.css` + `.json`. Checks: shared tests (contrast of every theme, every variant, hostile text, old snapshots), backend publishing e2e (page, CSP, CSS, shop pages), `e2e/themes.spec.ts`, the design checklist items and the stub screens `e2e/.baseline/after-step-38/stub/`.

## Part G: Lina's layout, side by side (study of 2026-12-08)

After the first close the user found the shop pages too far from « Boutique Lina » (decision `lina-layout-match`): the **layout** follows Lina's pages, each sector keeps its fonts, colours and corners. Screens: `npx tsx e2e/lina-38.ts [--themes]` renders our shop pages with a sample catalogue (Unsplash test photos, screens only) next to the reference's `category`, `product`, `cart` and `index` at 375 and 1280 px, with overflow and axe checks, into `e2e/.output/lina-38/index.html`.

| Page | Lina | Ours before part G | What our data allows → done / planned |
|---|---|---|---|
| Listing | Page band (beige, border): breadcrumb « Accueil / Boutique / … » in capitals, title, intro, « Affichage de **12** produits » on the right | Breadcrumb from « Boutique », big title on white, a count above the grid | **Part G**: the same band (`.sf-pageband`, `--sf-surface-alt`), « Accueil » crumb, the count on the right |
| Listing | Toolbar: « Filtrer par critères » left (≥ 992 px), « Filtres » button opening an off-canvas panel (< 992 px), « Trier par : » select on the right | One filter form (search, sort, stock, « Filtrer ») above the grid | **Part G**: the toolbar; the sort select joins the sidebar form (`form="sf-filters"`, `{{> shop-sort}}`); the sidebar is a drawer under 992 px (`data-sf="drawer"`, focus trap, Escape, a dialog only while open) |
| Listing | Sidebar card « Filtres » + « Réinitialiser »: Catégories with counts, Tailles, Couleurs, Prix, « En stock uniquement » | Subcategory chips, no category list | **Part G**: Catégories with counts (« Tous les produits », level 1, subcategories indented, the current one marked), Rechercher, Disponibilité. Sizes and colours are product variants (out of scope); price ranges left out (small catalogues, and the sort covers it) |
| Listing | « Filtres actifs : » pills with × and « Effacer tout »; « Tous les produits affichés » when none | « réinitialisez les filtres » only on an empty result | **Part G**: the pills (category, search, en stock), each a link without that filter, « Tout effacer » |
| Listing | Grid 3 columns beside the sidebar, 2 on mobile; pagination | 2 / 3 / 4 columns, no sidebar | **Part G**: 3 / 2 columns. No pagination (small catalogues; noted for later) |
| Listing | `/boutique` lists every product | `/boutique` listed category cards | **Part G**: `/boutique` is the listing of every product; the category cards go to the home page (part H, « Explorez par catégorie ») |
| Card | Picture 3:4, badges top left (« -20% » red, « NOUVEAU » black, « COUP DE CŒUR »…), second photo on hover, « Aperçu » + « + Ajouter » on the picture (hover on desktop, always on touch), category, name, sale price red + old price struck, colour dots | « PROMO » badge, stock line under the price | **Part G**: « -NN % » (from the old price, primary colour), « Nouveau » for 30 days after creation (decision `lina-new-badge`, band colour), « Épuisé » when sold out, second photo on hover, quick « + Ajouter » (`{{> quick-add}}`, one article, a toast; hidden when sold out), sale price in the primary colour. No « Aperçu » (quick view), no colour dots (variants), no free badges like « Coup de cœur » (no such product field) |
| Product | Breadcrumb band, gallery with thumbnails, category eyebrow + ref, title, price + « Économisez », payment note, sizes / colours, quantity + « Ajouter au panier », stock line, accordion (description, matière, livraison), « Vous aimerez aussi » | Breadcrumb, gallery, title, price, stock, description, quantity + add | **Part H** |
| Cart | Band « Accueil / Panier », title + count + « Continuer mes achats », free-delivery bar, line table, sticky « Résumé de la commande » card, reassurance list, « Vous pourriez aussi aimer » | Lines and the order form one under the other | **Part H** (no free-delivery threshold or promo code: no such data) |
| Checkout, confirmation | Bordered section cards, summary card, the confirmation's summary blocks and steps | Order form under the cart, confirmation text | **Part H** |
| Home | Hero slider, « Explorez par catégorie », « Nos essentiels » grid, header « Boutique » dropdown, 5-column footer | Hero, « Sélection boutique » slider, plain header, footer | **Part H** |
| About (showcase) | `about.html`: page band « Notre Histoire » centred; picture + eyebrow, heading, paragraphs, a quote with a dark left rule; a reversed block on the beige surface with two small value cards; « Pourquoi choisir … ? » 3 centred cards with an icon; a dark call-to-action band with two buttons | One about section (split or stacked): picture, eyebrow, heading, text, the highlights as a ruled list (the first one as a quote with an accent rule) | **Part H**: the highlights as Lina's value cards / centred icon cards where the variant allows; a call-to-action band before the footer from the plan's hero buttons (no new plan field). The plan has one about text, so no second block |
| Contact (showcase) | `contact.html`: breadcrumb band, centred eyebrow + title + intro; left: a label chip, a heading, text, info cards with an icon box (phone, WhatsApp, e-mail, address), a delivery-times box; right: a bordered form card with a title and intro; FAQ accordion; a 4-item reassurance strip before a dark footer | Split: eyebrow, title, intro, info cards with an icon box (address, phone, e-mail, hours); a bordered form card « Écrivez-nous » | Already close. **Part H**: the form card's intro line, the centred heading of the stacked variant; no FAQ, WhatsApp or delivery times (no such data) |
| Footer (both packs) | 5 columns (Boutique, Aide, Informations, Suivez-nous, Newsletter) or the contact page's dark 4 columns (brand + text + socials, links, links, contact); bottom bar with copyright and payment notes | Columns: brand + tagline, Navigation, Contact, Horaires; or simple centred | **Part H**: Lina's column layout and bottom bar with our data (brand, navigation, the shop's categories on Pack 2, contact, hours); no newsletter or social links (no such data) |

The card markup lives once, in the template's `{{#define product-card}}` fragment (new in the engine: `{{> name}}` renders the template's own define when no platform part has that name), used by the listing and the home slider.

## Parts I–O: the rest of Lina, and the final comparison

- **Pages** (T082, part I): Accueil, `/a-propos`, `/services`, `/contact` as separate pages with Lina's page band, on both packs; the reassurance strip (`plan.reassurance`, the sector's fixed set when absent) and the social links (business info, `shared/src/socials.ts`) in the footer and on `/contact`.
- **Information pages** (T081, part J): `/mentions-legales` (`plan.legal`, « à compléter » for missing fields) and `/faq` (`plan.faq`, absent when empty) as Lina's `legal.html` and `faq.html`; the header's search window (`data-sf="search"`, a GET form to `/boutique?q=`) and slide-out mini-cart (`data-sf="mini-cart"`).
- **Customer accounts** (T080, parts K–L): `/connexion` and `/compte` as Lina's `login.html` and `account.html`, shells filled by the runtime from `/api/public/sites/:id/account/…`.
- **Quick view** (part M): the cards' « Aperçu » and Lina's `#quickViewModal` (`data-sf="quick-view"`), without sizes, colours, SKU or size guide.
- **Quick add** (part P, decision `lina-quick-add`): the cards' « + Ajouter » opens Lina's `#quickAddModal` « Choix des options » (`data-sf="quick-add"`: thumbnail, name, price, quantity; no sizes or colours), and every add opens the mini-cart, as Lina's `openMiniCart()`.
- **Hero carousel** (part Q, decision `lina-hero-slides`): Lina's `#heroCarousel` on both packs and both hero variants, 1 to 3 slides (the hero's own fields are slide 1, `extraSlides` the others; the AI writes 3, the owner edits, adds, deletes and gives each its photo in Step 6; a slide without a photo shows the theme's motif). The runtime's `slider` with `data-sf-loop` (arrows go round) on a scroll-snap track; round white arrows, bar dots on a dark pill; one slide: no arrows, no dots. No autoplay (WCAG 2.2.2), unlike Lina's 5.5 s rotation.
- **Pack 2 home** (part N): « Nouveautés par rayon » (`data-sf="tabs"`, one tab per level-1 category) and the partner brands carousel (`plan.brands`).
- **Comparison** (part O): `npx tsx e2e/lina-38.ts --themes --pages --info` renders every page with a sample catalogue next to Lina's (listing, product, cart, order, confirmation, home, about, services, contact, legal, FAQ, search window, mini-cart, quick view, « + Ajouter » window, the mini-cart after an add, login, account) at 375 and 1280 px, with overflow and axe checks, into `e2e/.output/lina-38/index.html`. Lina's search, mini-cart and quick view are opened through its own Bootstrap script.

# Étape 37 (T071): custom designs written by the AI

A custom design is a **whole independent design** for one site (decision `design-full`), not an overlay on `classic`: one `index.html` with the page skeleton and every `define` block of both packs (the same markers and blocks as the standard template, checked by `checkDesignTemplate()`) and one `style.css`, rendered by `renderSitePage({ design })` over the platform's behaviour-only CSS, with no standard template and no theme under it. The platform's parts (contact form, cart, order and account forms, `data-sf` behaviours) are kept as they are; the AI writes their look only. Cleaning (`shared/src/design-files.ts`) allowlists tags, attributes, classes and CSS: no script, no external address, no class of the standard template, fonts only from the self-hosted list. Each section's layout still reaches a design as `data-sf-variant`.

- **Quality**: before a design is offered, every page a visitor can reach is opened in headless Chromium at 375 and 1280 px (no overflow, targets ≥ 44 px, text ≥ 12 px, no serious or critical axe violation, the platform parts visible); a failing design gets one retry, then is refused and not counted.
- **Stub**: three hand-made designs, « kiosque », « nuit » and « bloc » (`backend/src/designs/stub/`), each of a different structure, given in turn; they are the reference for what a design must cover.
- **Gemini**: 3 calls per design (skeleton and design system; showcase and shop blocks; cart, order, account, legal, FAQ and not-found blocks). A showcase design gets bare shop blocks, so a site switched to Pack 2 should get a new design. Real designs reviewed with the user: step 43.
- **Checks**: `e2e/custom-designs.spec.ts` (the stub's 3 designs on every page of both packs), `e2e/design-tab.spec.ts`, checklist items 10.5 to 10.9.

# Étape 43: real Gemini designs, reviewed with the user

The real model (`gemini-4-hydrogen`, decision `design-model`) wrote one design for each of the 4 fictional food businesses of `e2e/gemini-designs-37.ts` (3 showcase sites, 1 Pack 2 shop); the user approved them on 2026-12-12 (decision `gemini-designs-approval`). Screens of every page at 375 and 1280 px: `e2e/.baseline/after-step-37/gemini/index.html`.

- **What the prompt asks** (`backend/src/designs/gemini/design-prompt.ts`, unchanged by step 43): a senior web designer writes the whole design in 3 calls from the neutral contract of each call's blocks (markers and platform parts only, no layout, no Lina markup), with `dz-` classes, the example sheet of the platform parts' `sf-` classes to restyle (now including the placeholder's `.sf-ph__…` parts), the brand colours only through `var(--sf-primary…)`, AA contrast, 44 px targets, 12 px minimum text, 16 px side margins, a footer grid from 768 px, the self-hosted fonts, and one **layout direction** out of 6 (éditorial, plein cadre, écran partagé, minimal aéré, bandeaux de couleur, magazine). The client's brief wins over the direction.
- **Direction rotation** (T087): the direction was a hash of the site id modulo 6, and 3 of the 4 test sites drew the same one. It is now the count of designs already requested for sites of the same sector (`directionIndex`), so a sector's consecutive requests go round the 6 directions.
- **What the real designs look like**: clean, professional, readable; each follows its direction closely (split hero; a card over a full-width hero with a 2-column numbered list; a dark bistro look with the logo centred above the menu, as the client's brief asked; a full-bleed hero over the shop blocks). All passed the server's browser checks on every page. What stays common: the section order and contents come from the plan, and the top bar, reassurance strip and footer columns come from the contract's skeleton, so the designs differ in composition and style, not in structure. Known limit: a long business name wraps onto several lines in a 375 px header full of icons.
- **Platform fix** (T086): under a custom design no CSS styled the platform's inline SVGs, and an unfilled SVG shape is black (black image boxes, filled icons). `platform.css` now gives the placeholder and every platform icon (`sf-svg`, `sf-icon`) a zero-specificity default in `currentColor`; a design's own SVGs keep their fills.
- **Time and tokens**: 180–340 s a design through the API (3 calls of about 45–110 s, plus the browser checks, and a repair call when the checks fail: 2 attempts was common); the probe's Pack 2 design took 233 s, about 56k tokens in, 44k out and 31k of thinking (≈ 130k in all; 40 kB of HTML and 70 kB of CSS). About 4–6 requests a design with retries and the repair call: the free tier's **20 requests a day per project** for this model gives 3–4 designs a day, not the 5–6 first estimated; production needs the paid tier.
- **Messages for the repair call**: a small target with no class, id or label is now named after its nearest ancestor that has one, with its text (`div.dz-notfound a "Accueil" (43 × 44 px)`), since « a (43 × 44 px) » alone was never fixed.

## Part B: a modern « soft & premium » look (2026-12-13)

After approving part A the user found the designs « not modern » (the « + Ajouter » window: no dimmed backdrop, stuck under the header, flat, a full-width quantity field). Gemini copied the neutral example sheet of the platform parts almost line for line, and the prompt only said « moderne, sobre et professionnel ». Decision `design-modern-style`: rounded corners of 12–24 px, soft layered shadows, generous white space, a blurred translucent header and window backdrops, smooth hover and entrance animations, pill buttons and badges. No AI Studio reference (decision `ai-studio-reference`).

- **Entrance effects** (`data-sf-anim`, next to `data-sf="reveal"`): `fade-up` (default), `fade`, `slide-left`, `slide-right`, `zoom`, `stagger` (the children one after another, numbered `--sf-i` by the runtime, at most 8 steps of 90 ms). All CSS in `shared/templates/platform.css`; the runtime only adds the classes below the first screen, never under reduced motion, so a page without the script shows everything. The cleaning keeps only these values (`DESIGN_ANIMATIONS`). A slide never widens the page (`overflow-x: clip` on the body while a reveal exists). The server's browser checks now run under reduced motion, which ends every transition and animation at once (delays included), so a half-faded element can't fail a check.
- **Example sheet** (`STUB_PARTS_SECTIONS`, `backend/src/designs/stub/stub-parts.ts`), rewritten: windows on a backdrop of `--sf-ink` at 45 % with a 6 px blur; the search as a top sheet with a 56 px field; the mini-cart as a full-height drawer on the right; the quick view, quick add and dialogs centred (`margin: auto` in a grid, so a tall one scrolls instead of being cut off) and a bottom sheet under 576 px; entrance keyframes only under `prefers-reduced-motion: no-preference`; a compact pill quantity stepper, never full width; buttons with a hover lift and shadow (no colour change, so a pale primary keeps its contrast), fields with a soft focus halo, boxes with a soft layered shadow. Radii stay the design's variables, so the stub « bloc » keeps its square look.
- **Prompt** (« LE DESIGN »): a concrete checklist of those traits (radii, pills, layered shadows with `color-mix`, an 8 px spacing scale, a sticky translucent header, 150–250 ms transitions, card lift or image zoom, at least three varied entrances, the windows, the focus halo, nothing like Lina); the example sheet is « un minimum à dépasser, pas un modèle à recopier ». The 6 layout directions are unchanged.
- **Screens of the windows**: `e2e/gemini-designs-37.ts --screens` now also opens each window by clicking its opener and screens it (mobile menu at 375 on every site; Pack 2: search, quick view, quick add, filters drawer at 375, mini-cart after an add). `--out=<name>` keeps a set apart (the « before » set is `e2e/.output/gemini-37/before-43b/`). `e2e/custom-designs.spec.ts` audits the stub designs' quick add, quick view and mini-cart windows, and checks the entrances.
- **Real designs** (2026-12-13, approved by the user, decision `gemini-designs-modern-approval`): the probe passed every call at the first try in 257 s (≈ 62k tokens in, 45k out, 29k thinking); through the API site 1 (showcase) took 223 s and site 4 (Pack 2) 355 s, 2 attempts each. They follow the checklist: rounded cards, pill buttons, soft shadows, varied entrances, windows on a blurred backdrop. Known limit: site 4's footer stays in one column at 1280 px. Designs made before part B keep their CSS; the new look comes with each new design.

# Étape 44: custom designs at scale

Hundreds of shops of one sector must not draw the same custom design (T087 went round only 6 directions). Built with the stub generator and the scripted Gemini client; the real-model checks moved to step 46 because `gemini-4-hydrogen` answered only 503 / 504 on 2026-12-14 (decision `design-scale-gemini-later`).

- **Layout recipes** (T088, `shared/src/design-recipe.ts`): 6 axes (header, hero, cards, section rhythm, shapes, mood), 5,760 combinations, each with French labels and prompt lines. `pickDesignRecipe()` takes the combination farthest from every recipe already used by ready or in-progress designs of the same sector and pack (a BFS over the combinations, 20 neighbours each), then the least used values, the least recent, a hash of the site id; a site never gets one of its own earlier recipes while others remain. On 1,000 picks the nearest earlier design differs on ≥ 3 axes up to the 112th, ≥ 2 up to the 766th, and never on 0. Failed requests keep their recipe but never count. The pick runs under a PostgreSQL advisory lock per sector and pack, so concurrent requests get different recipes. Stored in `SiteDesign.recipe`.
- **Prompt**: « Recette de mise en page de ce site » with the recipe's lines replaces the 6 directions; the « soft & premium » corner rule defers to the recipe's shapes, the mood decides light, dark or colour, the sticky header allows the side menu. The stub ignores the recipe.
- **Working parts by the AI** (T089): not built (decision `design-parts-by-ai`); the platform keeps the parts' HTML and the runtime.
- **A design at creation** (T090): Step 5 offers « Design standard » / « Design sur mesure par l'IA » (the AI choice pre-selected) before the first plan only; the custom choice generates the plan, then requests a design, with a waiting panel, a ready line, and the standard design plus a French reason when Gemini is busy or the limits are used. After the plan, Step 5 names the design and points to the « Design » tab.
- **Longer brief** (T090): up to 2,000 characters, with 4 example prompts (`DESIGN_BRIEF_EXAMPLES`), in the Design tab and Step 5 (`DesignBriefField`). The prompt quotes the brief as data that cannot change any rule (`<` `>` become ‹ ›); a Jest test shows that a brief asking for a script, an outside image and an `@import` leaves no trace in the saved files.
- **Checks** (stub): `npm run lint`, `npm test` (526 backend tests), `npm test -w shared` (217), `npm run e2e` (22, with `e2e/design-at-creation.spec.ts`), all green on 2026-12-14.

# Étape 51 (T102): Modèles de sections

The user's 20 section models (`docs/section-models/<type>.<name>/`, made in another Claude account) were first planned as layouts of the standard template `classic` (parts A and B); after part B the user moved them to the **custom design** (decisions `section-models-design`, `section-models-standard`, see « Where the models ended up » at the end). Decisions `section-models-features` (the `features.*` models are layouts of **services**), `section-models-picker` (miniature tiles in the « Design » tab), `section-models-ai` (generation picks hero and services layouts only among the new models, Gemini first, then the server by style, sector and site id), `section-models-hero-slides` (the hero models show the 3 slides).

## Modèles de sections (étape 51): inventory (2026-12-17)

**What a model is made of.** Each folder holds one React component `index.tsx` (one `import { useId } from "react"`, no state, no effect, no script, no external font, image, CDN or URL) styled with Tailwind v4 classes, and a `manifest.json` (`id`, `type`, French `name` and `description`, `packs`, `styles`, `sectors`, `slots` with maximum lengths). The colours, fonts and radius come from CSS variables, mapped to the theme's:

| Model variable | Theme variable |
|---|---|
| `--color-primary` / `--color-secondary` / `--color-accent` | `--sf-primary` / `--sf-secondary` / `--sf-accent` (the site's palette, after the contrast rule) |
| `--color-background` | `--sf-surface` |
| `--color-surface` | `--sf-surface-alt` |
| `--color-text` / `--color-text-muted` | `--sf-ink` / `--sf-ink-muted` |
| `--font-heading` / `--font-body` | `--sf-font-heading` / `--sf-font-body` |
| `--radius` | `--sf-radius` |

**Content.** Hero models take `title`, `subtitle`, `ctaLabel`, `ctaTarget`, `imageUrl`: the hero slide's title, subtitle, button and photo (`ctaTarget` becomes the platform's `ctaHref`). Every hero model also keeps what the banner shows and the models don't have a slot for: the eyebrow (`site.tagline`), the second button « Découvrir » and the highlights strip under the hero. Features models take `title`, `subtitle`, `items[]` (`title`, `description`, `imageUrl?`, at most 6): the services' title, intro and items; the services' eyebrow, price hint (`priceHint`, as the chip) and « Voir toutes nos prestations » are kept; all the items are shown (a services section has up to 12; the models cut at 6). **Services items have no picture**, so the models' no-picture art is what shows (see the open question below).

**Behaviour.** None needs JavaScript: hover changes only (`transition`), no animation (nothing for `prefers-reduced-motion` beyond the hover transition). `features.horizontal-carousel` is a native scroll-snap row (`role="region"`, focusable, scrolls with the keyboard); `features.sticky-split` has a `position: sticky` heading at ≥ 1024 px. The hero's 3 slides (decision `section-models-hero-slides`) use the existing slider (`data-sf="slider"`) around each model's slide; on the light models the arrows and dots sit in a row under the slide (`.sf-hero--model`).

**Breakpoints.** Tailwind's `sm` 640, `md` 768, `lg` 1024 become the template's 576, 768 and 992.

| Model | Variant id | French label (proposed) | Fields used | Notes |
|---|---|---|---|---|
| hero.arch-showcase | `arch-showcase` | Arche | title, subtitle, ctaLabel, image | **Prototype, part A.** Photo in an arch with an accent outline, text on the right (centred on phones); gradient arch without a photo. |
| hero.bento-mosaic | `bento-mosaic` | Mosaïque bento | title, subtitle, ctaLabel, image | Tiles: text, a coloured action tile, the photo full height. |
| hero.centered-gradient | `centered-gradient` | Dégradé centré | title, subtitle, ctaLabel, image | Centred on a palette gradient, photo preview under it; blur decoration. Text on the gradient: contrast to check per palette. |
| hero.diagonal-split | `diagonal-split` | Diagonale | title, subtitle, ctaLabel, image | Text and photo split by a diagonal (`clip-path`) at ≥ 992 px. |
| hero.editorial-framed | `editorial-framed` | Éditorial encadré | title, subtitle, ctaLabel, image | Very large title full width above text + framed portrait. |
| hero.floating-card | `floating-card` | Carte flottante | title, subtitle, ctaLabel, image | Photo band behind a light card anchored bottom left. |
| hero.fullbleed-overlay | `fullbleed-overlay` | Plein écran voilé | title, subtitle, ctaLabel, image | Photo full width under a gradient veil, text bottom left (closest to today's banner). |
| hero.playful-blobs | `playful-blobs` | Formes ludiques | title, subtitle, ctaLabel, image | Tilted photo among coloured shapes, button with a hard shadow. |
| hero.split-image | `split-image` | Image à droite | title, subtitle, ctaLabel, image | Text left, framed photo on an offset block right. Not `split` (the retired hero layout of decision `lina-hero-banner`, still parsed). |
| hero.typo-minimal | `typo-minimal` | Typographie | title, subtitle, ctaLabel, image | Large type, a horizontal action bar, a panoramic photo strip at the bottom. |
| features.alternating-rows | `alternating-rows` | Rangées alternées | title, intro, items (title, description, priceHint) | **Prototype, part A.** Picture and text side by side, swapping every row; numbered gradient tile without a picture. Container 72 rem. |
| features.arch-gallery | `arch-gallery` | Galerie en arches | title, intro, items | Columns, each item under an arch medallion, centred text. |
| features.bento-asymmetric | `bento-asymmetric` | Bento asymétrique | title, intro, items | Tiles of different widths, the first on the primary colour (contrast to check). |
| features.cards-grid | `cards-grid` | Grille de cartes | title, intro, items | Cards on the surface with an accent bar and optional thumbnail. Not `cards` (the existing layout). |
| features.gradient-showcase | `gradient-showcase` | Vitrine dégradée | title, intro, items | Full-width palette gradient with translucent cards (contrast to check); blur. |
| features.horizontal-carousel | `horizontal-carousel` | Carrousel horizontal | title, intro, items | Native scroll-snap row, focusable region; no JS. |
| features.minimal-table | `minimal-table` | Tableau épuré | title, intro, items | Full-width rows with thin rules, no cards. Pack « VITRINE » only in the manifest. |
| features.numbered-steps | `numbered-steps` | Étapes numérotées | title, intro, items | Numbered steps joined by a line, vertical on phones. |
| features.playful-stickers | `playful-stickers` | Stickers ludiques | title, intro, items | Bordered cards with offset shadows, coloured dots, background shapes. |
| features.sticky-split | `sticky-split` | Colonne fixe | title, intro, items | Heading sticky on the left at ≥ 992 px, numbered list on the right. |

**Styles and sectors (for `section-models-ai`, part C).** The manifests use the styles `moderne`, `sobre`, `luxe`, `chaleureux`, `ludique` and their own sector names; the step 4 styles are `moderne`, `editorial`, `chaleureux`, `minimaliste`. Proposed mapping: `moderne` → moderne (+ ludique), `chaleureux` → chaleureux (+ ludique), `editorial` → luxe, `minimaliste` → sobre. Sectors: restaurant → food, mode → fashion, artisan → craft, beaute → beauty, conseil and immobilier → advisory, sante-bien-etre → health, commerce → general; `*` is every sector; sport, tourism and auto take the style's models with no sector filter.

**Prototype (part A).** `hero.arch-showcase` and `features.alternating-rows` in `classic` (`site.html`: the hero slide's `#variant` blocks, the services' `#variant alternating-rows`; `base.css`: « Section models (step 51) »). `npx tsx e2e/section-models-51.ts [--themes]` renders the originals (React server render + a Tailwind build of their classes, variables mapped as above) next to ours with the bakery (theme food) and the clothing shop (theme fashion), at 375 and 1280 px, into `e2e/.output/section-models-51/index.html`; with `--themes`, ours in the 10 themes. 104 screens on 2026-12-17: no overflow, no text under 12 px, no tap target under 44 px, no serious or critical axe violation. Deliberate differences: the theme's heading weight and case instead of the model's bold, the theme's buttons (`.sf-btn`, contrast-checked) instead of the model's.

## Where the models ended up (parts C to E, 2026-12-17)

- **Standard design unchanged.** `classic`, `SECTION_VARIANTS` and `STYLE_VARIANTS` are back to their state before step 51; Step 6 offers the same layouts as before. Part E rendered 640 pages (10 themes × 2 layouts × 8 pages × showcase and shop, with and without the new `model` and item picture fields) with `main`'s `shared` and this branch's: byte-identical.
- **Custom design.** The 20 models are platform files (`shared/templates/section-models.html`, `shared/templates/section-models/*.css`), self-contained (their own container, heading, buttons, slider rules, scoped `sf-sm-*` / `sf-hm-*` / `sf-fm-*`) and drawn with the design's variables (`--sm-*` = the design's `--sf-*` with fallbacks; `--sf-auto-ink`, `--sf-auto-ink-muted`, `--sf-auto-surface-alt` from `renderSitePage()` for a design that doesn't declare them). `customSiteTemplate()` puts their defines over the design's; only the two models a site uses add their CSS. The design contract and the Gemini skeleton call no longer ask for hero and services; the variables the models read are asked instead.
- **The choice.** `section.model` (hero, services) in the plan and the publish snapshot; a new design sets both (Gemini's one JSON call among `suitableSectionModels()`, else `pickSectionModels()` by type, style and site id); `defaultSectionModel(type, siteId)` when absent. Step 6: a radio group of miniature tiles per section under a custom design (`ModelPicker`), the old segmented picker under the standard design.
- **Labels** (`SECTION_MODEL_LABELS`, approved, decision `section-models-approval`): the « French label (proposed) » column above, as is.
- **Checks.** `e2e/section-models-51.ts` (600 screens: ours under « Design nu » and the 3 stubs next to the originals, 375 and 1280 px), `e2e/design-tab.spec.ts` (picker, keyboard, preview, reload, published site), `e2e/custom-designs.spec.ts` (every page of both packs under the stubs), checklist 10.10 and 10.11.


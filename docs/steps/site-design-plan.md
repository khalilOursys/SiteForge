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
- **Mise en page** per section: a two-option segmented control (French labels: « Image à côté » / « Centré », « Côte à côte » / « Empilé », « Cartes » / « Liste », « Côte à côte » / « Empilé », « Simple » / « Colonnes »), saved with `PATCH /api/sites/:id/sections/:sectionId` `{ variant }` through the step 08 autosave.
- Changes show at once in the preview; they stay in draft until « Republier » (decision `publish-model`).

## Checks (parts B and D)

Every theme × both widths (375 and 1280 px): no horizontal overflow, tap targets ≥ 44 px, text ≥ 12 px, axe with no serious or critical violation, keyboard focus visible in the theme's colors. Unit test: for every theme, a pale palette made renderable reaches 4.5:1 on both surfaces. An old snapshot (no sector, theme or variant) renders with the activity's sector and the default variants.

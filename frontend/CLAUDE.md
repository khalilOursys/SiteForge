# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Atelier Web is a front-end-only prototype of an AI website builder for small French businesses. It ships as **two parallel implementations of the same app** that share one `localStorage` schema, so a user can switch between them (top nav link) and keep the same account, sites, products, orders and cart:

- **React version** in `src/`, served at `/` (React 19 + TypeScript + Tailwind v4 + `motion/react`, built with Vite).
- **Vanilla version** in `vanilla/` (`index.html`, `styles.css`, `app.js`), served at `/vanilla/index.html`, with no framework and no build step. **Frozen** as an offline demo since step 01 (see below).

All UI text and generated site content are in **French**. Code, comments and identifiers are in English. The original product spec (French) is `docs/spec/01_product_spec_FR.pdf` at the repo root (no longer shipped in `public/`).

## Commands

This folder is the `@siteforge/frontend` npm workspace. Run `npm install` once at the repo root (one shared `package-lock.json`), then:

```bash
npm run dev       # Vite on http://localhost:3000 (React at /, vanilla at /vanilla/index.html)
npm run build     # vite build → dist/ (a custom plugin also copies vanilla/ and src/assets/ into dist/)
npm run preview
npm run lint      # type-check only: tsc --noEmit (TypeScript 7)
```

ESLint and Prettier are shared at the repo root (`eslint.config.mjs`, `.prettierrc`): run `npm run lint` / `npm run format` from the root. ESLint uses the root TypeScript 6.0 because typescript-eslint doesn't support TS 7 yet; this workspace keeps TS 7 for `tsc`. The rule `react-hooks/set-state-in-effect` is downgraded to a warning for the legacy active-site initialisation in `App.tsx`.

Run only the vanilla version without Node: `python3 -m http.server 8000 --directory vanilla`.

There is no automated test suite. The README has a manual test checklist (in French) that covers both versions. Use it to check behavior after a change.

## Architecture

### Vanilla version is frozen (decision `vanilla-version`, step 01)

`vanilla/` is kept only as an offline demo on `localStorage`. It shows a « Démo hors ligne » banner and is excluded from ESLint and Prettier. **Do not port new features or backend wiring to it.** Change only `src/`. The paragraph below describes how the two versions were kept in sync before the freeze; it still explains why their data shapes match today.

### Shared `localStorage` contract (history)

Most features exist twice: once in `src/` and once in the single IIFE in `vanilla/app.js`. That includes the 8-step wizard, RDAP, the mock AI, the live editor, the Pack 2 catalogue, the storefront, the cart and multi-site management. A behavior or data-shape change usually has to be made in both. The constants are copied in both places too (`STORAGE_KEYS`, `DOMAIN_TLDS`, `STYLE_PALETTES`, `WIZARD_STEPS`, the rate and cache limits). The shared persisted contract is the set of `atelier_web_v1_*` keys (`users`, `session`, `sites`, `domain_cache`, `domain_rate_limit`, `carts`) plus the shapes in `src/types/builder.ts`. Changing a shape breaks the other version's reads of existing data. Since step 06 the React app stores the site plan in the v2 shape (below), which the frozen vanilla demo can't read.

### React version

- `src/App.tsx` owns all app state: the logged-in client, sites, carts, the current view (`home | wizard | sites | mentions | cgu | confidentialite`), the wizard step, the active site, toasts, the confirm modal, the published-site overlay and the storage quota indicator. There is no router or global store. Step components receive the site and callbacks as props.
- Every write goes through `persistSites` / `persistCarts` / `handleUpdateSite` in `App.tsx`. These write to `localStorage` first and update React state only if the write succeeds. On a quota error they show a toast instead, because images are stored as data URLs and can fill the ~5 MB quota. `handleUpdateSite` also stamps `updatedAt`.
- `src/lib/`: framework-free business logic.
  - `api.ts`: fetch wrapper for the backend (`/api`, `credentials: 'include'`, `ApiError` carrying the API's French message; a `string[]` validation message shows its first entry) and the auth calls (`register`, `login`, `logout`, `fetchCurrentClient`). Since step 04, accounts and sessions are on the server: an httpOnly `sf_session` cookie, restored on load by `GET /api/auth/me`. `wizard` and `sites` render the Step 1 sign-up / login form while logged out (`isAuthGated` in `App.tsx`). Sites are still in `localStorage`, keyed by the API client id, until step 12; sites created under old local accounts no longer show.
  - Sites on the API (step 05): wizard step 2 « Continuer » creates the site on `/api/sites` (or updates its pack) and step 4 « Continuer » sends the whole business info form (`businessInfoPatch()` in `businessInfo.ts`) through `saveSiteToApi()` in `App.tsx`. The API id is kept as `remoteId` on the local `SiteProject`; a 404 (site gone from the API) re-creates it. `validateBusinessInfo()` mirrors the API rules and messages (decision `business-required-fields`); the API remains the authority. `SiteProject.business` holds activity and contact details (`loadAllSites()` fills it in for older sites), and the API generator uses the saved copy for the Contact section. The logo too: step 4 checks the file (`checkImageFile()` in `storage.ts`) and uploads it with `uploadLogo()` through `handleUploadLogo()` in `App.tsx`; the local `LogoInfo` then holds the API `url` and an empty `dataUrl`. Display any logo with `logoSrc()` (older local logos only have a data URL). « Supprimer » calls `deleteLogo()`. Local edits made while a request is in flight can't drop `remoteId` (`handleUpdateSite` keeps it; API results are applied to the latest stored site by `updateLatestSite()`). Everything else about a site, page and product images included, stays in `localStorage` until step 12.
  - `storage.ts`: storage keys, read/write helpers, GDPR export, image upload validation (PNG/JPG/SVG, ≤ 2 MB). The `users` and `session` keys are now read only by the frozen vanilla demo.
  - `rdap.ts`: real `GET https://rdap.org/domain/{domain}` call with a ~10 min cache and a 10 checks/min client rate limit, both kept in `localStorage`. Results are `pris | libre | inconnu`. Network or other errors must give `inconnu`, never `libre`. `DomainSimMode` lets the UI simulate 404, 200 or an error.
  - **Site plan v2 (step 06)**: `SiteProject.plan` is `SitePlanV2` from `@siteforge/shared` (`shared/src/plan.ts`, re-exported as `SitePlan` by `builder.ts`): `{ version: 2, businessName, tagline, palette, meta?, pages: [{ slug, title, sections }] }`, where each section is `{ id, type, content }` with `type` `hero | about | services | contact | footer` (decision `page-structure`: the vitrine is **one page**, `accueil`, of ordered sections with anchor navigation; the Pack 2 shop stays on its own routes). Find a section with `findSection(plan, 'contact')`; never assume a fixed position. `loadAllSites()` runs `upgradeStoredPlan()` (`storage.ts`) on every stored plan: an old fixed four-page plan (`pages.accueil`…) is converted with `legacyPlanToV2()`, a v2 plan is kept as is even if an edit made it fail the strict schema, and anything unreadable becomes null.
  - AI generation (step 07) runs on the server: `generateSite()` in `api.ts` (`POST /api/generate-site { siteId, simulate? }` → `{ plan, attempts, generationCount }`), called by Step 5 (`WizardSteps.tsx`) through `handleGenerateSite()` in `App.tsx` (`withRemoteSite`, so the site's `remoteId`). The API validates with the shared schema, retries once and saves the plan, so the returned plan goes straight into `SiteProject.plan`; `attempts === 2` shows the « nouvelle tentative automatique (1/1) » message, and errors show the API's French message (400 incomplete business info offers a button back to step 4; 502 after the retry; 429 limit). The mock generator (`aiGenerator.ts`) is gone from `src/`; no API key or generator code is in the bundle. `AiSimMode` maps to `simulate` (decision `generation-sim`), and its selector renders only under `import.meta.env.DEV`. The old client-side `contact@<domain>` sample e-mail is no longer added.
  - `palette.ts` (step 08, T013, decision `palette-extraction`): `extractPalette(logoUrl, stylePreset)` draws the logo (SVG too) on a 64 px canvas, quantizes the non-neutral pixels and maps up to three dominant colors to primary / secondary (the darkest) / accent, filling the rest from the preset; results are cached per URL. `makePaletteAccessible()` / `ensureContrast()` darken colors until they reach `PALETTE_MIN_CONTRAST` against white (4.5:1 primary and secondary, 3:1 accent). Step 6 shows the proposal (« Palette proposée à partir du logo », or the style's preset without a logo) with « Accepter » and « Choisir une autre palette » (presets and custom pickers, with a low-contrast hint).
  - `storefront.ts`: catalogue and storefront rules. Categories have at most 2 levels (`parentId` must point to a level-1 category). A category shows on the storefront only if it is `visible` **and** has at least one `actif` product. Also handles filtering and sorting, and the sample data.
- `src/components/`: `WizardSteps.tsx` (steps 1–5 and 8), `Step6PreviewEditor.tsx` (live editing of colors and texts, desktop/mobile preview), `Step7Catalogue.tsx` (categories, products, orders; Pack 2 only), `GeneratedSiteView.tsx` (renders the generated site and its shop from `SitePlan` + catalogue). It is used both for the Step 6 preview and for the full-screen published viewer, and its internal navigation uses a `GeneratedRoute` object rather than URLs. The vitrine routes (`accueil`, and the old keys `apropos | services | contact`) all show the one page through `PageRenderer`; the nav items, built from the page's sections, scroll to their section (`scrollIntoView`, instant under reduced motion), and the old keys scroll there on arrival. Its root is an `@container`. `Step6PreviewEditor.tsx` edits the plan section by section (`SectionContentEditor.tsx`: a section picker and one field set per type; the images tab edits the hero and about sections).
- `src/components/sections/` (step 06, T011/T012): `HeroSection`, `AboutSection`, `ServicesSection`, `ContactSection`, `FooterSection` render one section from its JSON `content` + the sanitized palette; `PageRenderer` maps a page's sections to them in order (an unknown type renders nothing, with a dev warning) and takes `afterSection` for extras such as the Pack 2 shop selection after the hero. They use **container breakpoints** (`@2xl:` ≈ `sm:`, `@3xl:` ≈ `md:`), so they need an `@container` ancestor; that is what gives the 390 px Step 6 mobile preview, a box inside a desktop window, the mobile layout. One `h1` per page (the hero title). `ContactSection` validates with the shared `contactMessageSchema` and sends through `onSend`: the published viewer passes `sendContactMessage()` (`api.ts`, `POST /api/public/sites/:id/contact`, decision `contact-form-action`, saved for the owner) when the site has a `remoteId`; the Step 6 preview passes nothing and the form says it sent nothing. `MotionBlock.tsx` handles per-block animations (GPU-only properties, `MotionConfig reducedMotion="user"`). Animations must respect `prefers-reduced-motion` in both versions.
- Packs: `vitrine` (Pack 1, a showcase site) and `ecommerce` (Pack 2, adds the catalogue, shop, cart and orders). Online payment is out of scope for v1 and is shown as « Bientôt disponible ». Orders are saved with status `nouvelle`.

### Vanilla version

`vanilla/app.js` is one large IIFE. It keeps a mutable `appState` object and re-renders by assigning template-string HTML to `innerHTML` (`renderMain()` dispatches on view and wizard step; `renderGen*` functions draw the generated site). It reimplements the same storage, RDAP, mock-AI and storefront logic as `src/lib/`.

### Build/config notes

- The `copy-unbundled-src-assets` plugin in `vite.config.ts` copies `vanilla/` and `src/assets/` into `dist/`. The vanilla version is not bundled, so removing this plugin breaks it in production.
- The project was scaffolded from Google AI Studio. The `DISABLE_HMR` handling in `vite.config.ts` is required by that environment and should be left as is. The unused `express`, `dotenv` and `@google/genai` dependencies were removed in step 01; the AI SDK and the API key belong to the backend (`backend/`), and the AI Studio `frontend/.env.example` (with `GEMINI_API_KEY`) was deleted. In dev, `vite.config.ts` proxies `/api` to the NestJS backend on `http://localhost:3001`; start both with `npm run dev` at the repo root.
- Path alias `@/*` points to the repo root.
- Fonts (Urbanist for display, Plus Jakarta Sans for body, IBM Plex Mono for code) are loaded in `index.html` and mapped in the Tailwind `@theme` block in `src/index.css`.

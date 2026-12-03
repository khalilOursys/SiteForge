# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

SiteForge is an npm workspaces monorepo (`shared`, `frontend`, `backend`). Run `npm install` once at the repo root: there is a single `package-lock.json` and a hoisted `node_modules/`. Run a workspace script with `npm run <script> -w <frontend|backend|shared>`.

- `frontend/` (`@siteforge/frontend`): **Atelier Web**, a front-end prototype of an AI website builder for small French businesses. Since step 12 the React app runs entirely on the API (only shop visitors' carts stay in `localStorage`). Its own `frontend/CLAUDE.md` holds the full guidance (commands, the frozen vanilla demo, the `src/lib/` business rules). Read it before changing anything under `frontend/`.
- `shared/` (`@siteforge/shared`): TypeScript package (ESM) for the types and schemas shared by frontend and backend. Since step 06 it holds the site plan v2 (`src/plan.ts`): Zod schemas (`sitePlanSchema`, one schema per section type), the inferred types (`SitePlanV2`, `PlanSection`…), `planJsonSchema` for the AI, and `legacyPlanToV2()` / `normalizePlan()` for the old fixed four-page plan. Also `contactMessageSchema` (`src/contact.ts`) for the generated sites’ contact form. Since step 09, `src/domain.ts`: the builder's domain extensions and label rules (`DOMAIN_TLDS`, `sanitizeDomainLabel`, `parseDomain`) and `DomainCheckResult`. Since step 12, `src/catalogue.ts`: the Pack 2 catalogue and order schemas (French messages), the `Shop*` response types, euro/cent helpers and the storefront visibility rule `visibleCatalogueIds()`, used by both sides. Since step 18, `src/legal.ts`: `TERMS_VERSION` (the CGU / privacy policy version a sign-up accepts, stored on `client` with the date) and its French messages. Built with `tsc` into `shared/dist/`, which the other workspaces import: the root `dev`, `build`, `test` and `lint` scripts build it first (`dev` also watches it).
- `backend/` (`@siteforge/backend`): NestJS 12 API with Prisma 7 on PostgreSQL 16, every route under `/api` (only `GET /api/health` so far, which also checks the database). Config in `backend/.env` (copy `backend/.env.example`). Its own `backend/CLAUDE.md` explains the non-obvious setup (TypeScript 6.0, ESM-only Nest compiled to CommonJS, Jest in ESM mode).
- `docs/`: step workflow state (`docs/steps/`) and the original product spec (`docs/spec/01_product_spec_FR.pdf`).

## Commands

```bash
npm install                  # at the repo root; then cp backend/.env.example backend/.env
npm run db:migrate -w backend # apply the Prisma migrations to the local database
npm run dev                  # shared (tsc watch) + backend (:3001, watch) + Vite (:3000); Vite proxies /api to the backend
npm run build                # shared → backend → frontend
npm test                     # backend Jest tests (unit + e2e; needs the local PostgreSQL running)
npm run e2e                  # Playwright browser checks at 375 and 1280 px (step 18; first `npm run e2e:install`)
npm run e2e:checklist        # the full test checklist docs/qa/checklist-backend.md at both widths (step 19, ~15 min)
npm run lint                 # ESLint on every workspace, then each workspace's tsc type-check
npm run format               # Prettier (format:check to verify only)
npm run dev -w frontend      # one workspace only (same for build, lint)
```

Local database: the PostgreSQL 16 installed on Windows (service `postgresql-x64-16`, port 5432), without Docker until step 03 (decision `local-db`). One-time setup: create the database `siteforge` as `postgres` and put its URL in `backend/.env` as `DATABASE_URL` (this machine connects as `postgres`, decision `db-role`; a dedicated `siteforge` role with `CREATEDB` works too). The SQL and the Prisma details are in `backend/CLAUDE.md`.

React is at http://localhost:3000/, the frozen vanilla demo at `/vanilla/index.html`, and the API at http://localhost:3000/api/… in dev (proxied to :3001).

Lint and format are shared at the root (`eslint.config.mjs`, `.prettierrc`, `.editorconfig`). `frontend/vanilla/`, `backlog.md`, `docs/` and `.claude/` are excluded from Prettier, and `frontend/vanilla/` from ESLint. TypeScript versions differ on purpose: the root (ESLint, `shared`, `backend`) uses TS 6.0 because typescript-eslint supports only TS < 6.1 and the Nest CLI and ts-jest need the TS JS API, while `frontend` keeps TS 7 for its own `tsc`. Node ≥ 22. Line endings are LF everywhere (`.gitattributes`).

The frontend has no unit tests; `frontend/README.md` has a manual test checklist (in French). Backend tests run with `npm test`. Since step 18, `npm run e2e` (Playwright, `playwright.config.ts` and `e2e/`, decision `ui-check-tool`) drives the builder and two sample published sites in Chromium at 375 px and 1280 px: it starts its own API on :3201 (`SITE_GENERATOR=stub`, `DATA_DIR=e2e/.data`) and Vite on :3200 (`API_PROXY_TARGET`), screenshots and measures every screen (overflow, tap targets under 44 px, text under 12 px) and runs axe on it (WCAG A/AA + best practices; serious or critical violations on the published sample sites fail the run) into `e2e/.output/`, checks keyboard focus visibility, and deletes its `e2e-…@siteforge.test` accounts at the end. `e2e/README.md` has the details; the results are in `docs/qa/`.

## What the backend is meant to replace

`frontend/README.md` ("Ce qui est réel vs simulé") lists what is real and what is still simulated. What each prototype mock became on the server:

- AI generation: done in step 07. Wizard step 5 calls `POST /api/generate-site` (`backend/src/generation/`), which generates (Gemini `gemini-3.5-flash-lite` with the French prompt of step 11 when `GEMINI_API_KEY` is set, otherwise the stub), validates with the shared schema, retries once and saves the plan. The frozen `frontend/vanilla/app.js` keeps its own mock. The AI API key stays on the server.
- Persistence: done in step 12. The React app keeps nothing about a site in the browser: sites, business info, domain, plan and edits, catalogue (categories, products, prices in integer cents) and orders are in PostgreSQL, and the logo, section images and catalogue images are files in `DATA_DIR` (`backend/data/` in dev, gitignored; a `/data` volume in production, then S3-style object storage), with only their path in the database. The app loads the client's sites from `GET /api/sites` after login, so a site created in one browser is there in another. Step 6 autosaves (step 08) and uploads section images (`POST /api/sites/:id/images`); Step 7 calls the catalogue routes (`backend/src/catalogue/`); the storefront sends orders to `POST /api/public/sites/:id/orders`, which recomputes prices and decrements stock. Only the shop visitor's cart stays in `localStorage` (decision `cart-storage`). Site deletion (`DELETE /api/sites/:id`, immediate until step 22) and the GDPR export (`GET /api/me/export`) are on the API.
- Domain check: done in step 09, revised in step 10 after the RDAP/AFNIC study (`docs/spec/rdap-afnic.md`). Wizard step 3 calls `GET /api/domains/check` (`backend/src/domains/`): RDAP straight from each extension's registry (rdap.nic.fr for .fr; rdap.org only for .eu, which has no RDAP server), one request at a time per registry with a pause after a 429, results cached 10 minutes in `verification_domaine`, 10 checks per minute per client; the .fr names the AFNIC charter forbids are refused up front; the chosen domain is saved on the site. The browser no longer calls RDAP. Wizard step 3 shows the approved AFNIC eligibility text for .fr.
- Passwords and sessions: done in step 04 (`/api/auth`, Argon2id, httpOnly session cookie, rate limits; see `backend/CLAUDE.md`). The React app no longer hashes anything client-side.
- Publishing: done in step 13 (`backend/src/publishing/`). `POST /api/sites/:id/publish` gives the site a subdomain (slug of the chosen domain's label, else the business name, `-2`… on collision, reserved words blocked; kept after unpublishing) and stores a snapshot of the plan and header (decision `publish-model`: later edits stay in draft until « Republier »; products, prices and stock stay live). `POST /api/sites/:id/unpublish` sets it back to draft. `PublicSiteResolver` maps the host `<sub>.<base>` (`SITES_BASE_URL`, `http://localhost:3000` in dev) to a published site, and `GET /api/public/site` returns its snapshot. Pages on those hosts: Vite in dev (`frontend/vite.public-site.ts`), the backend in production (`public-site-pages.ts`, serving `frontend/dist/public-site.html`); a draft, unpublished or unknown site gets the French « Site introuvable » page with HTTP 404 (T022, T023), and the public routes by site id (contact, catalogue, orders) 404 too unless the owner's session sends them. The real base domain, wildcard DNS and HTTPS come in step 15, the client's own domain in step 26. Online payment is out of scope for v1.

The shapes the API and the frontend share are in `shared/src/` (plan, catalogue, contact, domain); `frontend/src/types/builder.ts` holds the UI model built from them.

## Backlog workflow

`backlog.md` (French) holds the tickets T001–T066; `03_tickets_FR.xlsx` has the same content for T001–T062 (T063–T066 are only in `backlog.md`; T066, finalising the legal pages (company details, optional lawyer review), was split from T026 in step 18). The work is split into 34 steps (step 34, a final browser test run after every step that doesn't need Docker and before the Docker steps, has no ticket) that run through the `/step` skill (`.claude/skills/step/`): `/step NN` starts a step, `/step NN continue` resumes it in a new chat, and `/step` shows the status. State lives in `docs/steps/`: `STATUS.md` for the overview, `progress/NN.md` for each step's saved progress, and `decisions.md` for the user's answers, which apply to every step. When you change a ticket's status, edit its `**Statut :**` line in `backlog.md` (`À faire` / `En cours` / `Terminé`).

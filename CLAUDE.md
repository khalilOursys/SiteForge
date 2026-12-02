# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

SiteForge is an npm workspaces monorepo (`shared`, `frontend`, `backend`). Run `npm install` once at the repo root: there is a single `package-lock.json` and a hoisted `node_modules/`. Run a workspace script with `npm run <script> -w <frontend|backend|shared>`.

- `frontend/` (`@siteforge/frontend`): **Atelier Web**, a front-end prototype of an AI website builder for small French businesses. Its own `frontend/CLAUDE.md` holds the full guidance (commands, the frozen vanilla version, the `localStorage` contract, the `src/lib/` business rules). Read it before changing anything under `frontend/`.
- `shared/` (`@siteforge/shared`): TypeScript package (ESM) for the types and schemas shared by frontend and backend. Since step 06 it holds the site plan v2 (`src/plan.ts`): Zod schemas (`sitePlanSchema`, one schema per section type), the inferred types (`SitePlanV2`, `PlanSection`…), `planJsonSchema` for the AI, and `legacyPlanToV2()` / `normalizePlan()` for the old fixed four-page plan. Also `contactMessageSchema` (`src/contact.ts`) for the generated sites’ contact form. Since step 09, `src/domain.ts`: the builder's domain extensions and label rules (`DOMAIN_TLDS`, `sanitizeDomainLabel`, `parseDomain`) and `DomainCheckResult`. Built with `tsc` into `shared/dist/`, which the other workspaces import: the root `dev`, `build`, `test` and `lint` scripts build it first (`dev` also watches it).
- `backend/` (`@siteforge/backend`): NestJS 12 API with Prisma 7 on PostgreSQL 16, every route under `/api` (only `GET /api/health` so far, which also checks the database). Config in `backend/.env` (copy `backend/.env.example`). Its own `backend/CLAUDE.md` explains the non-obvious setup (TypeScript 6.0, ESM-only Nest compiled to CommonJS, Jest in ESM mode).
- `docs/`: step workflow state (`docs/steps/`) and the original product spec (`docs/spec/01_product_spec_FR.pdf`).

## Commands

```bash
npm install                  # at the repo root; then cp backend/.env.example backend/.env
npm run db:migrate -w backend # apply the Prisma migrations to the local database
npm run dev                  # shared (tsc watch) + backend (:3001, watch) + Vite (:3000); Vite proxies /api to the backend
npm run build                # shared → backend → frontend
npm test                     # backend Jest tests (unit + e2e; needs the local PostgreSQL running)
npm run lint                 # ESLint on every workspace, then each workspace's tsc type-check
npm run format               # Prettier (format:check to verify only)
npm run dev -w frontend      # one workspace only (same for build, lint)
```

Local database: the PostgreSQL 16 installed on Windows (service `postgresql-x64-16`, port 5432), without Docker until step 03 (decision `local-db`). One-time setup: create the database `siteforge` as `postgres` and put its URL in `backend/.env` as `DATABASE_URL` (this machine connects as `postgres`, decision `db-role`; a dedicated `siteforge` role with `CREATEDB` works too). The SQL and the Prisma details are in `backend/CLAUDE.md`.

React is at http://localhost:3000/, the frozen vanilla demo at `/vanilla/index.html`, and the API at http://localhost:3000/api/… in dev (proxied to :3001).

Lint and format are shared at the root (`eslint.config.mjs`, `.prettierrc`, `.editorconfig`). `frontend/vanilla/`, `backlog.md`, `docs/` and `.claude/` are excluded from Prettier, and `frontend/vanilla/` from ESLint. TypeScript versions differ on purpose: the root (ESLint, `shared`, `backend`) uses TS 6.0 because typescript-eslint supports only TS < 6.1 and the Nest CLI and ts-jest need the TS JS API, while `frontend` keeps TS 7 for its own `tsc`. Node ≥ 22. Line endings are LF everywhere (`.gitattributes`).

The frontend has no automated tests; `frontend/README.md` has a manual test checklist (in French). Backend tests run with `npm test`.

## What the backend is meant to replace

`frontend/README.md` ("Ce qui est réel vs simulé") lists what the browser prototype mocks today and what each mock should become on a server. Use it when work begins in `backend/`:

- AI generation: done in step 07. Wizard step 5 calls `POST /api/generate-site` (`backend/src/generation/`), which generates (Gemini `gemini-3.5-flash-lite` with the French prompt of step 11 when `GEMINI_API_KEY` is set, otherwise the stub), validates with the shared schema, retries once and saves the plan. The frozen `frontend/vanilla/app.js` keeps its own mock. The AI API key stays on the server.
- Persistence: `localStorage` with images stored as data URLs should become PostgreSQL plus file storage (a `/data` volume, then S3-style object storage). Started in step 05: the wizard saves the site's business info in PostgreSQL (`/api/sites`) and uploads the logo to `DATA_DIR` (`backend/data/` in dev, gitignored). Since step 08 the Step 6 editor autosaves text and color edits (`PATCH /api/sites/:id/palette`, `PATCH /api/sites/:id/sections/:sectionId`, name and tagline through `PATCH /api/sites/:id`). The rest moves in step 12.
- Domain check: done in step 09, revised in step 10 after the RDAP/AFNIC study (`docs/spec/rdap-afnic.md`). Wizard step 3 calls `GET /api/domains/check` (`backend/src/domains/`): RDAP straight from each extension's registry (rdap.nic.fr for .fr; rdap.org only for .eu, which has no RDAP server), one request at a time per registry with a pause after a 429, results cached 10 minutes in `verification_domaine`, 10 checks per minute per client; the .fr names the AFNIC charter forbids are refused up front; the chosen domain is saved on the site. The browser no longer calls RDAP. Wizard step 3 shows the approved AFNIC eligibility text for .fr.
- Passwords and sessions: done in step 04 (`/api/auth`, Argon2id, httpOnly session cookie, rate limits; see `backend/CLAUDE.md`). The React app no longer hashes anything client-side.
- Publishing and hosting are simulated. Online payment is out of scope for v1.

The data shapes the server will need to accept are in `frontend/src/types/builder.ts`.

## Backlog workflow

`backlog.md` (French) holds the tickets T001–T065; `03_tickets_FR.xlsx` has the same content for T001–T062 (T063–T065 are only in `backlog.md`). The work is split into 33 steps that run through the `/step` skill (`.claude/skills/step/`): `/step NN` starts a step, `/step NN continue` resumes it in a new chat, and `/step` shows the status. State lives in `docs/steps/`: `STATUS.md` for the overview, `progress/NN.md` for each step's saved progress, and `decisions.md` for the user's answers, which apply to every step. When you change a ticket's status, edit its `**Statut :**` line in `backlog.md` (`À faire` / `En cours` / `Terminé`).

# CLAUDE.md (backend)

NestJS 12 API, npm workspace `@siteforge/backend`. Run `npm install` at the repo root, then from here (or with `-w backend` from the root):

```bash
npm run dev        # nest start --watch on PORT (3001); Vite proxies http://localhost:3000/api to it
npm run build      # nest build → dist/ (main: dist/main.js)
npm run start:prod # node dist/main
npm test           # Jest: unit specs in src/**/*.spec.ts, e2e specs in test/**/*.e2e-spec.ts
npm run lint       # tsc --noEmit (ESLint runs from the repo root)
npm run db:migrate # prisma migrate dev: apply migrations, create a new one after a schema change
npm run db:reset   # prisma migrate reset: drop the dev database and re-apply every migration
npm run db:seed    # prisma db seed: local dev data (prisma/seed.ts, run with tsx)
npm run db:studio  # Prisma Studio
npm run db:generate # regenerate the Prisma Client (also runs on postinstall and build)
```

## Setup

- Copy `.env.example` to `.env`. `ConfigModule` is global and reads `.env` **from the current working directory**, which is `backend/` for every npm script and for Jest. Run `node dist/main` from `backend/` too.
- Every route is under the global prefix `/api` (`src/app.setup.ts`). `configureApp()` also installs the global `ValidationPipe` (`whitelist`, `transform`). `main.ts` and the e2e tests both call it, so new global setup goes there.
- `GET /api/health` runs `SELECT 1`: 200 `{ "status": "ok", "db": "up" }`, or 503 `{ "status": "error", "db": "down" }`.
- Secrets (`GEMINI_API_KEY`, later DB credentials) live only here, never in `frontend/`. `@google/genai` is used only by `src/generation/gemini/` (step 07).

## Local database (PostgreSQL 16, no Docker)

Decision `local-db`: development uses the PostgreSQL 16 installed natively on Windows until the MVP features are done. Docker Compose comes in step 03 (deferred), and `DATABASE_URL` will then point to the container.

- The server is the Windows service `postgresql-x64-16` (port 5432). Check it with `Get-Service postgresql*` and `& "C:\Program Files\PostgreSQL\16\bin\pg_isready.exe"`. Start it with `Start-Service postgresql-x64-16` (admin shell) or from `services.msc`. `psql` isn't on the PATH: use `C:\Program Files\PostgreSQL\16\bin\psql.exe`.
- One-time setup: at minimum `CREATE DATABASE siteforge;` as `postgres`. This machine's `.env` connects as `postgres` itself (decision `db-role`). For a dedicated role instead (needs `CREATEDB` for Prisma's shadow database), as `postgres` (`psql -U postgres`) with a password you choose:
  ```sql
  CREATE ROLE siteforge LOGIN PASSWORD '<password>' CREATEDB;  -- CREATEDB: Prisma's shadow database
  CREATE DATABASE siteforge OWNER siteforge;
  ```
- `DATABASE_URL=postgresql://siteforge:<password>@localhost:5432/siteforge?schema=public` in `backend/.env` (never committed). The tests use it too, so `npm test` needs the service running.

## Prisma

- **Prisma 7** (`prisma`, `@prisma/client`, `@prisma/adapter-pg`). Schema in `prisma/schema.prisma`, migrations in `prisma/migrations/`, CLI config in `prisma.config.ts`. Prisma 7 doesn't read `.env` itself, so `prisma.config.ts` loads it with `process.loadEnvFile` (cwd = `backend/`). It uses `process.env.DATABASE_URL` rather than `env()`, which throws when unset, so that `prisma generate` works without a database.
- Generator `prisma-client` (not the old `prisma-client-js`) writes TypeScript to `src/generated/prisma/` (gitignored, excluded from ESLint and Prettier). Import from `../generated/prisma/client`. `moduleFormat = "cjs"` matches the CommonJS build, and `importFileExtension = ""` keeps the generated relative imports resolvable under Jest's ESM mode.
- **Schema** (`prisma/schema.prisma`, v1 in migration `prisma/migrations/*_init`, plus `*_session` from step 04, `*_plan_header` and `*_contact_message` from step 06, `*_site_domain_status` from step 09): `Client`, `Site`, `Page`, `Section`, `DomainCheck`, `Session`, `ContactMessage` (`contact_message`). Naming rule (decision `db-naming`): English model and field names in code, mapped to the French table names (`client`, `site`, `page`, `section`, `verification_domaine`, `session`) with `@@map` and to snake_case columns with `@map`. Enum values are English (`showcase | ecommerce`, `draft | published`, `available | taken | unknown`; decision `enum-values`), and the frontend shows French labels. Ids are `uuid`, timestamps `timestamptz(3)`, and every model has `createdAt`/`updatedAt`. Deleting a client cascades to its sites, pages, sections, contact messages and sessions. Change the schema, then run `npm run db:migrate -- --name <change>` and commit the new migration folder. Never edit an applied migration.
- **Seed**: `prisma/seed.ts` (local dev only, idempotent with fixed ids) creates `demo@siteforge.local` (password `demo-siteforge`, local dev only) and one draft site. It's registered as `migrations.seed` in `prisma.config.ts`; Prisma 7 reads it there, not from `package.json`.
- **DB tests**: `test/prisma.e2e-spec.ts` writes to the dev database (unique email per run, removed by the cascade delete it checks).
- No Rust query engine: `PrismaService` (`src/prisma/`, global `PrismaModule`) extends `PrismaClient` with the `PrismaPg` driver adapter (node-postgres, 5 s connection timeout). A failed connection at boot is only logged, so the API still starts and `/api/health` reports `db: 'down'`.

## Auth (step 04, `src/auth/`)

- `POST /api/auth/register` (`name`, `email`, `password` ≥ 8 chars) → 201 + client, logged in at once; 409 « Un compte existe déjà avec cette adresse e-mail. ». `POST /api/auth/login` → 200 + client, or 401 with one generic message whether the email is unknown or the password wrong (an unknown email is still checked against a dummy Argon2 hash, so the timing matches). `POST /api/auth/logout` → 204. `GET /api/auth/me` → 200 + client, or 401. The client shape is `AuthClient` (`id`, `name`, `email`, `createdAt`), never the hash. Validation errors are Nest's default 400 with `message: string[]` in French.
- Emails are trimmed and lowercased by the DTOs (`class-transformer` `@Transform`) before any lookup or write.
- Passwords: Argon2id (`argon2` package, PHC string with its salt in `client.password_hash`). Decisions `password-hash`, `password-min-length`.
- Sessions (decision `session-strategy`): a 32-byte random token in the httpOnly cookie `sf_session` (SameSite=Lax, `Secure` when `NODE_ENV=production`, 30 days); the `session` table stores only its SHA-256 (`token_hash`). Sliding expiry: `SessionsService.validate()` pushes `expires_at` back to 30 days when it was last set more than a day ago, and `AuthGuard` re-sends the cookie then. Expired sessions are deleted when met and on the client's next login. `cookie-parser` is installed in `configureApp()`.
- `AuthGuard` is global (`APP_GUARD` in `AuthModule`): **every route needs a session unless it's `@Public()`** (`src/auth/decorators.ts`). Health, register, login and logout are public. `@CurrentClient()` gives the `AuthClient` on protected routes.
- Never log passwords, hashes, tokens or the cookie.

## Sites (step 05, `src/sites/`)

- `POST /api/sites` (`pack` required: `showcase | ecommerce`; `name` default « Nouveau site »; `style` default `moderne`) → 201 draft, palette from the style preset (`STYLE_PALETTES`, copied from the frontend). `GET /api/sites` (the client's sites, latest update first), `GET /api/sites/:id`, `PATCH /api/sites/:id`. Responses are `SiteResponse` (`sites.types.ts`). A site of another client, or a malformed id, answers 404 « Site introuvable. » (`SitesService.findOwned()`, reuse it for any route under a site).
- PATCH is partial (field left out = unchanged; `''` or `null` on an optional contact field clears it). Business info rule (decision `business-required-fields`): as soon as a PATCH sends any of activity, description, email, phone, address, city, postalCode, the **merged** site must have name, activity, description and at least one of email or phone, else 400 with every French message (`missingBusinessInfo()`, exported for step 07's generation check). Name, pack, style, logoAlt and tagline alone can change on a draft. A style change still resets the palette to the preset (the Step 6 editor then saves its own palette).
- Step 08: `tagline` (≤ 200, trimmed, `''` clears it) is the plan's slogan; `PATCH /api/sites/:id/palette` `{ primary, secondary, accent }` (all required, `#rrggbb`, lowercased, `UpdatePaletteDto`) → 200 site, 400 « Couleur invalide : utilisez le format #rrggbb… ». The Step 6 editor autosaves through these and the plan routes below.
- Step 09: `domain` (`label.tld`, checked with the shared `parseDomain()`, 400 « Nom de domaine invalide… »; `''`/null clears it) and `afnicAcknowledged` (boolean; forced to false unless the domain is .fr). The status is **never taken from the client**: `SitesService.domainColumns()` copies `domain_status` and `domain_checked_at` from the newest `verification_domaine` row of that domain (null when it was never checked live, e.g. only simulated). The response adds `domain`, `domainStatus`, `domainCheckedAt`, `afnicAcknowledged`. Wizard step 3 sends them on « Continuer », step 8 after each re-check.
- Validation: `dto.ts` (`MESSAGES`), description 20–1500 chars, email lowercased, postal code 5 digits, lenient phone (`phone.ts`: French formats with separators, or any `+`/`00` international number). The frontend copies these rules in `frontend/src/lib/businessInfo.ts`.

## Files and logos (step 05, `src/files/`)

- Uploaded files live on disk under `DATA_DIR` (`./data`, i.e. `backend/data/`, gitignored, in dev; `/data` in prod). The database stores the path relative to it (`site.logo_path` = `logos/<siteId>/<uuid>.<png|jpg|svg>`), so the root can move or become object storage (step 29). `FilesService` only ever reads, writes or deletes paths of exactly that shape (regex, then a resolved-prefix check): that is the path-traversal guard. Each upload gets a new name; replacing or deleting a logo deletes the old file. Deleting a client or site doesn't delete its files yet (step 22).
- `POST /api/sites/:id/logo`: multipart `file` (+ optional `alt`, default « Logo de <nom> »), Nest `FileInterceptor` in memory, at most 2 MiB (decision `logo-max-size`). The type comes from the **bytes** (`detectLogoKind()` in `logo-file.ts`: PNG/JPEG signatures, SVG = text whose root is `<svg>`, DOCTYPE refused), never from the name or MIME header. SVG is sanitized (decision `svg-policy`, `sanitizeSvg()`): DOMPurify's SVG profile on a jsdom window, plus hooks dropping every non-`#` `href`, external CSS `url()` and `@import`. Refusals use the prototype's French wording: 413 too large, 415 wrong type, 400 missing file, broken SVG or bad multipart (`LogoUploadFilter` translates multer's English errors). `DELETE /api/sites/:id/logo` removes it. Responses carry `logoUrl` (`/api/files/…`).
- `GET /api/files/*path` is `@Public()` (logos show on published sites) and sends `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox` (a second layer for SVG) and a one-year immutable cache.
- **jsdom is pinned to 26.x**: jsdom ≥ 27 depends on `html-encoding-sniffer` ≥ 5, which pulls the ESM-only `@exodus/bytes`; jsdom `require()`s it, and Jest's ESM mode can't do that on Node 22 (same reason as the throttler below). Upgrade when the project moves to Node ≥ 24.9. Multer itself is fine under Jest.
- Tests: `test/logo.e2e-spec.ts` sets `DATA_DIR` to a temporary folder through `process.env` (it wins over `.env`).

## Site plans (step 06, `src/plans/`)

- The plan is v2 from `@siteforge/shared` (`shared/src/plan.ts`, Zod): pages of ordered sections (`hero | about | services | contact | footer`). The backend imports `shared/dist` (ESM, loaded by the CommonJS build through Node’s `require(esm)` and natively by Jest), so build `shared` after changing it (`npm run build -w shared`; the root scripts do it).
- `PlanService.savePlan(siteId, plan)` validates with `sitePlanSchema` (400: « Le plan du site est invalide. » then one `path: message` line per Zod issue) and, in one transaction, writes the header to the site (`businessName` → `name`, `palette`, `tagline`, `meta` → `plan_meta`) and replaces every Page and Section row (position = array index). Section ids already used by this site are kept; others (the generator’s `hero`, or a foreign UUID) get a new UUID. `loadPlan(siteId)` rebuilds and re-validates it (null when the site has no pages, 500 when the rows are invalid). Callers check ownership with `SitesService.findOwned()` first; `GenerationService` (step 07) is the first caller.
- Routes (step 08, `PlansController`, `@Controller('sites/:id')`; `PlansModule` imports `SitesModule`): `GET /api/sites/:id/plan` → 200 `{ plan }` (null before the first generation); `PATCH /api/sites/:id/sections/:sectionId` `{ content }` → `PlanService.updateSectionContent()`: the section must belong to the site (404 « Section introuvable. », also for a non-UUID id), the content is parsed with `sectionContentSchemas[type]` (unknown keys dropped; 400 « Le contenu de la section est invalide… » then the Zod lines), and the site's `updatedAt` is bumped in the same transaction. 200 `{ id, type, content }`. Tests: `test/editing.e2e-spec.ts`.
- Tests: `src/plans/plan-schema.spec.ts` (schema, legacy conversion, JSON Schema) and `test/plan.e2e-spec.ts` (DB round-trip), sharing samples from `test/plan-fixtures.ts`.

## Contact form of generated sites (step 06, `src/contact/`)

- Decision `contact-form-action`: `POST /api/public/sites/:id/contact` (`@Public()`, `@RateLimit('contact')`) takes `{ name, email, message, website? }`, validated by the shared `contactMessageSchema` (`shared/src/contact.ts`, French messages: 400 `message: string[]`), and saves a `ContactMessage` (trimmed, email lowercased, `read_at` null) → 201 `{ status: 'received' }`. Unknown or malformed site id → 404 « Site introuvable. ». `website` is a honeypot: when filled, the answer is the same 201 but nothing is saved. The body is typed `unknown`, so the global `ValidationPipe` leaves it to Zod. Any existing site accepts messages for now; step 13 should restrict this to published sites. The owner's inbox (reading, `read_at`) comes with the dashboard; email notifications in step 28. No IP or user agent is stored.
- Tests: `test/contact.e2e-spec.ts` (save, honeypot, 400, 404, then the sixth request hits the limit).

## Generation (step 07, `src/generation/`)

- `POST /api/generate-site` `{ siteId, simulate? }` (session, `@RateLimit('generation')`, 200): `GenerationService.generateForSite()` checks ownership (`findOwned`, 404) and the business info (`missingBusinessInfo`, 400), builds a `GenerationInput` from the site row (`toGenerationInput()`: name, activity, description, pack, style, current palette, `hasLogo`, contact details), calls the `SiteGenerator`, validates the output with the shared `sitePlanSchema`, retries **once** on invalid output or a thrown error, and then answers 502 « La génération n'a pas abouti. Veuillez réessayer dans quelques instants. » (`GENERATION_FAILED_MESSAGE`). Invalid output is never saved. On success: `PlanService.savePlan()` then `generationCount + 1`; the answer is `{ plan, attempts, generationCount }` (the saved plan, sections with their stored UUIDs).
- The generator is picked once at boot (`generation.provider.ts`, token `SITE_GENERATOR`): `GeminiGenerator` when `GEMINI_API_KEY` is set (read through `ConfigService` only; model `GEMINI_MODEL`, default `gemini-2.5-flash`), else `StubGenerator`. The log line says which, never the key. Tests replace it with `overrideProvider(SITE_GENERATOR)`.
- `StubGenerator` (T009, `stub/`): the prototype's six sector templates (`sector-templates.ts`, sector from activity + description), filled with the site's real name, description, palette and contact details, output directly as a v2 plan (`meta.source` `stub-generator`). Long fields are clipped to the schema limits.
- `GeminiGenerator` (skeleton until step 11): placeholder French prompt, structured output (`responseMimeType: application/json`, `responseJsonSchema: planJsonSchema`); the server then sets `version`, the site's `palette` and `meta` (`source` `gemini:<model>`). The key stays inside the SDK client (no field on the generator). Every SDK error becomes a `GeneratorError` carrying only the HTTP status (`toSafeGeminiError()`), since SDK messages can echo the request; the service logs only `GeneratorError` messages, other errors by class name. Invalid attempts log the first five Zod issues (paths and messages, no content).
- Decision `generation-sim`: `simulate: 'invalid-once' | 'invalid-always'` replaces the first / every attempt by invalid output without calling the generator; ignored (and logged) when `NODE_ENV=production`.
- Tests: `src/generation/stub/stub.generator.spec.ts`, `src/generation/gemini/gemini.generator.spec.ts` (key never in errors or logs), `test/generation.e2e-spec.ts` (scripted fake generator: retry, 502 with nothing saved, previous plan kept, simulation, 400/404/429; one new client per test because of the 10/hour limit).

## Domain check (step 09, `src/domains/`)

- `GET /api/domains/check?domain=<label.tld>[&fresh=true][&simulate=available|taken|error]` (session, `@RateLimit('domain')`: 10/min per client, cached answers included) → 200 `DomainCheckResult` from `@siteforge/shared` (`shared/src/domain.ts`): `domain`, `status` (`available | taken | unknown`), `httpStatus` (null on timeout/network error), `reason` (why `unknown`: `timeout | network | unexpected-status | invalid-response | no-registry`), `fromCache`, `simulated`, `checkedAt`, `expiresAt`. 400 « Nom de domaine invalide… » unless `parseDomain()` accepts it: one label (`isValidDomainLabel`, the rule behind `sanitizeDomainLabel`) under an offered extension (`DOMAIN_TLDS`: .fr .com .eu .net .org .shop), case-insensitive, no subdomain.
- `RdapService.lookup()` (T017): `fetch` of `https://rdap.org/domain/<domain>` (follows the redirect to the registry; 5 s `AbortController` timeout, body included). 200 with an RDAP object whose `objectClassName` is `domain` → `taken`; 404 **after a redirect** (the registry's answer) → `available`; everything else → `unknown`, never `available`. rdap.org answers 404 **itself** when it knows no registry for the extension (`.eu` today), so a 404 without `response.redirected` is `unknown` (`no-registry`). Logs give the domain and the cause, never the body. rdap.org's Cloudflare answers **403 to Node's default `User-Agent: node`**: the service sends `RDAP_USER_AGENT`. rdap.org also answers 429 quickly when hammered (→ `unknown`).
- Cache (T018, decision `domain-cache-ttl`): `DomainsService.check()` reuses the newest `verification_domaine` row with status `available | taken` and `expires_at > now()` (no RDAP call, `fromCache: true`). Every live call writes a row; an `unknown` row gets `expires_at = checked_at` (history only), so « Réessayer » always asks RDAP again. `fresh=true` skips the read (« Re-vérifier maintenant ») but still caches the new result. Rows aren't tied to a client and aren't purged yet.
- Decision `domain-sim`: `simulate` answers `available` (404), `taken` (200) or `unknown` (503) without calling RDAP and without touching the cache (`simulated: true`); ignored (and logged) when `NODE_ENV=production`.
- `RDAP_FETCH` (provider, default the global `fetch`) lets tests replace the network. Tests: `src/domains/rdap.service.spec.ts` (status mapping, timeout, no body in logs, `parseDomain`) and `test/domains.e2e-spec.ts` (cache hit without fetch, expiry, unknown never cached, `fresh`, simulation, 400/401/429).

## Rate limits (step 04, `src/rate-limit/`)

- Decision `rate-limits`, opt-in per route: `@RateLimit('auth')` (register, login) applies `auth-ip-email` (5/min per IP + email) and `auth-ip` (20/min per IP); `@RateLimit('generation')` applies 10/hour per logged-in client (IP when logged out). `@RateLimit('contact')` (step 06, chosen with the endpoint, not part of the decision) applies `contact-ip` (5 per 10 minutes per IP) and `contact-site` (30/hour per site id). `POST /api/generate-site` uses `@RateLimit('generation')` (step 07). `@RateLimit('domain')` (step 09, `GET /api/domains/check`) applies `domain` (10/min per client, as in the prototype). Rules live in `RATE_LIMIT_RULES`. Counters are shared by every route of a group. Over the limit: 429 with a French `message` and `Retry-After`.
- `RateLimitGuard` is a global guard registered in `AppModule` **after** `AuthGuard` (APP_GUARDs run in that order), so it can key on `request.client`.
- Fixed-window counters in memory (`RateLimitStore`, one per app instance): fine for one process; several instances would need a shared store.
- Why not `@nestjs/throttler`: its 6.x package is CommonJS and `require()`s the ESM-only `@nestjs/common` 12, which Jest's ESM mode can't load on Node 22 (only from Node 24.9). The Node build would run, but the tests couldn't.
- `TRUST_PROXY` (default `loopback`, set in `configureApp()`) is Express `trust proxy`: `req.ip` comes from X-Forwarded-For only when the proxy is on the same machine. Revisit when Caddy runs in its own container (step 15).

## Non-obvious choices

- **TypeScript ~6.0**, not 7: the Nest CLI and ts-jest need the TypeScript JS API (ts-jest supports TS < 7, Nest CLI 12 bundles TS 6.0), and decorators need `experimentalDecorators` + `emitDecoratorMetadata`.
- **Nest 12 packages are ESM-only**, but the app compiles to CommonJS (`module: nodenext`, no `"type": "module"`), like the official Nest 12 template. That works because Node ≥ 22.12 can `require()` ESM. Relative imports therefore need no `.js` extension, and `__dirname`/`import.meta` are best avoided: the source must also run as ESM under Jest (below).
- **Jest runs the tests as native ESM** (`ts-jest` with `useESM`, `extensionsToTreatAsEsm`, `NODE_OPTIONS=--experimental-vm-modules` via `cross-env`). Jest can only `require()` ESM natively from Node 24.9, and this project targets Node 22. The "VM Modules is an experimental feature" warning is expected.
- `npm audit` reports moderate advisories in Jest's dev-only dependency tree (minimatch). They don't ship in the build.

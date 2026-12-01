# CLAUDE.md (backend)

NestJS 12 API, npm workspace `@siteforge/backend`. Run `npm install` at the repo root, then from here (or with `-w backend` from the root):

```bash
npm run dev        # nest start --watch on PORT (3001); Vite proxies http://localhost:3000/api to it
npm run build      # nest build → dist/ (main: dist/main.js)
npm run start:prod # node dist/main
npm test           # Jest: unit specs in src/**/*.spec.ts, e2e specs in test/**/*.e2e-spec.ts
npm run lint       # tsc --noEmit (ESLint runs from the repo root)
```

## Setup

- Copy `.env.example` to `.env`. `ConfigModule` is global and reads `.env` **from the current working directory**, which is `backend/` for every npm script and for Jest. Run `node dist/main` from `backend/` too.
- Every route is under the global prefix `/api` (`src/app.setup.ts`). `configureApp()` also installs the global `ValidationPipe` (`whitelist`, `transform`). `main.ts` and the e2e tests both call it, so new global setup goes there.
- `GET /api/health` → `{ "status": "ok" }`.
- Secrets (`GEMINI_API_KEY`, later DB credentials) live only here, never in `frontend/`. `@google/genai` is installed but unused until step 07.

## Non-obvious choices

- **TypeScript ~6.0**, not 7: the Nest CLI and ts-jest need the TypeScript JS API (ts-jest supports TS < 7, Nest CLI 12 bundles TS 6.0), and decorators need `experimentalDecorators` + `emitDecoratorMetadata`.
- **Nest 12 packages are ESM-only**, but the app compiles to CommonJS (`module: nodenext`, no `"type": "module"`), like the official Nest 12 template. That works because Node ≥ 22.12 can `require()` ESM. Relative imports therefore need no `.js` extension, and `__dirname`/`import.meta` are best avoided: the source must also run as ESM under Jest (below).
- **Jest runs the tests as native ESM** (`ts-jest` with `useESM`, `extensionsToTreatAsEsm`, `NODE_OPTIONS=--experimental-vm-modules` via `cross-env`). Jest can only `require()` ESM natively from Node 24.9, and this project targets Node 22. The "VM Modules is an experimental feature" warning is expected.
- `npm audit` reports moderate advisories in Jest's dev-only dependency tree (minimatch). They don't ship in the build.

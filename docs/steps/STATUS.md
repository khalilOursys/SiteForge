# Backlog steps: status

Run a step with `/step NN`. Resume it in a new chat with `/step NN continue`. Show this table with `/step`.
Statuses: `todo`, `deferred` (run later on purpose; `/step` doesn't propose it as the next step), `in progress`, `blocked`, `done`. The `/step` skill updates this file.

Audit of 2026-12-01: every one of the 62 tickets in `backlog.md` is still open. The repo holds only the front-end prototype (`frontend/`, on localStorage), and `backend/` is empty. The "Prototype coverage" column shows what already exists client-side and can be reused. Step 33 (T063–T065, new frontend template) was added on 2026-12-01 for after the MVP. Step 35 (T070, modern design of the generated sites, decision `site-design`) was added on 2026-12-03 and runs first among the unfinished steps, before step 21; steps 21, 33 and 34 depend on it. Step 36 (full test after step 35, no ticket, decision `site-design-test`) was added the same day and runs right after it. Step 37 (T071, a design tuned to each client by the AI, decision `site-design-ai`) was added the same day too; it first came last, after the beta, then moved the same day to just before step 34, so the final browser test covers it. Step 34 (final browser test of the app on the API, no ticket) was added on 2026-12-02 when step 12 closed on an API-level check (decision `browser-test-step`); at the user's request it first ran last, after every other step; on 2026-12-02 it moved to the end of the non-Docker group, before step 03, and its dependencies list every non-Docker step. Steps 02 and 03 were swapped on 2026-12-01 (decision `local-db`): step 02 now sets up Prisma and the schema on the local PostgreSQL 16, and step 03 (Docker Compose) is deferred. On 2026-12-02 (decision `docker-last`), the Docker steps moved to the end: every step that doesn't need Docker runs first, in the run order below. Step 38 (T072, a new look for the generated sites from reference sites the user sends, decision `site-redesign`) was added the same day, when the user didn't like step 35's look; step 35 stays done, and step 38 runs right after step 36, before step 21 (steps 21, 24, 33, 34 and 37 depend on it). Step 39 (full test after step 38, no ticket, decision `site-redesign-test`) was added the same day and runs right after it, like step 36 after step 35; steps 34 and 37 depend on it. Later on 2026-12-03 (decision `step38-wait`), step 38 became `deferred` because the user has no reference sites yet; meanwhile the steps that don't depend on it run first (22, 23, 27, 31), and 38 and 39 run as soon as the references come, before 21. Step 40 (T075, the platform admin panel, decision `admin-panel`) was added on 2026-12-04, after step 37 and just before step 34, which depends on it. Later the same day (decision `admin-panel-early`), it moved forward to run right after step 23, before step 27. It now depends only on finished steps (04, 12, 13, 22, 23), shows orders as they are then and builds its screens on the current UI. Steps 25, 28 and 33 each got a task to bring the panel up to date (order statuses and history, payment status, the new template), so they now depend on step 40. Later the same day (decision `step27-wait`), step 27 (the payment provider) became `deferred`: the user doesn't know yet whether the shops will take online payment or only payment at pickup or delivery. It runs once they decide, at the latest after the beta (step 20), with step 28 right after it; step 34 no longer depends on them.

**Run order** (decision `docker-last`):
1. Without Docker, on the local PostgreSQL 16: 10, 11, 12, 13, 18, 19, then 35 (modern design of the generated sites, first of the unfinished steps; decision `site-design`), 36 (full test after it, with before/after screenshots; decision `site-design-test`), then, while step 38 waits for the user's reference sites (decision `step38-wait`), 22, 23, 40 (the platform admin panel, moved forward; decision `admin-panel-early`), 31; then 38 (a new look for the generated sites from the user's reference sites; decision `site-redesign`), 39 (full test after it, with before/after screenshots; decision `site-redesign-test`), then 21, 24, 25, then 33, 30 (30 after 33, so the English interface is built on the new template), then 37 (a design tuned to each client by the AI; decision `site-design-ai`), then 34 (final browser test of the whole app, locally; decision `browser-test-step`).
2. Docker and hosting, starting with step 03 (installs Docker Desktop): 03, 14, 15, 16, 17, 20, then 27 and 28 (the payment provider, then online payment; `deferred` until the user decides between online payment and payment at pickup or delivery, at the latest after the beta; decision `step27-wait`), 26, 29, 32.

While step 03 is `deferred`, `/step` never proposes the second group: 14 depends on 03, and 15, 16, 17, 20, 26, 29 and 32 depend on 03 or 14 directly or through 15 and 17. Step 27 is `deferred` too, so `/step` proposes neither it nor step 28, which depends on it, until the user takes it off hold.

| Step | Title | Tickets | Phase | Depends on | Prototype coverage | Status |
|---|---|---|---|---|---|---|
| 01 | Monorepo foundations and NestJS backend | T001 | MVP | none | Template present; no backend, lint or format | done |
| 02 | Local PostgreSQL 16, Prisma setup, schema v1 and first migration | T002 | MVP | 01 | Data shapes in `builder.ts` only; PostgreSQL 16 installed locally | done |
| 03 | PostgreSQL with Docker Compose (deferred: first Docker step, after every non-Docker step) | T034 | MVP | 02 | None (Docker isn't installed locally) | deferred |
| 04 | Sign-up, login, sessions, rate limiting | T003, T004, T005 | MVP | 02 | Client-side SHA-256 auth UI | done |
| 05 | Business info form and logo upload | T007, T006 | MVP | 04 | Form and client-side upload validation (data URL) | done |
| 06 | Section-based plan, section components, renderer | T011, T012 | MVP | 01 | Fixed 4-page plan renderer (not sections) | done |
| 07 | Generation module (interface, stub, validation) | T008, T009, T010 | MVP | 05, 06 | Client-side mock and validation with 1 retry | done |
| 08 | Palette from logo, live preview, editing saved | T013, T014, T015, T016 | MVP | 07 | Live preview and editing (local); no logo palette | done |
| 09 | Domain check (RDAP service, cache, builder) | T017, T018, T019 | MVP | 02, 05 | Client-side RDAP, cache and rate limit | done |
| 10 | Study: RDAP .fr and AFNIC rules | T020 | MVP | none | AFNIC text is a placeholder | done |
| 11 | Real Gemini key and prompts | T027 | MVP | 07 | None | done |
| 12 | Replace localStorage and mocks with the API | T028 | MVP | 04, 05, 07, 09 | Everything is in localStorage | done |
| 13 | Publish on a subdomain, unpublish, drafts | T021, T022, T023 | MVP | 06, 09, 12 | Simulated publishing viewer | done |
| 14 | Dockerfile and container limits | T036, T038 | MVP | 01, 02, 03 | None | todo |
| 15 | VPS + Caddy, serving sites, runbook | T030, T039, T031 | MVP | 13, 14 | None | todo |
| 16 | CI: Docker Hub and deploy over SSH | T037, T035 | MVP | 14, 15 | None | todo |
| 17 | Backups, restore test, alerts | T032, T040, T033 | MVP | 15 | None | todo |
| 18 | Mobile 375 px, accessibility, legal pages | T024, T025, T026 | MVP | 06, 08 | Responsive UI, placeholder legal texts | done |
| 19 | Full manual test on the backend | T029 | MVP | 12, 13 | README checklist (FR) | done |
| 20 | Beta: final legal pages, 3 customers, then fixes | T066, T041, T042 | MVP | 15, 18, 19 | None | todo |
| 21 | Manage sections, more section types | T043, T044 | V1 | 06, 08, 35, 38 | None (hours exist only as text) | todo |
| 22 | Dashboard, deletion with a recovery window | T046, T047 | V1 | 12, 13 (17 only for the backup wording) | Sites dashboard (local); deletion is immediate | done |
| 23 | Categories and products (management, images) | T048, T049 | V1 | 12 | Catalogue UI (local); no category reorder | done |
| 24 | Storefront: pages, product, cart, order | T050, T051, T052, T053 | V1 | 13, 23, 38 | Full shop UI, local cart and orders | todo |
| 25 | Orders in the dashboard, shop sections in the generator | T054, T055 | V1 | 22, 24, 40 | Orders tab (status fixed at « nouvelle ») | todo |
| 26 | Custom domains with verification and TLS | T045 | V1 | 15 | None | todo |
| 27 | Choose the payment provider and VAT (deferred until the user decides between online payment and payment at pickup or delivery; at the latest after the beta) | T056 | Later | 10 | None | deferred |
| 28 | Hosted payment, webhooks, emails | T057, T058 | Later | 24, 25, 27, 40 | « Bientôt disponible » placeholder | todo |
| 29 | Object storage for files | T059 | Later | 05, 17 | None | todo |
| 30 | English interface | T060 | Later | none | None | todo |
| 31 | React export for Pack 1 | T061 | Later | 06, 22 | None | todo |
| 32 | Pack 2 export with Docker Compose | T062 | Later | 03, 24, 31 | None | todo |
| 33 | New frontend template (builder UI) | T063, T064, T065 | Later | 19, 35, 38, 40 | Current UI to replace (admin panel included); logic in `src/lib/` | todo |
| 34 | Final browser test of the app on the API (after the non-Docker steps) | none (follow-up of T028) | MVP | 12, 13, 18, 19, 21, 22, 23, 24, 25, 30, 31, 33, 35, 36, 37, 38, 39, 40 | README checklist rewritten in step 12; API-level two-browser check passed | todo |
| 35 | Modern design of the generated sites: 10 sector themes (runs first among the unfinished steps) | T070 | MVP | 06, 08, 11, 13, 19 | Plain section components, placeholder images, one look for every site; 6 sectors only in the stub, not saved | done |
| 36 | Full test after the new site design, before/after screenshots | none (follow-up test of T070) | MVP | 35 | Step 19 checklist and its Playwright run; before screens in `e2e/.baseline/before-step-35/` | done |
| 37 | A design tuned to each client by the AI (just before step 34) | T071 | Later | 35, 36, 38, 39 | None | todo |
| 38 | A new look for the generated sites, from reference sites (deferred until the user has reference sites) | T072 | MVP | 35, 36 | Step 35 structure (10 themes, 2 layouts per section, Design tab); look rejected by the user | deferred |
| 39 | Full test after the new look of the generated sites, before/after screenshots (right after step 38) | none (follow-up test of T072) | MVP | 38 | Checklist with step 35's items, `e2e:compare`; before screens in `e2e/.baseline/after-step-35/` | todo |
| 40 | Platform admin panel: separate admin accounts, clients and sites, unpublish / restore / export, action log (moved forward: after 23, before 27; steps 25, 28 and 33 update it) | T075 | MVP | 04, 12, 13, 22, 23 | None (no admin role or screen) | todo |

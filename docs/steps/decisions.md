# Decisions

Answers to the questions asked by `/step`, shared by every step. One line per decision:
`- **<key>**: <answer> (step NN, YYYY-MM-DD)`

A step asks only for the keys not listed here. Edit a line to change a decision; steps already done won't be redone automatically.

<!-- decisions below -->
- **commit-policy**: Commit at the end of each part on a branch `step-NN`; the user merges. When a step is done, ask the user before pushing its branch (`git push -u origin step-NN`), and push only after they say yes; never push without asking, and never push unfinished parts. (step 01, 2026-12-01; push rule updated 2026-12-02)
- **vanilla-version**: Freeze `frontend/vanilla/` as an offline demo: no more syncing, « démo hors ligne » banner, not linted. (step 01, 2026-12-01)
- **docs-language**: French for new docs (runbooks, spec notes). (step 01, 2026-12-01)
- **spec-pdf**: Move the spec PDF to `docs/spec/`, out of `public/`. (step 01, 2026-12-01)
- **local-db**: Use the PostgreSQL 16 already installed on this machine for local development, without Docker, until every step that doesn't need Docker is done (decision `docker-last`). Docker Compose (T034) moves to step 03, which is deferred and must run before step 14. Steps 02 and 03 were swapped for this. (step 02, 2026-12-01; updated 2026-12-02)
- **db-naming**: English model and field names in code, mapped to the French table names (`client`, `site`, `page`, `section`, `verification_domaine`) and snake_case columns with `@@map`/`@map`. (step 02, 2026-12-01)
- **db-role**: In local dev, `backend/.env` connects as the `postgres` superuser to the database `siteforge` (no dedicated `siteforge` role). The URL stays only in the gitignored `backend/.env`. (step 02, 2026-12-01)
- **enum-values**: Enum values are English in the database, API and `shared` (`showcase | ecommerce`, `draft | published`, `available | taken | unknown`). The frontend translates them to French labels for display (« vitrine », « brouillon », « publié », « libre », « pris », « inconnu »). The prototype types in `builder.ts` keep their French values until the frontend is wired to the API (step 12). Applies to every enum, including later ones (e.g. product status `active | draft`, order statuses such as `new`), always with French labels in the UI. (step 02, 2026-12-01)
- **branch-setup**: When `/step` starts a new step, it runs `git switch main && git pull --ff-only` and creates `step-NN` from `main` without asking. It stops if the working tree has uncommitted changes or the pull cannot fast-forward. On `continue` it switches to the existing `step-NN`. See `.claude/skills/step/SKILL.md` § 3b. (step 02, 2026-12-01)
- **session-strategy**: Server-side sessions stored in PostgreSQL (`session` table), with an opaque random token in an httpOnly cookie; only the token's SHA-256 is stored. (step 04, 2026-12-01)
- **password-hash**: Argon2id with the `argon2` package. (step 04, 2026-12-01)
- **password-min-length**: 8 characters, enforced by the API and the sign-up form. (step 04, 2026-12-01)
- **rate-limits**: Auth: 5 per minute per IP+email and 20 per minute per IP. Generation: 10 per hour per client. (step 04, 2026-12-01)
- **logo-max-size**: 2 MB, as in the prototype. (step 05, 2026-12-01)
- **business-required-fields**: Name, activity and description are required, plus at least one of email or phone. (step 05, 2026-12-01)
- **svg-policy**: Accept SVG and sanitize it server-side (strip scripts, event handlers and external references). (step 05, 2026-12-01)
- **page-structure**: The vitrine site is one page of ordered sections with anchor navigation; the Pack 2 shop pages stay separate routes. (step 06, 2026-12-02)
- **schema-lib**: Zod schemas in `shared/`, also exported as JSON Schema (`z.toJSONSchema`) for Gemini's structured output. (step 06, 2026-12-02)
- **contact-form-action**: Save the message in the database (`contact_message` table) for the owner to read later, through a public, rate-limited endpoint; email notifications come in step 28. (step 06, 2026-12-02)
- **generation-sim**: Keep the invalid-output simulation as a backend dev-only option: `simulate=invalid-once|invalid-always` on `POST /api/generate-site`, ignored when `NODE_ENV=production`. (step 07, 2026-12-02)
- **postman-collections**: Keep a Postman collection per backend module in `docs/postman/` (`NN-<module>.postman_collection.json`, Postman v2.1) and the shared environment `SiteForge.postman_environment.json` (`host`, `baseUrl`, `email`, `password`, `siteId`, `logoUrl`…). When a step that adds or changes API routes is done: a new module gets a new numbered file; new or changed routes in an existing module are added to its file. Every request has a working example body and a description of its expected status codes; failing cases go in an `Error cases` subfolder. Ids that later requests need are saved with `pm.environment.set` (never collection variables), and new variables are added to the environment file. (step 07, 2026-12-02)
- **palette-extraction**: Client-side: draw the logo on a canvas and quantize its colors (no server dependency). (step 08, 2026-12-02)
- **save-mode**: Autosave after about 800 ms without typing, with an « Enregistré / Enregistrement… / Erreur » indicator. (step 08, 2026-12-02)
- **domain-cache-ttl**: 10 minutes, as in the prototype: a `verification_domaine` row is reused while `expires_at > now()`. (step 09, 2026-12-02)
- **domain-sim**: Keep the RDAP simulation as a backend dev-only option: `simulate=available|taken|error` on `GET /api/domains/check`, ignored when `NODE_ENV=production`, so the README checklist still works. (step 09, 2026-12-02)
- **docker-last**: Do every step that doesn't need Docker first, on the local PostgreSQL 16 (10, 11, 12, 13, 18, 19, 21–25, 27, 28, 31, 33, 30), then the Docker and hosting steps (03, 14, 15, 16, 17, 20, 26, 29, 32). Step 22 no longer waits for step 17; legal texts written before hosting and backups exist leave the host and the backup retention « à compléter », which steps 15 and 17 fill in. The order is in `docs/steps/STATUS.md` (« Run order »). (planning, 2026-12-02)
- **spec-location**: The spec notes live as French Markdown in `docs/spec/` (step 10: `docs/spec/rdap-afnic.md`). (step 10, 2026-12-02)
- **afnic-text-approval**: Approved as drafted: the wizard step 3 .fr block (title « Règles d'éligibilité de l'AFNIC pour un nom en .fr », four points on eligibility, accurate contact data, reserved names and « libre », responsibility; link to https://www.afnic.fr/observatoire-ressources/documents/charte-nommage/; checkbox « J'ai lu ces règles et je confirme que le titulaire du nom (moi-même ou mon entreprise) les respecte. »). The exact text is in `frontend/src/components/WizardSteps.tsx`. (step 10, 2026-12-02)
- **rdap-fixes**: Apply the three fixes of `docs/spec/rdap-afnic.md`: query each extension's registry directly (static map from the IANA bootstrap, rdap.org only as fallback), at most one in-flight request per registry with a pause after a 429 (Retry-After, capped at 60 s), and stricter name rules in `shared` (no « -- » in positions 3–4 except `xn--`; the .fr names the AFNIC charter forbids). (step 10, 2026-12-02)

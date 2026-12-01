# Decisions

Answers to the questions asked by `/step`, shared by every step. One line per decision:
`- **<key>**: <answer> (step NN, YYYY-MM-DD)`

A step asks only for the keys not listed here. Edit a line to change a decision; steps already done won't be redone automatically.

<!-- decisions below -->
- **commit-policy**: Commit at the end of each part on a branch `step-NN`; the user merges. Never push. (step 01, 2026-12-01)
- **vanilla-version**: Freeze `frontend/vanilla/` as an offline demo: no more syncing, « démo hors ligne » banner, not linted. (step 01, 2026-12-01)
- **docs-language**: French for new docs (runbooks, spec notes). (step 01, 2026-12-01)
- **spec-pdf**: Move the spec PDF to `docs/spec/`, out of `public/`. (step 01, 2026-12-01)
- **local-db**: Use the PostgreSQL 16 already installed on this machine for local development, without Docker, until the MVP features are done. Docker Compose (T034) moves to step 03, which is deferred and must run before step 14. Steps 02 and 03 were swapped for this. (step 02, 2026-12-01)

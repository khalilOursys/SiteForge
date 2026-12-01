# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

SiteForge is a two-folder repo. Each folder is its own project with its own `package.json`, so run commands from inside the folder, not from the repo root.

- `frontend/`: **Atelier Web**, a front-end-only prototype of an AI website builder for small French businesses. All the working code is here. Its own `frontend/CLAUDE.md` holds the full guidance (commands, the React and vanilla versions that must be kept in sync, the shared `localStorage` contract, the `src/lib/` business rules). Read it before changing anything under `frontend/`.
- `backend/`: empty for now. No server exists yet.

## Commands (frontend)

```bash
cd frontend
npm install
npm run dev     # http://localhost:3000 (React at /, vanilla at /vanilla/index.html)
npm run build
npm run lint    # tsc --noEmit; the only static check (there is no ESLint)
```

There is no automated test suite. `frontend/README.md` has a manual test checklist (in French) that covers both versions.

## What the backend is meant to replace

`frontend/README.md` ("Ce qui est réel vs simulé") lists what the browser prototype mocks today and what each mock should become on a server. Use it when work begins in `backend/`:

- AI generation: `generateSitePlan()` in `frontend/src/lib/aiGenerator.ts` (and its copy in `frontend/vanilla/app.js`) should call `POST /api/generate-site`. The AI API key must stay on the server and never reach the browser.
- Persistence: `localStorage` with images stored as data URLs should become PostgreSQL plus file storage (a `/data` volume, then S3-style object storage).
- Passwords: client-side SHA-256 should become server-side salted hashing (Argon2id or bcrypt).
- Publishing and hosting are simulated. Online payment is out of scope for v1.

The data shapes the server will need to accept are in `frontend/src/types/builder.ts`.

## Backlog workflow

`backlog.md` (French) holds the tickets T001–T065; `03_tickets_FR.xlsx` has the same content for T001–T062 (T063–T065 are only in `backlog.md`). The work is split into 33 steps that run through the `/step` skill (`.claude/skills/step/`): `/step NN` starts a step, `/step NN continue` resumes it in a new chat, and `/step` shows the status. State lives in `docs/steps/`: `STATUS.md` for the overview, `progress/NN.md` for each step's saved progress, and `decisions.md` for the user's answers, which apply to every step. When you change a ticket's status, edit its `**Statut :**` line in `backlog.md` (`À faire` / `En cours` / `Terminé`).

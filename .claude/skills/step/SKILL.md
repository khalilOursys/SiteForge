---
name: step
description: Run one step of the SiteForge backlog plan. "/step NN" starts step NN, "/step NN continue" resumes it in a fresh chat from its saved progress, and "/step" alone shows the status of every step.
argument-hint: "[status] | [NN] [continue|status]"
disable-model-invocation: true
---

# /step: work through the backlog one step at a time

Arguments: `$ARGUMENTS`

The backlog (`backlog.md`, 102 tickets T001–T102; T100 is step 50's and T101, found and fixed by step 50, its bug ticket; T099 (the « Grand écran » preview's site menu from the FAQ, open) is step 24's bug ticket; T086–T087 are step 43's bug tickets, fixed; T088–T090 are step 44's; T091–T093 are step 45's and T094, found and fixed by step 45, its bug ticket; T095 is step 47's and T097, found and fixed by step 47, its bug ticket; T096 is step 48's; T098 (and T054, moved from step 25) is step 49's; T066, the legal pages' finalisation split from T026 on 2026-12-03, is in step 20; T067–T069 are step 19's bug tickets and T073–T074 step 36's, all fixed outside any step; T084 (open) and T085 (fixed) are step 37's; T076–T078, step 41's, and T083, found by step 38, are fixed; T070, the modern design of the generated sites with 10 sector themes added on 2026-12-03, is step 35; T071, a design tuned to each client by the AI, is step 37; T072, a new look for the generated sites from reference sites, is step 38; T075, the platform admin panel added on 2026-12-04, is step 40; T079, a new template from a new reference site, is step 42; T080, customer accounts on the shop sites, T081, the generated sites' legal and FAQ pages, search and mini-cart, and T082, separate pages, a reassurance strip and social links, all added on 2026-12-08, are in step 38) is split into 51 steps (step 51 (T102, added on 2026-12-17, decision `section-models-step`: in Step 6's « Design » tab the client picks each section's layout between the existing ones and 20 section models the user made in another Claude account, dropped in `docs/section-models/`) runs next, before step 33; step 34, a final browser test added on 2026-12-02, has no ticket of its own and runs after every step that doesn't need Docker, before the Docker steps; step 35, added on 2026-12-03, runs first among the unfinished steps, before step 21; step 36, a full test after step 35 with before/after screenshots and no ticket, runs right after it; step 37 runs right after step 41, before steps 31 and 21, moved forward on 2026-12-04; step 38, a new look for the generated sites added on 2026-12-03, waited for a reference site and started on 2026-12-07, before step 37, which depends on it; step 39, a full test after step 38 with before/after screenshots and no ticket, runs right after it; step 40 runs right after step 23, moved forward on 2026-12-04; step 41, a full test after step 40 (the admin panel's access, data and log checks, then the whole checklist) with before/after screenshots and no ticket, added on 2026-12-04, runs right after it, before step 37; step 42, a new template from a new reference site, is deferred until the user sends one, and each later reference gets its own step copied from it; step 43, real Gemini custom designs shown to the user (part J of step 37, moved on 2026-12-11, decision `gemini-designs-later`), runs as soon as Gemini answers again, before step 34; step 44 (T088–T090, added on 2026-12-12 during step 43, decision `design-scale-step`: different designs for hundreds of shops of one sector, Gemini-written working parts, a Gemini design at site creation; the user picks the parts when it starts) runs right after step 43, before step 34; step 45 (T091–T093, added on 2026-12-14, decision `subscription-billing-step`: subscription billing, the client pays SiteForge for the site, with a free trial after the first publication, a « Payer » button in Step 8 and the public site blocked when the trial ends unpaid; not step 27, which is about the shops' own payments) runs right after step 44, before step 31; step 46 (no ticket, added on 2026-12-14, decision `design-scale-gemini-later`: step 44's real Gemini checks, the recipe probes and designs of one sector with a long brief, shown to the user, moved there because `gemini-4-hydrogen` was overloaded) runs as soon as Gemini answers again, before step 34; step 47 (T095, added on 2026-12-15, decision `paid-designs-step`: each AI design after a site's 3 free ones costs 1 € (to confirm), added to the site's next subscription invoice instead of a separate payment, and during the trial to the first « Payer ») runs right after step 45, before step 31; step 48 (T096, added on 2026-12-15, decision `preview-pc-step`: a third Step 6 preview tab « Grand écran » at a real PC width, scaled to the panel) runs right after step 21, before step 24; step 49 (T098, with T054 moved from step 25, added on 2026-12-16, decision `shop-management-panel`: a « Gérer » space per shop site, with a sidebar like the admin panel, where the owner manages their customers and orders) runs right after step 24, before step 25; step 50 (T100, added on 2026-12-16, decision `custom-payment-form-step`: « Payer » opens a payment form in SiteForge's own design, in a modal, instead of redirecting to Stripe's hosted page; the Checkout Session of steps 45 and 47 is kept, shown with Stripe's Payment Element) runs right after step 25, before step 31; step 27 is deferred until the user decides between online payment and payment at pickup or delivery, at the latest after the beta (step 20), with step 28 right after it). Each step is one file under `.claude/skills/step/steps/NN.md`, and each step file is divided into **parts**. **One invocation completes at most one part.** This keeps each chat small, and the next part runs in a new chat with `/step NN continue`.

All paths below are relative to the repo root (`git rev-parse --show-toplevel`).

| File | Purpose |
|---|---|
| `.claude/skills/step/steps/NN.md` | The plan for step NN: tickets, what the prototype already has, questions, parts, verification |
| `docs/steps/progress/NN.md` | Saved progress for step NN. Created on the first run. It is the only memory between chats. |
| `docs/steps/decisions.md` | The user's answers to questions, shared by all steps |
| `docs/steps/STATUS.md` | Overview table of every step's status |
| `backlog.md` | The tickets. Update their `**Statut :**` line. |

## 1. Parse the arguments

- No arguments, or `status`: read `docs/steps/STATUS.md`, show the table, name the next step that isn't `done` or `deferred` and whose dependencies are `done`, taking steps in the **Run order** listed above the table (table order if there is none), and stop. Mention `deferred` steps separately.
- `NN status`: show that step's progress file (parts done, next action, blockers), or say it hasn't started, and stop. Change nothing.
- `NN` (accept `1` as `01`): start the step. If `docs/steps/progress/NN.md` already exists with status `in progress` or `blocked`, don't restart from scratch. Tell the user it was already started and resume as if `continue` had been given.
- `NN continue`: resume. If no progress file exists, start the step normally.
- If the step is `done` in STATUS.md, say so and ask whether to re-open it before doing anything.
- If the step is `deferred` in STATUS.md, say why (its step file explains) and ask whether to start it now before doing anything.

## 2. Load only what's needed (token budget)

Read only these files: the step file, `docs/steps/decisions.md`, the progress file (if it exists), and the files that the step file or the progress notes name. Do **not** read `backlog.md` in full, because the step file already holds the tickets' acceptance criteria. Use Grep or targeted reads to find code. Don't re-read large files (`frontend/vanilla/app.js` is about 6,500 lines, `GeneratedSiteView.tsx` and `WizardSteps.tsx` are about 1,400 each) beyond the ranges you need. `CLAUDE.md` and `frontend/CLAUDE.md` load automatically.

## 3. Check dependencies

The step file lists `Depends on steps`. If any of them isn't `done` in STATUS.md, tell the user which ones are missing. Ask with AskUserQuestion whether to proceed anyway (for example, to stub the missing piece) or stop.

## 3b. Set up the branch (decision `branch-setup`)

Do this without asking the user, before any file edit:

- **Starting a step** (`NN` with no progress file yet): run `git status --porcelain` first. If the working tree has uncommitted changes, stop and tell the user (don't stash, commit or discard them). Otherwise run `git switch main && git pull --ff-only`, then `git switch -c step-NN`. If the branch `step-NN` already exists, switch to it instead of creating it.
- **Resuming** (`NN continue`, or `NN` with a progress file): `git switch step-NN` (create it from an up-to-date `main` as above if it doesn't exist). Don't pull `main` into it.
- If `git pull --ff-only` fails (local `main` has diverged from `origin/main`) or `git switch` fails, stop and show the user the error. Never force, reset, rebase or merge to make it pass.

## 4. Ask the questions first

The step file has a **Questions** section. Each question has a key. For every key not already answered in `docs/steps/decisions.md`, ask with AskUserQuestion before writing any code: at most 4 questions per call, the recommended option first and labelled "(Recommended)". Make each question self-contained, because the user may not see earlier text. Append each answer to `docs/steps/decisions.md` as:

`- **<key>**: <answer> (step NN, YYYY-MM-DD)`

Ask only the questions that matter for the part you're about to do. Later parts can ask their own questions when they start. If you hit a real blocker mid-part (missing credentials, an external account, a product decision), ask then. Never invent secrets, domains, legal facts or business details.

## 5. Do one part

- First run: create `docs/steps/progress/NN.md` from the template below, set the step to `in progress` in STATUS.md, and set every ticket of the step to `**Statut :** En cours` in `backlog.md`. Each ticket's status line is identical text, so make the edit unique by including the `### TNNN :` heading line in `old_string`.
- Pick the first unchecked part and work through its tasks in order. After each task, tick it in the progress file and add a short note covering the files changed and any gotcha. The progress file must always be good enough for a fresh chat to pick up from.
- Follow the repo conventions: UI text in French, code and identifiers in English, and keep the shapes in the `shared` package (once it exists) as the single source of truth.
- If the part turns out bigger than one chat (you've edited many files or read many large ones and a lot remains), stop at a clean, compiling point, write a precise **Next action**, and treat the rest as still open.

## 6. Verify and close the part

Run the part's verification commands (lint, build, tests, or the listed checks). Report failures honestly in the progress file and to the user. Don't tick a part whose checks fail.

When the part's checks pass:
- Tick the part in the progress file, set `Last session`, and write the **Next action** for the next part.
- Commit according to `docs/steps/decisions.md` → `commit-policy`. Never push unless the user asks or the decision says so.
- If this was the **last part**, check every acceptance criterion in the step file's **Done when** section. Then set the step to `done` in STATUS.md and the progress file, and set its tickets to `**Statut :** Terminé` in `backlog.md`.
- If this was the **last part** and the step added or changed API routes (any `@Controller`, route decorator or DTO under `backend/src/`), update the Postman files in `docs/postman/` (decision `postman-collections`) and include them in the step's last commit. A criterion that only the user can confirm (lawyer review, beta customers, a second person deploying, a real VPS) stays open until the user confirms it. In that case leave the step `blocked` with the reason.

## 7. End the turn

Reply in a few lines:
- what was done in this part, and the verification result;
- what is left in the step, if anything;
- the exact next command: `/step NN continue` (in a new chat), or `/step MM` for the next step.

## Progress file template (`docs/steps/progress/NN.md`)

```markdown
# Step NN: <title>
Status: in progress | blocked | done
Last session: YYYY-MM-DD

## Parts
- [ ] A: <name>
- [ ] B: <name>

## Current part tasks
- [ ] <task copied from the step file>

## Next action
<one precise instruction: the file, function and command to start with>

## Notes
- <files created or changed, commands that work, gotchas, deviations from the plan and why>

## Open questions / blockers
- <none>
```

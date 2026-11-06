# Clerk Assist

A service for Indiana trial court clerk staff. It reads filings in any language, translates them into English for review, checks them for missing information against Indiana rules, and sorts the queue so error-prone filings come first. The clerk is the only user and makes every final call.

Build plan: `PLAN.md`. Work one phase at a time and stop for review after each.

## Commands
- `npm install` at the root (npm workspaces: `backend`, `frontend`)
- `npm test` runs all tests, including the checker regression gate
- `npm run eval` prints the scorecard; `npm run eval -- --ai quick` adds the AI pass
- `npm run dev` starts the backend on :3001 and the frontend on :5173 (Vite proxies `/api`)

## Hard rules
1. Legal information, never legal advice. Notes say what a rule requires or what is missing. Never judge the merits or a defense, predict outcomes, recommend what to do, or suggest wording for the filer.
2. Every finding cites a rule id from `seed/rules_corpus.json`. Never add a rule from memory. A new rule needs an official source URL, an effective date, and a verification note, and goes into the corpus in its own commit.
3. Never auto-reject. Rejection is allowed only on Trial Rule 88(A)(1) grounds, and the backend enforces it.
4. Synthetic data only. No real filings or personal information in the repo, tests, logs, or prompts.
5. Never log filing text. Log ids, counts, timings, and error codes only.
6. Mask Social Security numbers and complete account numbers before any external API call. They never leave the machine.
7. Machine translation is for clerk review only. Label it everywhere it appears.
8. Triage is deterministic and explainable. AI never sets queue order. Weights live only in `backend/src/triage/config.ts`.
9. Port `seed/checker.js`; don't rewrite it. Change it only after writing a failing test, then rerun the regression gate.
10. Ask the user before adding a dependency that isn't in PLAN.md, before the first call to any external API, and before changing the regression gate numbers.

## Conventions
- TypeScript strict. Validate with zod at every boundary: HTTP input, AI output, file metadata.
- Keep checks, triage, and translation mapping as pure functions. Side effects belong only in `store`, `jobs`, `server`, and `llm/provider`.
- Small files with one job each. Every bug fix adds a test.

## Writing style (UI copy and docs)
- Plain language, sentence case, active voice. Write for a busy clerk.
- No em dashes.
- Say "could not verify," never "fake." Say "missing," not "wrong."

## When unsure
If a task needs a legal rule or court practice that isn't in the corpus, don't guess. Add the question to `docs/open-questions.md`, leave a TODO pointing to it, and tell the user.

## Definition of done for every phase
- `npm test` passes, including the regression gate.
- The `npm run eval` output is included in the phase summary.
- From Phase 6 on, the log-scrub test passes.

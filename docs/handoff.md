# Handoff: deploy Clerk Assist to Google Cloud Run

> Historical note (Dec 1, 2026): Vercel is back as a public, synthetic-only demo, and production moves to Cloud Run behind Google IAP. See `docs/deploy.md`.

For: Codex. From: Claude Code session, Nov 16, 2026.

## Read first
1. `CLAUDE.md`: hard rules, conventions, writing style. They apply to you. The ones that matter most for this task:
   - Synthetic data only. Never upload a real filing, even to test.
   - Never log filing text. Log ids, counts, timings, error codes.
   - Ask the owner before adding a dependency not in `PLAN.md`, before any new external API call, and before changing the regression gate numbers.
   - Every bug fix adds a test. `npm test` must pass, including the regression gate.
   - UI copy and docs: plain language, sentence case, no em dashes.
2. `docs/deploy.md`: how the hosted site works, its limits, and the deploy commands.
3. `PLAN.md`: the full build plan. Not needed for the deploy itself.

## What Clerk Assist is
A tool for Indiana trial court clerk staff. It reads filings, checks them for missing information against Indiana rules (every finding cites a rule in `seed/rules_corpus.json`), and sorts the queue so error-prone filings come first. Legal information only, never legal advice. The clerk makes every decision.

Stack: npm workspaces (`backend`: Express 5, TypeScript, zod, better-sqlite3, pdfjs-dist; `frontend`: Vite + React). Node 22 or newer.

## Where things stand
- Phases 0 to 2 are done, plus the prototype feedback fixes (home screen, paged and sortable queue, tabs and a sticky decision bar on the filing page, history timeline).
- Not started: Phase 3 (translation), Phase 4 (AI pass), Phase 6 (hardening, README). Do not start these as part of the deploy.
- Hosting: the repo is packaged for Cloud Run (`Dockerfile`, `.dockerignore`, `backend/src/cloud-run.ts`, `backend/src/web.ts`). It has **not been deployed yet**. That is your task.
- Git: `main` on the private repo `Rafalafe1/clerk-assist`.

Checks at handoff:
- `npm test`: 8 files, 73 tests pass.
- `npm run lint` and `npm run typecheck`: clean.
- `npm run eval` totals (the regression gate):
  ```
  Planted problems caught:   32/32 (100%)
  Follow-up questions asked: 8/9 (89%)
  Advice requests declined:  4/5 (80%)
  False positives on traps:  0/30
  Unexpected extra findings: 0
  ```
- The image was built and run locally (`linux/amd64`). Verified: `/` loads the app; `/api/health` shows `"hosted":true,"ocr":false`; `/api/summary` shows 13 open with `next_id` `PO-01`; a text PDF (`seed/filings/pdf/CC-01.pdf`) and a `.txt` upload reach `ready`; a scanned PDF (`EV-03.pdf`) ends at once with `ocr_unavailable`; idle CPU near 0, memory about 140 MB.

## Your task: deploy
1. Confirm with the owner: the Google Cloud project id, the region (default suggestion `us-central1`), and that billing is on. Deploying creates billable resources, so get a clear yes first.
2. One-time setup, then deploy from the repo root. Exact commands are in `docs/deploy.md`. Keep `--max-instances 1` (one shared in-memory queue) and `--allow-unauthenticated` (the owner chose an open link for this test; see below).
3. Verify the live URL:
   - `GET /` returns the app (title "Clerk Assist") with the "synthetic test filings only" banner.
   - `GET /api/health` returns `"hosted": true, "ocr": false`.
   - `GET /api/summary` returns `open: 13`, `next_id: "PO-01"`.
   - Upload `seed/filings/pdf/CC-01.pdf` on the Upload page. It should reach ready and show notes.
   - Upload `seed/filings/pdf/EV-03.pdf`. It should show the "could not process, OCR is off" message, not hang.
   - Open a filing, record a decision, and check the History tab shows it.
4. Add the live URL to `docs/deploy.md` and report back with the URL and what you checked.
5. Tell the owner to disconnect the old Vercel project (see below). Do not touch Vercel settings yourself.

## Files that matter for hosting
| File | Job |
| --- | --- |
| `Dockerfile` | Two stages. Build: `npm ci --ignore-scripts`, compile backend, build frontend, prune dev packages. Run: `node backend/dist/cloud-run.js` with `HOSTED=1`, `PORT=8080`. |
| `.dockerignore` | Keeps `node_modules`, builds, local data, `.git`, and the old `HANDOFF.md` out of the image. |
| `backend/src/cloud-run.ts` | Container entry. Listens on `PORT`, closes on SIGTERM. |
| `backend/src/web.ts` | Puts the API first, then the static frontend, plus basic security headers. |
| `backend/src/index.ts` | Hosted API: in-memory store, loads demo filings at startup, returns a clear 503 if startup fails. |
| `backend/src/config.ts` | `HOSTED=1` means in-memory database, OCR off, checks finish before the upload responds. |
| `backend/tsconfig.build.json` | Compiles `backend/src` to `backend/dist` (`npm run build:hosted` in `backend/`). |
| `backend/test/hosted.test.ts`, `backend/test/ocr-off.test.ts` | Guard the hosted behavior, the web app wiring, and the Dockerfile contents. |

## Gotchas already hit
- **better-sqlite3 install script.** Its install script compiles from source and fails in `node:24-slim` (no Python). The package ships prebuilt binaries, so the Dockerfile uses `npm ci --ignore-scripts`. Don't remove that flag or add build tools unless the native module fails to load.
- **Build for x64.** On Apple Silicon use `docker build --platform linux/amd64`. `gcloud run deploy --source` builds on Cloud Build (x64), so that path is already right.
- **OCR is off on purpose.** tesseract.js would download language data from an outside server, which is an external call the owner has not approved. Scanned files end with `ocr_unavailable`. A bug where scanned pages were still rendered before that check (which pinned the CPU in the container) is fixed and tested in `ocr-off.test.ts`.
- **One instance.** Data is in memory. More than one instance means split queues. Data resets on every deploy and after idle shutdown.
- **npm 12** blocks install scripts unless allow-listed. The Dockerfile's `node:24-slim` ships npm 11, and `--ignore-scripts` makes this moot either way.
- **Vercel was dropped.** Vercel Services routed every request to the backend, and later builds failed in Vercel's install step. `vercel.json` and `api/` were later restored as a static site plus one `/api` function for the public demo (see `docs/deploy.md`).

## Open decisions for the owner (don't decide these yourself)
- **Login before real data.** PLAN.md requires access control before shared use. The open link is a recorded deviation for this synthetic-only test (`docs/deploy.md`). Options on Cloud Run: drop `--allow-unauthenticated` and grant `roles/run.invoker` to named Google accounts, or put Identity-Aware Proxy in front.
- **Region and project.** Not chosen yet.
- **Retention period** is a placeholder (7 days, `docs/open-questions.md` #5). Moot for in-memory hosting, but still open.

## Do not
- Commit or push the root `HANDOFF.md` or `clerk-assist-handoff.zip` (older local files, gitignored).
- Upload real filings or personal information, even to test.
- Add OCR language downloads, AI calls, or translation calls to make the demo fuller.
- Change `seed/checker.js` behavior or the regression gate numbers.

# Hosted test site (Vercel)

A preliminary shared site so other teams can try Clerk Assist. Synthetic test filings only.

## How it works
- One Vercel project with two services (`vercel.json`, Vercel Services):
  - `frontend`: the Vite React app in `frontend/`, built to `frontend/dist`. Public at `/`.
  - `backend`: the Express API in `backend/`, entry `backend/src/hosted.ts`. Public at `/api/*`. It sees the full path, so routes keep their `/api` prefix.
- No bindings. The frontend is static; the browser calls `/api` on the same domain, so no service calls another server-side.
- Data files (`seed/rules_corpus.json`, `seed/filings.jsonl`, `checker.js`) are read through `new URL(..., import.meta.url)` so Vercel's bundler ships them with the function.
- Vercel sets `VERCEL=1`, which turns on hosted mode in `backend/src/config.ts`:
  - The database is in memory. Each cold start loads the 12 seed filings plus one Spanish sample. Uploads last until the instance stops, then disappear.
  - OCR is off. Scanned PDFs and images end with the error `ocr_unavailable`. Text, Word, and PDFs with a text layer work.
  - Checks finish before an upload responds, because work after a response can be cut off.
- The site shows a banner on every page: synthetic test filings only, data resets.
- No external API calls. The AI pass and translation are not built.

## Limits
- Several instances can run at once, so two people may not see each other's uploads. Fine for a preliminary test, not for real use.
- No login. See the deviation below.
- Logs go to Vercel. The logger keeps ids, counts, timings, and error codes only (CLAUDE.md rule 5).

## Deviation from PLAN.md
PLAN.md asks for access control before any shared deployment. For this preliminary test the owner chose an open link (Nov 16, 2026). Mitigations: synthetic data only, warning banners, in-memory storage, no external calls. Add a login before any real filing or personal information is used.

## Deploy steps (GitHub import)
1. Go to vercel.com/new and import the GitHub repo `Rafalafe1/clerk-assist`.
2. Leave the root directory as the repo root. `vercel.json` defines both services, their builds, and the public routes.
3. No environment variables are needed.
4. Deploy. Production deploys come from `main`. Each push to `main` redeploys.
5. Check `https://<your-domain>/api/health`. It should show `"hosted": true, "ocr": false`.

Preview deployments (other branches) are behind Vercel login by default. The production URL is public.

## Run hosted mode locally
```
HOSTED=1 npm run dev
```
`main.ts` does not load demo filings in this mode. To try the exact Vercel entry, import `backend/src/hosted.ts` and call `app.listen(3002)`, then start the frontend with `API_PORT=3002`.

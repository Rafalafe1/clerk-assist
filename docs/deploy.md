# Hosted test site (Google Cloud Run)

A preliminary shared site so other teams can try Clerk Assist. Synthetic test filings only.

## How it works
- One container (`Dockerfile`) serves the API and the built frontend on one port.
  - Build stage: `npm ci --ignore-scripts`, compile the backend to JavaScript (`backend/dist`), build the frontend (`frontend/dist`), drop dev packages.
  - Run stage: `node backend/dist/cloud-run.js`. API routes run first (`/api/*`). Other paths get the static frontend. The app uses hash links (`#queue`), so `/` is the only page.
- `HOSTED=1` is set in the Dockerfile and turns on hosted mode in `backend/src/config.ts`:
  - The database is in memory. Each start loads the 12 seed filings plus one Spanish sample. Uploads last until the instance stops, then disappear.
  - OCR is off. Scanned PDFs and images end with the error `ocr_unavailable` right away. Text, Word, and PDFs with a text layer work.
  - Checks finish before an upload responds.
- The site shows a banner on every page: synthetic test filings only, data resets.
- No external API calls. The AI pass and translation are not built.
- `--ignore-scripts` is safe here: better-sqlite3 ships a prebuilt Linux x64 binary, and the image was tested with it.

## Limits
- Run with `--max-instances 1` so everyone sees the same in-memory queue. With more instances, people may not see each other's uploads.
- Data resets whenever Cloud Run stops the instance (after idle time, or on each deploy).
- No login. See the deviation below.
- Logs go to Cloud Logging. The logger keeps ids, counts, timings, and error codes only (CLAUDE.md rule 5).

## Deviation from PLAN.md
PLAN.md asks for access control before any shared deployment. For this preliminary test the owner chose an open link (Nov 16, 2026). Mitigations: synthetic data only, warning banners, in-memory storage, no external calls. Add a login before any real filing or personal information is used. On Cloud Run, the simplest options are removing `--allow-unauthenticated` (Google sign-in through IAM) or putting Identity-Aware Proxy in front.

## Deploy
One-time setup (needs a Google Cloud project with billing):
```
gcloud auth login
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```
Deploy from the repo root (Cloud Build builds the Dockerfile):
```
gcloud run deploy clerk-assist --source . --region us-central1 --allow-unauthenticated --max-instances 1 --memory 1Gi --cpu 1 --port 8080
```
Check `https://<service-url>/api/health`. It should show `"hosted": true, "ocr": false`.

## Run the container locally
```
docker build --platform linux/amd64 -t clerk-assist:local .
docker run --rm -p 8090:8080 clerk-assist:local
```
Then open http://localhost:8090. On Apple Silicon the `--platform` flag matches Cloud Run's x64 machines.

## Public demo: Vercel
Vercel hosts a public demo with synthetic data only. It is not the production site.
- `vercel.json` builds the hosted backend and the frontend. `api/index.js` is the one API function; `/api/*` rewrites to it.
- `VERCEL=1` turns on `PUBLIC_DEMO` in `backend/src/config.ts`. On the demo, AI calls and settings writes are always off, so no API key can be set or used there.
- Uploads are capped at 4 MB to stay under Vercel's 4.5 MB request limit.
- Each function instance keeps its own temporary queue, so data may differ between requests or users.

## Production target
Production runs on Cloud Run behind Google Identity-Aware Proxy (IAP), with a login for every user. That work is in progress; see the production plan phases P1 to P6. Until it lands, the Cloud Run site above stays a synthetic-only test.

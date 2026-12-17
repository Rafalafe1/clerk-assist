# Hosted test site (Google Cloud Run)

## Current deployment (verified December 13, 2026)

- Project: `project-86ab89d1-db99-4ef2-868`, region `us-central1`, service `clerk-assist`.
- URL: https://clerk-assist-243283703276.us-central1.run.app
- The Dockerfile was built by Cloud Build. The service uses a separate runtime service account, IAP, and a one-instance limit at both service and revision level.
- IAP grants access to `domain:northeastern.edu`, `raphaeljarasogueco@gmail.com`, and `kgrady1519@gmail.com`; the two named accounts are application administrators and OAuth test users. The external OAuth consent screen is still in Testing mode, so Northeastern access is not yet generally available: eligible individuals must also be added to the OAuth test-user list until publishing prerequisites are completed.
- Raphael's sign-in and administrator role were verified. The home page showed 13 seed filings; a synthetic text PDF produced notes, a scanned PDF reported that OCR is off, and a test decision appeared in history. Sign-in as the other account and denial of an unauthorized signed-in account have not been tested.
- Health reported hosted mode with AI, translation, and OCR off. An unauthenticated request redirected to Google sign-in.
- On December 13, the Google Cloud Vertex AI provider was configured for `gemini-3.1-flash-lite` on the global endpoint. Synthetic requests produced some successful translations but also HTTP 403 account-eligibility errors; review has not passed an end-to-end live test. Revision `clerk-assist-00007-5sz` has AI review and translation disabled until the billing account eligibility issue is resolved. The runtime identity has Vertex AI User access, and the unused Anthropic secret is not attached to the service. The local structured-output fix and AI review button are not deployed.
- This deployment is for synthetic data only. The in-memory queue resets when the instance stops or is replaced. Do not use real filings or personal information.

## Public synthetic demo (December 13, 2026)

- URL: https://clerk-assist-public-243283703276.us-central1.run.app
- Service `clerk-assist-public`, revision `clerk-assist-public-00001-nj4`, uses its own unprivileged runtime identity and a separate in-memory queue. Everyone can access it; use synthetic data only.
- `PUBLIC_TEST_SITE=true` and `AUTH_MODE=off`: AI and translation are off, and settings cannot be changed. The instance limits are one at both service and revision level.
- A basic filter rejects recognizable bot/scanner user-agent strings, plus per-IP limits of 120 requests and 12 writes per minute. User-agent checks are easy to evade and do not authenticate users or provide comprehensive bot protection. Shared network users share a limit.
- The protected `clerk-assist` service remains separate and IAP-protected.

**Email-link migration in progress:** A separate `clerk-assist-auth-test` Cloud Run service tests Google Identity Platform email links. Its APIs accept verified `@northeastern.edu` identities and the two existing administrator emails. The original `clerk-assist` service remains IAP-protected; do not switch it to email-link mode until a real mailbox sign-in has passed and its protected APIs and callback log exclusion have been verified. A synthetic Identity Platform token test reached the protected queue, but requested sign-in emails did not appear in the Northeastern test mailbox; a Gmail test arrived in spam. Delivery to the university is unresolved. Cloud Run request logs for `/auth/complete` are excluded from the default sink to avoid retaining one-time codes. Firebase email-link sends are subject to Google quota.

The earlier open test commands below are historical. Do not use `--allow-unauthenticated` for this service. Use direct Cloud Run IAP and keep both the service and revision instance limits at one.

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

## Production target: Cloud Run behind IAP
Production runs on Cloud Run behind Google Identity-Aware Proxy (IAP). Every request needs a signed-in Google account that IAP allows.

### Sign-in settings
| Variable | What it does |
| --- | --- |
| `AUTH_MODE` | `iap` (default when `HOSTED=1`), `dev` (default locally), or `off` (default on the Vercel demo). |
| `IAP_AUDIENCE` | The IAP audience string from the Google Cloud console. Without it, `iap` mode answers 503 on every API call (fails closed). |
| `ADMIN_EMAILS` | Comma-separated emails allowed to change settings. Everyone else is a clerk. |
| `DEV_USER_EMAIL` | The fixed local user in `dev` mode. Default `clerk@example.test`. |
| `RATE_LIMIT_PER_MIN` | Requests per minute per signed-in user. Default 300. |
| `RATE_LIMIT_WRITES_PER_MIN` | Uploads, rechecks, and decisions per minute per user. Default 30. |

How it works:
- The backend checks the `x-goog-iap-jwt-assertion` header on every `/api` call except `/api/health`, using Google's public keys (fetched from www.gstatic.com and cached for an hour). Requests without a valid header get 401.
- Decisions and rechecks are recorded in the audit log under the signed-in email. Clerks no longer type a name, except on the anonymous Vercel demo.
- `GET /api/me` returns the signed-in email and role.
- Security headers on every response: strict Content Security Policy (this site only, no inline code), HSTS, no framing, no referrer, nosniff.
- Rate limits are in memory per instance. With `--max-instances 1` that is exact.

### API key and Options settings
Admins (listed in `ADMIN_EMAILS`) set the Anthropic API key and the AI toggles through the settings API (`/api/settings`). The Options screen comes in a later phase. The key is write-only: the API shows only whether a key is set, its last 4 characters, and when it was set.

| Variable | What it does |
| --- | --- |
| `ANTHROPIC_KEY_SECRET` | Cloud Run. A Secret Manager secret, `projects/<project>/secrets/<name>`. Saving adds a version; removing destroys all versions. The service account needs `roles/secretmanager.secretAccessor` and `roles/secretmanager.secretVersionManager` on that secret. |
| `SETTINGS_ENC_KEY` | Local. 32 random bytes, base64 (`openssl rand -base64 32`). The key is encrypted with AES-256-GCM in the SQLite settings table. Losing this value means setting the key again. |
| `ANTHROPIC_API_KEY` | Optional server key, used when none is saved. Options shows it as "set by server". |
| `AI_ENABLED_DEFAULT`, `TRANSLATION_ENABLED_DEFAULT` | Starting values for the toggles (`false` by default). Saved settings win. |

Notes:
- With no key storage configured, saving a key answers 503 `key_storage_not_configured`.
- Every settings change and key save or removal goes into a settings audit log (`/api/settings/history`, admins only) with the admin's email. The key itself is never logged or stored in plain text.
- On the public Vercel demo, AI is always off and settings cannot be changed.
- Open gap: the hosted database is in memory, so toggle changes reset to the `*_DEFAULT` values when Cloud Run restarts. The key in Secret Manager survives. A durable database is tracked for phase P6.

### AI features (translation and AI review)

The following describes the original direct Anthropic provider. The current Cloud Run revision instead uses the Google Cloud provider described above; it does not use an Anthropic API key.
Both are off until an administrator saves a key and turns them on.
- **Translation** runs on upload for lines in another language. Model: `translate_model` (default Claude Haiku 5.5). Shown everywhere as "Machine translation for clerk review only."
- **AI review** runs only when a clerk asks for it on a recheck (`?ai=quick` or `?ai=thorough`). Model: `judge_model` (default Claude Sonnet 5.5). Quick uses medium effort, thorough uses high.
- **What leaves the server:** Social Security numbers and complete account numbers are replaced with `[[PII0]]` placeholders first and never sent. Translation also masks case numbers, phone numbers, emails, links, dollar amounts, and numeric dates, and checks they come back unchanged. A last check refuses any call that still contains an SSN- or account-shaped number.
- **Checks on replies:** structured outputs plus zod. AI notes cite only corpus rule ids; a "missing" note without a valid rule becomes a question. AI notes are labeled "AI judgment" and never change queue order.
- **Refusals:** on Sonnet 5.5, Opus 5.5, and Fable 5.2 requests ask the API for its built-in fallback model if the first model declines. A refusal that still stands is recorded as `ai_refused`; the automatic findings stay.
- **Audit:** each filing's history records "translated", "translation_incomplete", "ai_review", or "ai_review_failed" with counts and error codes only.
- **Key test:** `POST /api/settings/api-key/test` (admins) makes one tiny call.
- `npm run eval -- --ai quick` uses a mock provider. Add `--real` (with `ANTHROPIC_API_KEY` set) to call Claude on the synthetic seed set.

### Deploy steps (owner)
1. Build the Dockerfile and deploy without `--allow-unauthenticated`. Keep the service and revision maximum instances at one and use the dedicated runtime service account. Set `AUTH_MODE=iap`, `IAP_AUDIENCE=/projects/243283703276/locations/us-central1/services/clerk-assist`, and the intended `ADMIN_EMAILS`.
2. Keep IAP enabled directly on Cloud Run, with its service agent granted `roles/run.invoker`. Grant intended users `roles/iap.httpsResourceAccessor` on the service, and add them as OAuth test users while the consent screen is in Testing mode.
3. Sign in and check `/api/health` and `/api/me`. Check that unauthenticated access redirects to sign-in and exercise the synthetic filing workflows. Configure Secret Manager separately only if AI features are approved.

The current open Cloud Run test deploy sets `HOSTED=1`, so after this change it needs either IAP (above) or `AUTH_MODE=dev` set explicitly to keep working as an open synthetic test.

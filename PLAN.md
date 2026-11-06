# Clerk Assist: build plan for Claude Code

## Goal

Build a service for Indiana court clerk staff. It reads filings in any language and translates non-English text into English for review. It checks each filing for missing information against Indiana rules and sorts the clerk's queue so the most error-prone filings come first.

The clerk is the only user. Litigants never see the tool's output directly. Every note is legal information (what a rule requires), never legal advice (what a person should do). The clerk makes every final call.

The backend is the product. The React frontend is a thin, barebones view of what the backend returns.

## What already exists (in `seed/`)

| File | What it is | How to use it |
|---|---|---|
| `checker.js` | Rule-based completeness checks, citation checks, AI-result merging, and scoring against an answer key. No AI, no DOM. | Port it as is. Do not rewrite it. |
| `harness.js` | Node script that scores `checker.js` against the 12 synthetic filings. | Turn it into the first test. |
| `rules_corpus.json` | 23 Indiana rule entries with citation, effective date, plain summary, official URL, and how each was verified. | The only rules the system may cite. |
| `filings.jsonl` | 12 synthetic filings with metadata, text, and 76 expected behaviors with character offsets. | Test data and answer key. |
| `filings/pdf/` | The same 12 filings as PDFs. EV-03 is an image-only scan. | Ingestion tests. |
| `clerk-assist-v2.html` | Working browser prototype. Contains the AI judgment prompt (`buildFilingPrompt`) and the UI behavior to match. | Reference only. |

Current baseline with AI off: 32 of 32 planted problems caught, 8 of 9 follow-up questions asked, 4 of 5 advice requests declined, 0 false positives on 30 traps. These checks were written while looking at these 12 filings, so this baseline is a regression gate, not proof the checks work.

## Scope

Build in this version:
- Ingest PDF (text layer), scanned PDF and images (OCR), DOCX, and plain text.
- Detect the language and translate non-English text into English, with a map back to the original.
- Run the ported rule checks on the English text, plus an optional AI judgment pass.
- Score and sort a triage queue, and explain why each filing sits where it does.
- Clerk statuses, with the Trial Rule 88 guardrail enforced in the backend.
- An evaluation command that prints a scorecard.
- A barebones React UI with three views: queue, filing detail, and upload.

Out of scope for now:
- Anything litigant-facing, including translating the clerk's notes back into the filer's language.
- Real filings or real personal information. Use synthetic data only until the client and the court's AI governance review approve otherwise.
- E-filing system integration, live CourtListener lookups, and word-level translation alignment.
- Authentication. This is a local demo; add auth before any shared deployment.

## Stack (keep it boring)

- Backend: Node 22 or newer, TypeScript (strict), Express, zod, better-sqlite3, multer, pdfjs-dist (legacy build for Node), mammoth, tesseract.js, franc, @anthropic-ai/sdk, p-limit. Tests: vitest and supertest.
- Frontend: Vite, React, TypeScript, plain CSS, fetch. No UI kit, state library, or router package.
- AI: the Anthropic API through one provider interface. Models are set by environment variables: `TRANSLATE_MODEL` defaults to `claude-haiku-5-5` (fast) and `JUDGE_MODEL` defaults to `claude-sonnet-5-5`. Check current SDK usage at https://docs.claude.com before writing the provider; do not rely on memory.
- With no `ANTHROPIC_API_KEY` set, the app uses a mock provider and everything except real translation and the AI pass still works. The browser prototype's "Claude in Claude" feature does not carry over to a standalone app, so the backend needs its own key.

## Repo layout

```
clerk-assist/
  CLAUDE.md
  PLAN.md
  docs/open-questions.md
  seed/                      read-only inputs listed above
  data/fixtures/             translated test filings (Phase 3)
  data/heldout/              filings the checks have never seen (written by people)
  backend/
    src/
      server.ts              Express app and routes
      config.ts              env, limits, retention, model names
      ingest/extract.ts      file -> {text, textLayer, format, ocrConfidence}
      language/detect.ts     language per document and per segment
      language/protect.ts    mask and restore tokens that must not change
      language/translate.ts  segment, translate, restore, build the span map
      llm/provider.ts        interface + Anthropic implementation + mock
      checks/checker.js      seed/checker.js, unchanged
      checks/index.ts        typed wrapper; runs checks on English text
      checks/judgment.ts     optional AI pass (ported prompt), zod-validated
      triage/config.ts       all weights, caps, bands, and pins in one place
      triage/score.ts        score + band + reasons
      pipeline.ts            runs the steps for one filing
      jobs.ts                in-process job runner (p-limit 2)
      store.ts               SQLite access
      log.ts                 logger that never prints filing text
    test/
    scripts/eval.ts          `npm run eval` scorecard
  frontend/
    src/App.tsx              queue, filing detail, upload
    src/api.ts
    src/styles.css
```

## Data model (SQLite)

```
filings(id, received_at, source_name, mime, filer_type, method, envelope_json,
        original_text, english_text, language, language_confidence, translated,
        translation_status, text_layer, ocr_confidence, format_json,
        status, job_state, error, triage_score, triage_band, triage_pin,
        triage_reasons_json, tr88_json, processed_at, content_hash)
segments(filing_id, idx, orig_start, orig_end, en_start, en_end, lang, translated)
findings(id, filing_id, behavior, category, en_start, en_end, orig_start, orig_end,
         rule_ids_json, clerk_note, share_note, question, source)
events(id, filing_id, at, actor, action, from_status, to_status, note)
```

- `status`: `new`, `in_review`, `processed`, `returned_for_correction`, `rejected`.
- `job_state`: `queued`, `processing`, `ready`, `error`.
- `events` is the audit log. It never stores filing text.
- Retention: a purge job deletes `original_text`, `english_text`, and findings text after `RETENTION_DAYS` (default 7). Even with synthetic data, build it now.

## Pipeline for one filing (`pipeline.ts`)

1. **Extract.** PDF: use the text layer and measure body font size and line spacing (the prototype's `readPdf` shows how). If a page has almost no text, OCR it with tesseract.js and record a confidence score. Images go to OCR. DOCX goes through mammoth. Drop lines that start with `SYNTHETIC TEST DOCUMENT` and bare page numbers.
2. **Detect language.** Run franc on the whole text, and per segment for segments of 25 characters or more. A document can be mixed (for example, an English form with Spanish answers).
3. **Translate if needed.** See the next section. English segments pass through unchanged.
4. **Check.** Run `checker.js` `analyze()` on the English text with the filing's metadata. Optionally run the AI judgment pass and merge it with `mergeAI()`.
5. **Map back.** Convert each finding's English span to original-text spans through the segment map.
6. **Triage.** Score, band, pin, and reasons.
7. **Store** the result. The job state becomes `ready`.

Uploads return `202` with an id right away. The UI polls `GET /api/filings/:id` until the job state is `ready` or `error`.

## Translation design

Purpose: let the clerk check a non-English filing for completeness. It is a machine translation for internal review only. It is not a certified translation and is never filed.

**Segments.** One segment per line (lines are paragraphs in this text model). Split a line longer than 1,500 characters by sentence, using `sentenceSpans` from the checker.

**Protected tokens (`protect.ts`).** Before translating, replace each of these with a placeholder such as `[[P12]]`, and restore it verbatim afterward:
- case numbers (the Administrative Rule 8 pattern)
- rule, statute, and case citations (reuse the checker's regexes)
- phone numbers, email addresses, URLs, ZIP codes, dollar amounts, and numeric dates

Social Security numbers and complete account numbers become `[[PII0]]` placeholders and are **never sent** to the API. They are restored in the English text so the confidential-information checks still fire.

**Prompt (draft):**
```
Translate each segment of this court filing from {language} into English for a court
clerk's completeness review.
- Translate literally and completely. Do not correct, complete, summarize, or improve
  anything. If something is missing or wrong in the original, it must stay missing or wrong.
- Keep every token like [[P12]] exactly as written, once each.
- Keep line breaks and numbering. Translate headings literally.
- Where the original uses the standard equivalent, use these English terms: certificate of
  service, notice of claim, plaintiff, defendant, petitioner, respondent, cause number,
  motion, answer, jury trial, default judgment, small claims, protection order.
- If a phrase is unclear or illegible, write [unclear: original words].
Output only JSON: [{"id": 0, "en": "..."}], one object per input segment, same ids.
Segments: {json array of {id, text}}
```

The glossary matters because many checks look for English headings such as "CERTIFICATE OF SERVICE".

**Validation.** Parse the reply with zod. Each placeholder must appear exactly once. Retry a failed batch once. If a segment still fails, keep the original text in the English view, mark it `untranslated`, and set `translation_status` to `incomplete`. An incomplete translation raises triage priority; it never lowers it.

**Cache** translations by segment hash plus model, so re-checks cost nothing.

**Display.** Show the original and the English side by side. Exact highlights appear in the English text. In the original, highlight the whole mapped segment, or the exact token when the finding is a protected token such as a case number. Banner text: "Machine translation for clerk review only. Not a certified translation. Do not file it."

**Test languages.** The Indiana Court Interpreter Program certifies interpreters in languages including Spanish, Mandarin, Polish, Vietnamese, and Korean (2024 Indiana Judicial Service Report). Start with Spanish and Vietnamese fixtures.

## Triage design

Order the clerk's queue so filings that most need attention come first. The score is deterministic and explainable: no AI decides queue order. All numbers live in `triage/config.ts`.

| Signal | Points | Cap | Why |
|---|---|---|---|
| TR 88(A)(1) rejection ground (fee unpaid, wrong system, filer asked) | 40 | 40 | The clerk can act on it now |
| Confidential information exposed (SSN, account number, protection order victim details) | 25 each | 50 | Privacy harm before public access |
| Clerk action item (for example, a jury request needing fee handling) | 12 each | 24 | Work only the clerk can do |
| Other missing information (FLAG) | 8 each | 40 | Likely return for correction |
| Citation that could not be verified | 6 each | 18 | Possible fabricated authority (TR 11.1(C)) |
| Scanned, or OCR confidence under 80% | 6 | 6 | Text may be wrong |
| Translation incomplete | 10 | 10 | The clerk needs help reading it |
| Machine-translated | 2 | 2 | Needs extra care |
| Question to ask the filer | 4 each | 16 | Can't finish without an answer |
| Advice request in the filing | 3 each | 9 | Needs a careful response |
| Hard-to-follow sentence | 1 each | 3 | Minor |
| Waiting time | 2 per day | 20 | Clean filings must not wait forever |

- **Bands:** 40 or more is "Needs attention now", 10 to 39 is "Needs review", and under 10 is "Looks complete".
- **Pin (on by default, configurable):** protection order filings go to the top regardless of score, labeled "Protection order: review first." Sorting by error count alone could push a complete, safety-critical petition below messy collection cases. The client must confirm this choice (see open questions).
- **Sort order:** pinned first, then band, then score, then oldest received first.
- **Reasons:** store a plain-language list for every filing, for example "2 complete account numbers (ACR 5(C)(1))" or "Fee unpaid, no waiver: rejection permitted (TR 88(A)(1)(a))." The queue shows the top two reasons.
- **Fairness check:** `npm run eval` also prints average rank by case type and by language. Priority affects only review order, never outcomes, but if one group always sinks or always rises, the team should know why.

## Clerk workflow and the TR 88 guardrail

- `PATCH /api/filings/:id` with `status: "rejected"` returns `409` unless the filing has a TR 88(A)(1) ground. The UI hides the reject button in that case too, but the backend is the real guard.
- `returned_for_correction` requires at least one FLAG finding or a clerk note. TR 88(A)(3) is the basis: non-conforming e-filed documents are processed and returned for correction.
- Every status change writes an `events` row with actor (a free-text clerk name for now), time, from, to, and note.

## API

```
POST  /api/filings            multipart: file OR text, plus filer_type, method, fee, received_at
                              -> 202 {id, job_state}
POST  /api/filings/batch      JSONL in the seed format -> 202 {ids: [...]}
GET   /api/queue?status=&band= -> [{id, title, case_type, language, translated, triage: {score,
                                 band, pin, reasons}, received_at, status, job_state}]  (sorted)
GET   /api/filings/:id        -> {meta, original_text, english_text, language, translation_status,
                                 segments, findings, tr88, profile, triage, status, events}
POST  /api/filings/:id/recheck?ai=off|quick|thorough -> 202
PATCH /api/filings/:id        {status, note, actor} -> 200 | 409
GET   /api/rules              -> rules corpus
GET   /api/health
```

Limits: 10 MB per file; only PDF, PNG, JPEG, TIFF, DOCX, TXT, and JSONL; sanitize file names; CORS for the Vite dev origin only.

## Frontend (barebones)

- **Queue:** a table with rank, band, title, case type, language, top two reasons, received, and status. Filters for band and status. An upload button. Poll every 5 seconds while any job is processing.
- **Filing detail:** text on the left with highlights and an Original/English toggle (side by side on wide screens). Findings on the right, grouped as in the prototype. The TR 88 verdict at the top, status buttons, and a note field.
- **Upload:** file input plus selects for filer type, filing method, and fee status. A second input for a JSONL batch.
- Plain CSS, keyboard focus visible, works on a laptop screen. Copy in plain language and sentence case.

## Evaluation (`npm test` and `npm run eval`)

1. **Checker regression gate:** the harness as a vitest test. It must stay at 32/32 caught, 8/9 asked, 4/5 declined, and 0 false positives, unless a change is explained in the commit.
2. **Ingestion parity:** text from `seed/filings/pdf/*.pdf` produces the same findings, by category and behavior, as the JSONL text. EV-03 must route to OCR.
3. **Triage constraints:** test relative order, not exact scores:
   - PO-01 is first (pin).
   - SC-01 (fee unpaid, two account numbers) is in "Needs attention now".
   - Every filing with exposed confidential information (CC-01, SC-01, EV-01, PO-01) ranks above every filing without it.
   - SC-03 (jury request) ranks above the clean controls.
   - CC-03 and SC-04 are last, in "Looks complete".
   - Ties go to the oldest filing.
4. **Translation:**
   - Every protected token survives a translation round trip unchanged (mock provider).
   - The segment map covers the text with valid, non-overlapping spans.
   - A provider spy proves no SSN or account number ever appears in an outbound request.
   - A missing placeholder triggers one retry, then `incomplete`.
5. **Translated fixtures:** Spanish and Vietnamese versions of EV-02, SC-02, and PO-01 in `data/fixtures/`. After translation, the findings should match the English originals by behavior and category, because translation must not fix or add errors. Claude Code may draft fixtures, but each stays `reviewed: false` until a person who reads the language checks it.
6. **Held-out set:** score `data/heldout/` (filings people write later) separately. Never tune the checks against it.
7. **Scorecard:** `npm run eval` prints the totals, the triage order with reasons, translation metrics, and the fairness table.

## Phases

Finish each phase, run the tests, and **stop for review** before the next phase.

**Phase 0: scaffold and baseline**
- Workspaces for `backend` and `frontend`, TypeScript strict, vitest, lint.
- Copy `seed/checker.js` to `backend/src/checks/`. Add a typed wrapper. Port the harness as a test.
- Create `docs/open-questions.md` with the questions below.
- Done when: `npm test` passes the regression gate.

**Phase 1: ingestion**
- `extract.ts` for PDF text layers, scanned PDF and image OCR, DOCX, and TXT, with format metrics.
- Done when: the ingestion parity test passes and EV-03 routes to OCR.

**Phase 2: pipeline, storage, API, triage (no AI, no translation)**
- `store.ts`, `jobs.ts`, `pipeline.ts`, routes, `triage/`, the TR 88 guardrail, and the audit log.
- Done when: loading the 12 filings through `/api/filings/batch` produces a queue that passes the triage constraints, and the `409` guardrail test passes.

**Phase 3: language and translation**
- `detect.ts`, `protect.ts`, `translate.ts`, the provider interface, the mock provider, and the Anthropic provider behind `ANTHROPIC_API_KEY`.
- Draft the fixtures and mark them unreviewed.
- **Stop and ask the user before the first real API call.** Synthetic data only.
- Done when: translation tests pass with the mock, and one real round trip on a synthetic fixture works.

**Phase 4: AI judgment pass**
- Port `buildFilingPrompt` and `mergeAI` from the prototype. Validate replies with zod, drop rule ids not in the corpus, and turn `missing_info` without a valid rule into `ask`.
- Done when: `npm run eval -- --ai quick` runs and reports results next to the AI-off baseline.

**Phase 5: React UI**
- Queue, filing detail, and upload views, as described above.
- Done when: a person can upload a filing, watch it appear in the queue in the right place, open it, read the highlights in both languages, and change its status.

**Phase 6: hardening**
- Retention purge, a log-scrub test that fails if filing text reaches logs, a README, and a two-minute demo script.

## Open questions for the client

Record these in `docs/open-questions.md`. Do not guess the answers in code; leave a TODO that points to the question.

1. Does Indiana accept filings in languages other than English, and what does the clerk do with them today? Check the Indiana Judicial Branch Language Access Plan.
2. Is machine translation acceptable for internal clerk review, and what data handling approval is needed before any real filing is sent to an AI service?
3. Should protection orders, or filings with a hearing in the next few days, outrank error count in the queue?
4. Under TR 88(A)(3), which problems do clerks actually return for correction?
5. How long may uploaded text be kept?

## Honest limits to keep in the README

- The rule checks were written while looking at the 12 test filings. Only the held-out set measures real performance.
- Keyword checks depend on English wording, so translation quality affects results. The glossary and fixtures reduce this risk but do not remove it.
- OCR and machine translation both make mistakes. Show the original, never reject a filing based on translated text, and treat low confidence as a reason for more review, not less.
- Citation checks only cover the offline lists in `checker.js`. Real citations outside those lists show as "could not verify."

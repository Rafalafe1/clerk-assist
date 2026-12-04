# Clerk feedback: feature plan

Source: clerk meeting notes, turned into features on 2026-12-01. Work one phase at a time and stop for review after each, same as `PLAN.md`.

## Decisions from the user

- "Attach the actual form" means two things: show the uploaded original next to the text, and compare the filing field by field against the official form.
- Deadline priority uses a clerk-entered due date and deadlines already in the rules corpus. No guessing dates from filing text.
- County checklists: build on statewide rules first. The county layer starts empty and fills only as local rules are supplied with official sources.
- The "Looks complete" band becomes "No problems found by checks." The clerk confirms with a "Confirm complete" action.

## Phase A: readable screen (low risk, frontend only)

- Text size control in the header: normal, large, extra large. Base size 18px. Choice saved per browser.
- Raise contrast and line height in the filing text and notes.
- Check keyboard focus outlines and screen reader labels on queue, detail, and upload.
- Done when: all three views work at extra large with no horizontal scroll at 1280px.

## Phase B: fee status and "no problems found"

- Fee line at the top of the detail view: "Fee paid", "Fee waiver order on file", "Fee not paid (TR 88(A)(1) ground)", or "Fee status not in envelope". Reads existing envelope fields. Cites TR88 and SC2.
- Rename the band label in `triage/config.ts` to "No problems found by checks."
- New clerk action "Confirm complete". It records an event and moves status to `processed`. It never rejects.
- Done when: tests cover each fee state and the confirm event.

## Phase C: per-filing checklist

- For each filing type, list every required item with a state: found, missing, or could not verify. Each item cites a rule id from the corpus.
- Built from the checker's existing logic. Passing items are new output; `checker.js` changes only after a failing test, then the regression gate reruns.
- Checklist data lives in one file per filing type, statewide only.
- County layer: an empty, typed slot per county code. No county items until a rule with an official source is added to the corpus in its own commit.
- Done when: every one of the 12 synthetic filings shows a full checklist and the gate numbers are unchanged.

## Phase D: deadline priority

- Clerk can set a due date on a filing (validated with zod, logged as an event).
- Corpus deadlines (for example the Small Claims 4(C) 10-day jury request window) count only when the rule is in the corpus and the start date is known.
- New triage signal: an incomplete filing with a deadline within N days gets points. Complete filings get none. Weights and N live only in `triage/config.ts`.
- Queue reason text: "Due in 3 days and missing 2 items."
- Done when: score tests cover due today, due soon, past due, and no deadline.
- Open question #6 holds the window and weight for client sign-off.

## Phase E: original document and form compare

- Detail view shows the uploaded original page (PDF render or image) next to the extracted text. Original files follow the same retention purge as text.
- Field-by-field compare: for each official form in scope, a field list with the official form URL, effective date, and verification note. The check marks each field filled, blank, or could not verify.
- Start with one form. Which one is open question #7.
- Done when: the chosen form's synthetic filings show the field list, and blank fields appear in the checklist.
- Status (2026-12-04): original view done for PDF, PNG, and JPEG uploads; TIFF and Word files download. Originals are purged with the text. Form compare covers OJA form PO-0100, the protection order petition; its field list waits for a person to confirm it (open question #7).

## Phase F: print view

- "Print" button on the detail view opens a print stylesheet: filing header, fee line, checklist, notes with rule ids, and filing text with highlights that still read in black and white (underline plus shading).
- Machine translation label prints on every page that shows translated text.
- Nothing prints that would read as legal advice. Same note text as the screen.
- Done when: print preview looks right for one English and one translated filing.
- Status (2026-12-04): Print button on the detail view. The printed copy has a header that repeats on every page and carries the machine translation label when the filing is translated. Highlights print as gray shading plus a different underline per kind, with a key. Machine translation is not built yet, so the translated layout was checked with a simulated translated filing.

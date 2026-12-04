# Open questions for the client

Code that depends on an answer has a `TODO(open-questions #N)` comment pointing here. Do not guess answers in code.

## 1. Non-English filings
Does Indiana accept filings in languages other than English, and what does the clerk do with them today? Check the Indiana Judicial Branch Language Access Plan.

- Status: open
- Affects: translation pipeline, banner copy

## 2. Machine translation and data handling
Is machine translation acceptable for internal clerk review, and what data handling approval is needed before any real filing is sent to an AI service?

- Status: open
- Affects: Anthropic provider, `language/translate.ts`, `checks/judgment.ts`
- Current choice: synthetic data only. Social Security numbers and complete account numbers are masked and never sent.

## 3. Queue priority for protection orders and near hearings
Should protection orders, or filings with a hearing in the next few days, outrank error count in the queue?

- Status: open
- Affects: `triage/config.ts` (pin settings)
- Current choice: protection order pin is on by default and configurable. Hearing dates are not used yet.

## 4. What clerks return for correction
Under TR 88(A)(3), which problems do clerks actually return for correction?

- Status: open
- Affects: `returned_for_correction` rule, triage weight for "other missing information"

## 5. Retention
How long may uploaded text be kept?

- Status: open
- Affects: `RETENTION_DAYS` in `config.ts`
- Current choice: 7 days (placeholder default from PLAN.md).

## 6. Deadline window for incomplete filings
How many days before a due date should an incomplete filing move up the queue, and by how much?

- Status: open
- Affects: `triage/config.ts` (deadline signal), `docs/clerk-feedback-plan.md` Phase D
- Current choice: placeholders in `triage/config.ts`. An incomplete filing due within 3 days gets 15 points; due today or past due gets 25. A filing with nothing to review gets none.

## 7. First official form for field-by-field compare
Which official Indiana form should the field compare cover first (for example the OJA protection order petition under IC 34-26-5-3, or the small claims notice of claim)?

- Status: open
- Affects: `docs/clerk-feedback-plan.md` Phase E
- Needs: official form URL, effective date, and a verification note before any field list is added.

## 8. County-specific filing requirements
Which counties does the client serve, and what local rules apply to filings there?

- Status: open
- Affects: county checklist layer, `docs/clerk-feedback-plan.md` Phase C
- Current choice: statewide checklist only. County layer stays empty until a local rule with an official source is added to the corpus.

## 9. Counting deadline days
How are deadline days counted (for example the S.C. 4(C) 10-day jury request window), and what start date does the clerk use?

- Status: open
- Affects: `backend/src/deadlines.ts`
- Why it matters: Trial Rule 6 (computing time) is not in the corpus, and the start date (when the defendant received the notice of claim) is not in the filing data.
- Current choice: the clerk enters every due date. The app shows the S.C. 4(C) text and suggests that deadline type when the checks find a jury request, but never computes a date.

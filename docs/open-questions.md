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

- Status: answered in part (2026-12-04). The user picked OJA form PO-0100, Petition for an Order for Protection and Request for a Hearing (Filed by Person Seeking Protection).
- Source: https://www.in.gov/courts/iocs/publications/po-forms/ lists PO-0100 as revised 07.01.26. Page footers read "Rev. by OJA. 07/2026".
- Built: `backend/src/checks/forms/po-0100.ts`, 17 fields, labels copied from the official PDF. Against the blank official form, all 17 read blank.
- Still needed: a person at the client must check the field list against the form and confirm. Until then the verification note says it is unchecked.
- Also confirm: the case number is left out because the clerk assigns it. Should a blank case number on a new petition be listed?
- Affects: `docs/clerk-feedback-plan.md` Phase E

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

## 10. Weight for blank fields on an official form
How much should each blank field on an official form (for now, PO-0100) raise a filing in the queue?

- Status: open
- Affects: `backend/src/triage/config.ts` (`form_blank`)
- Current choice: placeholder of 8 points per blank field, capped at 40, the same as an item the checks flag as missing. Any blank moves the filing out of "No problems found by checks", so Confirm complete is not offered until the clerk reviews it.

## 11. Accessibility contact
Who receives accessibility problem reports and requests for another format from clerk staff using Clerk Assist?

- Status: open
- Affects: `frontend/src/Accessibility.tsx` (Report a problem section)
- Why it matters: the DOJ Title II rule preamble recommends a way to report accessibility problems, backed by a process for handling them. IN.gov uses INgovManagement@iot.IN.gov and a feedback form, but that is for IN.gov sites, not this tool.
- Current choice: the statement tells staff to contact their supervisor or the court's Clerk Assist administrator. Replace with an official contact once the client names one.

## 12. Success targets for the user test, and Odyssey

`docs/testing-plan.md` proposes targets for the A/B pilot (for example 15 points more problems found and 25% less time per filing, with no more false flags). Are these the right bar for the court? And should a later version run inside Odyssey, or stay a separate review step? Nothing is built toward Odyssey integration until this is answered.

## 13. Filing fees on protection order petitions

Can a protection order petition ever reach the clerk marked as fee required and fee not paid, and if so, what should the clerk do? Indiana practice is that a petitioner seeking a protection order is not charged a filing fee, but no rule in `seed/rules_corpus.json` states this, so the checks have nothing to cite.

- Status: open
- Affects: `backend/src/checks/fee.ts`, `seed/checker.js` (TR 88(A)(1)(a) ground), protection order checklist
- Why it matters: the TR 88(A)(1) grounds are read from the filing envelope and do not look at case type. An e-filed protection order petition whose envelope says the fee is required and unpaid would show the Reject button, which is not what clerks should see on those petitions. The other two grounds, wrong case management system and the filer asking for rejection, can also appear on a protection order petition.
- Current choice: nothing special for protection orders. The fee state comes from the envelope only. Do not add a case type carve-out until a rule with an official source and an effective date is in the corpus, in its own commit.

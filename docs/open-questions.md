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

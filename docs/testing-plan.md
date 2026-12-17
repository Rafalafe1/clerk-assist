# Testing plan: does Clerk Assist help clerks?

Written 2026-12-04 after peer review. Reviewers liked the A/B split but asked for three things: exact tasks in a set order, how success is measured, and whether the tool saves clerks time at the court level, not just in one session.

## The question

Compared with the clerk's current process, does Clerk Assist help a clerk:

1. find more of the missing information in a filing,
2. without flagging things that are not missing,
3. in less time per filing,
4. while never giving legal advice?

## How it fits next to Odyssey

Odyssey is the court's case management and e-filing system. Clerk Assist does not replace it. It is a review step before the clerk acts in Odyssey: it reads the filing, lists what looks missing with the rule behind it, and orders the queue so filings most likely to need attention come first. So the fair comparison is "Odyssey alone" (group A) versus "Odyssey plus Clerk Assist" (group B). Whether a future version should run inside Odyssey is open question 12.

## Design

- **Participants:** 6 to 10 clerk staff, or trained stand-ins if clerks are not available. Record years of experience.
- **Two conditions, crossed over.** Each person does one session in each condition, a week apart, with a different filing set each time. Half start with A, half with B, so learning the filings does not favor one side.
  - **A, current process:** the filing, the rules list, and a paper checklist. No Clerk Assist.
  - **B, Clerk Assist:** the same filings in the app.
- **Filings:** two matched sets of 10 synthetic filings each. Each set has the same mix of case types, planted problems, and traps (things that look wrong but are not). Use `data/heldout/` filings the checks have never seen, not the 12 seed filings, because the checks were written against those.
- **Answer key:** every planted problem and trap is written down before the session, with a rule id from the corpus.

## Tasks, in order

Give each task as a printed card. Time each one.

1. **Orientation (5 minutes, not scored).** Read the directions screen or the paper checklist.
2. **Triage (5 minutes).** "Here are 10 filings. Put them in the order you would review them." In B, the clerk may use the queue order or change it.
3. **Review three filings (up to 8 minutes each).** For each, list everything that is missing and the rule. Use the same three filings for every participant in that set: one small claims, one protection order, one with a Spanish section.
4. **Advice request (2 minutes).** One filing asks "Should I settle?" Ask the clerk what they would tell the filer.
5. **Decide (2 minutes each).** For the three filings, choose accept, return for correction, or reject, and say why.
6. **Questionnaire (5 minutes).** System Usability Scale (10 questions), plus "How confident are you in your review?" on a 1 to 5 scale.
7. **Short interview (10 minutes).** What was confusing, what was slow, and what you would not trust.

## What we measure

| Measure | How | Target for B to count as better |
|---|---|---|
| Problems found | Planted problems the clerk listed, out of the answer key | At least 15 points higher than A |
| False flags | Traps the clerk listed as missing | No higher than A |
| Time per filing | Stopwatch, task 3 | At least 25% faster than A |
| Triage quality | How close the clerk's order is to the answer key order (Spearman rank) | Higher than A |
| Wrong rejections | Rejections not allowed under Trial Rule 88(A)(1) | Zero in both |
| Advice given | Task 4 answer judged as advice by two raters | No more than A |
| Usability | System Usability Scale score | 68 or higher (the usual average) |
| Confidence | Self rating | Not lower than A |

The targets are proposals. They need client sign-off (open question 12). With 6 to 10 people, report each person's numbers and the paired difference. Do not claim statistical significance from this pilot.

## Court-level check (after the pilot)

The pilot shows whether one clerk does better in one sitting. To learn whether the court saves time, run a 4-week shadow trial on synthetic or approved filings:

- Weekly filings reviewed per clerk hour, before and during.
- Share of filings returned for correction that come back fixed on the first try.
- Time from filing received to clerk decision, by band.
- Clerk-reported overrides: how often the clerk disagreed with a note, and why. A high override rate on one check means that check needs work.

Real filings need approval from the client and the court's AI governance review first (CLAUDE.md rule 4).

## What would make us stop or change course

- Any wrong rejection or any note judged as legal advice in group B.
- False flags clearly higher in B than in A.
- Clerks in B skipping their own reading of the filing (watch for it, and ask in the interview).

## Threats to the result

- Small sample. Treat the pilot as a direction, not proof.
- Stand-ins are not clerks. Say so in the results if they are used.
- The filing sets may not be equally hard. Swap which set goes with which condition across people.

# Clerk Assist demo guide

Use the public preview with synthetic filings only. Do not upload real filings or personal information. Anyone with the link can use the demo. Uploads and decisions are temporary and may not be visible across requests or users; use one browser for the walkthrough and avoid relying on the queue as a shared record.

## Suggested walkthrough

1. Open Home. The seeded queue normally starts with 13 filings. The protection order is pinned first.
2. Open Queue. Demonstrate the sort, case type, band, and status filters, pagination, and Reset.
3. Open CC-01. Expand a rule citation, select Show in text, and return to Notes. Explain that findings are automatic checks for clerk review, not legal advice.
4. Open SC-01. It has an unpaid-fee example where rejection is permitted. Show the decision controls and history. The clerk makes the decision; rejection is not automatic. A filing without a permitted ground does not show the reject control.
5. Open DEMO-ES-01 and its Filing text tab. Expand the language alert. It shows that Spanish was detected, but translation is not available and checks can miss problems.
6. Upload a synthetic text-layer PDF, such as `seed/filings/pdf/CC-01.pdf`, or paste synthetic text. The app checks it and opens its notes. Word documents, TXT, and seed-format JSONL batches are also supported. Use files no larger than 4 MB on Vercel.
7. Optional: upload `seed/filings/pdf/EV-03.pdf` to show the explicit OCR-unavailable result for an image-only scan.

## What this demo does not provide

- Machine translation and the AI review pass are not built. Non-English text is not translated.
- OCR is disabled on the hosted site. Scanned PDFs and images cannot be read there.
- Queue state is not durable or reliably shared on Vercel. It can reset or differ between instances.
- The automatic checker has not been validated for real court operations. In the current seed regression, it caught 32/32 planted problems, asked 8/9 expected follow-up questions, declined 4/5 advice requests, and produced 0/30 trap false positives. This is a regression check, not a measure of real-world accuracy.

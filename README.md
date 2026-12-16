# Clerk Assist

A Team 6 course prototype for Indiana trial court clerk staff. The prototype flags possible missing information, shows the sources for findings and explains queue priority. The clerk makes every decision. It provides legal information, not legal advice. It is not a production court system. Use only synthetic documents; never upload real filings or personal information.

## Try the hosted prototype

See [grader quick start](docs/grader-quick-start.md) for the public link, sample upload and known limitations.

## Run locally

Use Node.js 22 or newer and npm. From the project root, run:

```sh
npm ci
npm run dev
```

Open http://localhost:5173. The API listens on port 3001 and the frontend proxies API calls. A local synthetic walkthrough does not need an external AI key. See `seed/rules_corpus.json` for rule sources and verification notes.

## Check changes

```sh
npm run typecheck
npm run lint
npm test
npm run eval
npm run build -w frontend
```

The regression scorecard measures known synthetic cases. It does not establish accuracy on unseen or real filings.

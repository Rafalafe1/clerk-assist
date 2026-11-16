// Hosted build step: copy the seed files the API reads into backend/seed-data,
// so they ship with the backend function even if files outside backend/ are left out.
/* global console */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(backend, "seed-data");
fs.mkdirSync(out, { recursive: true });
for (const f of ["rules_corpus.json", "filings.jsonl"]) {
  fs.copyFileSync(path.join(backend, "..", "seed", f), path.join(out, f));
  console.log(`copied seed/${f}`);
}

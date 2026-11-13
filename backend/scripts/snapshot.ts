// Builds a read-only snapshot of API responses for the hosted demo (synthetic seed data only).
// Output: frontend/src/demo/snapshot.json. Run: npm run snapshot -w backend
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { REPO_ROOT, SEED_DIR } from "../src/paths.js";
import { createApp } from "../src/server.js";
import { closeOcr } from "../src/ingest/ocr.js";
import { Store } from "../src/store.js";

setLogSink(() => {});
const NOW = new Date(process.env.SNAPSHOT_AT ?? new Date().toISOString());
const store = new Store(":memory:");
const jobs = new Jobs(store, 2, () => NOW);
const app = createApp({ store, jobs, now: () => NOW });

const jsonl = fs.readFileSync(path.join(SEED_DIR, "filings.jsonl"), "utf8");
await request(app).post("/api/filings/batch").set("Content-Type", "application/x-ndjson").send(jsonl).expect(202);

// Show the OCR path: the image-only scan uploaded as a PDF.
await request(app)
  .post("/api/filings")
  .attach("file", path.join(SEED_DIR, "filings/pdf/EV-03.pdf"))
  .field("method", "conventional (paper), scanned by clerk")
  .field("fee", "paid")
  .field("title", "Scanned letter to the judge (EV-03 as a PDF scan)")
  .expect(202);

// Show language detection: an English form with a Spanish answer (synthetic).
await request(app)
  .post("/api/filings")
  .field(
    "text",
    [
      "NOTICE OF CLAIM",
      "Plaintiff: Example Person, 100 Example St., Indianapolis, IN 46204. Phone: (317) 555-0100.",
      "El demandado no ha pagado la renta de septiembre y octubre y debe dos meses de alquiler al demandante.",
      "Signed: Example Person",
    ].join("\n"),
  )
  .field("filer_type", "self_represented")
  .field("method", "e-filed")
  .field("fee", "paid")
  .field("title", "Notice of claim with a Spanish answer (synthetic)")
  .expect(202);

await jobs.idle();
await closeOcr();

const queue = (await request(app).get("/api/queue")).body as { id: string }[];
const filings: Record<string, unknown> = {};
for (const q of queue) filings[q.id] = (await request(app).get(`/api/filings/${q.id}`)).body;
const rules = (await request(app).get("/api/rules")).body;

const out = path.join(REPO_ROOT, "frontend/src/demo/snapshot.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ generated_at: NOW.toISOString(), queue, filings, rules }));
store.close();
console.log(`Wrote ${queue.length} filings to ${path.relative(REPO_ROOT, out)}`);

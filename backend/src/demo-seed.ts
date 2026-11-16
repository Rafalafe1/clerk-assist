// Loads the synthetic demo filings: the 12 seed filings plus one English form with a Spanish answer.
// Used by the hosted site at cold start and by scripts/snapshot.ts. Synthetic data only.
import { addBatch } from "./batch.js";
import type { Jobs } from "./jobs.js";
import { loadSeedFilings } from "./seed.js";
import type { Store } from "./store.js";

export const SPANISH_SAMPLE = [
  "NOTICE OF CLAIM",
  "Plaintiff: Example Person, 100 Example St., Indianapolis, IN 46204. Phone: (317) 555-0100.",
  "El demandado no ha pagado la renta de septiembre y octubre y debe dos meses de alquiler al demandante.",
  "Signed: Example Person",
].join("\n");

export async function seedDemo(store: Store, jobs: Jobs, now: Date): Promise<void> {
  addBatch(store, jobs, loadSeedFilings(), now);
  const received_at = now.toISOString();
  const envelope = { fee_required: true, fee_paid: true, fee_waiver_order: false, cms_correct: true, filer_requested_rejection: false };
  store.insertFiling({
    id: "DEMO-ES-01",
    received_at,
    source_name: null,
    mime: "text/plain",
    filer_type: "self_represented",
    method: "e-filed",
    envelope,
    meta: { title: "Notice of claim with a Spanish answer (synthetic)" },
  });
  jobs.enqueue("DEMO-ES-01", {
    source: { kind: "text", text: SPANISH_SAMPLE },
    filer_type: "self_represented",
    method: "e-filed",
    envelope,
    received_at,
  });
  await jobs.idle();
}

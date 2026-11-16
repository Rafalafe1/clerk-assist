// Adds synthetic seed-format filings to the store and queues their checks.
// Used by POST /api/filings/batch and by the hosted site's cold-start seed.
import crypto from "node:crypto";
import { EnvelopeSchema } from "./checks/types.js";
import type { Jobs } from "./jobs.js";
import type { SeedFiling } from "./seed.js";
import type { Store } from "./store.js";

export function newId(): string {
  return "F-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

export function addBatch(store: Store, jobs: Jobs, rows: SeedFiling[], now: Date): string[] {
  return rows.map((r, i) => {
    let id = r.id.replace(/[^\w-]/g, "").slice(0, 40) || newId();
    if (store.getFiling(id)) id = `${id}-${crypto.randomBytes(2).toString("hex")}`;
    // Keep seed order as arrival order so ties sort oldest first.
    const received_at = new Date(now.getTime() - (rows.length - i) * 1000).toISOString();
    store.insertFiling({
      id,
      received_at,
      source_name: `${r.id}.jsonl`,
      mime: "application/jsonl",
      filer_type: r.filer_type,
      method: r.method,
      envelope: EnvelopeSchema.parse(r.envelope),
      meta: { title: r.title, case_type: r.case_type, case_type_label: r.case_type_label, seed_id: r.id },
    });
    jobs.enqueue(id, {
      source: { kind: "text", text: r.text, format: r.format, text_layer: r.text_layer ?? undefined },
      filer_type: r.filer_type,
      method: r.method,
      envelope: r.envelope,
      received_at,
    });
    return id;
  });
}

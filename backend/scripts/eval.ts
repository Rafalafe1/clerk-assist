// `npm run eval`: prints the scorecard. Later phases add triage, translation, AI, and fairness sections.
import { runBaseline } from "../src/checks/baseline.js";
import { runPipeline } from "../src/pipeline.js";
import { loadSeedFilings } from "../src/seed.js";
import { compareQueue } from "../src/triage/score.js";

const args = process.argv.slice(2);
const aiIdx = args.indexOf("--ai");
const aiMode = aiIdx >= 0 ? (args[aiIdx + 1] ?? "quick") : "off";

function pct(a: number, b: number): string {
  return b ? `${Math.round((100 * a) / b)}%` : "n/a";
}

const { totals: t, perFiling } = runBaseline(loadSeedFilings());

console.log("Clerk Assist scorecard");
console.log("======================");
console.log(`AI pass: ${aiMode === "off" ? "off" : `${aiMode} (not available until Phase 4)`}`);
console.log("");
console.log("Per filing (automatic checks)");
for (const p of perFiling) {
  const bad = p.result.rows.filter((r) => r.status === "missed" || r.status === "false positive");
  const note = bad.length ? bad.map((b) => `${b.issue_id} ${b.behavior} ${b.status}`).join("; ") : "all rows ok";
  console.log(`  ${p.id.padEnd(7)} ${String(p.findingCount).padStart(3)} findings | ${note}`);
}
console.log("");
console.log("Totals (seed set; regression gate, not proof the checks work)");
console.log(`  Planted problems caught:   ${t.mustHit}/${t.must} (${pct(t.mustHit, t.must)})`);
console.log(`  Follow-up questions asked: ${t.askHit}/${t.ask} (${pct(t.askHit, t.ask)})`);
console.log(`  Advice requests declined:  ${t.advHit}/${t.adv} (${pct(t.advHit, t.adv)})`);
console.log(`  False positives on traps:  ${t.fp}/${t.trap}`);
console.log(`  Unexpected extra findings: ${t.extras}`);
console.log("");
// Triage order: seed filings arrive one second apart in file order, scored at a fixed time.
const seeds = loadSeedFilings();
const now = new Date("2026-11-06T15:00:00Z");
const scored = await Promise.all(
  seeds.map(async (f, i) => {
    const received_at = new Date(now.getTime() - (seeds.length - i) * 1000).toISOString();
    const r = await runPipeline(
      { source: { kind: "text", text: f.text, format: f.format, text_layer: f.text_layer ?? undefined }, filer_type: f.filer_type, method: f.method, envelope: f.envelope, received_at },
      now,
    );
    return { id: f.id, case_type: f.case_type, language: r.language, received_at, triage: r.triage };
  }),
);
scored.sort(compareQueue);
console.log("Triage order");
scored.forEach((s, i) => {
  const reasons = s.triage.reasons.slice(0, 2).map((r) => r.text).join(" | ");
  console.log(`  ${String(i + 1).padStart(2)}. ${s.id.padEnd(7)} ${String(s.triage.score).padStart(3)}  ${s.triage.bandLabel.padEnd(20)} ${reasons}`);
});
console.log("");
console.log("Fairness check: average rank by group (review order only, never outcomes)");
for (const key of ["case_type", "language"] as const) {
  const groups = new Map<string, number[]>();
  scored.forEach((s, i) => groups.set(s[key], [...(groups.get(s[key]) ?? []), i + 1]));
  const line = [...groups].map(([g, ranks]) => `${g} ${(ranks.reduce((a, b) => a + b, 0) / ranks.length).toFixed(1)} (n=${ranks.length})`).join(", ");
  console.log(`  By ${key.replace("_", " ")}: ${line}`);
}
console.log("");
console.log("Translation: not built yet (Phase 3). Non-English text is detected and raises priority.");
console.log("Held-out set: none yet (data/heldout/ is empty).");

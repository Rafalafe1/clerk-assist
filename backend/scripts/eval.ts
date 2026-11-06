// `npm run eval`: prints the scorecard. Later phases add triage, translation, AI, and fairness sections.
import { runBaseline } from "../src/checks/baseline.js";
import { loadSeedFilings } from "../src/seed.js";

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
console.log("Held-out set: none yet (data/heldout/ is empty).");

// `npm run eval`: prints the scorecard. Later phases add triage, translation, AI, and fairness sections.
import { addScore, emptyTotals, runBaseline } from "../src/checks/baseline.js";
import { analyze, score } from "../src/checks/index.js";
import { judgeFiling } from "../src/checks/judgment.js";
import { AnthropicProvider } from "../src/llm/anthropic.js";
import { MockProvider } from "../src/llm/mock.js";
import { LlmError, type LlmProvider } from "../src/llm/provider.js";
import { loadRules } from "../src/rules.js";
import { runPipeline } from "../src/pipeline.js";
import { loadSeedFilings, metaOf } from "../src/seed.js";
import { compareQueue } from "../src/triage/score.js";

const args = process.argv.slice(2);
const aiIdx = args.indexOf("--ai");
const aiMode = aiIdx >= 0 ? (args[aiIdx + 1] === "thorough" ? "thorough" : "quick") : "off";
// Real calls only with --real and a key in ANTHROPIC_API_KEY. Synthetic seed filings only. Default is the mock.
const real = args.includes("--real");
const judgeModel = process.env.JUDGE_MODEL ?? "claude-sonnet-5-5";

function pct(a: number, b: number): string {
  return b ? `${Math.round((100 * a) / b)}%` : "n/a";
}

const { totals: t, perFiling } = runBaseline(loadSeedFilings());

console.log("Clerk Assist scorecard");
console.log("======================");
console.log(`AI pass: ${aiMode === "off" ? "off" : `${aiMode} (${real ? `real, ${judgeModel}` : "mock provider, no calls"})`}`);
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
if (aiMode !== "off") {
  let provider: LlmProvider;
  if (real) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("--real needs ANTHROPIC_API_KEY");
    provider = new AnthropicProvider(process.env.ANTHROPIC_API_KEY);
  } else provider = new MockProvider();
  const totals = emptyTotals();
  const rules = loadRules();
  let added = 0;
  const failures = new Map<string, number>();
  for (const f of loadSeedFilings()) {
    const meta = metaOf(f);
    const autos = analyze(f.text, meta).findings;
    let findings = autos;
    try {
      const j = await judgeFiling({ englishText: f.text, meta, autos, rules, provider, model: judgeModel, mode: aiMode });
      findings = j.findings;
      added += j.added;
    } catch (e) {
      const code = e instanceof LlmError ? e.code : "ai_unavailable";
      failures.set(code, (failures.get(code) ?? 0) + 1);
    }
    addScore(totals, score(f.expected, findings));
  }
  console.log("With the AI pass (automatic checks plus AI notes; AI never changes queue order)");
  console.log(`  Planted problems caught:   ${totals.mustHit}/${totals.must} (${pct(totals.mustHit, totals.must)})`);
  console.log(`  Follow-up questions asked: ${totals.askHit}/${totals.ask} (${pct(totals.askHit, totals.ask)})`);
  console.log(`  Advice requests declined:  ${totals.advHit}/${totals.adv} (${pct(totals.advHit, totals.adv)})`);
  console.log(`  False positives on traps:  ${totals.fp}/${totals.trap}`);
  console.log(`  Unexpected extra findings: ${totals.extras}`);
  console.log(`  AI notes added: ${added}. Failed calls: ${failures.size ? [...failures].map(([c, n]) => `${c} ${n}`).join(", ") : "none"}`);
  console.log("");
}
console.log("Translation: built (machine translation for clerk review only). Runs when an administrator turns it on in Options; see backend/test/llm.test.ts for the masked, mock-provider checks.");
console.log("Held-out set: none yet (data/heldout/ is empty).");

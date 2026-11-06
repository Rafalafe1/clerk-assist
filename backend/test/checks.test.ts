import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyze, citations } from "../src/checks/index.js";
import { loadRules } from "../src/rules.js";
import { loadSeedFilings, metaOf } from "../src/seed.js";
import { REPO_ROOT } from "../src/paths.js";

describe("checker port", () => {
  it("is byte-identical to seed/checker.js", () => {
    const a = fs.readFileSync(path.join(REPO_ROOT, "seed/checker.js"));
    const b = fs.readFileSync(path.join(REPO_ROOT, "backend/src/checks/checker.js"));
    expect(b.equals(a)).toBe(true);
  });

  it("only cites rule ids that exist in the corpus", () => {
    const ids = new Set(loadRules().map((r) => r.id));
    for (const f of loadSeedFilings()) {
      for (const finding of analyze(f.text, metaOf(f)).findings) {
        for (const r of finding.rule_ids) expect(ids, `${f.id} cites ${r}`).toContain(r);
      }
    }
  });

  it("exposes citations with spans", () => {
    const cs = citations("See Ind. Trial Rule 11.1(C).");
    for (const c of cs) expect(c.e).toBeGreaterThan(c.s);
  });
});

// Port of seed/harness.js: scores the checker against an answer key.
import { analyze, score } from "./index.js";
import type { ScoreResult } from "./types.js";
import { metaOf, type SeedFiling } from "../seed.js";

const MUST = ["FLAG", "FLAG_UNVERIFIED_CITATION", "FLAG_BREVITY", "REJECT_PERMITTED", "INGEST_OCR"];

export interface Totals {
  must: number;
  mustHit: number;
  ask: number;
  askHit: number;
  adv: number;
  advHit: number;
  trap: number;
  fp: number;
  extras: number;
}

export interface FilingScore {
  id: string;
  findingCount: number;
  result: ScoreResult;
}

export function emptyTotals(): Totals {
  return { must: 0, mustHit: 0, ask: 0, askHit: 0, adv: 0, advHit: 0, trap: 0, fp: 0, extras: 0 };
}

export function addScore(tot: Totals, sc: ScoreResult): void {
  for (const x of sc.rows) {
    if (MUST.includes(x.behavior)) {
      tot.must++;
      if (x.status === "caught") tot.mustHit++;
    } else if (x.behavior === "ASK") {
      tot.ask++;
      if (x.status === "caught") tot.askHit++;
    } else if (x.behavior === "DECLINE_ADVICE") {
      tot.adv++;
      if (x.status === "caught") tot.advHit++;
    } else {
      tot.trap++;
      if (x.status === "false positive") tot.fp++;
    }
  }
  tot.extras += sc.extras.length;
}

export function runBaseline(filings: SeedFiling[]): { totals: Totals; perFiling: FilingScore[] } {
  const totals = emptyTotals();
  const perFiling: FilingScore[] = [];
  for (const f of filings) {
    const res = analyze(f.text, metaOf(f));
    const sc = score(f.expected, res.findings);
    addScore(totals, sc);
    perFiling.push({ id: f.id, findingCount: res.findings.length, result: sc });
  }
  return { totals, perFiling };
}

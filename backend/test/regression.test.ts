// Checker regression gate (ported from seed/harness.js).
// Do not change these numbers without asking the user and explaining the change in the commit.
import { describe, expect, it } from "vitest";
import { runBaseline } from "../src/checks/baseline.js";
import { loadSeedFilings } from "../src/seed.js";

export const GATE = { must: 32, mustHit: 32, ask: 9, askHit: 8, adv: 5, advHit: 4, trap: 30, fp: 0, extras: 0 };

describe("checker regression gate", () => {
  const filings = loadSeedFilings();
  const { totals, perFiling } = runBaseline(filings);

  it("loads all 12 synthetic filings", () => {
    expect(filings).toHaveLength(12);
    expect(filings.every((f) => f.synthetic)).toBe(true);
  });

  it("matches the baseline totals exactly", () => {
    expect(totals).toEqual(GATE);
  });

  it("misses only the known PO-01 ask and the known advice request", () => {
    const misses = perFiling.flatMap((p) =>
      p.result.rows.filter((r) => r.status === "missed").map((r) => `${r.issue_id} ${r.behavior}`),
    );
    expect(misses).toHaveLength(2);
    expect(misses.sort()).toEqual(["EV-03-05 DECLINE_ADVICE", "PO-01-06 ASK"]);
  });
});

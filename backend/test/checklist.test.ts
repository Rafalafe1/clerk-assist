import { describe, expect, it } from "vitest";
import { analyze } from "../src/checks/index.js";
import { buildChecklist, STATEWIDE_ITEMS, withIds, type ChecklistItem } from "../src/checks/checklist/index.js";
import { ChecklistItemSchema } from "../src/checks/checklist/schema.js";
import { COUNTY_ITEMS, countyCode, countyItems } from "../src/checks/checklist/county.js";
import { ruleIds } from "../src/rules.js";
import { loadSeedFilings, metaOf, type SeedFiling } from "../src/seed.js";

const filings = loadSeedFilings();
const byId = Object.fromEntries(filings.map((f) => [f.id, f])) as Record<string, SeedFiling>;

function run(f: SeedFiling, over: { text_layer?: boolean | null; ocr_confidence?: number | null; format?: Record<string, unknown> | null } = {}) {
  const r = analyze(f.text, metaOf(f));
  const findings = withIds(r.findings);
  const items = buildChecklist({
    profile: r.profile,
    format: over.format !== undefined ? over.format : ((f.format ?? null) as Record<string, unknown> | null),
    text_layer: over.text_layer !== undefined ? over.text_layer : (f.text_layer ?? null),
    ocr_confidence: over.ocr_confidence ?? null,
    findings,
  });
  return { items, findings };
}
const item = (items: ChecklistItem[], id: string) => items.find((i) => i.id === id);

describe("checklist", () => {
  const corpus = new Set(ruleIds());

  it("every item definition cites only corpus rules", () => {
    for (const d of STATEWIDE_ITEMS) {
      expect(d.rule_ids.length).toBeGreaterThan(0);
      for (const id of d.rule_ids) expect(corpus.has(id), `${d.id} cites ${id}`).toBe(true);
    }
  });

  it.each(filings.map((f) => f.id))("%s: valid items, corpus rules only, no problem hidden", (id) => {
    const { items, findings } = run(byId[id]!);
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      ChecklistItemSchema.parse(i);
      for (const r of i.rule_ids) expect(corpus.has(r), `${i.id} cites ${r}`).toBe(true);
    }
    const shown = new Set(items.flatMap((i) => i.finding_ids));
    const open = findings.filter(
      (f) => ["FLAG", "FLAG_UNVERIFIED_CITATION", "ASK"].includes(f.behavior) && !["clerk_action_item", "brevity"].includes(f.category),
    );
    for (const f of open) expect(shown.has(f.id), `${id} finding ${f.category} not on the checklist`).toBe(true);
    // A flagged item is never shown as ok.
    for (const i of items) if (i.finding_ids.length) expect(i.state).not.toBe("ok");
  });

  it("shows nothing missing on the clean controls", () => {
    for (const id of ["CC-03", "SC-04"]) {
      const { items } = run(byId[id]!);
      expect(items.every((i) => i.state === "ok"), id).toBe(true);
    }
  });

  it("lists the notice of claim statements and marks the missing one", () => {
    const { items } = run(byId["SC-01"]!);
    for (const id of ["sc_b5", "sc_b6", "sc_b9", "sc_b10", "sc_b11", "sc_hearing_date", "sc_plaintiff_contact"]) expect(item(items, id)).toBeDefined();
    expect(item(items, "sc_b10")!.state).toBe("missing");
    expect(item(items, "sc_b9")!.state).toBe("ok");
  });

  it("does not list notice of claim items on an answer", () => {
    const { items } = run(byId["CC-03"]!);
    expect(items.some((i) => i.group === "Notice of claim")).toBe(false);
  });

  it("lists protection order items on a protection order petition", () => {
    const { items } = run(byId["PO-01"]!);
    expect(item(items, "po_official_form")!.state).toBe("missing");
    expect(item(items, "po_other_cases")!.state).toBe("missing");
  });

  it("says could not verify for an unverified citation, never missing", () => {
    const { items } = run(byId["CC-02"]!);
    expect(item(items, "citations")!.state).toBe("could_not_verify");
  });

  it("turns ok into could not verify when the text came from a low-confidence scan", () => {
    const clean = byId["CC-03"]!;
    const { items } = run(clean, { text_layer: false, ocr_confidence: 55 });
    expect(items.every((i) => i.state === "could_not_verify")).toBe(true);
    const good = run(clean, { text_layer: false, ocr_confidence: 95 }).items;
    expect(good.every((i) => i.state === "ok")).toBe(true);
  });

  it("says could not verify for counsel format when there is no font data", () => {
    const { items } = run(byId["SC-01"]!, { format: null });
    expect(item(items, "attorney_format")!.state).toBe("could_not_verify");
  });

  it("puts findings no item covers under Other", () => {
    const { items } = run(byId["EV-01"]!);
    const other = items.filter((i) => i.group === "Other");
    expect(other.map((i) => i.label).sort()).toEqual(["Other check: case type", "Other check: venue"]);
  });
});

describe("county checklist layer", () => {
  it("starts empty until local rules are added to the corpus", () => {
    expect(Object.keys(COUNTY_ITEMS)).toHaveLength(0);
  });

  it("any county item cites only corpus rules", () => {
    const corpus = new Set(ruleIds());
    for (const defs of Object.values(COUNTY_ITEMS)) for (const d of defs) for (const r of d.rule_ids) expect(corpus.has(r)).toBe(true);
  });

  it("reads the county code from the case number", () => {
    expect(countyCode(["49K05-2610-SC-006120"])).toBe("49");
    expect(countyCode([])).toBeNull();
    expect(countyItems("49")).toEqual([]);
  });
});

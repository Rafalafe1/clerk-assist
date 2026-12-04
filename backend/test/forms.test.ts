// Phase E: field-by-field compare against an official form.
// The form below is made up for the test. Real forms come only from an official source (open question #7).
import { describe, expect, it } from "vitest";
import { analyze } from "../src/checks/index.js";
import { buildChecklist, withIds, type ChecklistContext } from "../src/checks/checklist/index.js";
import { ChecklistItemSchema } from "../src/checks/checklist/schema.js";
import { compareForm, FORMS, formsFor, type FormDef } from "../src/checks/forms/index.js";
import { PO_0100 } from "../src/checks/forms/po-0100.js";
import { isIsoDate } from "../src/deadlines.js";
import { ruleIds } from "../src/rules.js";
import { loadSeedFilings, metaOf } from "../src/seed.js";
import { syntheticPo0100 } from "./fixtures/po-0100-synthetic.js";

const TEST_FORM: FormDef = {
  id: "test_form",
  title: "Test form",
  source_url: "https://example.test/form.pdf",
  effective_date: "2026-01-01",
  verification_note: "Made up for tests.",
  rule_ids: ["SC2"],
  applies: (p) => p.small_claims,
  fields: [
    { id: "plaintiff", label: "Plaintiff name", printed: ["Plaintiff's name"] },
    { id: "amount", label: "Amount claimed", printed: ["Amount claimed"] },
    { id: "phone", label: "Phone", printed: ["Telephone"] },
    { id: "signature", label: "Signature", printed: ["Signature of plaintiff"] },
  ],
};

const state = (text: string) => Object.fromEntries(compareForm(text, TEST_FORM).map((r) => [r.id, r.state]));

describe("form compare", () => {
  it("marks a value on the same line as filled", () => {
    expect(state("Plaintiff's name: Pat Example")).toMatchObject({ plaintiff: "filled" });
  });

  it("marks underscores, dots, and empty boxes as blank", () => {
    expect(state("Plaintiff's name: ________\nAmount claimed: $ ....\nTelephone: [ ]")).toMatchObject({
      plaintiff: "blank",
      amount: "blank",
      phone: "blank",
    });
  });

  it("reads a value on the next line, but not the next field's label", () => {
    const s = state("Plaintiff's name:\nPat Example\nAmount claimed:\nTelephone: 555-0100");
    expect(s).toMatchObject({ plaintiff: "filled", amount: "blank", phone: "filled" });
  });

  it("says could not verify when the label is not in the text", () => {
    const r = compareForm("A letter to the court.", TEST_FORM);
    expect(r.every((x) => x.state === "could_not_verify" && x.reason)).toBe(true);
  });

  it("matches labels regardless of case and spacing", () => {
    expect(state("PLAINTIFF'S   NAME: Pat Example")).toMatchObject({ plaintiff: "filled" });
  });
});

describe("form fields on the checklist", () => {
  const sc = loadSeedFilings().find((f) => f.id === "SC-01")!;
  const r = analyze(sc.text, metaOf(sc));
  const text = "Plaintiff's name: Pat Example\nAmount claimed: ______\nTelephone: 555-0100";
  const ctx: ChecklistContext = { profile: r.profile, format: null, text_layer: true, ocr_confidence: null, findings: withIds(r.findings), text, forms: [TEST_FORM] };
  const formItems = (c: ChecklistContext) => buildChecklist(c).filter((i) => i.group === "Official form");

  it("lists every field with the form's rules, and a blank field as missing", () => {
    const items = formItems(ctx);
    expect(items.map((i) => i.id)).toEqual(["form_test_form_plaintiff", "form_test_form_amount", "form_test_form_phone", "form_test_form_signature"]);
    for (const i of items) {
      ChecklistItemSchema.parse(i);
      expect(i.rule_ids).toEqual(["SC2"]);
    }
    expect(items.map((i) => i.state)).toEqual(["ok", "missing", "ok", "could_not_verify"]);
    expect(items[1]!.label).toBe("Test form: Amount claimed");
  });

  it("turns filled into could not verify on a low-confidence scan", () => {
    const items = formItems({ ...ctx, text_layer: false, ocr_confidence: 40 });
    expect(items.map((i) => i.state)).toEqual(["could_not_verify", "missing", "could_not_verify", "could_not_verify"]);
  });

  it("lists no form fields without text or when the form does not apply", () => {
    expect(formItems({ ...ctx, text: null })).toHaveLength(0);
    expect(formItems({ ...ctx, profile: { ...r.profile, small_claims: false } })).toHaveLength(0);
  });
});

describe("form registry", () => {
  it("holds PO-0100, the client's first form", () => {
    expect(FORMS.map((f) => f.id)).toEqual(["po_0100"]);
    expect(formsFor(analyze("x", {}).profile)).toEqual([]);
  });

  it("every form has an official source, a date, a verification note, and corpus rules", () => {
    const corpus = new Set(ruleIds());
    for (const f of FORMS) {
      expect(f.source_url).toMatch(/^https:\/\/(www\.|secure\.)?in\.gov\/|^https:\/\/rules\.incourts\.gov\//);
      expect(isIsoDate(f.effective_date)).toBe(true);
      expect(f.verification_note.trim().length).toBeGreaterThan(10);
      expect(f.rule_ids.length).toBeGreaterThan(0);
      for (const id of f.rule_ids) expect(corpus.has(id)).toBe(true);
      expect(new Set(f.fields.map((x) => x.id)).size).toBe(f.fields.length);
    }
  });
});

describe("form PO-0100", () => {
  const petition = (blank: string[] = [], filer_type = "self_represented") => {
    const text = syntheticPo0100(blank);
    const r = analyze(text, { filer_type });
    return { r, text, items: () => buildChecklist({ profile: r.profile, format: null, text_layer: true, ocr_confidence: null, findings: withIds(r.findings), text }) };
  };
  const formState = (items: ReturnType<typeof buildChecklist>) =>
    Object.fromEntries(items.filter((i) => i.group === "Official form").map((i) => [i.id.replace("form_po_0100_", ""), i.state]));

  it("applies to a petition for an order for protection", () => {
    expect(formsFor(petition().r.profile)).toEqual([PO_0100]);
  });

  it("finds every field filled on a completed synthetic petition", () => {
    const states = compareForm(petition().text, PO_0100, petition().r.profile);
    expect(states.filter((x) => x.state !== "filled")).toEqual([]);
    expect(states).toHaveLength(PO_0100.fields.length);
  });

  it("shows each blank field as missing on the checklist, citing IC 34-26-5-3", () => {
    const left = ["county", "respondent", "relationship", "respondent_age", "incident_description", "date", "printed_name"];
    const items = petition(left).items();
    const states = formState(items);
    for (const id of left) expect(states[id], id).toBe("missing");
    expect(Object.entries(states).filter(([, s]) => s !== "missing").every(([, s]) => s === "ok")).toBe(true);
    for (const i of items.filter((i) => i.group === "Official form")) expect(i.rule_ids).toEqual(["IC34265"]);
  });

  it("skips the public mailing address when a lawyer files", () => {
    const states = formState(petition(["mailing_address"], "attorney").items());
    expect(states.mailing_address).toBeUndefined();
    expect(formState(petition(["mailing_address"]).items()).mailing_address).toBe("missing");
  });

  it("never reads the printed form's page footer as a value", () => {
    const text = syntheticPo0100(["mailing_address"]).replace(
      "6. If you are not represented by an attorney, fill in your public mailing address:\n",
      "6. If you are not represented by an attorney, fill in your public mailing address:\nOJA-PO-0100 Approved 07/02\n2\nRev. by OJA. 07/2026\n",
    );
    const r = compareForm(text, PO_0100).find((x) => x.id === "mailing_address")!;
    expect(r.state).toBe("blank");
  });

  it("shows one could-not-verify item for a petition not written on the form (PO-01)", () => {
    const po = loadSeedFilings().find((f) => f.id === "PO-01")!;
    const r = analyze(po.text, metaOf(po));
    const items = buildChecklist({ profile: r.profile, format: null, text_layer: true, ocr_confidence: null, findings: withIds(r.findings), text: po.text });
    const form = items.filter((i) => i.group === "Official form");
    expect(form).toHaveLength(1);
    expect(form[0]).toMatchObject({ id: "form_po_0100", state: "could_not_verify" });
  });

  it("lists no PO-0100 fields on other filings", () => {
    for (const f of loadSeedFilings().filter((f) => f.id !== "PO-01")) expect(formsFor(analyze(f.text, metaOf(f)).profile), f.id).toEqual([]);
  });
});

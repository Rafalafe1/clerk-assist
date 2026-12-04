// Blank fields on an official form raise triage, explain why, and survive the retention purge.
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { analyze } from "../src/checks/index.js";
import { formBlanks } from "../src/checks/forms/index.js";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { createApp } from "../src/create-app.js";
import { Store } from "../src/store.js";
import { WEIGHTS } from "../src/triage/config.js";
import { scoreFiling, type TriageInput } from "../src/triage/score.js";
import { syntheticPo0100 } from "./fixtures/po-0100-synthetic.js";

setLogSink(() => {});
const NOW = new Date("2026-11-06T15:00:00Z");
const base: TriageInput = {
  findings: [],
  profile: { protection_order: false },
  tr88: { reject: false, reason: "" },
  textLayer: true,
  ocrConfidence: null,
  translated: false,
  translationIncomplete: false,
  receivedAt: "2026-11-06T12:00:00Z",
  now: NOW,
  cites: { IC34265: "Ind. Code 34-26-5-3" },
};
const blanks = (count: number) => [{ form_id: "po_0100", title: "Form PO-0100", count, rule_ids: ["IC34265"] }];
const reason = (t: ReturnType<typeof scoreFiling>) => t.reasons.find((r) => r.signal === "form_blank");

describe("form_blank signal", () => {
  it("adds points per blank field, capped, with a reason that cites the rule", () => {
    const t = scoreFiling({ ...base, formBlanks: blanks(3) });
    expect(reason(t)).toEqual({ signal: "form_blank", points: 3 * WEIGHTS.form_blank.points, text: "3 blank fields on Form PO-0100 (Ind. Code 34-26-5-3)" });
    expect(reason(scoreFiling({ ...base, formBlanks: blanks(50) }))!.points).toBe(WEIGHTS.form_blank.cap);
  });

  it("moves a filing out of No problems found", () => {
    expect(scoreFiling(base).band).toBe("complete");
    expect(scoreFiling({ ...base, formBlanks: blanks(2) }).band).not.toBe("complete");
  });

  it("adds nothing with no blanks", () => {
    expect(reason(scoreFiling({ ...base, formBlanks: [] }))).toBeUndefined();
  });

  it("counts blanks as missing items for a near due date", () => {
    const t = scoreFiling({ ...base, formBlanks: blanks(2), dueDate: "2026-11-07" });
    expect(t.reasons.find((r) => r.signal === "due_soon")!.text).toBe("Due in 1 day and 2 items missing");
  });
});

describe("formBlanks", () => {
  const profile = (text: string) => analyze(text, { filer_type: "self_represented" }).profile;

  it("counts the blank fields on a petition written on the form", () => {
    const text = syntheticPo0100(["county", "date"]);
    expect(formBlanks(text, profile(text))).toEqual(blanks(2));
  });

  it("counts nothing on a completed petition or one not written on the form", () => {
    const done = syntheticPo0100();
    expect(formBlanks(done, profile(done))).toEqual([]);
    const free = "PETITION FOR AN ORDER FOR PROTECTION\nI need protection from a fictional person.";
    expect(formBlanks(free, profile(free))).toEqual([]);
  });
});

describe("form blanks through the API", () => {
  const store = new Store(":memory:");
  const jobs = new Jobs(store, 1, () => NOW);
  const app = createApp({ store, jobs, now: () => NOW });
  afterAll(() => store.close());

  async function paste(blank: string[]) {
    const res = await request(app).post("/api/filings").field("text", syntheticPo0100(blank)).field("filer_type", "self_represented");
    await jobs.idle();
    return res.body.id as string;
  }

  it("raises the queue score and blocks Confirm complete", async () => {
    const id = await paste(["respondent_age", "incident_description", "date"]);
    const f = (await request(app).get(`/api/filings/${id}`)).body;
    expect(f.triage.band).not.toBe("complete");
    expect(f.triage.reasons.map((r: { text: string }) => r.text)).toContain("3 blank fields on Form PO-0100 (Ind. Code 34-26-5-3)");
    const c = await request(app).post(`/api/filings/${id}/confirm-complete`).send({});
    expect(c.status).toBe(409);
  });

  it("keeps the blank count after the text is purged", async () => {
    const id = await paste(["county"]);
    const before = (await request(app).get(`/api/filings/${id}`)).body.triage;
    store.purge(30, new Date(NOW.getTime() + 400 * 24 * 60 * 60 * 1000));
    const after = (await request(app).get(`/api/filings/${id}`)).body.triage;
    expect(after.reasons.find((r: { signal: string }) => r.signal === "form_blank")).toEqual(before.reasons.find((r: { signal: string }) => r.signal === "form_blank"));
  });
});

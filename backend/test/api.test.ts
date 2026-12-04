// Phase 2: load the 12 seed filings through /api/filings/batch and check the queue and guardrails.
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { SEED_DIR } from "../src/paths.js";
import { createApp } from "../src/create-app.js";
import { Store } from "../src/store.js";

setLogSink(() => {});
const NOW = new Date("2026-11-06T15:00:00Z");
const store = new Store(":memory:");
const jobs = new Jobs(store, 2, () => NOW);
const app = createApp({ store, jobs, now: () => NOW });

type QueueRow = { id: string; rank: number; triage: { band: string; pin: string | null; score: number; reasons: { text: string }[] } };
let queue: QueueRow[] = [];
const rank = (id: string) => queue.findIndex((r) => r.id === id);

beforeAll(async () => {
  const jsonl = fs.readFileSync(path.join(SEED_DIR, "filings.jsonl"), "utf8");
  const res = await request(app).post("/api/filings/batch").set("Content-Type", "application/x-ndjson").send(jsonl);
  expect(res.status).toBe(202);
  expect(res.body.ids).toHaveLength(12);
  await jobs.idle();
  queue = (await request(app).get("/api/queue?page_size=50")).body.rows;
});

afterAll(() => store.close());

describe("triage constraints", () => {
  it("processes every filing", () => {
    expect(queue).toHaveLength(12);
    expect(queue.every((r) => r.rank != null)).toBe(true);
  });

  it("puts PO-01 first (pin)", () => {
    expect(queue[0]!.id).toBe("PO-01");
    expect(queue[0]!.triage.pin).toBe("Protection order: review first.");
  });

  it("puts SC-01 in Needs attention now", () => {
    expect(queue[rank("SC-01")]!.triage.band).toBe("now");
  });

  it("ranks every filing with exposed confidential information above every filing without it", () => {
    const conf = ["CC-01", "SC-01", "EV-01", "PO-01"];
    const worstConf = Math.max(...conf.map(rank));
    const others = queue.filter((r) => !conf.includes(r.id)).map((r) => rank(r.id));
    expect(worstConf).toBeLessThan(Math.min(...others));
  });

  it("ranks SC-03 (jury request) above the clean controls", () => {
    expect(rank("SC-03")).toBeLessThan(rank("CC-03"));
    expect(rank("SC-03")).toBeLessThan(rank("SC-04"));
  });

  it("puts CC-03 and SC-04 last, with no problems found by checks", () => {
    expect(queue.slice(-2).map((r) => r.id).sort()).toEqual(["CC-03", "SC-04"]);
    for (const id of ["CC-03", "SC-04"]) expect(queue[rank(id)]!.triage.band).toBe("complete");
  });

  it("breaks ties by oldest received", () => {
    const [a, b] = queue.slice(-2);
    // CC-03 comes before SC-04 in the seed file, so it arrived first.
    expect(a!.triage.score).toBe(b!.triage.score);
    expect(a!.id).toBe("CC-03");
  });

  it("explains each filing with plain-language reasons that cite rules", () => {
    const sc01 = queue[rank("SC-01")]!;
    expect(sc01.triage.reasons.some((r) => /Rejection permitted.*TR 88\(A\)\(1\)\(a\)/.test(r.text))).toBe(true);
    expect(sc01.triage.reasons.some((r) => /2 confidential items exposed \(Ind\. Access to Court Records Rule 5\(C\)\)/.test(r.text))).toBe(true);
  });
});

describe("TR 88 guardrail and audit log", () => {
  it("returns 409 when rejecting a filing without a TR 88(A)(1) ground", async () => {
    const res = await request(app).patch("/api/filings/CC-01").send({ status: "rejected", actor: "Test clerk" });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("rejection_not_permitted");
    const f = (await request(app).get("/api/filings/CC-01")).body;
    expect(f.status).toBe("new");
  });

  it("allows rejection on a TR 88(A)(1) ground and logs the event", async () => {
    const res = await request(app).patch("/api/filings/SC-01").send({ status: "rejected", actor: "Test clerk", note: "Fee unpaid" });
    expect(res.status).toBe(200);
    const ev = res.body.events.at(-1);
    // The signed-in user is recorded, never the typed name (dev mode user here).
    expect(ev).toMatchObject({ actor: "clerk@example.test", action: "status_change", from_status: "new", to_status: "rejected" });
  });

  it("requires a finding or a note to return for correction", async () => {
    const bad = await request(app).patch("/api/filings/CC-03").send({ status: "returned_for_correction", actor: "Test clerk" });
    expect(bad.status).toBe(409);
    const ok = await request(app).patch("/api/filings/CC-02").send({ status: "returned_for_correction", actor: "Test clerk" });
    expect(ok.status).toBe(200);
  });

  it("filters the queue to open filings", async () => {
    const open = (await request(app).get("/api/queue?status=open&page_size=50")).body.rows as { id: string; status: string }[];
    expect(open.every((r) => r.status === "new" || r.status === "in_review")).toBe(true);
    expect(open.map((r) => r.id)).not.toContain("SC-01");
  });

  it("pages, sorts, and filters the queue by case type", async () => {
    const p1 = (await request(app).get("/api/queue?page_size=5")).body;
    expect(p1).toMatchObject({ total: 12, page: 1, page_size: 5 });
    expect(p1.rows).toHaveLength(5);
    expect(p1.case_types).toContain("CC");
    const p3 = (await request(app).get("/api/queue?page_size=5&page=3")).body;
    expect(p3.rows).toHaveLength(2);
    const cc = (await request(app).get("/api/queue?case_type=CC")).body;
    expect(cc.rows.length).toBeGreaterThan(0);
    expect(cc.rows.every((r: { case_type: string }) => r.case_type === "CC")).toBe(true);
    const newest = (await request(app).get("/api/queue?sort=received_desc&page_size=50")).body.rows as { received_at: string; rank: number }[];
    const times = newest.map((r) => Date.parse(r.received_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(newest.map((r) => r.rank).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("rejects a bad page size or sort", async () => {
    expect((await request(app).get("/api/queue?page_size=0")).status).toBe(400);
    expect((await request(app).get("/api/queue?page_size=500")).status).toBe(400);
    expect((await request(app).get("/api/queue?sort=random")).status).toBe(400);
  });

  it("summarizes open filings for the home screen", async () => {
    const s = (await request(app).get("/api/summary")).body;
    expect(s.next_id).toBe("PO-01");
    expect(s.pinned).toBe(1);
    expect(s.counts.now + s.counts.review + s.counts.complete).toBe(s.open - s.checking - s.errors);
  });

  it("rejects an unknown status", async () => {
    expect((await request(app).patch("/api/filings/CC-01").send({ status: "deleted", actor: "x" })).status).toBe(400);
  });

  it("returns the fee status on the filing", async () => {
    const sc1 = (await request(app).get("/api/filings/SC-01")).body;
    expect(sc1.fee).toMatchObject({ state: "not_paid", tr88_ground: true, rule_ids: ["TR88"] });
    const cc1 = (await request(app).get("/api/filings/CC-01")).body;
    expect(cc1.fee.state).toBe("paid");
  });

  it("returns a checklist that points at stored findings", async () => {
    const po = (await request(app).get("/api/filings/PO-01")).body;
    const ids = new Set((po.findings as { id: number }[]).map((x) => x.id));
    const form = (po.checklist as { id: string; state: string; finding_ids: number[] }[]).find((i) => i.id === "po_official_form")!;
    expect(form.state).toBe("missing");
    expect(form.finding_ids.every((id) => ids.has(id))).toBe(true);
  });

  it("sets a due date, raises the filing, logs it, and clears it", async () => {
    const before = (await request(app).get("/api/filings/EV-02")).body.triage.score as number;
    const set = await request(app).post("/api/filings/EV-02/due").send({ date: "2026-11-08", actor: "Test clerk" });
    expect(set.status).toBe(200);
    expect(set.body.due).toEqual({ date: "2026-11-08", type: "clerk" });
    expect(set.body.triage.score).toBeGreaterThan(before);
    expect(set.body.triage.reasons.some((r: { text: string }) => r.text.startsWith("Due in 2 days"))).toBe(true);
    expect(store.events("EV-02").at(-1)).toMatchObject({ action: "due_date_set", note: "2026-11-08 (clerk)" });
    const row = (await request(app).get("/api/queue?page_size=50")).body.rows.find((r: { id: string }) => r.id === "EV-02");
    expect(row.triage.score).toBe(set.body.triage.score);

    const cleared = await request(app).post("/api/filings/EV-02/due").send({ date: null, actor: "Test clerk" });
    expect(cleared.body.due).toBeNull();
    expect(cleared.body.triage.score).toBe(before);
    expect(store.events("EV-02").at(-1)!.action).toBe("due_date_cleared");
  });

  it("rejects a bad due date or deadline type", async () => {
    expect((await request(app).post("/api/filings/EV-02/due").send({ date: "2026-02-30" })).status).toBe(400);
    expect((await request(app).post("/api/filings/EV-02/due").send({ date: "2026-12-01", type: "made_up" })).status).toBe(400);
    expect((await request(app).post("/api/filings/NOPE/due").send({ date: "2026-12-01" })).status).toBe(404);
  });

  it("suggests the S.C. 4(C) window for the jury request", async () => {
    expect((await request(app).get("/api/filings/SC-03")).body.due_suggestion).toBe("sc4_jury");
    expect((await request(app).get("/api/filings/CC-03")).body.due_suggestion).toBeNull();
  });

  it("confirms complete only when checks found no problems", async () => {
    const bad = await request(app).post("/api/filings/CC-01/confirm-complete").send({ actor: "Test clerk" });
    expect(bad.status).toBe(409);
    expect(bad.body.error).toBe("problems_found");
    expect(store.getFiling("CC-01")!.status).toBe("new");

    const ok = await request(app).post("/api/filings/SC-04/confirm-complete").send({ actor: "Test clerk" });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe("processed");
    const ev = store.events("SC-04").at(-1);
    expect(ev).toMatchObject({ action: "confirm_complete", from_status: "new", to_status: "processed" });

    const again = await request(app).post("/api/filings/SC-04/confirm-complete").send({ actor: "Test clerk" });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe("already_decided");
    expect((await request(app).post("/api/filings/NOPE/confirm-complete").send({})).status).toBe(404);
  });

  it("never stores filing text in the audit log", () => {
    const f = store.getFiling("SC-01")!;
    for (const e of store.events("SC-01")) expect(f.original_text!).not.toContain(e.note ?? "@@none@@");
  });
});

describe("uploads", () => {
  it("accepts pasted text and returns 202, then the filing becomes ready", async () => {
    const res = await request(app).post("/api/filings").field("text", "NOTICE OF CLAIM\nPlaintiff: Example Person").field("filer_type", "self_represented").field("method", "e-filed").field("fee", "unpaid");
    expect(res.status).toBe(202);
    await jobs.idle();
    const f = (await request(app).get(`/api/filings/${res.body.id}`)).body;
    expect(f.job_state).toBe("ready");
    expect(f.tr88.reject).toBe(true);
  });

  it("accepts a PDF upload", async () => {
    const res = await request(app).post("/api/filings").attach("file", path.join(SEED_DIR, "filings/pdf/SC-03.pdf")).field("method", "conventional (paper)");
    expect(res.status).toBe(202);
    await jobs.idle();
    const f = (await request(app).get(`/api/filings/${res.body.id}`)).body;
    expect(f.job_state).toBe("ready");
    expect(f.findings.some((x: { category: string }) => x.category === "clerk_action_item")).toBe(true);
  });

  it("refuses unsupported file types", async () => {
    const res = await request(app).post("/api/filings").attach("file", Buffer.from("x"), "evil.exe");
    expect(res.status).toBe(415);
  });

  it("requires a file or text", async () => {
    expect((await request(app).post("/api/filings").field("fee", "paid")).status).toBe(400);
  });
});

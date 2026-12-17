import { describe, expect, it } from "vitest";
import { queueView, summarize, type ViewRow } from "../src/triage/queue-view.js";

function row(id: string, band: "now" | "review" | "complete", score: number, day: number, extra: Partial<ViewRow> = {}): ViewRow {
  return {
    id,
    triage: { band, score, pin: null },
    received_at: `2026-11-0${day}T12:00:00Z`,
    status: "new",
    job_state: "ready",
    case_type: "SC",
    ...extra,
  };
}

const rows: ViewRow[] = [
  row("a-review", "review", 20, 1),
  row("b-now", "now", 50, 3),
  row("c-complete", "complete", 2, 2, { case_type: "CC" }),
  row("d-pinned", "review", 12, 4, { triage: { band: "review", score: 12, pin: "Protection order: review first." }, case_type: "PO" }),
  row("e-done", "now", 60, 1, { status: "processed" }),
  row("f-checking", "review", 0, 5, { job_state: "processing" }),
];

describe("queueView", () => {
  it("orders by priority with ranks, then filings still checking", () => {
    const v = queueView(rows, { status: "open" });
    expect(v.rows.map((r) => r.id)).toEqual(["d-pinned", "b-now", "a-review", "c-complete", "f-checking"]);
    expect(v.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, null]);
  });

  it("keeps priority rank when sorting by time", () => {
    const v = queueView(rows, { status: "open", sort: "received_asc" });
    expect(v.rows.map((r) => r.id)).toEqual(["a-review", "c-complete", "b-now", "d-pinned", "f-checking"]);
    expect(v.rows.find((r) => r.id === "d-pinned")!.rank).toBe(1);
    expect(queueView(rows, { status: "open", sort: "received_desc" }).rows[0]!.id).toBe("f-checking");
  });

  it("filters by case type and lists case types for the current status", () => {
    const v = queueView(rows, { status: "open", case_type: "CC" });
    expect(v.rows.map((r) => r.id)).toEqual(["c-complete"]);
    expect(v.rows[0]!.rank).toBe(1);
    expect(v.case_types).toEqual(["CC", "PO", "SC"]);
  });

  it("pages and clamps out-of-range pages", () => {
    const p2 = queueView(rows, { page_size: 2, page: 2 });
    expect(p2.rows).toHaveLength(2);
    expect(p2.total).toBe(6);
    expect(queueView(rows, { page_size: 2, page: 99 }).page).toBe(3);
    expect(queueView([], { page: 4 })).toMatchObject({ rows: [], total: 0, page: 1 });
  });
});

describe("summarize", () => {
  it("counts open filings by band and points at the top of the queue", () => {
    expect(summarize(rows)).toEqual({
      open: 5,
      counts: { now: 1, review: 2, complete: 1 },
      checking: 1,
      errors: 0,
      pinned: 1,
      next_id: "d-pinned",
      by_case_type: [
        { case_type: "SC", total: 2, counts: { now: 1, review: 1, complete: 0 } },
        { case_type: "PO", total: 1, counts: { now: 0, review: 1, complete: 0 } },
        { case_type: "CC", total: 1, counts: { now: 0, review: 0, complete: 1 } },
      ],
    });
  });

  it("groups filings with no case type under null, last", () => {
    const s = summarize([row("x", "now", 40, 1, { case_type: null }), row("y", "review", 10, 2)]);
    expect(s.by_case_type.map((c) => c.case_type)).toEqual(["SC", null]);
  });

  it("has no next filing when nothing is open", () => {
    expect(summarize([]).next_id).toBeNull();
  });
});

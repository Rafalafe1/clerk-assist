import { describe, expect, it } from "vitest";
import { DEADLINE_TYPES, daysUntil, isIsoDate, localDate, suggestDeadlineType } from "../src/deadlines.js";
import { ruleIds } from "../src/rules.js";
import { DUE_SOON_DAYS, WEIGHTS } from "../src/triage/config.js";
import { scoreFiling, type TriageInput } from "../src/triage/score.js";

// 2026-11-06 at noon UTC is 7 a.m. in Indianapolis, the same calendar day.
const NOW = new Date("2026-11-06T12:00:00Z");
const flag = (category: string) => ({ behavior: "FLAG", category, start: null, end: null, rule_ids: [], clerk_note: "", share_note: "", source: "" });
const base: TriageInput = {
  findings: [flag("caption"), flag("certificate_of_service")],
  profile: { protection_order: false },
  tr88: { reject: false, reason: "" },
  textLayer: true,
  ocrConfidence: null,
  translated: false,
  translationIncomplete: false,
  receivedAt: "2026-11-06T00:00:00Z",
  now: NOW,
  cites: {},
};
const deadlineReason = (t: ReturnType<typeof scoreFiling>) => t.reasons.find((r) => r.signal === "due_soon" || r.signal === "due_now");

describe("deadline triage", () => {
  const noDue = scoreFiling(base).score;

  it("adds nothing with no due date", () => {
    expect(deadlineReason(scoreFiling(base))).toBeUndefined();
    expect(scoreFiling({ ...base, dueDate: null }).score).toBe(noDue);
  });

  it("adds nothing when the due date is far off", () => {
    expect(scoreFiling({ ...base, dueDate: "2026-11-20" }).score).toBe(noDue);
  });

  it("raises an incomplete filing due soon and explains why", () => {
    const t = scoreFiling({ ...base, dueDate: "2026-11-09" });
    expect(t.score).toBe(noDue + WEIGHTS.due_soon.points);
    expect(deadlineReason(t)!.text).toBe("Due in 3 days and 2 items missing");
  });

  it("raises more when due today or past due", () => {
    const today = scoreFiling({ ...base, dueDate: "2026-11-06" });
    expect(today.score).toBe(noDue + WEIGHTS.due_now.points);
    expect(deadlineReason(today)!.text).toBe("Due today and 2 items missing");
    const past = scoreFiling({ ...base, dueDate: "2026-11-04" });
    expect(deadlineReason(past)!.text).toBe("Past due by 2 days and 2 items missing");
    expect(past.score).toBe(today.score);
  });

  it("counts the edge of the window", () => {
    const inDays = (n: number) => new Date(Date.UTC(2026, 10, 6 + n)).toISOString().slice(0, 10);
    expect(deadlineReason(scoreFiling({ ...base, dueDate: inDays(DUE_SOON_DAYS) }))).toBeDefined();
    expect(deadlineReason(scoreFiling({ ...base, dueDate: inDays(DUE_SOON_DAYS + 1) }))).toBeUndefined();
  });

  it("gives a filing with nothing to review no deadline points, even past due and waiting", () => {
    const clean = { ...base, findings: [], receivedAt: "2026-11-01T00:00:00Z" };
    expect(scoreFiling({ ...clean, dueDate: "2026-11-05" }).score).toBe(scoreFiling(clean).score);
  });

  it("says items to review when nothing is missing but there is a question", () => {
    const ask = { ...base, findings: [{ ...flag("case_number"), behavior: "ASK" }] };
    expect(deadlineReason(scoreFiling({ ...ask, dueDate: "2026-11-07" }))!.text).toBe("Due in 1 day and items to review");
  });

  it("uses the court's calendar day, not UTC", () => {
    // 03:00 UTC on Nov 7 is still Nov 6 in Indianapolis.
    const late = new Date("2026-11-07T03:00:00Z");
    expect(localDate(late, "America/Indiana/Indianapolis")).toBe("2026-11-06");
    expect(daysUntil("2026-11-06", late, "America/Indiana/Indianapolis")).toBe(0);
  });
});

describe("deadline helpers", () => {
  it("accepts only real dates", () => {
    expect(isIsoDate("2026-12-04")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("12/04/2026")).toBe(false);
    expect(isIsoDate("2026-12-4")).toBe(false);
  });

  it("cites only corpus rules", () => {
    const ids = new Set(ruleIds());
    for (const d of DEADLINE_TYPES) for (const r of d.rule_ids) expect(ids.has(r)).toBe(true);
  });

  it("suggests the S.C. 4(C) window only for a jury request", () => {
    expect(suggestDeadlineType([{ category: "clerk_action_item", rule_ids: ["SC4"] }])).toBe("sc4_jury");
    expect(suggestDeadlineType([{ category: "caption", rule_ids: ["TR10"] }])).toBeNull();
  });
});

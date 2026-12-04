// Due dates the clerk can put on a filing. Pure; no Node imports, so the browser can use it too.
//
// The clerk always enters the date. The app does not compute a date from a rule: the start date
// (for example, when the defendant received the notice of claim) is not in the filing data, and the
// day-counting rule (Trial Rule 6) is not in the corpus.
// TODO(open-questions #9): confirm how deadline days are counted before computing any date.

export interface DeadlineType {
  id: string;
  label: string;
  /** Corpus rule ids. Empty only for a date the clerk sets with no rule behind it. */
  rule_ids: string[];
  /** What the rule says, in plain words. Shown next to the date field. */
  detail: string | null;
  /** Shown when the checks suggest this type and no due date is set. */
  hint: string | null;
}

export const DEADLINE_TYPES: readonly DeadlineType[] = [
  { id: "clerk", label: "Date set by the clerk", rule_ids: [], detail: null, hint: null },
  {
    id: "sc4_jury",
    label: "Small claims jury trial request window",
    rule_ids: ["SC4"],
    detail: "S.C. 4(C): a defendant may request a jury trial in writing within 10 days after receiving the notice of claim.",
    hint: "The checks found a jury trial request. S.C. 4(C) sets a 10-day window. You can set its date.",
  },
];

export const DEADLINE_TYPE_IDS = DEADLINE_TYPES.map((d) => d.id) as [string, ...string[]];

export function deadlineType(id: string | null | undefined): DeadlineType {
  return DEADLINE_TYPES.find((d) => d.id === id) ?? DEADLINE_TYPES[0]!;
}

/** Suggest a deadline type from the findings, for example the S.C. 4(C) window when the checks found a jury request. */
export function suggestDeadlineType(findings: { category: string; rule_ids: string[] }[]): string | null {
  return findings.some((f) => f.category === "clerk_action_item" && f.rule_ids.includes("SC4")) ? "sc4_jury" : null;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Today's date (YYYY-MM-DD) in the given time zone. */
export function localDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Calendar days from today to the due date. Negative when past due. */
export function daysUntil(due: string, now: Date, timeZone: string): number {
  const a = Date.parse(`${localDate(now, timeZone)}T00:00:00Z`);
  const b = Date.parse(`${due}T00:00:00Z`);
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

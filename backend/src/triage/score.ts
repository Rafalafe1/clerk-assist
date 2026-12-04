// Deterministic, explainable triage. Pure function: same input, same output. No AI.
import type { FormBlanks } from "../checks/forms/blanks.js";
import type { Finding, Profile, Tr88 } from "../checks/types.js";
import { daysUntil } from "../deadlines.js";
import {
  BANDS,
  COURT_TIME_ZONE,
  DUE_SOON_DAYS,
  LOW_OCR_CONFIDENCE,
  NOT_INCOMPLETE,
  PIN_LABEL,
  PIN_PROTECTION_ORDERS,
  WEIGHTS,
  type BandId,
  type SignalKey,
} from "./config.js";

export interface TriageInput {
  findings: Finding[];
  profile: Pick<Profile, "protection_order">;
  tr88: Tr88;
  textLayer: boolean;
  ocrConfidence: number | null;
  translated: boolean;
  translationIncomplete: boolean;
  receivedAt: string;
  now: Date;
  /** rule id -> short citation, used in reasons */
  cites: Record<string, string>;
  pinProtectionOrders?: boolean;
  /** Clerk-set due date, YYYY-MM-DD. */
  dueDate?: string | null;
  /** Defaults to the court time zone. */
  timeZone?: string;
  /** Blank fields per official form, from the form compare. */
  formBlanks?: FormBlanks[];
}

export interface TriageReason {
  signal: SignalKey | "pin";
  points: number;
  text: string;
}

export interface Triage {
  score: number;
  band: BandId;
  bandLabel: string;
  pin: string | null;
  reasons: TriageReason[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

function citeList(fs: { rule_ids: string[] }[], cites: Record<string, string>): string {
  const ids = [...new Set(fs.flatMap((f) => f.rule_ids))];
  const out = ids.map((id) => cites[id] ?? id);
  return out.length ? ` (${out.join("; ")})` : "";
}

export function scoreFiling(t: TriageInput): Triage {
  const reasons: TriageReason[] = [];
  const add = (signal: SignalKey, count: number, text: string) => {
    if (count <= 0) return;
    const w = WEIGHTS[signal];
    const points = Math.min(w.cap, w.points * count);
    reasons.push({ signal, points, text });
  };
  // AI review notes are for the clerk only. They never change queue order (CLAUDE.md rule 8).
  const ruleFindings = t.findings.filter((f) => f.source !== "AI judgment");
  const by = (pred: (f: Finding) => boolean) => ruleFindings.filter(pred);

  if (t.tr88.reject) add("tr88_ground", 1, `Rejection permitted. ${t.tr88.reason}`);
  const conf = by((f) => f.behavior === "FLAG" && f.category === "confidential_info");
  add("confidential", conf.length, `${plural(conf.length, "confidential item")} exposed${citeList(conf, t.cites)}`);
  const action = by((f) => f.behavior === "FLAG" && f.category === "clerk_action_item");
  add("clerk_action", action.length, `${plural(action.length, "clerk action item")}${citeList(action, t.cites)}`);
  const missing = by((f) => f.behavior === "FLAG" && f.category !== "confidential_info" && f.category !== "clerk_action_item");
  add("missing_info", missing.length, `${plural(missing.length, "item")} missing or incomplete${citeList(missing, t.cites)}`);
  const cit = by((f) => f.behavior === "FLAG_UNVERIFIED_CITATION");
  add("unverified_citation", cit.length, `${plural(cit.length, "citation")} could not be verified${citeList(cit, t.cites)}`);
  const lowOcr = !t.textLayer || (t.ocrConfidence !== null && t.ocrConfidence < LOW_OCR_CONFIDENCE);
  if (lowOcr)
    add("low_ocr", 1, t.ocrConfidence !== null ? `Scanned; OCR confidence ${t.ocrConfidence}%, text may be wrong` : "Scanned; text may be wrong");
  if (t.translationIncomplete) add("translation_incomplete", 1, "Machine translation incomplete; some text not translated");
  if (t.translated) add("machine_translated", 1, "Machine-translated for clerk review");
  const asks = by((f) => f.behavior === "ASK");
  add("question", asks.length, `${plural(asks.length, "question")} to ask the filer`);
  const adv = by((f) => f.behavior === "DECLINE_ADVICE");
  add("advice_request", adv.length, `${plural(adv.length, "advice request")} in the filing`);
  const hard = by((f) => f.behavior === "FLAG_BREVITY");
  add("hard_sentence", hard.length, `${plural(hard.length, "hard-to-follow sentence")}`);
  for (const fb of t.formBlanks ?? [])
    add("form_blank", fb.count, `${plural(fb.count, "blank field")} on ${fb.title}${citeList([fb], t.cites)}`);
  const days = Math.max(0, Math.floor((t.now.getTime() - Date.parse(t.receivedAt)) / DAY_MS));
  add("waiting", days, `Waiting ${plural(days, "day")}`);

  // A near deadline raises an incomplete filing. A filing with nothing to review gets no deadline points.
  const incomplete = reasons.some((r) => !NOT_INCOMPLETE.includes(r.signal as SignalKey));
  if (t.dueDate && incomplete) {
    const left = daysUntil(t.dueDate, t.now, t.timeZone ?? COURT_TIME_ZONE);
    const blanks = (t.formBlanks ?? []).reduce((n, fb) => n + fb.count, 0);
    const what = missing.length + blanks ? `${plural(missing.length + blanks, "item")} missing` : "items to review";
    if (left <= 0) add("due_now", 1, `${left === 0 ? "Due today" : `Past due by ${plural(-left, "day")}`} and ${what}`);
    else if (left <= DUE_SOON_DAYS) add("due_soon", 1, `Due in ${plural(left, "day")} and ${what}`);
  }

  reasons.sort((a, b) => b.points - a.points);
  const score = reasons.reduce((s, r) => s + r.points, 0);
  const band = BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1]!;
  const pinOn = t.pinProtectionOrders ?? PIN_PROTECTION_ORDERS;
  const pin = pinOn && t.profile.protection_order ? PIN_LABEL : null;
  if (pin) reasons.unshift({ signal: "pin", points: 0, text: PIN_LABEL });
  return { score, band: band.id, bandLabel: band.label, pin, reasons };
}

// Queue order lives in queue-view.ts (pure, shared with the demo build).
export { compareQueue, type Sortable } from "./queue-view.js";

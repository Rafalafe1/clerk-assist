// Deterministic, explainable triage. Pure function: same input, same output. No AI.
import type { Finding, Profile, Tr88 } from "../checks/types.js";
import { BANDS, LOW_OCR_CONFIDENCE, PIN_LABEL, PIN_PROTECTION_ORDERS, WEIGHTS, type BandId, type SignalKey } from "./config.js";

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

function citeList(fs: Finding[], cites: Record<string, string>): string {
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
  const by = (pred: (f: Finding) => boolean) => t.findings.filter(pred);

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
  const days = Math.max(0, Math.floor((t.now.getTime() - Date.parse(t.receivedAt)) / DAY_MS));
  add("waiting", days, `Waiting ${plural(days, "day")}`);

  reasons.sort((a, b) => b.points - a.points);
  const score = reasons.reduce((s, r) => s + r.points, 0);
  const band = BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1]!;
  const pinOn = t.pinProtectionOrders ?? PIN_PROTECTION_ORDERS;
  const pin = pinOn && t.profile.protection_order ? PIN_LABEL : null;
  if (pin) reasons.unshift({ signal: "pin", points: 0, text: PIN_LABEL });
  return { score, band: band.id, bandLabel: band.label, pin, reasons };
}

const BAND_RANK: Record<BandId, number> = { now: 0, review: 1, complete: 2 };

export interface Sortable {
  id: string;
  triage: Pick<Triage, "score" | "band" | "pin">;
  received_at: string;
}

/** Pinned first, then band, then score (high first), then oldest received, then id for stability. */
export function compareQueue(a: Sortable, b: Sortable): number {
  return (
    Number(!!b.triage.pin) - Number(!!a.triage.pin) ||
    BAND_RANK[a.triage.band] - BAND_RANK[b.triage.band] ||
    b.triage.score - a.triage.score ||
    Date.parse(a.received_at) - Date.parse(b.received_at) ||
    a.id.localeCompare(b.id)
  );
}

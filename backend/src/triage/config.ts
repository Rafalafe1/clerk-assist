// All triage weights, caps, bands, and pins live here and only here (CLAUDE.md rule 8).

export type SignalKey =
  | "tr88_ground"
  | "confidential"
  | "clerk_action"
  | "missing_info"
  | "unverified_citation"
  | "low_ocr"
  | "translation_incomplete"
  | "machine_translated"
  | "question"
  | "advice_request"
  | "hard_sentence"
  | "waiting"
  | "due_soon"
  | "due_now"
  | "form_blank";

export interface Weight {
  points: number;
  cap: number;
}

export const WEIGHTS: Record<SignalKey, Weight> = {
  tr88_ground: { points: 40, cap: 40 },
  confidential: { points: 25, cap: 50 },
  clerk_action: { points: 12, cap: 24 },
  missing_info: { points: 8, cap: 40 },
  unverified_citation: { points: 6, cap: 18 },
  low_ocr: { points: 6, cap: 6 },
  translation_incomplete: { points: 10, cap: 10 },
  machine_translated: { points: 2, cap: 2 },
  question: { points: 4, cap: 16 },
  advice_request: { points: 3, cap: 9 },
  hard_sentence: { points: 1, cap: 3 },
  waiting: { points: 2, cap: 20 }, // per full day waiting
  // TODO(open-questions #6): placeholder values until the client confirms the window and weight.
  due_soon: { points: 15, cap: 15 }, // incomplete, due within DUE_SOON_DAYS
  due_now: { points: 25, cap: 25 }, // incomplete, due today or past due
  // TODO(open-questions #10): placeholder, same as missing_info, until the client confirms.
  form_blank: { points: 8, cap: 40 }, // per blank field on an official form
};

/** An incomplete filing due within this many days gets due_soon points. TODO(open-questions #6). */
export const DUE_SOON_DAYS = 3;

/** Signals that do not make a filing incomplete. A filing with only these gets no deadline points. */
export const NOT_INCOMPLETE: readonly SignalKey[] = ["waiting", "machine_translated"];

/** Court time zone, used to decide what "today" is for due dates. */
export const COURT_TIME_ZONE = "America/Indiana/Indianapolis";

/** OCR confidence (0 to 100) below this counts as low. */
export const LOW_OCR_CONFIDENCE = 80;

export const BANDS = [
  { id: "now", label: "Needs attention now", min: 40 },
  { id: "review", label: "Needs review", min: 10 },
  { id: "complete", label: "No problems found by checks", min: 0 },
] as const;
export type BandId = (typeof BANDS)[number]["id"];

// TODO(open-questions #3): the client must confirm whether protection orders outrank error count.
// The browser demo also imports this file, and browsers have no `process`.
export const PIN_PROTECTION_ORDERS = (typeof process === "undefined" ? undefined : process.env.TRIAGE_PIN_PO) !== "off";
export const PIN_LABEL = "Protection order: review first.";

/** Number of reasons the queue view shows. */
export const QUEUE_REASONS = 2;

// Read-only API for the hosted demo. Serves a snapshot of real backend responses (synthetic data).
// Status changes follow the same guardrails as the backend and are kept only in this browser.
import { buildChecklist } from "../../../backend/src/checks/checklist/index";
import { feeStatus } from "../../../backend/src/checks/fee";
import type { Finding, Profile } from "../../../backend/src/checks/types";
import { queueView, summarize } from "../../../backend/src/triage/queue-view";
import { ApiError, type Api, type EventRow, type FilingDetail, type Health, type Me, type QueuePage, type QueueQuery, type QueueRow, type Rule, type Status, type Summary } from "../api";
import snapshot from "./snapshot.json";

const data = snapshot as unknown as { queue: QueueRow[]; filings: Record<string, FilingDetail>; rules: Rule[] };
const STORE_KEY = "clerk-assist.demo.v1";
const FLAGS = ["FLAG", "FLAG_UNVERIFIED_CITATION", "FLAG_BREVITY"];

type Local = Record<string, { status: Status; events: EventRow[] }>;

function readLocal(): Local {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Local;
  } catch {
    return {};
  }
}
let local: Local = readLocal();
function writeLocal() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(local));
  } catch {
    /* storage unavailable: changes last until the page reloads */
  }
}

const statusOf = (id: string): Status => local[id]?.status ?? data.filings[id]?.status ?? "new";

const rows = (): QueueRow[] => data.queue.map((r) => ({ ...r, status: statusOf(r.id) }));

const delay = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60));
const off = () => Promise.reject(new ApiError(501, "demo", "Uploads are off in this hosted demo. Run the app locally to upload and check new filings."));

/** Adds a status event to this browser's copy of the audit log. */
function record(id: string, status: Status, actor: string, note: string, action: string) {
  const f = data.filings[id]!;
  const prev = local[id] ?? { status: f.status, events: [] };
  const ev: EventRow = {
    id: Date.now(),
    at: new Date().toISOString(),
    actor,
    action,
    from_status: prev.status,
    to_status: status,
    note: note.trim() || null,
  };
  local = { ...local, [id]: { status, events: [...prev.events, ev] } };
  writeLocal();
  return delay({ status, events: [...f.events, ...local[id]!.events] });
}

export const demoApi = {
  queue: (q: QueueQuery = {}) => delay(queueView(rows(), q) as QueuePage),
  summary: () => delay(summarize(rows()) as Summary),
  health: () => delay<Health>({ ok: true, hosted: false, ocr: false }),
  me: () => delay<Me>({ email: "demo", role: "clerk", auth_mode: "off" }),
  filing: (id: string) => {
    const f = data.filings[id];
    if (!f) return Promise.reject(new ApiError(404, "not_found"));
    const fee = f.fee ?? feeStatus(f.meta.envelope ?? {}, f.meta.method);
    const checklist =
      f.checklist ??
      (f.profile && !f.purged
        ? buildChecklist({
            profile: f.profile as unknown as Profile,
            format: f.format ?? null,
            text_layer: f.text_layer,
            ocr_confidence: f.ocr_confidence,
            findings: f.findings as unknown as Finding[],
          })
        : null);
    return delay({ ...f, fee, checklist, status: statusOf(id), events: [...f.events, ...(local[id]?.events ?? [])] });
  },
  rules: () => delay(data.rules),
  upload: (_form: FormData) => {
    void _form;
    return off() as Promise<{ id: string; job_state: "queued" }>;
  },
  batch: (_file: File) => {
    void _file;
    return off() as Promise<{ ids: string[] }>;
  },
  setDue: (_id: string, _date: string | null, _type: string, _actor: string) => {
    void [_id, _date, _type, _actor];
    return Promise.reject(new ApiError(501, "demo", "Due dates are off in this hosted demo. Run the app locally to set one.")) as ReturnType<Api["setDue"]>;
  },
  confirmComplete: (id: string, actor: string, note: string) => {
    const f = data.filings[id];
    if (!f) return Promise.reject(new ApiError(404, "not_found"));
    if (f.triage?.band !== "complete")
      return Promise.reject(new ApiError(409, "problems_found", "The checks found items to review. Use Processed or Return for correction instead."));
    if (!["new", "in_review"].includes(statusOf(id))) return Promise.reject(new ApiError(409, "already_decided", "This filing already has a decision."));
    return record(id, "processed", actor, note, "confirm_complete");
  },
  setStatus: (id: string, status: Status, actor: string, note: string) => {
    const f = data.filings[id];
    if (!f) return Promise.reject(new ApiError(404, "not_found"));
    if (status === "rejected" && !f.tr88?.reject)
      return Promise.reject(new ApiError(409, "rejection_not_permitted", "Rejection is allowed only on a Trial Rule 88(A)(1) ground. Process it instead."));
    if (status === "returned_for_correction" && !note.trim() && !f.findings.some((x) => FLAGS.includes(x.behavior)))
      return Promise.reject(new ApiError(409, "return_needs_reason", "Add a note, or there must be at least one missing-information finding (TR 88(A)(3))."));
    return record(id, status, actor, note, "status_change");
  },
  recheck: (id: string) => delay({ id }),
};

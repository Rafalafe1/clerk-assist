// Read-only API for the hosted demo. Serves a snapshot of real backend responses (synthetic data).
// Status changes follow the same guardrails as the backend and are kept only in this browser.
import { ApiError, type EventRow, type FilingDetail, type QueueRow, type Rule, type Status } from "../api";
import snapshot from "./snapshot.json";

const data = snapshot as unknown as { queue: QueueRow[]; filings: Record<string, FilingDetail>; rules: Rule[] };
const STORE_KEY = "clerk-assist.demo.v1";
const OPEN: Status[] = ["new", "in_review"];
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

const delay = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60));
const off = () => Promise.reject(new ApiError(501, "demo", "Uploads are off in this hosted demo. Run the app locally to upload and check new filings."));

export const demoApi = {
  queue: (q: { status?: string; band?: string } = {}) => {
    const rows = data.queue
      .map((r) => ({ ...r, status: statusOf(r.id) }))
      .filter((r) => !q.status || (q.status === "open" ? OPEN.includes(r.status) : r.status === q.status))
      .filter((r) => !q.band || r.triage.band === q.band)
      .map((r, i) => ({ ...r, rank: r.job_state === "ready" ? i + 1 : null }));
    return delay(rows);
  },
  filing: (id: string) => {
    const f = data.filings[id];
    if (!f) return Promise.reject(new ApiError(404, "not_found"));
    return delay({ ...f, status: statusOf(id), events: [...f.events, ...(local[id]?.events ?? [])] });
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
  setStatus: (id: string, status: Status, actor: string, note: string) => {
    const f = data.filings[id];
    if (!f) return Promise.reject(new ApiError(404, "not_found"));
    if (status === "rejected" && !f.tr88?.reject)
      return Promise.reject(new ApiError(409, "rejection_not_permitted", "Rejection is allowed only on a Trial Rule 88(A)(1) ground. Process it instead."));
    if (status === "returned_for_correction" && !note.trim() && !f.findings.some((x) => FLAGS.includes(x.behavior)))
      return Promise.reject(new ApiError(409, "return_needs_reason", "Add a note, or there must be at least one missing-information finding (TR 88(A)(3))."));
    const prev = local[id] ?? { status: f.status, events: [] };
    const ev: EventRow = {
      id: Date.now(),
      at: new Date().toISOString(),
      actor,
      action: "status_change",
      from_status: prev.status,
      to_status: status,
      note: note.trim() || null,
    };
    local = { ...local, [id]: { status, events: [...prev.events, ev] } };
    writeLocal();
    return delay({ status, events: [...f.events, ...local[id]!.events] });
  },
  recheck: (id: string) => delay({ id }),
};

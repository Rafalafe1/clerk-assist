// Thin fetch client for the backend. Types mirror the API responses.

export type Band = "now" | "review" | "complete";
export type Status = "new" | "in_review" | "processed" | "returned_for_correction" | "rejected";
export type JobState = "queued" | "processing" | "ready" | "error";

export interface Reason {
  signal: string;
  points: number;
  text: string;
}

export interface Triage {
  score: number;
  band: Band;
  bandLabel: string;
  pin: string | null;
  reasons: Reason[];
}

export interface QueueRow {
  rank: number | null;
  id: string;
  title: string;
  case_type: string | null;
  language: string | null;
  translated: boolean;
  translation_status: string | null;
  triage: Triage;
  received_at: string;
  status: Status;
  job_state: JobState;
  error: string | null;
}

export type QueueSort = "priority" | "received_asc" | "received_desc";

export interface QueueQuery {
  status?: string;
  band?: string;
  case_type?: string;
  sort?: QueueSort;
  page?: number;
  page_size?: number;
}

export interface QueuePage {
  rows: QueueRow[];
  total: number;
  page: number;
  page_size: number;
  case_types: string[];
}

export interface Summary {
  open: number;
  counts: Record<Band, number>;
  checking: number;
  errors: number;
  pinned: number;
  next_id: string | null;
  by_case_type: { case_type: string | null; total: number; counts: Record<Band, number> }[];
}

export interface Me {
  email: string;
  role: "admin" | "clerk";
  /** "off" is the anonymous public demo: no sign-in, the clerk types a name. */
  auth_mode: "iap" | "dev" | "off" | "email_link";
}

export interface Health {
  ok: boolean;
  ai?: boolean;
  hosted?: boolean;
  ocr?: boolean;
  translation?: boolean;
  max_upload_bytes?: number;
}

export interface Finding {
  id: number;
  behavior: string;
  category: string;
  start: number | null;
  end: number | null;
  orig_start: number | null;
  orig_end: number | null;
  rule_ids: string[];
  clerk_note: string;
  share_note: string;
  question?: string;
  source: string;
  unverified_rules?: string[];
  quote_not_found?: boolean;
}

export interface Segment {
  idx: number;
  orig_start: number;
  orig_end: number;
  en_start: number;
  en_end: number;
  lang: string | null;
  translated: boolean;
}

export interface EventRow {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
}

export interface Due {
  date: string;
  type: string;
}

export interface FeeStatus {
  state: "paid" | "waived" | "not_required" | "not_paid" | "unknown";
  label: string;
  tr88_ground: boolean;
  rule_ids: string[];
}

export interface OriginalInfo {
  kind: "pdf" | "png" | "jpeg" | "tiff" | "docx" | "txt";
  size: number;
  /** PDF and images show in the page. Others are offered as a download. */
  previewable: boolean;
}

/** Address of the uploaded original. Same origin, so the sign-in cookie goes with it. */
export const originalUrl = (id: string) => `/api/filings/${encodeURIComponent(id)}/original`;

export type CheckState = "ok" | "missing" | "could_not_verify";

export interface ChecklistItem {
  id: string;
  group: string;
  label: string;
  rule_ids: string[];
  state: CheckState;
  finding_ids: number[];
  reason: string | null;
}

export interface FilingDetail {
  id: string;
  meta: {
    title: string;
    source_name: string | null;
    filer_type: string | null;
    method: string | null;
    received_at: string;
    case_type_label?: string;
    envelope?: Record<string, unknown>;
  };
  original_text: string | null;
  english_text: string | null;
  language: string | null;
  language_confidence: number | null;
  translated: boolean;
  translation_status: string | null;
  text_layer: boolean | null;
  ocr_confidence: number | null;
  segments: Segment[];
  findings: Finding[];
  /** Null while checking, or after the text is purged. */
  checklist?: ChecklistItem[] | null;
  format?: Record<string, unknown> | null;
  tr88: { reject: boolean; reason: string } | null;
  fee?: FeeStatus;
  due?: Due | null;
  /** Deadline type the checks suggest, for example "sc4_jury" for a jury request. */
  due_suggestion?: string | null;
  /** The uploaded file, when one was kept. Null for pasted text and after a purge. */
  original?: OriginalInfo | null;
  profile: ({ title: string } & Record<string, unknown>) | null;
  triage: Triage | null;
  status: Status;
  job_state: JobState;
  error: string | null;
  purged: boolean;
  events: EventRow[];
}

export interface Rule {
  id: string;
  cite: string;
  effective: string;
  summary: string;
  url: string;
  verification: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string,
  ) {
    super(detail || code);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? "error", body.detail);
  return body as T;
}

const httpApi = {
  queue: (q: QueueQuery = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
    return call<QueuePage>(`/api/queue${p.size ? "?" + p : ""}`);
  },
  summary: () => call<Summary>("/api/summary"),
  health: () => call<Health>("/api/health"),
  me: () => call<Me>("/api/me"),
  filing: (id: string) => call<FilingDetail>(`/api/filings/${encodeURIComponent(id)}`),
  rules: () => call<Rule[]>("/api/rules"),
  upload: (form: FormData) => call<{ id: string; job_state: JobState }>("/api/filings", { method: "POST", body: form }),
  batch: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return call<{ ids: string[] }>("/api/filings/batch", { method: "POST", body: form });
  },
  setStatus: (id: string, status: Status, actor: string, note: string) =>
    call<{ status: Status; events: EventRow[] }>(`/api/filings/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, actor: actor || undefined, note: note || undefined }),
    }),
  setDue: (id: string, date: string | null, type: string, actor: string) =>
    call<{ due: Due | null; triage: Triage | null; events: EventRow[] }>(`/api/filings/${encodeURIComponent(id)}/due`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, type, actor: actor || undefined }),
    }),
  confirmComplete: (id: string, actor: string, note: string) =>
    call<{ status: Status; events: EventRow[] }>(`/api/filings/${encodeURIComponent(id)}/confirm-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: actor || undefined, note: note || undefined }),
    }),
  recheck: (id: string, mode: "off" | "quick" = "off") => call<{ id: string }>(`/api/filings/${encodeURIComponent(id)}/recheck?ai=${mode}`, { method: "POST" }),
};

export type Api = typeof httpApi;

/** True in the hosted read-only demo build (vite --mode demo). */
export const IS_DEMO = import.meta.env.MODE === "demo";

import { demoApi } from "./demo/demoApi";
export const api: Api = IS_DEMO ? demoApi : httpApi;

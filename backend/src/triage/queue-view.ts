// Queue ordering, filtering, paging, and the home summary. Pure functions with type-only imports,
// so the frontend demo build can reuse them. Priority order comes only from compareQueue.
import type { BandId } from "./config.js";

const BAND_RANK: Record<BandId, number> = { now: 0, review: 1, complete: 2 };

export interface Sortable {
  id: string;
  triage: { score: number; band: BandId; pin: string | null };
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

export const QUEUE_SORTS = ["priority", "received_asc", "received_desc"] as const;
export type QueueSort = (typeof QUEUE_SORTS)[number];
export const OPEN_STATUSES = ["new", "in_review"];
export const PAGE_SIZE_DEFAULT = 10;
export const PAGE_SIZE_MAX = 50;

export interface ViewRow extends Sortable {
  status: string;
  job_state: string;
  case_type: string | null;
}

export interface ViewQuery {
  status?: string;
  band?: string;
  case_type?: string;
  sort?: QueueSort;
  page?: number;
  page_size?: number;
}

export interface QueuePage<T> {
  rows: (T & { rank: number | null })[];
  total: number;
  page: number;
  page_size: number;
  case_types: string[];
}

function statusMatches(status: string, want?: string): boolean {
  if (!want) return true;
  return want === "open" ? OPEN_STATUSES.includes(status) : status === want;
}

/** Ready filings get a priority rank (1 = review first). Filings still checking or in error come after, oldest first. */
export function rankRows<T extends ViewRow>(rows: T[]): (T & { rank: number | null })[] {
  const ready = rows.filter((r) => r.job_state === "ready").sort(compareQueue);
  const other = rows.filter((r) => r.job_state !== "ready").sort((a, b) => a.received_at.localeCompare(b.received_at) || a.id.localeCompare(b.id));
  return [...ready.map((r, i) => ({ ...r, rank: i + 1 })), ...other.map((r) => ({ ...r, rank: null }))];
}

/**
 * Filter, rank, sort, and page the queue. Rank is always the priority rank among the filtered
 * filings, so sorting by time never hides which filing the triage rules put first.
 */
export function queueView<T extends ViewRow>(all: T[], q: ViewQuery = {}): QueuePage<T> {
  const byStatus = all.filter((r) => statusMatches(r.status, q.status));
  const case_types = [...new Set(byStatus.map((r) => r.case_type).filter((c): c is string => !!c))].sort();
  const filtered = byStatus.filter((r) => (!q.band || r.triage.band === q.band) && (!q.case_type || r.case_type === q.case_type));
  const ranked = rankRows(filtered);
  const sort = q.sort ?? "priority";
  if (sort !== "priority") {
    const dir = sort === "received_asc" ? 1 : -1;
    ranked.sort((a, b) => dir * (Date.parse(a.received_at) - Date.parse(b.received_at)) || a.id.localeCompare(b.id));
  }
  const page_size = Math.min(Math.max(1, q.page_size ?? PAGE_SIZE_DEFAULT), PAGE_SIZE_MAX);
  const pages = Math.max(1, Math.ceil(ranked.length / page_size));
  const page = Math.min(Math.max(1, q.page ?? 1), pages);
  return { rows: ranked.slice((page - 1) * page_size, page * page_size), total: ranked.length, page, page_size, case_types };
}

export interface QueueSummary {
  open: number;
  counts: Record<BandId, number>;
  checking: number;
  errors: number;
  pinned: number;
  next_id: string | null;
  /** Open, checked filings per case type. Most "now" first, then most "review", then most filings; no case type last. */
  by_case_type: CaseTypeCount[];
}

export interface CaseTypeCount {
  case_type: string | null;
  total: number;
  counts: Record<BandId, number>;
}

function byCaseType(ready: ViewRow[]): CaseTypeCount[] {
  const map = new Map<string | null, CaseTypeCount>();
  for (const r of ready) {
    const key = r.case_type || null;
    const c = map.get(key) ?? { case_type: key, total: 0, counts: { now: 0, review: 0, complete: 0 } };
    c.total += 1;
    c.counts[r.triage.band] += 1;
    map.set(key, c);
  }
  return [...map.values()].sort(
    (a, b) =>
      Number(a.case_type === null) - Number(b.case_type === null) ||
      b.counts.now - a.counts.now ||
      b.counts.review - a.counts.review ||
      b.total - a.total ||
      (a.case_type ?? "").localeCompare(b.case_type ?? ""),
  );
}

/** Counts for the home screen. Open filings only (new or in review). next_id is the top of the priority queue. */
export function summarize(all: ViewRow[]): QueueSummary {
  const open = all.filter((r) => OPEN_STATUSES.includes(r.status));
  const ready = open.filter((r) => r.job_state === "ready");
  const counts: Record<BandId, number> = { now: 0, review: 0, complete: 0 };
  for (const r of ready) counts[r.triage.band] += 1;
  const top = [...ready].sort(compareQueue)[0];
  return {
    open: open.length,
    counts,
    checking: open.filter((r) => r.job_state === "queued" || r.job_state === "processing").length,
    errors: open.filter((r) => r.job_state === "error").length,
    pinned: ready.filter((r) => !!r.triage.pin).length,
    next_id: top?.id ?? null,
    by_case_type: byCaseType(ready),
  };
}

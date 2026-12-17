import { usePageTitle } from "./a11y";
import { useCallback, useEffect, useState } from "react";
import { api, type QueuePage, type QueueSort } from "./api";
import { BAND_LABEL, errorLabel, formatWhen, HELP, langLabel, STATUS_LABEL } from "./labels";
import { InfoTip } from "./Tooltip";
import { QUEUE_PREFS_KEY, readStored, writeStored } from "./storage";

interface Prefs {
  sort: QueueSort;
  case_type: string;
  band: string;
  status: string;
  page: number;
}
const DEFAULTS: Prefs = { sort: "priority", case_type: "", band: "", status: "open", page: 1 };
const PAGE_SIZE = 10;

const SORTS: [QueueSort, string][] = [
  ["priority", "Priority"],
  ["received_asc", "Oldest first"],
  ["received_desc", "Newest first"],
];

export function Queue() {
  usePageTitle("Queue");
  const [prefs, setPrefs] = useState<Prefs>(() => readStored(QUEUE_PREFS_KEY, DEFAULTS));
  const [data, setData] = useState<QueuePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = (p: Partial<Prefs>) =>
    setPrefs((cur) => {
      const next = { ...cur, page: 1, ...p };
      writeStored(QUEUE_PREFS_KEY, next);
      return next;
    });

  const load = useCallback(async () => {
    try {
      setData(await api.queue({ ...prefs, page_size: PAGE_SIZE }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the queue.");
    }
  }, [prefs]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.rows;
  const busy = rows?.some((r) => r.job_state === "queued" || r.job_state === "processing");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  const filtered = prefs.band || prefs.case_type || prefs.status;
  const first = data ? (data.page - 1) * data.page_size + 1 : 0;
  const last = data ? Math.min(data.total, data.page * data.page_size) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <section>
      <div className="bar">
        <h1>Queue</h1>
        <a className="button" href="#upload">
          Upload a filing
        </a>
      </div>
      <div className="filters" role="group" aria-label="Sort and filter">
        <label>
          Sort
          <select value={prefs.sort} onChange={(e) => update({ sort: e.target.value as QueueSort })}>
            {SORTS.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <InfoTip about="sorting">{HELP.sort}</InfoTip>
        <label>
          Case type
          <select value={prefs.case_type} onChange={(e) => update({ case_type: e.target.value })}>
            <option value="">All</option>
            {[...new Set([...(data?.case_types ?? []), ...(prefs.case_type ? [prefs.case_type] : [])])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Band
          <select value={prefs.band} onChange={(e) => update({ band: e.target.value })}>
            <option value="">All</option>
            {Object.entries(BAND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={prefs.status} onChange={(e) => update({ status: e.target.value })}>
            <option value="open">Open (new or in review)</option>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {(prefs.band || prefs.case_type || prefs.status !== "open" || prefs.sort !== "priority") && (
          <button type="button" className="link" onClick={() => update(DEFAULTS)}>
            Reset
          </button>
        )}
      </div>
      {prefs.sort !== "priority" && <p className="small muted">Sorted by time received. Rank still shows the priority order.</p>}
      {busy && <p className="muted" role="status">Checking new filings. The queue updates every 5 seconds.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      {rows && rows.length === 0 && <p className="empty">{filtered ? "No filings match these filters." : "No filings yet. Upload one to start."}</p>}
      {rows && rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="queue">
              <thead>
                <tr>
                  <th scope="col">
                    Rank <InfoTip about="the priority score">{HELP.priority}</InfoTip>
                  </th>
                  <th scope="col">
                    Band <InfoTip about="bands">{HELP.band}</InfoTip>
                  </th>
                  <th scope="col">Filing</th>
                  <th scope="col">Why it is here</th>
                  <th scope="col">Received</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.triage.pin ? "pinned" : undefined}>
                    <td className="num">{r.rank ?? "…"}</td>
                    <td>
                      {r.job_state === "ready" && r.status !== "new" && r.status !== "in_review" ? (
                        <span className="muted">Review finished</span>
                      ) : r.job_state === "ready" ? (
                        <span className={`band band-${r.triage.band}`}>{BAND_LABEL[r.triage.band]}</span>
                      ) : r.job_state === "error" ? (
                        <span className="band band-error">Could not process</span>
                      ) : (
                        <span className="band">Checking…</span>
                      )}
                    </td>
                    <td>
                      <a href={`#filing-${encodeURIComponent(r.id)}`}>{r.title}</a>
                      <div className="tags small muted">
                        <span>{r.id}</span>
                        {r.case_type && <span>{r.case_type}</span>}
                        {r.language && r.language !== "eng" && <span className="tag">{langLabel(r.language)}</span>}
                        {r.translated && <span className="tag">Machine-translated</span>}
                      </div>
                    </td>
                    <td>
                      {r.job_state === "error" ? errorLabel(r.error) : (r.triage.reasons[0]?.text ?? "")}
                      {r.triage.reasons.length > 1 && <span className="small muted"> +{r.triage.reasons.length - 1} more</span>}
                    </td>
                    <td className="nowrap">{formatWhen(r.received_at)}</td>
                    <td>{STATUS_LABEL[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="pager" aria-label="Pages">
            <button type="button" disabled={data!.page <= 1} onClick={() => update({ ...prefs, page: data!.page - 1 })}>
              ← Previous
            </button>
            <span className="small">
              Showing {first} to {last} of {data!.total}
            </span>
            <button type="button" disabled={data!.page >= pages} onClick={() => update({ ...prefs, page: data!.page + 1 })}>
              Next →
            </button>
          </nav>
        </>
      )}
    </section>
  );
}

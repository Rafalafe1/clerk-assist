import { useCallback, useEffect, useState } from "react";
import { api, type QueueRow } from "./api";
import { BAND_LABEL, formatWhen, langLabel, STATUS_LABEL } from "./labels";

export function Queue() {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [band, setBand] = useState("");
  const [status, setStatus] = useState("open");

  const load = useCallback(async () => {
    try {
      setRows(await api.queue({ band, status }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the queue.");
    }
  }, [band, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const busy = rows?.some((r) => r.job_state === "queued" || r.job_state === "processing");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  return (
    <section>
      <div className="bar">
        <h1>Queue</h1>
        <label>
          Band{" "}
          <select value={band} onChange={(e) => setBand(e.target.value)}>
            <option value="">All</option>
            {Object.entries(BAND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status{" "}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Open (new or in review)</option>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <a className="button" href="#/upload">
          Upload a filing
        </a>
      </div>
      {busy && <p className="muted" role="status">Checking new filings. The queue updates every 5 seconds.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      {rows && rows.length === 0 && <p className="empty">{band || status ? "No filings match these filters." : "No filings yet. Upload one to start."}</p>}
      {rows && rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Band</th>
                <th scope="col">Filing</th>
                <th scope="col">Case type</th>
                <th scope="col">Language</th>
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
                    {r.job_state === "ready" ? (
                      <span className={`band band-${r.triage.band}`}>{BAND_LABEL[r.triage.band]}</span>
                    ) : r.job_state === "error" ? (
                      <span className="band band-error">Could not process</span>
                    ) : (
                      <span className="band">Checking…</span>
                    )}
                  </td>
                  <td>
                    <a href={`#/filing/${encodeURIComponent(r.id)}`}>{r.title}</a>
                    <div className="small muted">{r.id}</div>
                  </td>
                  <td>{r.case_type ?? "Not set"}</td>
                  <td>
                    {langLabel(r.language)}
                    {r.translated && <div className="small">Machine-translated</div>}
                  </td>
                  <td>
                    <ul className="reasons">
                      {r.triage.reasons.slice(0, 2).map((x, i) => (
                        <li key={i}>{x.text}</li>
                      ))}
                      {r.job_state === "error" && <li>Error: {r.error}</li>}
                    </ul>
                  </td>
                  <td className="nowrap">{formatWhen(r.received_at)}</td>
                  <td>{STATUS_LABEL[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import { usePageTitle } from "./a11y";
import { useCallback, useEffect, useState } from "react";
import { api, type QueueRow, type Summary } from "./api";
import { BAND_LABEL } from "./labels";
import { QUEUE_PREFS_KEY, readStored, writeStored } from "./storage";

const TILES: { band: "now" | "review" | "complete"; hint: string }[] = [
  { band: "now", hint: "Check these first." },
  { band: "review", hint: "Something to look at." },
  { band: "complete", hint: "Checks found nothing." },
];
const UP_NEXT = 5;

/** Entry screen: how much is waiting, what comes next, and the mix of case types. */
export function Home() {
  usePageTitle("Home");
  const [s, setS] = useState<Summary | null>(null);
  const [next, setNext] = useState<QueueRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [summary, queue] = await Promise.all([api.summary(), api.queue({ status: "open", sort: "priority", page_size: UP_NEXT })]);
      setS(summary);
      setNext(queue.rows.filter((r) => r.job_state === "ready"));
      setError(null);
    } catch {
      setError("Could not load the queue summary.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!s?.checking) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [s?.checking, load]);

  if (error) return <p className="warn" role="alert">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  return (
    <section className="home">
      <h1>Open filings</h1>
      <p className="muted">
        {s.open === 0 ? "Nothing is waiting. Upload a filing to start." : `${s.open} filing${s.open === 1 ? "" : "s"} waiting for your decision.`}
      </p>
      <div className="home-actions">
        {s.next_id ? (
          <a className="button big" href={`#filing-${encodeURIComponent(s.next_id)}`}>
            Open next filing →
          </a>
        ) : null}
        <a href="#queue">See full queue</a>
        <a href="#upload">Upload a filing</a>
      </div>
      <div className="tiles">
        {TILES.map((t) => (
          <a key={t.band} className={`tile tile-${t.band}`} href="#queue" onClick={() => rememberFilter({ band: t.band, case_type: "" })}>
            <span className="tile-n">{s.counts[t.band]}</span>
            <span className="tile-label">{BAND_LABEL[t.band]}</span>
            <span className="muted">{t.hint}</span>
          </a>
        ))}
      </div>
      {(s.pinned > 0 || s.checking > 0 || s.errors > 0) && (
        <ul className="home-notes">
          {s.pinned > 0 && <li>{s.pinned} protection order{s.pinned === 1 ? "" : "s"} pinned to the top.</li>}
          {s.checking > 0 && <li>{s.checking} still being checked.</li>}
          {s.errors > 0 && <li>{s.errors} could not be processed. See the queue.</li>}
        </ul>
      )}
      <div className="home-grid">
        {next.length > 0 && (
          <section className="panel" aria-labelledby="up-next-h">
            <h2 id="up-next-h">Up next</h2>
            <ol className="up-next">
              {next.map((r) => (
                <li key={r.id}>
                  <strong>{r.rank}.</strong>
                  <a href={`#filing-${encodeURIComponent(r.id)}`}>{r.title}</a>
                  <span className={`band band-${r.triage.band}`}>{BAND_LABEL[r.triage.band]}</span>
                  {r.triage.reasons[0] && <span className="why">{r.triage.reasons[0].text}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}
        {s.by_case_type.length > 0 && (
          <section className="panel" aria-labelledby="case-types-h">
            <h2 id="case-types-h">By case type</h2>
            <table className="case-types">
              <thead>
                <tr>
                  <th scope="col">Case type</th>
                  <th scope="col" className="num">Now</th>
                  <th scope="col" className="num">Review</th>
                  <th scope="col" className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {s.by_case_type.map((c) => (
                  <tr key={c.case_type ?? "none"}>
                    <th scope="row">
                      {c.case_type ? (
                        <a href="#queue" onClick={() => rememberFilter({ band: "", case_type: c.case_type ?? "" })}>
                          {c.case_type}
                        </a>
                      ) : (
                        <span className="muted">Not set</span>
                      )}
                    </th>
                    <td className="num">{c.counts.now}</td>
                    <td className="num">{c.counts.review}</td>
                    <td className="num">{c.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </section>
  );
}

function rememberFilter(f: { band: string; case_type: string }) {
  writeStored(QUEUE_PREFS_KEY, { ...readStored(QUEUE_PREFS_KEY, {}), ...f, status: "open", page: 1 });
}

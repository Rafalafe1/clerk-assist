import { useCallback, useEffect, useState } from "react";
import { api, type Summary } from "./api";
import { BAND_LABEL } from "./labels";
import { QUEUE_PREFS_KEY, readStored, writeStored } from "./storage";

const TILES: { band: "now" | "review" | "complete"; hint: string }[] = [
  { band: "now", hint: "Check these first." },
  { band: "review", hint: "Something to look at." },
  { band: "complete", hint: "The checks found nothing to flag." },
];

/** Entry screen: how much is waiting, and one button to start on the next filing. */
export function Home() {
  const [s, setS] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setS(await api.summary());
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
        {s.open === 0 ? "Nothing is waiting. Upload a filing to start." : `${s.open} filing${s.open === 1 ? "" : "s"} waiting for a clerk decision.`}
      </p>
      <div className="tiles">
        {TILES.map((t) => (
          <a key={t.band} className={`tile tile-${t.band}`} href="#queue" onClick={() => rememberBand(t.band)}>
            <span className="tile-n">{s.counts[t.band]}</span>
            <span className="tile-label">{BAND_LABEL[t.band]}</span>
            <span className="small muted">{t.hint}</span>
          </a>
        ))}
      </div>
      {(s.pinned > 0 || s.checking > 0 || s.errors > 0) && (
        <ul className="home-notes small">
          {s.pinned > 0 && <li>{s.pinned} protection order{s.pinned === 1 ? "" : "s"} pinned to the top.</li>}
          {s.checking > 0 && <li>{s.checking} still being checked.</li>}
          {s.errors > 0 && <li>{s.errors} could not be processed. See the queue.</li>}
        </ul>
      )}
      <div className="home-actions">
        {s.next_id ? (
          <a className="button big" href={`#filing-${encodeURIComponent(s.next_id)}`}>
            Open next filing →
          </a>
        ) : null}
        <a href="#queue">See full queue</a>
        <a href="#upload">Upload a filing</a>
      </div>
    </section>
  );
}

function rememberBand(band: string) {
  writeStored(QUEUE_PREFS_KEY, { ...readStored(QUEUE_PREFS_KEY, {}), band, status: "open", page: 1 });
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api, type FilingDetail, type Finding, type Rule, type Status } from "./api";
import { DocText, spansFor } from "./DocText";
import { BAND_LABEL, catLabel, formatWhen, GROUPS, langLabel, MARK, MT_BANNER, STATUS_LABEL } from "./labels";

const ACTOR_KEY = "clerk-assist.actor";

function readActor(): string {
  try {
    return localStorage.getItem(ACTOR_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveActor(v: string) {
  try {
    localStorage.setItem(ACTOR_KEY, v);
  } catch {
    /* storage unavailable; nothing to do */
  }
}

let rulesCache: Promise<Rule[]> | null = null;
function useRules(): Record<string, Rule> {
  const [rules, setRules] = useState<Record<string, Rule>>({});
  useEffect(() => {
    rulesCache ??= api.rules();
    rulesCache.then((rs) => setRules(Object.fromEntries(rs.map((r) => [r.id, r])))).catch(() => {});
  }, []);
  return rules;
}

export function Filing({ id }: { id: string }) {
  const [f, setF] = useState<FilingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setF(await api.filing(id));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? "This filing was not found." : "Could not load this filing.");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const waiting = f && (f.job_state === "queued" || f.job_state === "processing");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [waiting, load]);

  if (error) return <p className="warn" role="alert">{error}</p>;
  if (!f) return <p className="muted">Loading…</p>;

  return (
    <article className="filing">
      <p>
        <a href="#queue">← Back to queue</a>
      </p>
      <h1>{f.meta.title}</h1>
      <p className="muted small">
        {f.id} · received {formatWhen(f.meta.received_at)} · {f.meta.filer_type?.replace(/_/g, " ")} · {f.meta.method}
        {f.meta.source_name ? ` · ${f.meta.source_name}` : ""}
      </p>
      {waiting && <p role="status">Checking this filing…</p>}
      {f.job_state === "error" && (
        <p className="warn" role="alert">
          This filing could not be processed ({f.error}).{" "}
          {f.original_text != null && (
            <button type="button" onClick={() => void api.recheck(f.id).then(load)}>
              Check again
            </button>
          )}
        </p>
      )}
      {f.job_state === "ready" && <Ready f={f} onChange={load} />}
    </article>
  );
}

function Ready({ f, onChange }: { f: FilingDetail; onChange: () => Promise<void> }) {
  const rules = useRules();
  const numbered = useMemo(() => {
    const order = GROUPS.map(([b]) => b);
    return [...f.findings]
      .sort((a, b) => order.indexOf(a.behavior) - order.indexOf(b.behavior))
      .map((x, i) => ({ ...x, n: i + 1 }));
  }, [f.findings]);
  const nonEnglish = f.segments.some((s) => s.lang && s.lang !== "eng") || (f.language != null && f.language !== "eng");
  const showBoth = f.translated;
  const [view, setView] = useState<"en" | "orig">("en");

  return (
    <>
      <Verdict f={f} />
      <StatusPanel f={f} onChange={onChange} />
      {f.purged ? (
        <p className="muted">The text was deleted under the retention policy. Status, score, and the audit log remain.</p>
      ) : (
        <div className="columns">
          <section aria-label="Filing text">
            {f.translated && <p className="mt-banner">{MT_BANNER}</p>}
            {nonEnglish && !f.translated && (
              <p className="mt-banner">
                Part of this filing appears to be in {langLabel(f.segments.find((s) => s.lang && s.lang !== "eng")?.lang ?? f.language)}. Machine
                translation is not available yet, so checks ran on the original text and may miss problems.
              </p>
            )}
            {f.text_layer === false && (
              <p className="note">Scanned document read with OCR{f.ocr_confidence != null ? ` (confidence ${f.ocr_confidence}%)` : ""}. The text may contain errors.</p>
            )}
            {showBoth && (
              <div className="toggle" role="group" aria-label="Text version">
                <button type="button" aria-pressed={view === "orig"} onClick={() => setView("orig")}>
                  Original
                </button>
                <button type="button" aria-pressed={view === "en"} onClick={() => setView("en")}>
                  English
                </button>
              </div>
            )}
            <div className={showBoth ? "pair" : undefined}>
              {showBoth && (
                <div className={view === "orig" ? "pane active" : "pane"}>
                  <h2 className="small">Original</h2>
                  <DocText text={f.original_text ?? ""} spans={spansFor(numbered, "orig")} label="Original filing text with highlighted notes" />
                </div>
              )}
              <div className={!showBoth || view === "en" ? "pane active" : "pane"}>
                {showBoth && <h2 className="small">English{f.translated ? " (machine translation)" : ""}</h2>}
                <DocText text={f.english_text ?? ""} spans={spansFor(numbered, "en")} label="Filing text with highlighted notes" />
              </div>
            </div>
          </section>
          <Findings findings={numbered} rules={rules} text={f.english_text ?? ""} />
        </div>
      )}
      <Events f={f} />
    </>
  );
}

function Verdict({ f }: { f: FilingDetail }) {
  const t = f.triage;
  return (
    <div className="verdict">
      <div className={`stamp ${f.tr88?.reject ? "stamp-reject" : "stamp-ok"}`}>
        <strong>{f.tr88?.reject ? "Rejection permitted" : "No rejection ground"}</strong>
        <span>{f.tr88?.reason}</span>
      </div>
      {t && (
        <div className="score">
          <span className={`band band-${t.band}`}>{BAND_LABEL[t.band]}</span>
          <span className="small muted">Priority score {t.score}</span>
          <ul className="reasons">
            {t.reasons.map((r, i) => (
              <li key={i}>
                {r.text}
                {r.points ? <span className="muted"> (+{r.points})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StatusPanel({ f, onChange }: { f: FilingDetail; onChange: () => Promise<void> }) {
  const [actor, setActor] = useState(readActor);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const options: Status[] = ["in_review", "processed", "returned_for_correction"];
  if (f.tr88?.reject) options.push("rejected");

  async function set(status: Status) {
    if (!actor.trim()) {
      setMsg("Enter your name first. It goes in the audit log.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      saveActor(actor.trim());
      await api.setStatus(f.id, status, actor.trim(), note.trim());
      setNote("");
      await onChange();
    } catch (e) {
      setMsg(e instanceof ApiError ? (e.detail ?? e.code) : "Could not change the status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="status-panel" aria-label="Clerk decision">
      <p>
        Status: <strong>{STATUS_LABEL[f.status]}</strong>
      </p>
      <div className="row">
        <label>
          Your name{" "}
          <input value={actor} onChange={(e) => setActor(e.target.value)} autoComplete="name" maxLength={80} />
        </label>
        <label className="grow">
          Note (optional){" "}
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
        </label>
      </div>
      <div className="row">
        {options.map((s) => (
          <button key={s} type="button" disabled={busy || f.status === s} className={s === "rejected" ? "danger" : undefined} onClick={() => void set(s)}>
            {s === "rejected" ? "Reject (TR 88(A)(1))" : `Mark ${STATUS_LABEL[s]!.toLowerCase()}`}
          </button>
        ))}
      </div>
      {!f.tr88?.reject && <p className="small muted">Rejection is not available: this filing has no Trial Rule 88(A)(1) ground.</p>}
      {msg && (
        <p className="warn" role="alert">
          {msg}
        </p>
      )}
    </section>
  );
}

function Findings({ findings, rules, text }: { findings: (Finding & { n: number })[]; rules: Record<string, Rule>; text: string }) {
  if (!findings.length) return <section className="findings"><p>No notes. The automatic checks found nothing to flag.</p></section>;
  return (
    <section className="findings" aria-label="Notes">
      {GROUPS.map(([behavior, label]) => {
        const items = findings.filter((x) => x.behavior === behavior);
        if (!items.length) return null;
        return (
          <div key={behavior}>
            <h2>
              {label} ({items.length})
            </h2>
            <ol className="finding-list">
              {items.map((x) => (
                <FindingCard key={x.n} f={x} rules={rules} text={text} />
              ))}
            </ol>
          </div>
        );
      })}
    </section>
  );
}

function clip(s: string) {
  return s.length > 220 ? s.slice(0, 217) + "…" : s;
}

function FindingCard({ f, rules, text }: { f: Finding & { n: number }; rules: Record<string, Rule>; text: string }) {
  const rs = f.rule_ids.map((id) => rules[id]).filter((r): r is Rule => !!r);
  return (
    <li className="finding">
      <div className="fhead">
        <span className={`badge ${MARK[f.behavior] ?? ""}`}>{f.n}</span>
        <span className="fcat">{catLabel(f.category)}</span>
        <span className="src">{f.source}</span>
      </div>
      {f.start != null && f.end != null && f.end > f.start && <blockquote>{clip(text.slice(f.start, f.end))}</blockquote>}
      {f.clerk_note && <p>{f.clerk_note}</p>}
      {f.question && (
        <p className="ask">
          <span className="lead">Ask: </span>
          {f.question}
        </p>
      )}
      {f.share_note && (
        <p className="share">
          <span className="lead">You can say: </span>
          {f.share_note}
        </p>
      )}
      {rs.length > 0 && (
        <details className="rules">
          <summary>{rs.map((r) => r.cite).join("; ")}</summary>
          {rs.map((r) => (
            <div key={r.id} className="rule">
              <p>{r.summary}</p>
              <p className="small">
                Effective {r.effective}. {r.verification}.{" "}
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  Official source
                </a>
              </p>
            </div>
          ))}
        </details>
      )}
    </li>
  );
}

function Events({ f }: { f: FilingDetail }) {
  return (
    <details className="events">
      <summary>Audit log ({f.events.length})</summary>
      <ul>
        {f.events.map((e) => (
          <li key={e.id}>
            {formatWhen(e.at)}: {e.actor ?? "system"} · {e.action.replace(/_/g, " ")}
            {e.from_status && e.to_status ? ` from ${STATUS_LABEL[e.from_status] ?? e.from_status} to ${STATUS_LABEL[e.to_status] ?? e.to_status}` : ""}
            {e.note ? ` · “${e.note}”` : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

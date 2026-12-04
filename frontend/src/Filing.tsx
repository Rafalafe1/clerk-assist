import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api, type FeeStatus, type FilingDetail, type Finding, type Rule } from "./api";
import { Checklist } from "./Checklist";
import { DecisionBar } from "./DecisionBar";
import { DueDate } from "./DueDate";
import { DocText, spansFor } from "./DocText";
import { OriginalFile } from "./OriginalFile";
import { PrintView } from "./PrintView";
import { History } from "./History";
import { catLabel, errorLabel, formatWhen, GROUPS, langLabel, MARK, MT_BANNER } from "./labels";

/** Note groups that start open. The rest start closed so the clerk sees what needs action first. */
const OPEN_GROUPS = ["REJECT_PERMITTED", "FLAG", "FLAG_UNVERIFIED_CITATION", "DECLINE_ADVICE"];

type Tab = "notes" | "text" | "history";
type Numbered = Finding & { n: number };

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
      <DecisionBar f={f} onChange={load} />
      <p className="muted small meta">
        {f.id} · received {formatWhen(f.meta.received_at)} · {f.meta.filer_type?.replace(/_/g, " ")} · {f.meta.method}
        {f.meta.source_name ? ` · ${f.meta.source_name}` : ""}
      </p>
      {waiting && <p role="status">Checking this filing…</p>}
      {f.job_state === "error" && (
        <p className="warn" role="alert">
          This filing could not be processed. {errorLabel(f.error)}{" "}
          {f.original_text != null && f.error !== "ocr_unavailable" && (
            <button type="button" onClick={() => void api.recheck(f.id).then(load)}>
              Check again
            </button>
          )}
        </p>
      )}
      {f.job_state === "ready" && <Ready key={f.id} f={f} onChange={load} />}
    </article>
  );
}

function Ready({ f, onChange }: { f: FilingDetail; onChange: () => Promise<void> }) {
  const rules = useRules();
  const [tab, setTab] = useState<Tab>("notes");
  const [focus, setFocus] = useState<number | null>(null);
  const numbered = useMemo<Numbered[]>(() => {
    const order = GROUPS.map(([b]) => b);
    return [...f.findings].sort((a, b) => order.indexOf(a.behavior) - order.indexOf(b.behavior)).map((x, i) => ({ ...x, n: i + 1 }));
  }, [f.findings]);

  useEffect(() => {
    if (tab !== "text" || focus == null) return;
    const el = document.getElementById(`mark-en-${focus}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.classList.add("flash");
    const t = setTimeout(() => el?.classList.remove("flash"), 1600);
    return () => clearTimeout(t);
  }, [tab, focus]);

  const showInText = (n: number) => {
    setFocus(n);
    setTab("text");
  };

  const tabs: [Tab, string][] = [
    ["notes", `Notes (${numbered.length})`],
    ["text", "Filing text"],
    ["history", `History (${f.events.length})`],
  ];

  return (
    <>
      {f.fee && <FeeLine fee={f.fee} rules={rules} />}
      <DueDate key={f.due?.date ?? "none"} f={f} rules={rules} onChange={onChange} />
      <PrintView f={f} rules={rules} numbered={numbered} />
      <div className="tab-row">
        <div className="tabs" role="tablist" aria-label="Filing sections">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="secondary print-button" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tabpanel">
        {tab === "notes" && (
          <>
            {f.checklist && <Checklist items={f.checklist} rules={rules} noteNumber={(id) => numbered.find((x) => x.id === id)?.n} />}
            <Verdict f={f} />
            <Findings findings={numbered} rules={rules} text={f.english_text ?? ""} onShow={f.purged ? undefined : showInText} />
          </>
        )}
        {tab === "text" && <TextTab f={f} numbered={numbered} />}
        {tab === "history" && <History events={f.events} />}
      </div>
    </>
  );
}

/** Fee status from the filing envelope, shown on every tab. */
function FeeLine({ fee, rules }: { fee: FeeStatus; rules: Record<string, Rule> }) {
  const cite = fee.rule_ids.map((id) => rules[id]?.cite ?? id).join("; ");
  return (
    <p className={`fee-line fee-${fee.state}${fee.tr88_ground ? " fee-ground" : ""}`} role="note">
      <span className="small muted">Filing fee</span> <strong>{fee.label}</strong>
      <span className="small muted"> · {cite}</span>
    </p>
  );
}

function Verdict({ f }: { f: FilingDetail }) {
  const t = f.triage;
  return (
    <details className="verdict-box" open>
      <summary>
        <span className={`stamp-chip ${f.tr88?.reject ? "stamp-reject" : "stamp-ok"}`}>{f.tr88?.reject ? "Rejection permitted" : "No rejection ground"}</span>
        <span className="muted small">Why this filing is here</span>
      </summary>
      <div className="verdict">
        <div className={`stamp ${f.tr88?.reject ? "stamp-reject" : "stamp-ok"}`}>
          <span className="small muted">Trial Rule 88(A)(1)</span>
          <span>{f.tr88?.reason}</span>
        </div>
        {t && (
          <div className="score">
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
    </details>
  );
}

function TextTab({ f, numbered }: { f: FilingDetail; numbered: Numbered[] }) {
  const [view, setView] = useState<"en" | "orig">("en");
  const [showFile, setShowFile] = useState(true);
  if (f.purged) return <p className="muted">The text was deleted under the retention policy. Status, score, and the audit log remain.</p>;
  const nonEnglish = f.segments.some((s) => s.lang && s.lang !== "eng") || (f.language != null && f.language !== "eng");
  const showBoth = f.translated;
  const alerts: [string, string][] = [];
  if (nonEnglish && !f.translated)
    alerts.push([
      "Language not fully checked",
      `Part of this filing appears to be in ${langLabel(f.segments.find((s) => s.lang && s.lang !== "eng")?.lang ?? f.language)}. Machine translation is not available yet, so checks ran on the original text and may miss problems.`,
    ]);
  if (f.text_layer === false)
    alerts.push(["Scanned text", `Scanned document read with OCR${f.ocr_confidence != null ? ` (confidence ${f.ocr_confidence}%)` : ""}. The text may contain errors.`]);

  return (
    <section aria-label="Filing text">
      {/* Machine translation label always stays visible (CLAUDE.md rule 7). */}
      {f.translated && <p className="mt-banner">{MT_BANNER}</p>}
      {alerts.length > 0 && (
        <details className="alerts">
          <summary>
            Alerts ({alerts.length}): {alerts.map(([short]) => short).join(", ")}
          </summary>
          <ul>
            {alerts.map(([, long], i) => (
              <li key={i}>{long}</li>
            ))}
          </ul>
        </details>
      )}
      {f.original && (
        <p>
          <button type="button" className="secondary" aria-pressed={showFile} onClick={() => setShowFile(!showFile)}>
            {showFile ? "Hide uploaded original" : "Show uploaded original"}
          </button>
        </p>
      )}
      <div className={f.original && showFile ? "with-original" : undefined}>
        {f.original && showFile && <OriginalFile id={f.id} info={f.original} name={f.meta.source_name} />}
        <div>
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
                <DocText text={f.original_text ?? ""} spans={spansFor(numbered, "orig")} label="Original filing text with highlighted notes" idPrefix="mark-orig" />
              </div>
            )}
            <div className={!showBoth || view === "en" ? "pane active" : "pane"}>
              {showBoth && <h2 className="small">English (machine translation)</h2>}
              <DocText text={f.english_text ?? ""} spans={spansFor(numbered, "en")} label="Filing text with highlighted notes" idPrefix="mark-en" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Findings({ findings, rules, text, onShow }: { findings: Numbered[]; rules: Record<string, Rule>; text: string; onShow?: (n: number) => void }) {
  if (!findings.length) return <p className="empty">No notes. The automatic checks found nothing to flag.</p>;
  return (
    <section className="findings" aria-label="Notes">
      {GROUPS.map(([behavior, label]) => {
        const items = findings.filter((x) => x.behavior === behavior);
        if (!items.length) return null;
        return (
          <details key={behavior} className="group" open={OPEN_GROUPS.includes(behavior)}>
            <summary>
              <span className={`dot ${MARK[behavior] ?? ""}`} aria-hidden="true" />
              {label} <span className="count">{items.length}</span>
            </summary>
            <ol className="finding-list">
              {items.map((x) => (
                <FindingCard key={x.n} f={x} rules={rules} text={text} onShow={onShow} />
              ))}
            </ol>
          </details>
        );
      })}
    </section>
  );
}

function clip(s: string) {
  return s.length > 220 ? s.slice(0, 217) + "…" : s;
}

function FindingCard({ f, rules, text, onShow }: { f: Numbered; rules: Record<string, Rule>; text: string; onShow?: (n: number) => void }) {
  const rs = f.rule_ids.map((id) => rules[id]).filter((r): r is Rule => !!r);
  const located = f.start != null && f.end != null && f.end > f.start;
  return (
    <li className="finding" id={`note-${f.n}`}>
      <div className="fhead">
        <span className={`badge ${MARK[f.behavior] ?? ""}`}>{f.n}</span>
        <span className="fcat">{catLabel(f.category)}</span>
        {located && onShow && (
          <button type="button" className="link small" onClick={() => onShow(f.n)}>
            Show in text
          </button>
        )}
        <span className="src">{f.source}</span>
      </div>
      {located && <blockquote>{clip(text.slice(f.start!, f.end!))}</blockquote>}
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

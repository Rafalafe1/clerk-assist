import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api, type FeeStatus, type FilingDetail, type Finding, type Rule } from "./api";
import { Checklist } from "./Checklist";
import { DecisionBar } from "./DecisionBar";
import { DueDate } from "./DueDate";
import { DocText, spansFor } from "./DocText";
import { OriginalFile } from "./OriginalFile";
import { PrintView } from "./PrintView";
import { History } from "./History";
import { langTag, prefersReducedMotion, usePageTitle } from "./a11y";
import { catLabel, errorLabel, formatWhen, GROUPS, groupSeverity, HELP, langLabel, MARK, MT_BANNER, SEVERITIES, SEVERITY_HELP, SEVERITY_LABEL, severityOf, sourceLabel, type Severity } from "./labels";
import { InfoTip, Tooltip } from "./Tooltip";
import { WEIGHTS } from "../../backend/src/triage/config";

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
  usePageTitle(f ? f.meta.title || f.id : error ? "Filing not found" : "Filing");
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
      <DecisionBar f={f} onChange={(result) => setF((current) => current && current.id === id ? { ...current, ...result } : current)} />
      <p className="muted small meta">
        {f.id} · received {formatWhen(f.meta.received_at)} · {f.meta.filer_type?.replace(/_/g, " ")} · {f.meta.method}
        {f.meta.source_name ? ` · ${f.meta.source_name}` : ""}
      </p>
      {(f.status === "new" || f.status === "in_review") && f.triage?.band === "now" && f.triage.reasons.length > 0 && (
        <p className="urgent-reason" role="note">
          <strong>Why this needs attention: </strong>
          {(f.triage.reasons.find((r) => r.signal === "due_now" || r.signal === "due_soon") ?? f.triage.reasons[0])?.text}
        </p>
      )}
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
  const [aiAvailable, setAiAvailable] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  useEffect(() => { void api.health().then((h) => setAiAvailable(h.ai === true)).catch(() => setAiAvailable(false)); }, []);
  const reviewWithAi = async () => {
    setReviewing(true);
    setReviewError(null);
    try { await api.recheck(f.id, "quick"); await onChange(); }
    catch { setReviewError("Could not start AI review. Try again."); }
    finally { setReviewing(false); }
  };
  const numbered = useMemo<Numbered[]>(() => {
    const order = GROUPS.map(([b]) => b);
    // Same order the Notes tab shows: groups by highest severity, then group order, then each note's severity.
    const sev = (x: Finding) => SEVERITIES.indexOf(severityOf(x));
    const gsev = Object.fromEntries(order.map((g) => [g, SEVERITIES.indexOf(groupSeverity(f.findings.filter((x) => x.behavior === g)))]));
    return [...f.findings]
      .sort((a, b) => (gsev[a.behavior] ?? 9) - (gsev[b.behavior] ?? 9) || order.indexOf(a.behavior) - order.indexOf(b.behavior) || sev(a) - sev(b))
      .map((x, i) => ({ ...x, n: i + 1 }));
  }, [f.findings]);

  useEffect(() => {
    if (tab !== "text" || focus == null) return;
    const el = document.getElementById(`mark-en-${focus}`);
    el?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    // Move keyboard and screen reader focus to the marker, not just the view (WCAG 2.4.3).
    el?.focus({ preventScroll: true });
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
      {aiAvailable && !f.purged && <button type="button" className="secondary" disabled={reviewing} onClick={() => void reviewWithAi()}>{reviewing ? "Reviewing with AI…" : "Review with AI"}</button>}
      {reviewError && <p className="warn" role="alert">{reviewError}</p>}
      <div className="tab-row">
        <div className="tabs" role="tablist" aria-label="Filing sections" onKeyDown={(e) => onTabKey(e, tabs.map(([k]) => k), tab, setTab)}>
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`tab-${k}`}
              aria-selected={tab === k}
              aria-controls={`panel-${k}`}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="secondary print-button" onClick={() => window.print()} title="Open your browser's print dialog to print or save this filing as a PDF">
          Print or save as PDF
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
        {tab === "text" && <TextTab f={f} numbered={numbered} rules={rules} />}
        {tab === "history" && <History events={f.events} />}
      </div>
    </>
  );
}

/** ARIA tabs keyboard pattern: arrows move and select, Home and End jump. One tab stop for the whole list. */
function onTabKey<T extends string>(e: React.KeyboardEvent, keys: T[], cur: T, set: (k: T) => void) {
  const i = keys.indexOf(cur);
  const next = e.key === "ArrowRight" ? (i + 1) % keys.length : e.key === "ArrowLeft" ? (i - 1 + keys.length) % keys.length : e.key === "Home" ? 0 : e.key === "End" ? keys.length - 1 : -1;
  if (next < 0) return;
  e.preventDefault();
  set(keys[next]!);
  document.getElementById(`tab-${keys[next]}`)?.focus();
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
          <span className="small muted">
            Trial Rule 88(A)(1) <InfoTip about="Trial Rule 88(A)(1)">{HELP.tr88}</InfoTip>
          </span>
          <span>{f.tr88?.reason}</span>
        </div>
        {t && (
          <div className="score">
            <span className="small muted">
              Priority score {t.score} <InfoTip about="the priority score">{HELP.priority}</InfoTip>
            </span>
            <details className="small">
              <summary>How the score is calculated</summary>
              <p>Points are added for each item, up to the maximum shown. Protection orders may be pinned first. AI notes do not add points.</p>
              <ul>
                {([
                  ["Rejection ground", "tr88_ground"], ["Confidential item", "confidential"], ["Clerk action", "clerk_action"],
                  ["Missing item", "missing_info"], ["Unverified citation", "unverified_citation"], ["Scanned or low-confidence text", "low_ocr"],
                  ["Incomplete translation", "translation_incomplete"], ["Machine translation", "machine_translated"], ["Question", "question"],
                  ["Advice request", "advice_request"], ["Hard-to-follow sentence", "hard_sentence"], ["Day waiting", "waiting"],
                  ["Incomplete filing due soon", "due_soon"], ["Incomplete filing due today or past due", "due_now"], ["Blank form field", "form_blank"],
                ] as const).map(([label, key]) => <li key={key}>{label}: {WEIGHTS[key].points} points, maximum {WEIGHTS[key].cap}{key === "form_blank" ? " per form" : ""}.</li>)}
              </ul>
              <p>Deadline weights and the due-soon window are placeholders pending confirmation.</p>
            </details>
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

function TextTab({ f, numbered, rules }: { f: FilingDetail; numbered: Numbered[]; rules: Record<string, Rule> }) {
  const [view, setView] = useState<"en" | "orig">("en");
  const [showFile, setShowFile] = useState(true);
  const showNote = (n: number) => {
    const note = document.getElementById(`note-${n}`);
    const group = note?.closest("details");
    if (group) group.open = true;
    const reference = note?.querySelector<HTMLDetailsElement>("details.rules");
    if (reference) reference.open = true;
    note?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    note?.focus({ preventScroll: true });
  };
  if (f.purged) return <p className="muted">The text was deleted under the retention policy. Status, score, and the audit log remain.</p>;
  const nonEnglish = f.segments.some((s) => s.lang && s.lang !== "eng") || (f.language != null && f.language !== "eng");
  const showBoth = f.translated;
  const alerts: [string, string][] = [];
  if (nonEnglish && !f.translated)
    alerts.push([
      "Language not fully checked",
      `Part of this filing appears to be in ${langLabel(f.segments.find((s) => s.lang && s.lang !== "eng")?.lang ?? f.language)}. Machine translation is off on this server, so checks ran on the original text and may miss problems.`,
    ]);
  if (f.text_layer === false)
    alerts.push(["Scanned text", `Scanned document read with OCR${f.ocr_confidence != null ? ` (confidence ${f.ocr_confidence}%)` : ""}. The text may contain errors.`]);

  return (
    <section aria-label="Filing text">
      {/* Machine translation label always stays visible (CLAUDE.md rule 7). */}
      {f.translated && (
        <p className="mt-banner">
          {MT_BANNER} <InfoTip about="machine translation">{HELP.mt}</InfoTip>
        </p>
      )}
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
      <div className="text-with-notes"><div className={f.original && showFile ? "with-original" : undefined}>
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
                <DocText
                  text={f.original_text ?? ""}
                  spans={spansFor(numbered, "orig")}
                  label="Original filing text with highlighted notes"
                  idPrefix="mark-orig"
                  lang={langTag(f.segments.find((s) => s.lang && s.lang !== "eng")?.lang ?? f.language)}
                  onSelect={showNote}
                />
              </div>
            )}
            <div className={!showBoth || view === "en" ? "pane active" : "pane"}>
              {showBoth && <h2 className="small">English (machine translation)</h2>}
              <DocText
                text={f.english_text ?? ""}
                spans={spansFor(numbered, "en")}
                label="Filing text with highlighted notes"
                idPrefix="mark-en"
                lang={showBoth ? "en" : langTag(f.language)}
                onSelect={showNote}
              />
            </div>
          </div>
        </div>
      </div><aside aria-label="Notes alongside filing"><h2>Notes</h2><Findings findings={numbered} rules={rules} text={f.english_text ?? ""} /></aside></div>
    </section>
  );
}

function Findings({ findings, rules, text, onShow }: { findings: Numbered[]; rules: Record<string, Rule>; text: string; onShow?: (n: number) => void }) {
  if (!findings.length) return <p className="empty">No notes. The automatic checks found nothing to flag.</p>;
  const tally = SEVERITIES.map((s) => [s, findings.filter((x) => severityOf(x) === s).length] as const).filter(([, n]) => n > 0);
  const groups = GROUPS.map(([behavior, label]) => ({ behavior, label, items: findings.filter((x) => x.behavior === behavior) }))
    .filter((g) => g.items.length > 0)
    .map((g) => ({ ...g, sev: groupSeverity(g.items) }))
    // Highest severity first; GROUPS order breaks ties.
    .sort((a, b) => SEVERITIES.indexOf(a.sev) - SEVERITIES.indexOf(b.sev));
  return (
    <section className="findings" aria-label="Notes">
      <p className="sev-summary">
        <span className="small muted">By severity:</span>
        {tally.map(([s, n]) => (
          <Tooltip key={s} content={SEVERITY_HELP[s]}>
            <span className={`sev sev-${s}`} tabIndex={0}>
              {n} {SEVERITY_LABEL[s].toLowerCase()}
            </span>
          </Tooltip>
        ))}
      </p>
      {groups.map(({ behavior, label, items, sev }) => {
        return (
          <details key={behavior} className={`group gsev-${sev}`} open={OPEN_GROUPS.includes(behavior) || sev === "high"}>
            <summary>
              <SevChip sev={sev} />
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
  const sev = severityOf(f);
  return (
    <li className={`finding fsev-${sev}`} id={`note-${f.n}`} tabIndex={-1}>
      <div className="fhead">
        <span className={`badge ${MARK[f.behavior] ?? ""}`}>{f.n}</span>
        <span className="fcat">{catLabel(f.category)}</span>
        <SevChip sev={sev} />
        {located && onShow && (
          <button type="button" className="link small" aria-label={`Show note ${f.n} in text`} onClick={() => onShow(f.n)}>
            Show in text
          </button>
        )}
        <SourceChip source={f.source} />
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
          <Tooltip
            content={rs.map((r) => (
              <span key={r.id} className="tip-line">
                {r.cite}, effective {r.effective}
              </span>
            ))}
          >
            <summary>{rs.map((r) => r.cite).join("; ")}</summary>
          </Tooltip>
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

/** Says where a note came from, in words, with a tip that explains it. */
function SourceChip({ source }: { source: string }) {
  const l = sourceLabel(source);
  return (
    <Tooltip content={l.ai ? HELP.aiNote : HELP.ruleCheck}>
      <span className={`src chip${l.ai ? " chip-ai" : ""}`} tabIndex={0}>
        {l.text}
      </span>
    </Tooltip>
  );
}

function SevChip({ sev }: { sev: Severity }) {
  return (
    <span className={`sev sev-${sev}`}>
      <span className="sr-only">Severity: </span>
      {SEVERITY_LABEL[sev]}
    </span>
  );
}

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { deadlineType } from "../../backend/src/deadlines";
import type { FilingDetail, Finding, Rule } from "./api";
import { ORDER, STATE } from "./Checklist";
import { DocText, spansFor } from "./DocText";
import { BAND_LABEL, catLabel, formatWhen, GROUPS, MARK, MT_BANNER, STATUS_LABEL } from "./labels";

type Numbered = Finding & { n: number };

/** Highlight key for the printed page. Each kind has its own underline, so it still reads in black and white. */
const LEGEND: [string, string][] = [
  ["m-missing", "Missing information or rejection ground"],
  ["m-cite", "Citation that could not be verified"],
  ["m-ask", "Question for the filer"],
  ["m-advice", "Advice request: do not answer"],
  ["m-wordy", "Hard to follow"],
  ["m-info", "Information you can share"],
];

const DISCLAIMER = "Legal information for clerk review. The clerk makes every decision.";

function cites(ids: string[], rules: Record<string, Rule>): string {
  return ids.map((id) => rules[id]?.cite ?? id).join("; ");
}

function day(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * The printed copy of a filing. Hidden on screen; the print stylesheet shows only this.
 * Same note text as the screen, nothing more. The machine translation label repeats on every page.
 */
export function PrintView({ f, rules, numbered }: { f: FilingDetail; rules: Record<string, Rule>; numbered: Numbered[] }) {
  const used = new Set(numbered.map((x) => MARK[x.behavior]));
  const legend = LEGEND.filter(([cls]) => used.has(cls));
  const t = f.triage;
  // The time the clerk prints, not the time the page loaded.
  const [printedAt, setPrintedAt] = useState(() => new Date().toISOString());
  useEffect(() => {
    const on = () => setPrintedAt(new Date().toISOString());
    window.addEventListener("beforeprint", on);
    return () => window.removeEventListener("beforeprint", on);
  }, []);
  const page = (
    <div className="print-view">
      <table className="print-frame">
        <thead>
          <tr>
            <td>
              <div className="print-running">
                <span>Clerk Assist · {f.meta.title}</span>
                <span>{f.id}</span>
              </div>
              {/* CLAUDE.md rule 7: label machine translation everywhere it appears, so on every printed page. */}
              {f.translated && <p className="print-mt">{MT_BANNER}</p>}
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <h1>{f.meta.title}</h1>
              <p className="print-meta">
                {f.id} · received {formatWhen(f.meta.received_at)} · {f.meta.filer_type?.replace(/_/g, " ")} · {f.meta.method}
                {f.meta.source_name ? ` · ${f.meta.source_name}` : ""} · printed {formatWhen(printedAt)}
              </p>
              <p className="print-disclaimer">{DISCLAIMER}</p>

              <dl className="print-facts">
                <dt>Status</dt>
                <dd>{STATUS_LABEL[f.status] ?? f.status}</dd>
                {t && (
                  <>
                    <dt>Queue</dt>
                    <dd>
                      {BAND_LABEL[t.band] ?? t.bandLabel} · priority score {t.score}
                    </dd>
                  </>
                )}
                <dt>Trial Rule 88(A)(1)</dt>
                <dd>{f.tr88?.reject ? `Rejection permitted. ${f.tr88.reason}` : (f.tr88?.reason ?? "Not checked")}</dd>
                {f.fee && (
                  <>
                    <dt>Filing fee</dt>
                    <dd>
                      {f.fee.label} ({cites(f.fee.rule_ids, rules)})
                    </dd>
                  </>
                )}
                <dt>Due date</dt>
                <dd>
                  {f.due
                    ? `${day(f.due.date)} · ${deadlineType(f.due.type).label}${deadlineType(f.due.type).rule_ids.length ? ` (${cites(deadlineType(f.due.type).rule_ids, rules)})` : ""}`
                    : "None set"}
                </dd>
              </dl>
              {t && t.reasons.length > 0 && (
                <ul className="print-reasons">
                  {t.reasons.map((r, i) => (
                    <li key={i}>
                      {r.text}
                      {r.points ? ` (+${r.points})` : ""}
                    </li>
                  ))}
                </ul>
              )}

              {f.checklist && f.checklist.length > 0 && (
                <section className="print-section">
                  <h2>Checklist</h2>
                  <p className="print-small">From the automatic checks. You confirm each item.</p>
                  <table className="print-checklist">
                    <thead>
                      <tr>
                        <th>Result</th>
                        <th>Item</th>
                        <th>Rule</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...f.checklist]
                        .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
                        .map((i) => (
                          <tr key={i.id} className={`print-cl-${i.state}`}>
                            <td>
                              {STATE[i.state].mark} {STATE[i.state].label}
                            </td>
                            <td>
                              {i.label}
                              {i.reason && <span className="print-small"> {i.reason}</span>}
                            </td>
                            <td>{cites(i.rule_ids, rules)}</td>
                            <td>
                              {i.finding_ids
                                .map((id) => numbered.find((x) => x.id === id)?.n)
                                .filter((n) => n != null)
                                .join(", ")}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </section>
              )}

              <section className="print-section">
                <h2>Notes</h2>
                {numbered.length === 0 && <p>No notes. The automatic checks found nothing to flag.</p>}
                {GROUPS.map(([behavior, label]) => {
                  const items = numbered.filter((x) => x.behavior === behavior);
                  if (!items.length) return null;
                  return (
                    <div key={behavior} className="print-group">
                      <h3>{label}</h3>
                      <ol className="print-notes">
                        {items.map((x) => (
                          <li key={x.n} value={x.n}>
                            <strong>
                              {x.n}. {catLabel(x.category)}
                            </strong>
                            {x.rule_ids.length > 0 && <span className="print-small"> · {cites(x.rule_ids, rules)}</span>}
                            {x.start != null && x.end != null && x.end > x.start && (
                              <blockquote>{(f.english_text ?? "").slice(x.start, x.end)}</blockquote>
                            )}
                            {x.clerk_note && <p>{x.clerk_note}</p>}
                            {x.question && <p>Ask: {x.question}</p>}
                            {x.share_note && <p>You can say: {x.share_note}</p>}
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </section>

              {!f.purged && (
                <section className="print-section print-text">
                  <h2>{f.translated ? "Filing text: English (machine translation)" : "Filing text"}</h2>
                  {f.translated && <p className="print-mt">{MT_BANNER}</p>}
                  {legend.length > 0 && (
                    <ul className="print-legend" aria-label="Highlight key">
                      {legend.map(([cls, text]) => (
                        <li key={cls}>
                          <mark className={cls}>sample</mark> {text}
                        </li>
                      ))}
                      <li>Small numbers match the notes above.</li>
                    </ul>
                  )}
                  <DocText text={f.english_text ?? ""} spans={spansFor(numbered, "en")} label="Filing text with highlighted notes" />
                  {f.translated && (
                    <>
                      <h2>Filing text: original</h2>
                      <DocText text={f.original_text ?? ""} spans={spansFor(numbered, "orig")} label="Original filing text with highlighted notes" />
                    </>
                  )}
                </section>
              )}
              {f.purged && <p>The text was deleted under the retention policy. Status, score, and the audit log remain.</p>}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
  return createPortal(page, document.body);
}

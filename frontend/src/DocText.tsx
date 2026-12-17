import type { Finding } from "./api";
import { GROUPS, MARK, PRIORITY } from "./labels";
import { Tooltip } from "./Tooltip";

export interface Span {
  n: number;
  start: number;
  end: number;
  behavior: string;
  explanation: string;
}

/** Filing text with highlighted spans and numbered markers. */
export function DocText({ text, spans, label, idPrefix, lang, onSelect }: { text: string; spans: Span[]; label: string; idPrefix?: string; lang?: string; onSelect?: (n: number) => void }) {
  const live = spans.filter((s) => s.end > s.start && s.start >= 0 && s.end <= text.length);
  const pts = [...new Set([0, text.length, ...live.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const seg = text.slice(a, b);
    const cover = live.filter((s) => s.start <= a && s.end >= b);
    if (cover.length) {
      const top = [...cover].sort((x, y) => PRIORITY.indexOf(x.behavior) - PRIORITY.indexOf(y.behavior))[0]!;
      out.push(
        <Tooltip key={`s${i}`} content={cover.map((c) => <span className="tip-line" key={c.n}>Note {c.n}: {c.explanation}</span>)}>
          <mark className={MARK[top.behavior]} tabIndex={0} role={onSelect ? "button" : undefined}
            onClick={onSelect ? () => onSelect(top.n) : undefined}
            onKeyDown={onSelect ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(top.n); } } : undefined}>{seg}</mark>
        </Tooltip>,
      );
    } else out.push(seg);
    for (const s of live.filter((x) => x.end === b))
      out.push(
        // "Note" is read by screen readers and hidden visually, so the marker never depends on color (WCAG 1.4.1).
        <sup key={`n${i}-${s.n}`} id={idPrefix ? `${idPrefix}-${s.n}` : undefined} className={`num ${MARK[s.behavior] ?? ""}`} tabIndex={-1}>
          <span className="sr-only">Note </span>
          {s.n}
          <span className="marker-label"> {GROUPS.find(([key]) => key === s.behavior)?.[1] ?? "Note"}</span>
        </sup>,
      );
  }
  return (
    <div className="sheet" tabIndex={0} aria-label={label} lang={lang}>
      {out}
    </div>
  );
}

export function spansFor(findings: (Finding & { n: number })[], which: "en" | "orig"): Span[] {
  return findings
    .map((f) => ({
      n: f.n,
      behavior: f.behavior,
      explanation: f.clerk_note || f.question || GROUPS.find(([key]) => key === f.behavior)?.[1] || "See note",
      start: (which === "en" ? f.start : f.orig_start) ?? -1,
      end: (which === "en" ? f.end : f.orig_end) ?? -1,
    }))
    .filter((s) => s.start >= 0);
}

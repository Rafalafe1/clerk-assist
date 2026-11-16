import type { Finding } from "./api";
import { MARK, PRIORITY } from "./labels";

export interface Span {
  n: number;
  start: number;
  end: number;
  behavior: string;
}

/** Filing text with highlighted spans and numbered markers. */
export function DocText({ text, spans, label, idPrefix }: { text: string; spans: Span[]; label: string; idPrefix?: string }) {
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
        <mark key={`s${i}`} className={MARK[top.behavior]} title={cover.map((c) => `Note ${c.n}`).join(", ")}>
          {seg}
        </mark>,
      );
    } else out.push(seg);
    for (const s of live.filter((x) => x.end === b))
      out.push(
        <sup key={`n${i}-${s.n}`} id={idPrefix ? `${idPrefix}-${s.n}` : undefined} className={`num ${MARK[s.behavior] ?? ""}`}>
          {s.n}
        </sup>,
      );
  }
  return (
    <div className="sheet" tabIndex={0} aria-label={label}>
      {out}
    </div>
  );
}

export function spansFor(findings: (Finding & { n: number })[], which: "en" | "orig"): Span[] {
  return findings
    .map((f) => ({
      n: f.n,
      behavior: f.behavior,
      start: (which === "en" ? f.start : f.orig_start) ?? -1,
      end: (which === "en" ? f.end : f.orig_end) ?? -1,
    }))
    .filter((s) => s.start >= 0);
}

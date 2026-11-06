// Language detection per document and per segment. Pure function.
import { francAll } from "franc";

// Languages the detector chooses among. Limiting the set avoids confusing close relatives (for example Scots for English).
// Includes the languages the Indiana Court Interpreter Program certifies interpreters in that PLAN.md names.
export const CANDIDATES = ["eng", "spa", "vie", "cmn", "pol", "kor", "arb", "fra", "por", "rus", "deu", "hat"];
export const MIN_SEGMENT_CHARS = 25;
// Short lines (names, addresses, signatures) confuse the detector. A line must also have enough words
// and a clear margin before it is treated as a different language than the document.
export const MIN_SEGMENT_WORDS = 8;
export const MIN_SEGMENT_MARGIN = 0.1;

export interface Detection {
  lang: string;
  /** Margin between the best and second-best language, 0 to 1. Short or ambiguous text scores low. */
  confidence: number;
}

export function detectLanguage(text: string): Detection {
  const r = francAll(text, { only: CANDIDATES, minLength: 10 });
  const [best, second] = r;
  if (!best || best[0] === "und") return { lang: "und", confidence: 0 };
  return { lang: best[0], confidence: Math.round((best[1] - (second?.[1] ?? 0)) * 100) / 100 };
}

export interface LineSpan {
  start: number;
  end: number;
}

/** Split text into one span per line (lines are paragraphs in this text model). */
export function lineSpans(text: string): LineSpan[] {
  const out: LineSpan[] = [];
  let s = 0;
  for (const line of text.split("\n")) {
    out.push({ start: s, end: s + line.length });
    s += line.length + 1;
  }
  return out;
}

/** Language per line. Lines shorter than MIN_SEGMENT_CHARS inherit the document language. */
export function detectSegments(text: string, docLang: string): (LineSpan & { lang: string })[] {
  return lineSpans(text).map((sp) => {
    const t = text.slice(sp.start, sp.end);
    const words = t.match(/\p{L}{2,}/gu)?.length ?? 0;
    if (t.trim().length < MIN_SEGMENT_CHARS || words < MIN_SEGMENT_WORDS) return { ...sp, lang: docLang };
    const d = detectLanguage(t);
    const lang = d.lang === "und" || d.confidence < MIN_SEGMENT_MARGIN ? docLang : d.lang;
    return { ...sp, lang };
  });
}

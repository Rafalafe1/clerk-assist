// Pure helpers for turning extracted lines and font metrics into filing text and format data.

const SYNTHETIC_RE = /^\s*\[?\s*SYNTHETIC TEST DOCUMENT/;
const PAGE_NUMBER_RE = /^\s*(page\s+)?\d{1,3}(\s+of\s+\d{1,3})?\s*$/i;

/** Drop synthetic banners and bare page numbers, trim line ends, collapse runs of blank lines. */
export function cleanLines(lines: string[]): string {
  return lines
    .filter((l) => !SYNTHETIC_RE.test(l) && !PAGE_NUMBER_RE.test(l))
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] ?? null;
}

/** Body font size (rounded to 0.5 pt) and line spacing from per-item sizes and line gaps (in units of font size). */
export function formatFromMetrics(sizes: number[], gaps: number[]): { size?: number; spacing?: "single" | "double" } {
  const size = median(sizes);
  const gap = median(gaps.filter((g) => g > 0.8 && g < 3.5));
  const out: { size?: number; spacing?: "single" | "double" } = {};
  if (size) out.size = Math.round(size * 2) / 2;
  if (gap) out.spacing = gap < 1.6 ? "single" : "double";
  return out;
}

/** One positioned text run from a PDF page (pdfjs TextItem, flattened). */
export interface PdfItem {
  str: string;
  x: number;
  y: number;
  w: number;
  size: number;
  eol: boolean;
}

export interface PdfLine {
  text: string;
  y: number;
  x0: number;
  x1: number;
  size: number;
}

export interface GroupedPage {
  lines: PdfLine[];
  sizes: number[];
  /** Baseline-to-baseline distance between consecutive lines, in units of font size. */
  gaps: number[];
  chars: number;
}

/** Group runs into visual lines by baseline (ported from the prototype's readPdf). Empty runs are layout noise and are skipped. */
export function groupLines(items: PdfItem[]): GroupedPage {
  const lines: PdfLine[] = [];
  const sizes: number[] = [];
  let cur: PdfLine | null = null;
  let chars = 0;
  for (const it of items) {
    if (!it.str) continue;
    if (cur && Math.abs(it.y - cur.y) > 1.5) {
      lines.push(cur);
      cur = null;
    }
    if (!cur) cur = { text: "", y: it.y, x0: it.x, x1: it.x, size: it.size };
    else if (it.x - cur.x1 > 3) cur.text += "    ";
    cur.text += it.str;
    cur.x1 = Math.max(cur.x1, it.x + it.w);
    if (it.str.trim()) cur.size = Math.max(cur.size, it.size);
    const nonSpace = it.str.replace(/\s/g, "").length;
    chars += nonSpace;
    if (nonSpace && it.size >= 8) sizes.push(it.size);
    if (it.eol) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);
  const real = lines.filter((l) => l.text.trim());
  const gaps: number[] = [];
  for (let i = 1; i < real.length; i++) {
    const a = real[i - 1]!;
    const b = real[i]!;
    if (a.size >= 8 && b.size >= 8 && a.y > b.y) gaps.push((a.y - b.y) / b.size);
  }
  return { lines: real, sizes, gaps, chars };
}

/** Rough width of a word, used to decide whether it would have fit on the line above. */
function wordWidth(word: string, size: number): number {
  return word.length * size * 0.5;
}

/**
 * Rebuild source lines from visual lines: a wide gap becomes a blank line, and a line that
 * wrapped because the next word did not fit is joined back to its paragraph.
 */
export function assembleLines(lines: PdfLine[]): string[] {
  if (!lines.length) return [];
  const pitches: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const d = lines[i - 1]!.y - lines[i]!.y;
    if (d > 0) pitches.push(d);
  }
  const pitch = median(pitches) ?? 0;
  const left = Math.min(...lines.map((l) => l.x0));
  const right = Math.max(...lines.map((l) => l.x1));
  const out: string[] = [];
  let prev: PdfLine | null = null;
  for (const l of lines) {
    const d = prev ? prev.y - l.y : 0;
    const newPage = prev !== null && d <= 0;
    const wideGap = prev !== null && !newPage && pitch > 0 && d > pitch * 1.3;
    if (wideGap) out.push("");
    const firstWord = l.text.trimStart().split(/\s+/)[0] ?? "";
    const wrapped =
      prev !== null &&
      !wideGap &&
      !newPage &&
      Math.abs(l.x0 - left) < 2 &&
      Math.abs(prev.size - l.size) < 0.5 &&
      right - prev.x1 < wordWidth(firstWord, l.size) + l.size;
    if (wrapped && out.length) out[out.length - 1] += " " + l.text.trimStart();
    else out.push(l.text);
    prev = l;
  }
  return out;
}

/**
 * Fix a common OCR misread: the pronoun "I" read as a vertical bar.
 * Only a bar standing alone before a lowercase word or "'" changes, so separators like "IN 46204 | (317)" stay.
 * Apply to OCR text only.
 */
export function fixOcrText(text: string): string {
  return text.replace(/(^|[\s"“(])\|(?=\s+[a-z’']|['’][a-z])/gm, "$1I");
}

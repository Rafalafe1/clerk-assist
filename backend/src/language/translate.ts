// Machine translation of non-English lines, for clerk review only (CLAUDE.md rule 7).
// Masks every protected token first, sends masked text only, checks placeholders came back once each,
// retries a failed batch once, and keeps the original line for anything that still fails.
import crypto from "node:crypto";
import { LlmError, type LlmProvider } from "../llm/provider.js";
import { placeholdersIntact, protect, restore, type Protected } from "./protect.js";

export interface LineSeg {
  start: number;
  end: number;
  lang: string;
}

export interface MappedSegment {
  idx: number;
  orig_start: number;
  orig_end: number;
  en_start: number;
  en_end: number;
  lang: string;
  translated: boolean;
}

export interface TranslationResult {
  englishText: string;
  segments: MappedSegment[];
  /** "not_needed": all English. "complete": every non-English line translated. "incomplete": some kept in the original. */
  status: "not_needed" | "complete" | "incomplete";
  translated: boolean;
  /** Counts only, for logs. */
  sent: number;
  failed: number;
  errorCode: string | null;
}

export const MAX_PIECE_CHARS = 1500;
const MAX_BATCH_PIECES = 40;
const MAX_BATCH_CHARS = 6000;
const CACHE_LIMIT = 5000;

// Translations of masked text, keyed by model + language + masked text hash. Holds no PII (it was masked).
const cache = new Map<string, string>();
const cacheKey = (model: string, lang: string, masked: string) => crypto.createHash("sha256").update(`${model}\0${lang}\0${masked}`).digest("hex");
function remember(k: string, v: string) {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(k, v);
}
export function clearTranslationCache(): void {
  cache.clear();
}

/** Split a long line at sentence ends so no piece is over MAX_PIECE_CHARS. */
export function splitLong(line: string): string[] {
  if (line.length <= MAX_PIECE_CHARS) return [line];
  const parts = line.split(/(?<=[.!?;:])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + 1 + p.length > MAX_PIECE_CHARS) {
      out.push(cur);
      cur = p;
    } else cur = cur ? `${cur} ${p}` : p;
  }
  if (cur) out.push(cur);
  // A single sentence longer than the limit is cut at the limit.
  return out.flatMap((s) => (s.length <= MAX_PIECE_CHARS ? [s] : (s.match(new RegExp(`[\\s\\S]{1,${MAX_PIECE_CHARS}}`, "g")) ?? [s])));
}

interface Piece {
  id: number;
  line: number;
  lang: string;
  prot: Protected;
  en: string | null;
}

function batches(pieces: Piece[]): Piece[][] {
  const out: Piece[][] = [];
  let cur: Piece[] = [];
  let chars = 0;
  for (const p of pieces) {
    const n = p.prot.text.length;
    if (cur.length && (cur.length >= MAX_BATCH_PIECES || chars + n > MAX_BATCH_CHARS || cur[0]!.lang !== p.lang)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(p);
    chars += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

async function runBatch(provider: LlmProvider, model: string, batch: Piece[]): Promise<void> {
  const reply = await provider.translate({ model, language: batch[0]!.lang, segments: batch.map((p) => ({ id: p.id, text: p.prot.text })) });
  const byId = new Map(reply.segments.map((s) => [s.id, s.en]));
  for (const p of batch) {
    const en = byId.get(p.id);
    if (typeof en === "string" && en.trim() && placeholdersIntact(en, p.prot.tokens)) {
      p.en = en;
      remember(cacheKey(model, p.lang, p.prot.text), en);
    }
  }
}

export async function translateLines(text: string, segs: LineSeg[], provider: LlmProvider, model: string): Promise<TranslationResult> {
  const lines = segs.map((s) => text.slice(s.start, s.end));
  const pieces: Piece[] = [];
  segs.forEach((s, line) => {
    if (s.lang === "eng" || !lines[line]!.trim()) return;
    for (const part of splitLong(lines[line]!)) {
      const prot = protect(part);
      const hit = cache.get(cacheKey(model, s.lang, prot.text));
      pieces.push({ id: pieces.length, line, lang: s.lang, prot, en: hit ?? null });
    }
  });

  let errorCode: string | null = null;
  const todo = pieces.filter((p) => p.en == null);
  const sent = todo.length;
  for (const batch of batches(todo)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const missing = batch.filter((p) => p.en == null);
      if (!missing.length) break;
      try {
        await runBatch(provider, model, missing);
      } catch (e) {
        errorCode = e instanceof LlmError ? e.code : "ai_unavailable";
        // Bad key or refusal: retrying will not help. Keep going so every line is accounted for.
        if (errorCode === "ai_auth_failed" || errorCode === "pii_not_masked") break;
      }
    }
  }

  // Rebuild the English text line by line, recording where each original line landed.
  const enLines = lines.map((l) => l);
  const translatedLine = lines.map(() => false);
  const failedLine = lines.map(() => false);
  const byLine = new Map<number, Piece[]>();
  for (const p of pieces) byLine.set(p.line, [...(byLine.get(p.line) ?? []), p]);
  for (const [line, ps] of byLine) {
    if (ps.every((p) => p.en != null)) {
      enLines[line] = ps.map((p) => restore(p.en!, p.prot.tokens)).join(" ");
      translatedLine[line] = true;
    } else failedLine[line] = true;
  }

  const segments: MappedSegment[] = [];
  let pos = 0;
  segs.forEach((s, idx) => {
    const en = enLines[idx]!;
    segments.push({ idx, orig_start: s.start, orig_end: s.end, en_start: pos, en_end: pos + en.length, lang: s.lang, translated: translatedLine[idx]! });
    pos += en.length + 1;
  });
  const failed = failedLine.filter(Boolean).length;
  const anyForeign = pieces.length > 0;
  return {
    englishText: enLines.join("\n"),
    segments,
    status: !anyForeign ? "not_needed" : failed ? "incomplete" : "complete",
    translated: translatedLine.some(Boolean),
    sent,
    failed,
    errorCode,
  };
}

/** Map a position range in the English text back to the original text. Inside a translated line, the whole line. */
export function toOriginal(segments: MappedSegment[], start: number | null, end: number | null): { start: number | null; end: number | null } {
  if (start == null || end == null) return { start, end };
  const seg = segments.find((s) => start >= s.en_start && start <= s.en_end);
  if (!seg) return { start: null, end: null };
  if (seg.translated) return { start: seg.orig_start, end: seg.orig_end };
  const shift = seg.orig_start - seg.en_start;
  return { start: start + shift, end: Math.min(end + shift, seg.orig_end) };
}

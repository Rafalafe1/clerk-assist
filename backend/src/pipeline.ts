// Runs the steps for one filing: extract, detect language, check, map back, triage.
// Translation (Phase 3) is not built yet: non-English text is marked "not_available" and raises priority.
import crypto from "node:crypto";
import { formBlanks } from "./checks/forms/index.js";
import { analyze } from "./checks/index.js";
import type { Envelope, FilingMeta, Format } from "./checks/types.js";
import { extract } from "./ingest/extract.js";
import { cleanLines } from "./ingest/layout.js";
import { detectLanguage, detectSegments } from "./language/detect.js";
import { loadRules } from "./rules.js";
import type { ProcessResult, Segment, StoredFinding } from "./store.js";
import { scoreFiling } from "./triage/score.js";

export type PipelineSource =
  | { kind: "file"; buf: Uint8Array; name: string }
  | { kind: "text"; text: string; format?: Format | null; text_layer?: boolean };

export interface PipelineInput {
  source: PipelineSource;
  filer_type: string;
  method: string;
  envelope: Envelope;
  received_at: string;
}

export function ruleCites(): Record<string, string> {
  return Object.fromEntries(loadRules().map((r) => [r.id, r.cite]));
}

export async function runPipeline(input: PipelineInput, now: Date = new Date()): Promise<ProcessResult> {
  // 1. Extract
  let text: string;
  let textLayer: boolean;
  let ocrConfidence: number | null = null;
  let format: Record<string, unknown>;
  if (input.source.kind === "file") {
    const x = await extract(input.source.buf, input.source.name);
    text = x.text;
    textLayer = x.textLayer;
    ocrConfidence = x.ocrConfidence;
    format = x.format;
  } else {
    text = input.source.text;
    textLayer = input.source.text_layer !== false;
    format = { ...(input.source.format ?? {}) };
  }
  text = text.replace(/\r\n?/g, "\n");
  if (input.source.kind === "text") text = cleanLines(text.split("\n"));

  // 2. Detect language
  const doc = detectLanguage(text);
  const language = doc.lang === "und" ? "eng" : doc.lang;
  const segs = detectSegments(text, language);
  const nonEnglish = segs.some((s) => s.lang !== "eng" && text.slice(s.start, s.end).trim().length > 0);

  // 3. Translate: not built yet. English text is the original; non-English segments stay untranslated.
  // TODO(open-questions #2): machine translation needs data handling approval before real filings.
  const englishText = text;
  const translationStatus = nonEnglish ? "not_available" : "not_needed";

  // 4. Check (on the English text)
  const meta: FilingMeta = {
    filer_type: input.filer_type,
    method: input.method,
    envelope: input.envelope,
    format: format as Format,
    text_layer: textLayer,
  };
  const res = analyze(englishText, meta);

  // 5. Map back (identity while there is no translation)
  const segments: Segment[] = segs.map((s, idx) => ({
    idx,
    orig_start: s.start,
    orig_end: s.end,
    en_start: s.start,
    en_end: s.end,
    lang: s.lang,
    translated: false,
  }));
  const findings: StoredFinding[] = res.findings.map((f) => ({ ...f, orig_start: f.start, orig_end: f.end }));

  // 6. Triage
  const form_blanks = formBlanks(englishText, res.profile);
  const triage = scoreFiling({
    findings: res.findings,
    profile: res.profile,
    tr88: res.tr88,
    textLayer,
    ocrConfidence,
    translated: false,
    translationIncomplete: nonEnglish,
    receivedAt: input.received_at,
    now,
    cites: ruleCites(),
    formBlanks: form_blanks,
  });

  return {
    original_text: text,
    english_text: englishText,
    language,
    language_confidence: doc.confidence,
    translated: false,
    translation_status: translationStatus,
    text_layer: textLayer,
    ocr_confidence: ocrConfidence,
    format,
    findings,
    segments,
    tr88: res.tr88,
    profile: res.profile,
    triage,
    form_blanks,
    content_hash: crypto.createHash("sha256").update(text).digest("hex"),
  };
}

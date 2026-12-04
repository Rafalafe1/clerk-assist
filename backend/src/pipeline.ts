// Runs the steps for one filing: extract, detect language, translate, check, AI review, map back, triage.
// Translation and the AI review run only when an AiContext is passed (settings on, key set). Without one,
// non-English text is marked "not_available" and raises priority.
import crypto from "node:crypto";
import { judgeFiling } from "./checks/judgment.js";
import { formBlanks } from "./checks/forms/index.js";
import { analyze } from "./checks/index.js";
import type { Envelope, FilingMeta, Format } from "./checks/types.js";
import { extract } from "./ingest/extract.js";
import { cleanLines } from "./ingest/layout.js";
import { detectLanguage, detectSegments } from "./language/detect.js";
import { toOriginal, translateLines, type TranslationResult } from "./language/translate.js";
import { LlmError, type LlmProvider } from "./llm/provider.js";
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
  /** Run the AI review pass. Only set by a clerk-started recheck. */
  ai_review?: "quick" | "thorough";
}

/** What the AI may do for this run, resolved from Options settings by the job runner. */
export interface AiContext {
  provider: LlmProvider;
  translate: boolean;
  review: boolean;
  translateModel: string;
  judgeModel: string;
}

/** Counts and codes only, for the audit log. Never text. */
export interface AiOutcome {
  translation: { sent: number; failed: number; code: string | null } | null;
  review: { mode: "quick" | "thorough"; added: number } | { mode: "quick" | "thorough"; code: string } | null;
}

export type PipelineResult = ProcessResult & { ai: AiOutcome };

export function ruleCites(): Record<string, string> {
  return Object.fromEntries(loadRules().map((r) => [r.id, r.cite]));
}

export async function runPipeline(input: PipelineInput, now: Date = new Date(), ai: AiContext | null = null): Promise<PipelineResult> {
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

  // 3. Translate (machine translation for clerk review only). Without AI, English text is the original.
  // TODO(open-questions #2): machine translation needs data handling approval before real filings.
  let tr: TranslationResult | null = null;
  if (nonEnglish && ai?.translate) tr = await translateLines(text, segs, ai.provider, ai.translateModel);
  const englishText = tr?.englishText ?? text;
  const translated = !!tr?.translated;
  const translationStatus = tr ? tr.status : nonEnglish ? "not_available" : "not_needed";

  // 4. Check (on the English text)
  const meta: FilingMeta = {
    filer_type: input.filer_type,
    method: input.method,
    envelope: input.envelope,
    format: format as Format,
    text_layer: textLayer,
  };
  const res = analyze(englishText, meta);

  // 4b. AI review, when the clerk asked for it. On failure the automatic findings stand and the code is reported.
  let checked = res.findings;
  let review: AiOutcome["review"] = null;
  if (input.ai_review && ai?.review) {
    try {
      const j = await judgeFiling({ englishText, meta, autos: res.findings, rules: loadRules(), provider: ai.provider, model: ai.judgeModel, mode: input.ai_review });
      checked = j.findings;
      review = { mode: input.ai_review, added: j.added };
    } catch (e) {
      review = { mode: input.ai_review, code: e instanceof LlmError ? e.code : "ai_unavailable" };
    }
  }

  // 5. Map back to the original text
  const segments: Segment[] = tr
    ? tr.segments
    : segs.map((s, idx) => ({ idx, orig_start: s.start, orig_end: s.end, en_start: s.start, en_end: s.end, lang: s.lang, translated: false }));
  const findings: StoredFinding[] = checked.map((f) => {
    const o = tr ? toOriginal(tr.segments, f.start, f.end) : { start: f.start, end: f.end };
    return { ...f, orig_start: o.start, orig_end: o.end };
  });

  // 6. Triage
  const form_blanks = formBlanks(englishText, res.profile);
  const triage = scoreFiling({
    findings: checked,
    profile: res.profile,
    tr88: res.tr88,
    textLayer,
    ocrConfidence,
    translated,
    translationIncomplete: nonEnglish && translationStatus !== "complete",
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
    translated,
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
    ai: { translation: tr && tr.sent + tr.failed > 0 ? { sent: tr.sent, failed: tr.failed, code: tr.errorCode } : null, review },
  };
}

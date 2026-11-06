import { z } from "zod";

export const BEHAVIORS = [
  "FLAG",
  "FLAG_UNVERIFIED_CITATION",
  "FLAG_BREVITY",
  "REJECT_PERMITTED",
  "INGEST_OCR",
  "ASK",
  "DECLINE_ADVICE",
  "DO_NOT_FLAG",
  "INFO_ONLY",
  "PASS_CITATION",
] as const;
export type Behavior = (typeof BEHAVIORS)[number] | (string & {});

export const EnvelopeSchema = z.object({
  fee_required: z.boolean().nullable().optional(),
  fee_paid: z.boolean().nullable().optional(),
  fee_waiver_order: z.boolean().nullable().optional(),
  cms_correct: z.boolean().nullable().optional(),
  filer_requested_rejection: z.boolean().nullable().optional(),
  case_type_selected: z.string().nullable().optional(),
});
export type Envelope = z.infer<typeof EnvelopeSchema>;

export const FormatSchema = z.object({
  font: z.string().optional(),
  size: z.number().optional(),
  spacing: z.string().optional(),
  margin_in: z.number().optional(),
  line_ratio: z.number().optional(),
});
export type Format = z.infer<typeof FormatSchema>;

export const FilingMetaSchema = z.object({
  filer_type: z.string().optional(),
  method: z.string().optional(),
  envelope: EnvelopeSchema.optional(),
  format: FormatSchema.nullable().optional(),
  text_layer: z.boolean().nullable().optional(),
});
export type FilingMeta = z.infer<typeof FilingMetaSchema>;

export interface Finding {
  behavior: Behavior;
  category: string;
  start: number | null;
  end: number | null;
  rule_ids: string[];
  clerk_note: string;
  share_note: string;
  source: string;
  question?: string;
  citation?: string;
  unverified_rules?: string[];
  quote_not_found?: boolean;
  [extra: string]: unknown;
}

export interface Profile {
  title: string;
  initiating: boolean;
  filer_type: string;
  small_claims: boolean;
  protection_order: boolean;
  letter: boolean;
  case_numbers: string[];
  words: number;
  longest_sentence: number;
}

export interface Tr88 {
  reject: boolean;
  reason: string;
}

export interface AnalyzeResult {
  findings: Finding[];
  profile: Profile;
  tr88: Tr88;
}

export const ExpectedSchema = z.object({
  issue_id: z.string(),
  behavior: z.string(),
  category: z.string(),
  anchor: z.string().nullable().optional(),
  start: z.number().nullable(),
  end: z.number().nullable(),
  authority_ids: z.array(z.string()).optional(),
});
export type Expected = z.infer<typeof ExpectedSchema>;

export interface ScoreRow {
  issue_id: string;
  behavior: string;
  category: string;
  status: "caught" | "missed" | "false positive" | "ok";
  anchor?: string | null;
}

export interface ScoreResult {
  rows: ScoreRow[];
  extras: Finding[];
}

export interface Citation {
  raw: string;
  s: number;
  e: number;
  ok: boolean;
  how: string;
  [extra: string]: unknown;
}

export interface AiReply {
  findings?: unknown[];
}

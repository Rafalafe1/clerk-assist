// One interface for every outside AI call. The only module family allowed to talk to an AI service.
// Callers must mask text first (language/protect.ts); providers check again with assertNoPii.
import { z } from "zod";
import { assertNoPii } from "../language/protect.js";

export const TranslationReply = z.object({
  segments: z.array(z.object({ id: z.number().int().min(0), en: z.string() })),
});
export type TranslationReply = z.infer<typeof TranslationReply>;

export const AI_KINDS = ["ask", "advice_request", "missing_info", "info", "left_for_judge"] as const;

/** The AI review reply. Shape is fixed; checker.js mergeAI decides what each item becomes. */
export const JudgeReply = z.object({
  findings: z
    .array(
      z.object({
        kind: z.enum(AI_KINDS),
        category: z.string().max(40),
        quote: z.string().max(400),
        rule_ids: z.array(z.string().max(40)).max(10),
        clerk_note: z.string().max(1000),
        share_note: z.string().max(1000),
        question: z.string().max(500),
      }),
    )
    .max(30),
});
export type JudgeReply = z.infer<typeof JudgeReply>;

// Plain shapes sent to the API as the structured-output schema. Length and range limits are checked
// locally with the stricter schemas above, since not every JSON Schema keyword is accepted there.
export const TranslationWire = z.object({ segments: z.array(z.object({ id: z.number().int(), en: z.string() })) });
export const JudgeWire = z.object({
  findings: z.array(
    z.object({
      kind: z.enum(AI_KINDS),
      category: z.string(),
      quote: z.string(),
      rule_ids: z.array(z.string()),
      clerk_note: z.string(),
      share_note: z.string(),
      question: z.string(),
    }),
  ),
});

export interface TranslateRequest {
  model: string;
  /** ISO 639-3 code from the detector, for example "spa". */
  language: string;
  segments: { id: number; text: string }[];
}

export interface JudgeRequest {
  model: string;
  mode: "quick" | "thorough";
  system: string;
  user: string;
}

export interface LlmProvider {
  readonly name: "anthropic" | "vertex" | "mock";
  translate(req: TranslateRequest): Promise<TranslationReply>;
  judge(req: JudgeRequest): Promise<JudgeReply>;
  /** Smallest possible call, to check that a key works. */
  ping(model: string): Promise<void>;
}

/** Error codes only. Never the provider's message, which could echo filing text. */
export const LLM_ERRORS = ["ai_auth_failed", "ai_rate_limited", "ai_unavailable", "ai_refused", "ai_bad_reply", "ai_too_long", "pii_not_masked"] as const;
export type LlmErrorCode = (typeof LLM_ERRORS)[number];

export class LlmError extends Error {
  constructor(public code: LlmErrorCode) {
    super(code);
  }
}

/** Check before any outside call. Throws LlmError("pii_not_masked") if an SSN- or account-shaped number remains. */
export function guardPii(...texts: string[]): void {
  try {
    for (const t of texts) assertNoPii(t);
  } catch {
    throw new LlmError("pii_not_masked");
  }
}

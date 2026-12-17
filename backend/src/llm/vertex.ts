// Gemini on Vertex AI using the Cloud Run service identity. Never log response or request text.
import { GoogleAuth } from "google-auth-library";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { LANGUAGE_NAMES, TRANSLATE_SYSTEM } from "./anthropic.js";
import { guardPii, JudgeReply, JudgeWire, LlmError, TranslationReply, TranslationWire, type JudgeRequest, type LlmProvider, type TranslateRequest } from "./provider.js";

type Sender = (url: string, body: object) => Promise<unknown>;
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const send: Sender = async (url, body) => (await (await auth.getClient()).request({ url, method: "POST", data: body, timeout: 120_000 })).data;

function vertexSchema(format: { schema: unknown }): unknown {
  return JSON.parse(JSON.stringify(format.schema, (key, value: unknown) => {
    if (key === "additionalProperties") return undefined;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const schema = value as Record<string, unknown>;
      if (!schema.type && Array.isArray(schema.enum) && schema.enum.every((item) => typeof item === "string")) return { ...schema, type: "string" };
    }
    return value;
  }));
}

export class VertexProvider implements LlmProvider {
  readonly name = "vertex" as const;
  constructor(private readonly project: string, private readonly location: string, private readonly request: Sender = send) {}

  private async call(model: string, system: string, user: string, format?: object, effort?: string): Promise<unknown> {
    guardPii(user);
    try {
      const host = this.location === "global" ? "aiplatform.googleapis.com" : `${this.location}-aiplatform.googleapis.com`;
      const url = `https://${host}/v1/projects/${encodeURIComponent(this.project)}/locations/${encodeURIComponent(this.location)}/publishers/google/models/${encodeURIComponent(model)}:generateContent`;
      const result = await this.request(url, { systemInstruction: { parts: [{ text: system || "Respond briefly." }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { maxOutputTokens: format ? 16000 : 64, ...(format ? { responseMimeType: "application/json", responseSchema: vertexSchema(format as { schema: unknown }) } : {}), ...(effort ? { thinkingConfig: { thinkingLevel: effort === "high" ? "HIGH" : "LOW" } } : {}) } });
      const response = result as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
      if (response.promptFeedback?.blockReason || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"].includes(response.candidates?.[0]?.finishReason ?? "")) throw new LlmError("ai_refused");
      if (response.candidates?.[0]?.finishReason === "MAX_TOKENS") throw new LlmError("ai_too_long");
      const text = response.candidates?.[0]?.content?.parts?.filter((part) => !part.thought && part.text).map((part) => part.text).join("");
      if (!text) throw new LlmError("ai_bad_reply");
      if (!format) return text;
      try { return JSON.parse(text) as unknown; } catch { throw new LlmError("ai_bad_reply"); }
    } catch (error) {
      if (error instanceof LlmError) throw error;
      const status = (error as { response?: { status?: number } }).response?.status;
      throw new LlmError(status === 401 || status === 403 ? "ai_auth_failed" : status === 429 ? "ai_rate_limited" : status === 400 ? "ai_bad_reply" : "ai_unavailable");
    }
  }

  async translate(req: TranslateRequest): Promise<TranslationReply> {
    guardPii(...req.segments.map((s) => s.text));
    const lang = LANGUAGE_NAMES[req.language] ?? "the original language";
    const result = await this.call(req.model, TRANSLATE_SYSTEM, `Source language: ${lang}.\nSegments (JSON):\n${JSON.stringify(req.segments)}`, betaZodOutputFormat(TranslationWire));
    const parsed = TranslationReply.safeParse(result);
    if (!parsed.success) throw new LlmError("ai_bad_reply");
    return parsed.data;
  }

  async judge(req: JudgeRequest): Promise<JudgeReply> {
    const result = await this.call(req.model, req.system, req.user, betaZodOutputFormat(JudgeWire), req.mode === "thorough" ? "high" : "medium");
    const parsed = JudgeReply.safeParse(result);
    if (!parsed.success) throw new LlmError("ai_bad_reply");
    return parsed.data;
  }

  async ping(model: string): Promise<void> { await this.call(model, "", "Reply with OK."); }
}

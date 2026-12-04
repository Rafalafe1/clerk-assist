// Stand-in provider for tests and for running without a key. Makes no network calls.
// Translation returns "[EN] " plus the input, keeping placeholders. Judge returns whatever the test set.
import { guardPii, type JudgeReply, type JudgeRequest, type LlmProvider, type TranslateRequest, type TranslationReply } from "./provider.js";

export interface MockOptions {
  translate?: (req: TranslateRequest) => TranslationReply | Promise<TranslationReply>;
  judge?: (req: JudgeRequest) => JudgeReply | Promise<JudgeReply>;
}

export class MockProvider implements LlmProvider {
  readonly name = "mock" as const;
  /** Everything sent, so tests can prove no PII left. */
  readonly sent: string[] = [];

  constructor(private readonly o: MockOptions = {}) {}

  async translate(req: TranslateRequest): Promise<TranslationReply> {
    guardPii(...req.segments.map((s) => s.text));
    for (const s of req.segments) this.sent.push(s.text);
    if (this.o.translate) return this.o.translate(req);
    return { segments: req.segments.map((s) => ({ id: s.id, en: `[EN] ${s.text}` })) };
  }

  async judge(req: JudgeRequest): Promise<JudgeReply> {
    guardPii(req.user);
    this.sent.push(req.user);
    return this.o.judge ? this.o.judge(req) : { findings: [] };
  }

  async ping(): Promise<void> {}
}

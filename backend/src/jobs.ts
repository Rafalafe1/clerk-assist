// In-process job runner. Runs pipelines with limited concurrency and records job state.
import pLimit from "p-limit";
import { log } from "./log.js";
import { runPipeline, type AiContext, type PipelineInput, type PipelineResult } from "./pipeline.js";
import type { Store } from "./store.js";

export class Jobs {
  private limit;
  private pending = new Set<Promise<void>>();

  constructor(
    private store: Store,
    concurrency = 2,
    private now: () => Date = () => new Date(),
    /** Resolves what AI may do for a job. Absent means never (tests, and servers without a key). */
    private ai: (() => Promise<AiContext | null>) | null = null,
  ) {
    this.limit = pLimit(concurrency);
  }

  enqueue(id: string, input: PipelineInput): void {
    const p = this.limit(() => this.run(id, input)).finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  private async run(id: string, input: PipelineInput): Promise<void> {
    const t0 = Date.now();
    this.store.setJobState(id, "processing");
    try {
      const ctx = this.ai ? await this.ai() : null;
      const r = await runPipeline(input, this.now(), ctx);
      this.store.saveResult(id, r, this.now().toISOString());
      this.recordAi(id, r.ai);
      log("job_ready", { id, ms: Date.now() - t0, findings: r.findings.length, score: r.triage.score });
    } catch (e) {
      const code = e instanceof Error && /^[a-z_]{1,40}$/.test(e.message) ? e.message : "pipeline_failed";
      this.store.setJobState(id, "error", code);
      log("job_error", { id, ms: Date.now() - t0, code });
    }
  }

  /** Audit-log the AI steps with counts and codes only. */
  private recordAi(id: string, ai: PipelineResult["ai"]): void {
    if (ai.translation) {
      const t = ai.translation;
      this.store.addEvent(id, "system", t.failed ? "translation_incomplete" : "translated", null, null, `${t.sent} segments sent${t.code ? `, ${t.code}` : ""}`);
      log("translation", { id, sent: t.sent, failed: t.failed, code: t.code });
    }
    if (ai.review) {
      const r = ai.review;
      if ("code" in r) {
        this.store.addEvent(id, "system", "ai_review_failed", null, null, `${r.mode}, ${r.code}`);
        log("ai_review", { id, mode: r.mode, code: r.code });
      } else {
        this.store.addEvent(id, "system", "ai_review", null, null, `${r.mode}, ${r.added} notes added`);
        log("ai_review", { id, mode: r.mode, added: r.added });
      }
    }
  }

  /** Resolves when every queued job has finished. */
  async idle(): Promise<void> {
    while (this.pending.size) await Promise.all([...this.pending]);
  }
}

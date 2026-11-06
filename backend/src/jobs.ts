// In-process job runner. Runs pipelines with limited concurrency and records job state.
import pLimit from "p-limit";
import { log } from "./log.js";
import { runPipeline, type PipelineInput } from "./pipeline.js";
import type { Store } from "./store.js";

export class Jobs {
  private limit;
  private pending = new Set<Promise<void>>();

  constructor(
    private store: Store,
    concurrency = 2,
    private now: () => Date = () => new Date(),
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
      const r = await runPipeline(input, this.now());
      this.store.saveResult(id, r, this.now().toISOString());
      log("job_ready", { id, ms: Date.now() - t0, findings: r.findings.length, score: r.triage.score });
    } catch (e) {
      const code = e instanceof Error && /^[a-z_]{1,40}$/.test(e.message) ? e.message : "pipeline_failed";
      this.store.setJobState(id, "error", code);
      log("job_error", { id, ms: Date.now() - t0, code });
    }
  }

  /** Resolves when every queued job has finished. */
  async idle(): Promise<void> {
    while (this.pending.size) await Promise.all([...this.pending]);
  }
}

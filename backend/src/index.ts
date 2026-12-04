// Hosted test site API (used by cloud-run.ts). Synthetic data only.
// Each start gets a fresh in-memory database loaded with the demo filings; uploads last until the instance stops.
// Startup runs inside a try so a missing file or native module returns a clear 503 instead of crashing the function.
import path from "node:path";
import express, { type Express } from "express";
import { config } from "./config.js";
import { seedDemo } from "./demo-seed.js";
import { Jobs } from "./jobs.js";
import { log } from "./log.js";
import { createApp } from "./create-app.js";
import { aiResolver } from "./llm/context.js";
import { settingsFromConfig } from "./settings/create.js";
import { Store } from "./store.js";

/** Error code plus file name only. Never the message, which could carry filing text. */
export function startupErrorCode(e: unknown): string {
  const err = e as { code?: unknown; path?: unknown };
  const code = typeof err?.code === "string" ? err.code : e instanceof Error ? e.name : "unknown";
  const file = typeof err?.path === "string" ? ` ${path.basename(err.path)}` : "";
  return `${code}${file}`.slice(0, 120);
}

let store: Store | null = null;
let inner: Express | null = null;
let startupError: string | null = null;
let lastPurge = Date.now();

const ready = (async () => {
  const t0 = Date.now();
  try {
    store = new Store(":memory:");
    const settings = settingsFromConfig(store);
    // Demo filings load without AI; uploads and rechecks use it when Options turn it on.
    await seedDemo(store, new Jobs(store, config.JOB_CONCURRENCY), new Date());
    const jobs = new Jobs(store, config.JOB_CONCURRENCY, undefined, aiResolver(settings));
    inner = createApp({ store, jobs, settings, syncJobs: true });
    log("demo_seeded", { count: store.listFilings().length, ms: Date.now() - t0 });
  } catch (e) {
    startupError = startupErrorCode(e);
    log("startup_failed", { code: startupError.split(" ")[0] ?? "unknown", ms: Date.now() - t0 });
  }
})();

const app = express();
app.use(async (req, res, next) => {
  await ready;
  if (!inner || !store) return void res.status(503).json({ error: "startup_failed", detail: startupError });
  if (Date.now() - lastPurge > 60 * 60 * 1000) {
    lastPurge = Date.now();
    const n = store.purge(config.RETENTION_DAYS, new Date());
    if (n) log("retention_purge", { count: n, days: config.RETENTION_DAYS });
  }
  inner(req, res, next);
});

export default app;

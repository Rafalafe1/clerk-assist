// Vercel serverless entry for the hosted test site. Synthetic data only.
// Each cold start gets a fresh in-memory database loaded with the demo filings; uploads last until the instance stops.
import express from "express";
import { config } from "../backend/src/config.js";
import { seedDemo } from "../backend/src/demo-seed.js";
import { Jobs } from "../backend/src/jobs.js";
import { log } from "../backend/src/log.js";
import { createApp } from "../backend/src/server.js";
import { Store } from "../backend/src/store.js";

const store = new Store(":memory:");
const jobs = new Jobs(store, config.JOB_CONCURRENCY);
const t0 = Date.now();
const ready = seedDemo(store, jobs, new Date()).then(() => log("demo_seeded", { count: store.listFilings().length, ms: Date.now() - t0 }));

let lastPurge = Date.now();
const app = express();
app.use(async (_req, _res, next) => {
  try {
    await ready;
    if (Date.now() - lastPurge > 60 * 60 * 1000) {
      lastPurge = Date.now();
      const n = store.purge(config.RETENTION_DAYS, new Date());
      if (n) log("retention_purge", { count: n, days: config.RETENTION_DAYS });
    }
    next();
  } catch (e) {
    next(e);
  }
});
app.use(createApp({ store, jobs, syncJobs: true }));

export default app;

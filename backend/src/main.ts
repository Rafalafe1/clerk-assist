import { config } from "./config.js";
import { Jobs } from "./jobs.js";
import { log } from "./log.js";
import { createApp } from "./create-app.js";
import { aiResolver } from "./llm/context.js";
import { settingsFromConfig } from "./settings/create.js";
import { Store } from "./store.js";

const store = new Store(config.DB_PATH);
const settings = settingsFromConfig(store);
const jobs = new Jobs(store, config.JOB_CONCURRENCY, undefined, aiResolver(settings));

// Jobs do not survive a restart. Mark interrupted ones so the clerk can recheck them.
for (const f of store.listFilings()) if (f.job_state === "queued" || f.job_state === "processing") store.setJobState(f.id, "error", "interrupted");

function purge() {
  const n = store.purge(config.RETENTION_DAYS, new Date());
  if (n) log("retention_purge", { count: n, days: config.RETENTION_DAYS });
}
purge();
setInterval(purge, 60 * 60 * 1000).unref();

createApp({ store, jobs, settings }).listen(config.PORT, () => log("server_started", { port: config.PORT }));

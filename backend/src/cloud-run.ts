// Container entry for the hosted test site (Google Cloud Run). Synthetic data only.
// Serves the API and the built frontend on PORT (Cloud Run sets it, default 8080 in the Dockerfile).
import path from "node:path";
import { config } from "./config.js";
import hosted from "./index.js";
import { log } from "./log.js";
import { REPO_ROOT } from "./paths.js";
import { createWebApp } from "./web.js";

const staticDir = path.join(REPO_ROOT, "frontend", "dist");
const server = createWebApp(hosted, staticDir).listen(config.PORT, () => log("server_started", { port: config.PORT, hosted: true }));

// Cloud Run sends SIGTERM before stopping an instance. Close cleanly.
process.on("SIGTERM", () => server.close(() => process.exit(0)));

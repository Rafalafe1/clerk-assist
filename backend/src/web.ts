// One app for the hosted test site: the API (hosted entry, in-memory demo data) plus the built frontend.
// Used by the Cloud Run container. API routes run first; any other GET falls through to the static files.
import express, { type Express, type RequestHandler } from "express";
import path from "node:path";
import { publicDemoGuard, securityHeaders } from "./security.js";
import { config } from "./config.js";

export function createWebApp(api: RequestHandler | Express, staticDir: string): Express {
  const app = express();
  app.disable("x-powered-by");
  if (config.PUBLIC_TEST_SITE === "true") app.set("trust proxy", 1);
  app.use(securityHeaders());
  if (config.PUBLIC_TEST_SITE === "true") app.use(publicDemoGuard());
  app.use(api);
  // Email links return here; the client removes the one-time code from the address bar.
  app.get("/auth/complete", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(path.resolve(staticDir, "index.html"));
  });
  // index.html is never cached so a new deploy shows up on reload. Hashed assets can be cached.
  app.use(
    express.static(staticDir, {
      setHeaders: (res, file) => res.setHeader("Cache-Control", file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable"),
    }),
  );
  return app;
}

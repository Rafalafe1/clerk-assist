// One app for the hosted test site: the API (hosted entry, in-memory demo data) plus the built frontend.
// Used by the Cloud Run container. API routes run first; any other GET falls through to the static files.
import express, { type Express, type RequestHandler } from "express";

export function createWebApp(api: RequestHandler | Express, staticDir: string): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.use(api);
  // index.html is never cached so a new deploy shows up on reload. Hashed assets can be cached.
  app.use(
    express.static(staticDir, {
      setHeaders: (res, file) => res.setHeader("Cache-Control", file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable"),
    }),
  );
  return app;
}

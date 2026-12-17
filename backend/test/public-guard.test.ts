import express from "express";
import request from "supertest";
import { describe, it } from "vitest";
import { publicDemoGuard } from "../src/security.js";

function site() {
  const app = express();
  app.use(publicDemoGuard(3, 2));
  app.get("/", (_req, res) => res.send("demo"));
  app.post("/api/filings", (_req, res) => res.sendStatus(204));
  return app;
}

describe("public demo traffic protection", () => {
  it("blocks recognizable automated agents and allows browser traffic", async () => {
    const app = site();
    await request(app).get("/").set("User-Agent", "ExampleBot/1.0").expect(403);
    await request(app).get("/").set("User-Agent", "sqlmap/1.0").expect(403);
    await request(app).get("/").set("User-Agent", "Mozilla/5.0").expect(200);
  });
  it("limits requests and stricter write bursts", async () => {
    const app = site();
    await request(app).post("/api/filings").expect(204);
    await request(app).post("/api/filings").expect(204);
    await request(app).post("/api/filings").expect(429);
    await request(app).get("/").expect(429);
  });
});

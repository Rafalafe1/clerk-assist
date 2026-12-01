// Hosted test site behavior: OCR off, checks finish before the upload responds, root found from any folder.
import os from "node:os";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { setOcrEnabled } from "../src/ingest/extract.js";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { dataFile, findRoot, REPO_ROOT } from "../src/paths.js";
import { createApp } from "../src/create-app.js";
import { Store } from "../src/store.js";

setLogSink(() => {});
const store = new Store(":memory:");
const jobs = new Jobs(store, 1);
const app = createApp({ store, jobs, syncJobs: true });

afterAll(() => {
  setOcrEnabled(true);
  store.close();
});

describe("hosted mode", () => {
  it("reports the same upload limit enforced by the API", async () => {
    const { LIMITS } = await import("../src/config.js");
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.max_upload_bytes).toBe(LIMITS.maxFileBytes);
    await request(app).post("/api/filings").attach("file", Buffer.alloc(LIMITS.maxFileBytes + 1), "large.txt").expect(413);
  });
  it("finishes the checks before the upload responds", async () => {
    const res = await request(app)
      .post("/api/filings")
      .field("text", "NOTICE OF CLAIM\nPlaintiff: Example Person. Defendant owes rent.\nSigned: Example Person")
      .expect(202);
    expect(res.body.job_state).toBe("ready");
    const f = (await request(app).get(`/api/filings/${res.body.id}`)).body;
    expect(f.job_state).toBe("ready");
  });

  it("says OCR is unavailable instead of downloading language data", async () => {
    setOcrEnabled(false);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    const res = await request(app).post("/api/filings").attach("file", png, "scan.png").expect(202);
    const f = (await request(app).get(`/api/filings/${res.body.id}`)).body;
    expect(f.job_state).toBe("error");
    expect(f.error).toBe("ocr_unavailable");
  });

  it("finds the repo root from a nested folder and falls back to cwd", () => {
    expect(findRoot(`${REPO_ROOT}/backend/src/checks`)).toBe(REPO_ROOT);
    expect(findRoot(os.tmpdir(), "/fallback")).toBe("/fallback");
  });

  it("resolves data files next to the source, or under the repo root", () => {
    expect(dataFile(new URL("../../seed/rules_corpus.json", import.meta.url), "x")).toBe(`${REPO_ROOT}/seed/rules_corpus.json`);
    expect(dataFile(new URL("./missing.json", import.meta.url), "seed/filings.jsonl")).toBe(`${REPO_ROOT}/seed/filings.jsonl`);
  });

  it("tries each candidate data file in order", () => {
    const hit = dataFile([new URL("./missing.json", import.meta.url), new URL("../../seed/filings.jsonl", import.meta.url)], "x");
    expect(hit).toBe(`${REPO_ROOT}/seed/filings.jsonl`);
  });

  it("reports startup errors as a code and file name only", async () => {
    const { startupErrorCode } = await import("../src/index.js");
    const e = Object.assign(new Error("ENOENT: no such file, open '/var/task/seed/rules_corpus.json' secret text"), {
      code: "ENOENT",
      path: "/var/task/seed/rules_corpus.json",
    });
    expect(startupErrorCode(e)).toBe("ENOENT rules_corpus.json");
    expect(startupErrorCode("weird")).toBe("unknown");
  });

  it("serves the seeded demo through the hosted entry", async () => {
    const { default: hosted } = await import("../src/index.js");
    const s = (await request(hosted).get("/api/summary")).body;
    expect(s.open).toBe(13);
    expect(s.next_id).toBe("PO-01");
  });

  // Cloud Run serves the API and the built frontend from one container (backend/src/web.ts).
  it("serves the API first and the frontend for other paths", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { createWebApp } = await import("../src/web.js");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "web-"));
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Clerk Assist</title>");
    const { default: hosted } = await import("../src/index.js");
    const web = createWebApp(hosted, dir);
    const home = await request(web).get("/");
    expect(home.status).toBe(200);
    expect(home.text).toContain("Clerk Assist");
    expect(home.headers["cache-control"]).toBe("no-cache");
    expect(home.headers["x-content-type-options"]).toBe("nosniff");
    expect((await request(web).get("/api/summary")).body.next_id).toBe("PO-01");
    expect((await request(web).get("/api/nope")).status).toBe(404);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // The container runs the compiled entry and reads these files at startup. Keep the Dockerfile in step.
  it("Dockerfile copies every file the hosted entry needs", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const docker = fs.readFileSync(path.join(REPO_ROOT, "Dockerfile"), "utf8");
    for (const need of ["backend/dist", "backend/src/checks/checker.js", "frontend/dist", "seed/rules_corpus.json", "seed/filings.jsonl", "HOSTED=1"]) expect(docker).toContain(need);
    expect(docker).toMatch(/CMD \["node", "backend\/dist\/cloud-run\.js"\]/);
    expect(fs.existsSync(path.join(REPO_ROOT, "backend/src/cloud-run.ts"))).toBe(true);
  });

  it("reports hosted flags on health", async () => {
    const h = (await request(app).get("/api/health")).body;
    expect(h).toHaveProperty("hosted");
    expect(h).toHaveProperty("ocr");
  });
});

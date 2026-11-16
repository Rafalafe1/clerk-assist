// Hosted test site behavior: OCR off, checks finish before the upload responds, root found from any folder.
import os from "node:os";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { setOcrEnabled } from "../src/ingest/extract.js";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { dataFile, findRoot, REPO_ROOT } from "../src/paths.js";
import { createApp } from "../src/server.js";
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

  it("reports hosted flags on health", async () => {
    const h = (await request(app).get("/api/health")).body;
    expect(h).toHaveProperty("hosted");
    expect(h).toHaveProperty("ocr");
  });
});

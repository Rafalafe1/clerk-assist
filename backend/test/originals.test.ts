// Phase E: the uploaded original is kept, served safely next to the text, and purged with the text.
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { keepOriginal, originalHeaders, originalInfo } from "../src/originals.js";
import { SEED_DIR } from "../src/paths.js";
import { createApp } from "../src/create-app.js";
import { Store } from "../src/store.js";

const logs: string[] = [];
setLogSink((line) => void logs.push(line));
const NOW = new Date("2026-11-06T15:00:00Z");
const store = new Store(":memory:");
const jobs = new Jobs(store, 2, () => NOW);
const app = createApp({ store, jobs, now: () => NOW });
const PDF = path.join(SEED_DIR, "filings/pdf/SC-03.pdf");

afterAll(() => store.close());

async function uploadPdf() {
  const res = await request(app).post("/api/filings").attach("file", PDF).field("method", "conventional (paper)");
  expect(res.status).toBe(202);
  await jobs.idle();
  return res.body.id as string;
}

describe("uploaded original", () => {
  it("keeps a PDF upload and lists it on the filing", async () => {
    const id = await uploadPdf();
    const f = (await request(app).get(`/api/filings/${id}`)).body;
    expect(f.original).toEqual({ kind: "pdf", size: fs.statSync(PDF).size, previewable: true });
  });

  it("serves the exact bytes, framable only by this app, with no caching", async () => {
    const id = await uploadPdf();
    const res = await request(app).get(`/api/filings/${id}/original`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(Buffer.compare(res.body as Buffer, fs.readFileSync(PDF))).toBe(0);
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.headers["content-disposition"]).toBe('inline; filename="SC-03.pdf"');
  });

  it("keeps nothing for pasted text", async () => {
    const res = await request(app).post("/api/filings").field("text", "NOTICE OF CLAIM\nSynthetic test text.");
    await jobs.idle();
    expect((await request(app).get(`/api/filings/${res.body.id}`)).body.original).toBeNull();
    const o = await request(app).get(`/api/filings/${res.body.id}/original`);
    expect(o.status).toBe(404);
    expect(o.body.error).toBe("no_original");
  });

  it("returns 404 for an unknown filing", async () => {
    expect((await request(app).get("/api/filings/nope/original")).status).toBe(404);
  });

  it("logs the id and size only", async () => {
    const id = await uploadPdf();
    logs.length = 0;
    await request(app).get(`/api/filings/${id}/original`);
    const line = logs.find((l) => l.includes("original_served"));
    expect(line).toBeDefined();
    expect(line).toContain(id);
    expect(line).not.toMatch(/%PDF|NOTICE|SC-03\.pdf/);
  });

  it("deletes the original in the retention purge", async () => {
    const id = await uploadPdf();
    expect(store.originalInfo(id)).not.toBeNull();
    const later = new Date(NOW.getTime() + 400 * 24 * 60 * 60 * 1000);
    expect(store.purge(30, later)).toBeGreaterThan(0);
    expect(store.originalInfo(id)).toBeNull();
    expect((await request(app).get(`/api/filings/${id}`)).body.original).toBeNull();
    const o = await request(app).get(`/api/filings/${id}/original`);
    expect(o.status).toBe(409);
    expect(o.body.error).toBe("text_purged");
  });
});

describe("original file rules", () => {
  it("keeps files, not text", () => {
    for (const k of ["pdf", "png", "jpeg", "tiff", "docx"] as const) expect(keepOriginal(k)).toBe(true);
    expect(keepOriginal("txt")).toBe(false);
    expect(keepOriginal(null)).toBe(false);
  });

  it("shows PDF and common images in the page, offers the rest as a download", () => {
    expect(originalInfo("png", 10).previewable).toBe(true);
    expect(originalInfo("tiff", 10).previewable).toBe(false);
    expect(originalHeaders("docx", 10, "a.docx")["Content-Disposition"]).toBe('attachment; filename="a.docx"');
  });

  it("sandboxes images and never lets a name break the header", () => {
    expect(originalHeaders("png", 10, "a.png")["Content-Security-Policy"]).toContain("sandbox");
    expect(originalHeaders("pdf", 10, 'a"\r\nb.pdf')["Content-Disposition"]).toBe('inline; filename="a___b.pdf"');
  });
});

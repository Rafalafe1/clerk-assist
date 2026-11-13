// Ingestion parity: text extracted from seed PDFs yields the same findings (behavior + category) as the JSONL text.
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { analyze } from "../src/checks/index.js";
import { detectKind, extract } from "../src/ingest/extract.js";
import { cleanLines } from "../src/ingest/layout.js";
import { closeOcr } from "../src/ingest/ocr.js";
import { SEED_DIR } from "../src/paths.js";
import { loadSeedFilings } from "../src/seed.js";

const filings = loadSeedFilings();

function signature(findings: { behavior: string; category: string }[]): string[] {
  return findings.map((f) => `${f.behavior}:${f.category}`).sort();
}

afterAll(async () => {
  await closeOcr();
});

describe("ingestion parity", () => {
  for (const f of filings) {
    it(`${f.id} PDF matches JSONL findings`, { timeout: 60_000 }, async () => {
      const buf = fs.readFileSync(path.join(SEED_DIR, f.files?.pdf ?? `filings/pdf/${f.id}.pdf`));
      const x = await extract(buf, `${f.id}.pdf`);
      const fromPdf = analyze(x.text, { filer_type: f.filer_type, method: f.method, envelope: f.envelope, format: x.format, text_layer: x.textLayer });
      const fromJsonl = analyze(f.text, { filer_type: f.filer_type, method: f.method, envelope: f.envelope, format: f.format, text_layer: f.text_layer });
      expect(signature(fromPdf.findings)).toEqual(signature(fromJsonl.findings));
      expect(fromPdf.tr88.reject).toBe(fromJsonl.tr88.reject);
    });
  }

  it("routes EV-03 (image-only scan) to OCR", { timeout: 60_000 }, async () => {
    const x = await extract(fs.readFileSync(path.join(SEED_DIR, "filings/pdf/EV-03.pdf")), "EV-03.pdf");
    expect(x.textLayer).toBe(false);
    expect(x.ocrPages).toEqual([1]);
    expect(x.ocrConfidence).toBeGreaterThan(0);
    expect(x.text.length).toBeGreaterThan(100);
  });
});

describe("other formats", () => {
  it("detects file kinds by content", () => {
    expect(detectKind(Buffer.from("%PDF-1.7"))).toBe("pdf");
    expect(detectKind(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe("png");
    expect(detectKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(detectKind(Buffer.from("PK\u0003\u0004"), "a.docx")).toBe("docx");
    expect(detectKind(Buffer.from("plain text"), "a.txt")).toBe("txt");
    expect(detectKind(Buffer.from([0, 1, 2, 3]), "a.bin")).toBeNull();
  });

  it("reads plain text and drops the synthetic banner and page numbers", async () => {
    const x = await extract(Buffer.from("[SYNTHETIC TEST DOCUMENT. x]\nNOTICE OF CLAIM\n\n\n\n2\nBody"), "a.txt");
    expect(x.text).toBe("NOTICE OF CLAIM\n\nBody");
    expect(x.textLayer).toBe(true);
  });

  it("cleanLines keeps numbered paragraphs", () => {
    expect(cleanLines(["1. The account", "12"])).toBe("1. The account");
  });
});

describe("OCR cleanup", () => {
  it("reads a lone bar before a lowercase word as I", async () => {
    const { fixOcrText } = await import("../src/ingest/layout.js");
    expect(fixOcrText("| got court papers and | dont know.\n| need more time")).toBe("I got court papers and I dont know.\nI need more time");
    expect(fixOcrText("|'m here")).toBe("I'm here");
  });

  it("leaves separators alone", async () => {
    const { fixOcrText } = await import("../src/ingest/layout.js");
    expect(fixOcrText("IN 46204 | (317) 555-0105")).toBe("IN 46204 | (317) 555-0105");
    expect(fixOcrText("Phone | Email")).toBe("Phone | Email");
  });

  it("EV-03 OCR text has no lone bars before words", { timeout: 60_000 }, async () => {
    const x = await extract(fs.readFileSync(path.join(SEED_DIR, "filings/pdf/EV-03.pdf")), "EV-03.pdf");
    expect(x.text).not.toMatch(/(^|\s)\|\s+[a-z]/m);
    expect(x.text).toMatch(/I dont know what to do/);
  });
});

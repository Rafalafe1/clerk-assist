// With OCR off (hosted site), a scanned PDF must fail fast with ocr_unavailable and never render a page.
// Rendering a page to an image is heavy work and, in the Linux container, kept the server busy for minutes.
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { SEED_DIR } from "../src/paths.js";

const renders = vi.hoisted(() => ({ count: 0 }));

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", async (importOriginal) => {
  const real = await importOriginal<typeof import("pdfjs-dist/legacy/build/pdf.mjs")>();
  return {
    ...real,
    getDocument: (opts: Parameters<typeof real.getDocument>[0]) => {
      const task = real.getDocument(opts);
      void task.promise.then((pdf) => {
        const factory = (pdf as unknown as { canvasFactory: { create: (w: number, h: number) => unknown } }).canvasFactory;
        const create = factory.create.bind(factory);
        factory.create = (w, h) => {
          renders.count += 1;
          return create(w, h);
        };
      });
      return task;
    },
  };
});

const { extract, ExtractError, setOcrEnabled } = await import("../src/ingest/extract.js");

afterAll(() => setOcrEnabled(true));

describe("scanned PDF with OCR off", () => {
  it("fails with ocr_unavailable without rendering any page", async () => {
    setOcrEnabled(false);
    const buf = fs.readFileSync(path.join(SEED_DIR, "filings/pdf/EV-03.pdf"));
    await expect(extract(new Uint8Array(buf), "EV-03.pdf")).rejects.toThrow(ExtractError);
    await expect(extract(new Uint8Array(buf), "EV-03.pdf")).rejects.toMatchObject({ code: "ocr_unavailable" });
    expect(renders.count).toBe(0);
  });
});

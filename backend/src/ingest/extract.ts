// file -> { text, textLayer, format, ocrConfidence }
// Side effect: OCR runs a tesseract.js worker (language data cached under backend/.cache/tesseract).
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist/types/src/display/api.js";
import type { TextItem } from "pdfjs-dist/types/src/display/api.js";
import { z } from "zod";
import { assembleLines, cleanLines, fixOcrText, formatFromMetrics, groupLines, type PdfItem } from "./layout.js";
import { OCR_ENABLED } from "../config.js";
import type { OcrResult } from "./ocr.js";

export const FILE_KINDS = ["pdf", "png", "jpeg", "tiff", "docx", "txt"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const ExtractedFormatSchema = z.object({
  size: z.number().optional(),
  spacing: z.enum(["single", "double"]).optional(),
  pages: z.number().int().nonnegative(),
});
export type ExtractedFormat = z.infer<typeof ExtractedFormatSchema>;

export interface Extracted {
  kind: FileKind;
  text: string;
  /** false when any page needed OCR (scanned PDF or image). */
  textLayer: boolean;
  format: ExtractedFormat;
  /** 0 to 100, mean over OCR'd pages; null when no OCR ran. */
  ocrConfidence: number | null;
  ocrPages: number[];
}

/** Minimum non-space characters for a PDF page to count as having a text layer. */
export const MIN_PAGE_CHARS = 30;
const OCR_SCALE = 2;

let ocrEnabled = OCR_ENABLED;
/** Tests use this to check the hosted behavior. */
export function setOcrEnabled(on: boolean): void {
  ocrEnabled = on;
}

/** OCR loads tesseract.js only when needed, so the hosted site never pulls it in. */
async function ocrImage(image: Buffer): Promise<OcrResult> {
  if (!ocrEnabled) throw new ExtractError("ocr_unavailable");
  const { ocrImage: run } = await import("./ocr.js");
  return run(image);
}

export function detectKind(buf: Uint8Array, name = ""): FileKind | null {
  const b = (i: number) => buf[i] ?? -1;
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "pdf";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "jpeg";
  if ((b(0) === 0x49 && b(1) === 0x49 && b(2) === 0x2a && b(3) === 0) || (b(0) === 0x4d && b(1) === 0x4d && b(2) === 0 && b(3) === 0x2a))
    return "tiff";
  if (b(0) === 0x50 && b(1) === 0x4b && /\.docx$/i.test(name)) return "docx";
  if (/\.(txt|text)$/i.test(name) || isProbablyText(buf)) return "txt";
  return null;
}

function isProbablyText(buf: Uint8Array): boolean {
  const n = Math.min(buf.length, 4096);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, n));
    return true;
  } catch {
    return false;
  }
}

export async function extract(buf: Uint8Array, name = ""): Promise<Extracted> {
  const kind = detectKind(buf, name);
  if (!kind) throw new ExtractError("unsupported_type");
  switch (kind) {
    case "pdf":
      return extractPdf(buf);
    case "png":
    case "jpeg":
    case "tiff": {
      const r = await ocrImage(Buffer.from(buf));
      return { kind, text: cleanLines(fixOcrText(r.text).split("\n")), textLayer: false, format: { pages: 1 }, ocrConfidence: r.confidence, ocrPages: [1] };
    }
    case "docx": {
      const r = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
      return { kind, text: cleanLines(r.value.split(/\r?\n/)), textLayer: true, format: { pages: 0 }, ocrConfidence: null, ocrPages: [] };
    }
    case "txt": {
      const text = new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, "");
      return { kind, text: cleanLines(text.split(/\r?\n/)), textLayer: true, format: { pages: 0 }, ocrConfidence: null, ocrPages: [] };
    }
  }
}

export class ExtractError extends Error {
  constructor(public code: "unsupported_type" | "unreadable_pdf" | "ocr_failed" | "ocr_unavailable") {
    super(code);
  }
}

function toPdfItem(it: TextItem): PdfItem {
  const t = it.transform as number[];
  return { str: it.str, x: t[4] ?? 0, y: t[5] ?? 0, w: it.width || 0, size: Math.hypot(t[2] ?? 0, t[3] ?? 0), eol: it.hasEOL };
}

async function extractPdf(buf: Uint8Array): Promise<Extracted> {
  const task = getDocument({ data: new Uint8Array(buf), useSystemFonts: false, verbosity: 0 });
  let pdf: PDFDocumentProxy;
  try {
    pdf = await task.promise;
  } catch {
    throw new ExtractError("unreadable_pdf");
  }
  try {
    const lines: string[] = [];
    const sizes: number[] = [];
    const gaps: number[] = [];
    const ocrPages: number[] = [];
    const confidences: number[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items.filter((i): i is TextItem => "str" in i).map(toPdfItem);
      const pl = groupLines(items);
      if (pl.chars >= MIN_PAGE_CHARS) {
        if (lines.length) lines.push("");
        lines.push(...assembleLines(pl.lines));
        sizes.push(...pl.sizes);
        gaps.push(...pl.gaps);
      } else {
        // Check before rendering: rendering a page to an image is heavy, and pointless when OCR is off.
        if (!ocrEnabled) throw new ExtractError("ocr_unavailable");
        const png = await renderPage(pdf, page);
        const r = await ocrImage(png);
        lines.push(...fixOcrText(r.text).split("\n"));
        ocrPages.push(p);
        confidences.push(r.confidence);
      }
      page.cleanup();
    }
    const format: ExtractedFormat = { ...formatFromMetrics(sizes, gaps), pages: pdf.numPages };
    return {
      kind: "pdf",
      text: cleanLines(lines),
      textLayer: ocrPages.length === 0,
      format,
      ocrConfidence: confidences.length ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length) : null,
      ocrPages,
    };
  } finally {
    await task.destroy();
  }
}

async function renderPage(pdf: PDFDocumentProxy, page: PDFPageProxy): Promise<Buffer> {
  const viewport = page.getViewport({ scale: OCR_SCALE });
  const w = Math.ceil(viewport.width);
  const h = Math.ceil(viewport.height);
  // pdfjs ships a Node canvas factory (backed by its own @napi-rs/canvas dependency).
  const factory = (pdf as unknown as { canvasFactory: CanvasFactory }).canvasFactory;
  const { canvas, context } = factory.create(w, h);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, w, h);
  await page.render({ canvas, canvasContext: context, viewport } as unknown as Parameters<PDFPageProxy["render"]>[0]).promise;
  const out = canvas.toBuffer("image/png");
  factory.destroy({ canvas, context });
  return out;
}

interface CanvasFactory {
  create(w: number, h: number): {
    canvas: { toBuffer(mime: string): Buffer };
    context: { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void };
  };
  destroy(pair: unknown): void;
}


// OCR with tesseract.js. One lazily created worker, reused. Language data downloads once into the cache dir.
import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";
import { REPO_ROOT } from "../paths.js";

export const OCR_CACHE_DIR = path.join(REPO_ROOT, "backend", ".cache", "tesseract");

let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!worker) worker = createWorker("eng", 1, { cachePath: OCR_CACHE_DIR, logger: () => {} });
  return worker;
}

export interface OcrResult {
  text: string;
  /** Mean word confidence, 0 to 100. */
  confidence: number;
}

export async function ocrImage(image: Buffer): Promise<OcrResult> {
  const w = await getWorker();
  const { data } = await w.recognize(image);
  return { text: data.text, confidence: Math.round(data.confidence) };
}

export async function closeOcr(): Promise<void> {
  if (!worker) return;
  const w = await worker;
  worker = null;
  await w.terminate();
}

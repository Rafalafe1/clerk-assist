import path from "node:path";
import { z } from "zod";
import { DATA_DIR } from "./paths.js";

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  DB_PATH: z.string().default(process.env.VERCEL === "1" || process.env.HOSTED === "1" ? ":memory:" : path.join(DATA_DIR, "clerk-assist.sqlite")),
  // TODO(open-questions #5): retention period is a placeholder until the client answers.
  RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  TRANSLATE_MODEL: z.string().default("claude-haiku-5-5"),
  JUDGE_MODEL: z.string().default("claude-sonnet-5-5"),
  JOB_CONCURRENCY: z.coerce.number().int().positive().default(2),
});

export const config = Env.parse(process.env);

/**
 * Hosted test site (HOSTED=1, set in the Dockerfile; VERCEL=1 also counts). Data lives in memory and resets on restart,
 * OCR is off (no language data download), and checks finish before the upload responds.
 */
export const HOSTED = process.env.VERCEL === "1" || process.env.HOSTED === "1";
export const OCR_ENABLED = !HOSTED;
export const SYNC_JOBS = HOSTED;

export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTextChars: 200_000,
  allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".docx", ".txt", ".jsonl"],
} as const;

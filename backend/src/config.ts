import path from "node:path";
import { z } from "zod";
import { DATA_DIR } from "./paths.js";

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  DB_PATH: z.string().default(path.join(DATA_DIR, "clerk-assist.sqlite")),
  // TODO(open-questions #5): retention period is a placeholder until the client answers.
  RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  TRANSLATE_MODEL: z.string().default("claude-haiku-5-5"),
  JUDGE_MODEL: z.string().default("claude-sonnet-5-5"),
  JOB_CONCURRENCY: z.coerce.number().int().positive().default(2),
});

export const config = Env.parse(process.env);

export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTextChars: 200_000,
  allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".docx", ".txt", ".jsonl"],
} as const;

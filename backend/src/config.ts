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
  LLM_PROVIDER: z.enum(["anthropic", "vertex"]).default("anthropic"),
  VERTEX_PROJECT: z.string().optional(),
  VERTEX_LOCATION: z.string().default("global"),
  JOB_CONCURRENCY: z.coerce.number().int().positive().default(2),
  // Sign-in. "iap": Google Identity-Aware Proxy (production). "dev": fixed local user. "off": anonymous public demo.
  AUTH_MODE: z.enum(["iap", "dev", "off", "email_link"]).optional(),
  PUBLIC_TEST_SITE: z.enum(["true", "false"]).default("false"),
  // IAP audience, for example /projects/<number>/global/backendServices/<id> or /projects/<number>/apps/<project-id>.
  IAP_AUDIENCE: z.string().optional(),
  FIREBASE_PROJECT: z.string().optional(),
  FIREBASE_API_KEY: z.string().optional(),
  AUTH_CALLBACK_URL: z.string().url().optional(),
  // Comma-separated emails allowed to change settings.
  ADMIN_EMAILS: z.string().default(""),
  DEV_USER_EMAIL: z.string().email().default("clerk@example.test"),
  // Requests per minute per user (or per address when signed out).
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_WRITES_PER_MIN: z.coerce.number().int().positive().default(30),
  // API key storage. Cloud Run: a Secret Manager secret, "projects/<project>/secrets/<name>".
  ANTHROPIC_KEY_SECRET: z.string().regex(/^projects\/[^/]+\/secrets\/[^/]+$/).optional(),
  // Local: 32-byte key, base64, used to encrypt the API key in SQLite. Generate with: openssl rand -base64 32
  SETTINGS_ENC_KEY: z.string().optional(),
  // Server-set key. Used when no key is saved in settings.
  ANTHROPIC_API_KEY: z.string().optional(),
  // Starting values for the toggles. Saved settings win. The in-memory hosted database starts from these on every restart.
  AI_ENABLED_DEFAULT: z.enum(["true", "false"]).default("false"),
  TRANSLATION_ENABLED_DEFAULT: z.enum(["true", "false"]).default("false"),
});

export const config = Env.parse(process.env);

/**
 * Hosted test site (HOSTED=1, set in the Dockerfile; VERCEL=1 also counts). Data lives in memory and resets on restart,
 * OCR is off (no language data download), and checks finish before the upload responds.
 */
export const HOSTED = process.env.VERCEL === "1" || process.env.HOSTED === "1";
export const OCR_ENABLED = !HOSTED;
export const SYNC_JOBS = HOSTED;

/**
 * Public Vercel demo (VERCEL=1). Synthetic data only. AI calls and settings writes are always off here,
 * whatever is stored, so no API key can be set or used on the public demo.
 */
export const PUBLIC_DEMO = process.env.VERCEL === "1" || config.PUBLIC_TEST_SITE === "true";

/** Production (HOSTED, not the public demo) defaults to IAP and fails closed without IAP_AUDIENCE. */
export const AUTH_MODE = config.AUTH_MODE ?? (PUBLIC_DEMO ? "off" : HOSTED ? "iap" : "dev");

export const LIMITS = {
  // Leave room for multipart form fields under Vercel's 4.5 MB request limit.
  maxFileBytes: (process.env.VERCEL === "1" ? 4 : 10) * 1024 * 1024,
  maxTextChars: 200_000,
  allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".docx", ".txt", ".jsonl"],
} as const;

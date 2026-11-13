// Express app and routes. createApp() is used by tests; main.ts starts the server.
import crypto from "node:crypto";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { FLAG_FAMILY } from "./checks/index.js";
import { EnvelopeSchema } from "./checks/types.js";
import { config, LIMITS } from "./config.js";
import type { Jobs } from "./jobs.js";
import { log } from "./log.js";
import { ruleCites } from "./pipeline.js";
import { loadRules } from "./rules.js";
import { parseJsonl } from "./seed.js";
import { STATUSES, type FilingRow, type Store } from "./store.js";
import { BANDS } from "./triage/config.js";
import { compareQueue, scoreFiling, type Triage } from "./triage/score.js";

export interface AppDeps {
  store: Store;
  jobs: Jobs;
  now?: () => Date;
}

// Same vocabulary as the seed filings, which checker.js reads.
export const FILER_TYPES = ["self_represented", "attorney", "entity_non_attorney_representative"] as const;
export const METHODS = ["e-filed", "conventional (paper)", "conventional (paper), in person", "conventional (paper), scanned by clerk"] as const;
const FilerType = z.enum(FILER_TYPES);
const Method = z.enum(METHODS);
const Fee = z.enum(["paid", "unpaid", "waived", "not_required"]);

const UploadFields = z.object({
  text: z.string().max(LIMITS.maxTextChars).optional(),
  filer_type: FilerType.default("self_represented"),
  method: Method.default("e-filed"),
  fee: Fee.default("paid"),
  received_at: z.string().datetime({ offset: true }).optional(),
  title: z.string().max(200).optional(),
});

const PatchBody = z.object({
  status: z.enum(STATUSES),
  note: z.string().max(2000).optional(),
  actor: z.string().trim().min(1).max(80),
});

const QueueQuery = z.object({
  // "open" means still waiting on the clerk: new or in review.
  status: z.enum([...STATUSES, "open"]).optional(),
  band: z.enum(BANDS.map((b) => b.id) as [string, ...string[]]).optional(),
});

const OPEN_STATUSES: string[] = ["new", "in_review"];

const RecheckQuery = z.object({ ai: z.enum(["off", "quick", "thorough"]).default("off") });

export function sanitizeName(name: string): string {
  const base = path.basename(name).normalize("NFKC");
  return base.replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "upload";
}

function envelopeFromFee(fee: z.infer<typeof Fee>) {
  return {
    fee_required: fee !== "not_required",
    fee_paid: fee === "paid" || fee === "not_required",
    fee_waiver_order: fee === "waived",
    cms_correct: true,
    filer_requested_rejection: false,
  };
}

function newId(): string {
  return "F-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string,
  ) {
    super(code);
  }
}

export function createApp({ store, jobs, now = () => new Date() }: AppDeps) {
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: LIMITS.maxFileBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if ((LIMITS.allowedExtensions as readonly string[]).includes(ext)) cb(null, true);
      else cb(new HttpError(415, "unsupported_type", "Only PDF, PNG, JPEG, TIFF, DOCX, TXT, and JSONL files are accepted."));
    },
  });

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (req.headers.origin === config.CORS_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", config.CORS_ORIGIN);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") return void res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  const cites = ruleCites();

  function currentTriage(f: FilingRow): Triage | null {
    if (f.job_state !== "ready" || !f.tr88 || !f.profile) return f.triage;
    // Recompute so waiting time stays current. Uses stored findings, never filing text.
    return scoreFiling({
      findings: store.findings(f.id),
      profile: f.profile,
      tr88: f.tr88,
      textLayer: f.text_layer !== false,
      ocrConfidence: f.ocr_confidence,
      translated: f.translated,
      translationIncomplete: f.translation_status === "incomplete" || f.translation_status === "not_available",
      receivedAt: f.received_at,
      now: now(),
      cites,
    });
  }

  function titleOf(f: FilingRow): string {
    const t = typeof f.meta.title === "string" ? f.meta.title : null;
    return t || f.profile?.title || f.source_name || f.id;
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, ai: false, translation: false });
  });

  app.get("/api/rules", (_req, res) => {
    res.json(loadRules());
  });

  app.post("/api/filings", upload.single("file"), (req, res) => {
    const fields = UploadFields.parse(req.body ?? {});
    const file = req.file;
    if (!file && !fields.text?.trim()) throw new HttpError(400, "missing_input", "Attach a file or paste text.");
    if (file && path.extname(file.originalname).toLowerCase() === ".jsonl")
      throw new HttpError(400, "use_batch", "Upload JSONL files with the batch upload.");
    const id = newId();
    const received_at = fields.received_at ?? now().toISOString();
    const envelope = envelopeFromFee(fields.fee);
    const source_name = file ? sanitizeName(file.originalname) : null;
    store.insertFiling({
      id,
      received_at,
      source_name,
      mime: file?.mimetype ?? "text/plain",
      filer_type: fields.filer_type,
      method: fields.method,
      envelope,
      meta: fields.title ? { title: fields.title } : {},
    });
    jobs.enqueue(id, {
      source: file ? { kind: "file", buf: file.buffer, name: source_name ?? "upload" } : { kind: "text", text: fields.text ?? "" },
      filer_type: fields.filer_type,
      method: fields.method,
      envelope,
      received_at,
    });
    log("filing_received", { id, bytes: file?.size ?? fields.text?.length ?? 0, kind: file ? "file" : "text" });
    res.status(202).json({ id, job_state: "queued" });
  });

  app.post("/api/filings/batch", upload.single("file"), express.text({ type: ["text/*", "application/x-ndjson", "application/jsonl"], limit: "10mb" }), (req, res) => {
    const raw = req.file ? req.file.buffer.toString("utf8") : typeof req.body === "string" ? req.body : "";
    if (!raw.trim()) throw new HttpError(400, "missing_input", "Send JSONL as the request body or as a file.");
    let rows;
    try {
      rows = parseJsonl(raw);
    } catch {
      throw new HttpError(400, "invalid_jsonl", "Each line must be a synthetic filing in the seed format.");
    }
    const ids: string[] = [];
    rows.forEach((r, i) => {
      let id = r.id.replace(/[^\w-]/g, "").slice(0, 40) || newId();
      if (store.getFiling(id)) id = `${id}-${crypto.randomBytes(2).toString("hex")}`;
      // Keep seed order as arrival order so ties sort oldest first.
      const received_at = new Date(now().getTime() - (rows.length - i) * 1000).toISOString();
      store.insertFiling({
        id,
        received_at,
        source_name: `${r.id}.jsonl`,
        mime: "application/jsonl",
        filer_type: r.filer_type,
        method: r.method,
        envelope: EnvelopeSchema.parse(r.envelope),
        meta: { title: r.title, case_type: r.case_type, case_type_label: r.case_type_label, seed_id: r.id },
      });
      jobs.enqueue(id, {
        source: { kind: "text", text: r.text, format: r.format, text_layer: r.text_layer ?? undefined },
        filer_type: r.filer_type,
        method: r.method,
        envelope: r.envelope,
        received_at,
      });
      ids.push(id);
    });
    log("batch_received", { count: ids.length });
    res.status(202).json({ ids });
  });

  app.get("/api/queue", (req, res) => {
    const q = QueueQuery.parse(req.query);
    const rows = store
      .listFilings()
      .map((f) => ({ f, triage: currentTriage(f) }))
      .map(({ f, triage }) => ({
        id: f.id,
        title: titleOf(f),
        case_type: (f.meta.case_type as string | undefined) ?? null,
        language: f.language,
        translated: f.translated,
        translation_status: f.translation_status,
        triage: triage ?? { score: 0, band: "review" as const, bandLabel: "Processing", pin: null, reasons: [] },
        received_at: f.received_at,
        status: f.status,
        job_state: f.job_state,
        error: f.error,
      }))
      .filter((r) => {
        const statusOk = !q.status || (q.status === "open" ? OPEN_STATUSES.includes(r.status) : r.status === q.status);
        return statusOk && (!q.band || r.triage.band === q.band);
      });
    const ready = rows.filter((r) => r.job_state === "ready").sort(compareQueue);
    const other = rows.filter((r) => r.job_state !== "ready").sort((a, b) => a.received_at.localeCompare(b.received_at));
    res.json([...ready.map((r, i) => ({ rank: i + 1, ...r })), ...other.map((r) => ({ rank: null, ...r }))]);
  });

  app.get("/api/filings/:id", (req, res) => {
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    res.json({
      id: f.id,
      meta: {
        title: titleOf(f),
        source_name: f.source_name,
        filer_type: f.filer_type,
        method: f.method,
        envelope: f.envelope,
        received_at: f.received_at,
        ...f.meta,
      },
      original_text: f.original_text,
      english_text: f.english_text,
      language: f.language,
      language_confidence: f.language_confidence,
      translated: f.translated,
      translation_status: f.translation_status,
      text_layer: f.text_layer,
      ocr_confidence: f.ocr_confidence,
      format: f.format,
      segments: store.segments(f.id),
      findings: store.findings(f.id),
      tr88: f.tr88,
      profile: f.profile,
      triage: currentTriage(f),
      status: f.status,
      job_state: f.job_state,
      error: f.error,
      purged: !!f.purged_at,
      events: store.events(f.id),
    });
  });

  app.post("/api/filings/:id/recheck", (req, res) => {
    const q = RecheckQuery.parse(req.query);
    if (q.ai !== "off") throw new HttpError(400, "ai_not_available", "The AI pass is not built yet.");
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    if (f.original_text == null) throw new HttpError(409, "text_purged", "The text was deleted under the retention policy.");
    store.setJobState(f.id, "queued");
    store.addEvent(f.id, "system", "recheck", null, null, null);
    jobs.enqueue(f.id, {
      source: { kind: "text", text: f.original_text, format: f.format as never, text_layer: f.text_layer !== false },
      filer_type: f.filer_type ?? "self_represented",
      method: f.method ?? "e-filed",
      envelope: f.envelope,
      received_at: f.received_at,
    });
    res.status(202).json({ id: f.id, job_state: "queued" });
  });

  app.patch("/api/filings/:id", (req, res) => {
    const body = PatchBody.parse(req.body ?? {});
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    const note = body.note?.trim() || null;
    if (body.status === "rejected" && !f.tr88?.reject)
      throw new HttpError(409, "rejection_not_permitted", "Rejection is allowed only on a Trial Rule 88(A)(1) ground. Process it instead.");
    if (body.status === "returned_for_correction") {
      const hasFlag = store.findings(f.id).some((x) => FLAG_FAMILY.includes(x.behavior));
      if (!hasFlag && !note)
        throw new HttpError(409, "return_needs_reason", "Add a note, or there must be at least one missing-information finding (TR 88(A)(3)).");
    }
    store.setStatus(f.id, body.status, body.actor, note);
    log("status_change", { id: f.id, to: body.status });
    res.json({ id: f.id, status: body.status, events: store.events(f.id) });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "not_found")));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.code, detail: err.detail });
    if (err instanceof z.ZodError)
      return void res.status(400).json({ error: "invalid_input", detail: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    if (err instanceof multer.MulterError) {
      const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return void res.status(status).json({ error: err.code.toLowerCase(), detail: status === 413 ? "Files must be 10 MB or smaller." : undefined });
    }
    log("http_error", { code: "internal" });
    res.status(500).json({ error: "internal" });
  });

  return app;
}

// Express app and routes. createApp() is used by tests; main.ts starts the server.
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { buildChecklist } from "./checks/checklist/index.js";
import { feeStatus } from "./checks/fee.js";
import { DEADLINE_TYPE_IDS, isIsoDate, suggestDeadlineType } from "./deadlines.js";
import { detectKind } from "./ingest/extract.js";
import { keepOriginal, originalHeaders, originalInfo } from "./originals.js";
import { FLAG_FAMILY } from "./checks/index.js";
import { AUTH_MODE, config, HOSTED, LIMITS, OCR_ENABLED, SYNC_JOBS } from "./config.js";
import { googleIapVerifier } from "./auth/iap.js";
import { firebaseVerifier, googleEmailLinks, permittedEmail, SESSION_COOKIE, type EmailLinkService } from "./auth/email-link.js";
import { authenticate, currentUser, requireAdmin, type AuthOptions } from "./auth/middleware.js";
import { settingsFromConfig } from "./settings/create.js";
import { ApiKeyBody } from "./settings/schema.js";
import type { Settings } from "./settings/service.js";
import { anthropicFactory, type ProviderFactory } from "./llm/context.js";
import { VertexProvider } from "./llm/vertex.js";
import { LlmError } from "./llm/provider.js";
import { parseAdmins } from "./auth/user.js";
import { rateLimiters, securityHeaders, type RateLimits } from "./security.js";
import type { Jobs } from "./jobs.js";
import { addBatch, newId } from "./batch.js";
import { HttpError } from "./http-error.js";
import { log } from "./log.js";
import { ruleCites } from "./pipeline.js";
import { loadRules } from "./rules.js";
import { parseJsonl } from "./seed.js";
import { STATUSES, type FilingRow, type Store } from "./store.js";
import { BANDS, type BandId } from "./triage/config.js";
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX, QUEUE_SORTS, queueView, summarize } from "./triage/queue-view.js";
import { scoreFiling, type Triage } from "./triage/score.js";

export interface AppDeps {
  store: Store;
  jobs: Jobs;
  now?: () => Date;
  /** Finish checks before responding to an upload. On for the hosted site, where work after the response may be cut off. */
  syncJobs?: boolean;
  /** Sign-in settings. Defaults come from config (AUTH_MODE, IAP_AUDIENCE, ADMIN_EMAILS). */
  auth?: AuthOptions;
  limits?: RateLimits;
  /** Options settings and the API key. Defaults to settingsFromConfig(store). */
  settings?: Settings;
  /** Builds the AI provider for the key test. Tests pass a mock. */
  makeProvider?: ProviderFactory;
  emailLinks?: EmailLinkService;
}

export function defaultAuth(): AuthOptions {
  return {
    mode: AUTH_MODE,
    admins: parseAdmins(config.ADMIN_EMAILS),
    devEmail: config.DEV_USER_EMAIL,
    verifyIap: config.IAP_AUDIENCE ? googleIapVerifier(config.IAP_AUDIENCE) : undefined,
    verifyEmailToken: config.FIREBASE_PROJECT ? firebaseVerifier(config.FIREBASE_PROJECT, parseAdmins(config.ADMIN_EMAILS)) : undefined,
  };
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
  // Only used on the anonymous public demo. Signed-in users are recorded by their sign-in email.
  actor: z.string().trim().min(1).max(80).optional(),
});

const DueBody = z.object({
  // null clears the due date.
  date: z.string().refine(isIsoDate, "must be a real date written YYYY-MM-DD").nullable(),
  type: z.enum(DEADLINE_TYPE_IDS).default("clerk"),
  actor: z.string().trim().min(1).max(80).optional(),
});

const ConfirmBody = z.object({
  note: z.string().max(2000).optional(),
  actor: z.string().trim().min(1).max(80).optional(),
});

/** Statuses a filing can be confirmed complete from: still waiting on the clerk. */
const CONFIRMABLE = ["new", "in_review"];

const QueueQuery = z.object({
  // "open" means still waiting on the clerk: new or in review.
  status: z.enum([...STATUSES, "open"]).optional(),
  band: z.enum(BANDS.map((b) => b.id) as [BandId, ...BandId[]]).optional(),
  case_type: z.string().trim().max(10).optional(),
  sort: z.enum(QUEUE_SORTS).default("priority"),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});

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



export function createApp({
  store,
  jobs,
  now = () => new Date(),
  syncJobs = SYNC_JOBS,
  auth = defaultAuth(),
  limits = { perMinute: config.RATE_LIMIT_PER_MIN, writesPerMinute: config.RATE_LIMIT_WRITES_PER_MIN },
  settings = settingsFromConfig(store),
  makeProvider = anthropicFactory,
  emailLinks = config.FIREBASE_API_KEY && config.AUTH_CALLBACK_URL ? googleEmailLinks(config.FIREBASE_API_KEY, config.AUTH_CALLBACK_URL) : undefined,
}: AppDeps) {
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
  // Cloud Run sits behind one Google front end hop.
  if (HOSTED) app.set("trust proxy", 1);
  app.use(securityHeaders());
  app.use((req, res, next) => {
    if (req.headers.origin === config.CORS_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", config.CORS_ORIGIN);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Dev-User");
    }
    if (req.method === "OPTIONS") return void res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  // Health stays open so Cloud Run can probe the container. Everything else under /api needs a user.
  app.get("/api/health", async (_req, res) => {
    const s = await settings.view();
    res.json({ ok: true, ai: s.ai_available, translation: s.translation_available, hosted: HOSTED, ocr: OCR_ENABLED, max_upload_bytes: LIMITS.maxFileBytes });
  });
  const limit = rateLimiters(limits);
  app.get("/api/session/mode", (_req, res) => res.json({ email_link: auth.mode === "email_link" }));
  if (auth.mode === "email_link") {
    const credentials = z.object({ email: z.string().trim().email().max(254), code: z.string().min(1).max(4096).optional() });
    app.post("/api/session/send", limit.writes, async (req, res) => {
      const data = credentials.safeParse(req.body);
      if (!data.success || !permittedEmail(data.data.email, auth.admins)) return void res.status(400).json({ error: "email_not_allowed" });
      if (!emailLinks) return void res.status(503).json({ error: "auth_not_configured" });
      try { await emailLinks.send(data.data.email.trim().toLowerCase()); res.json({ ok: true }); }
      catch { res.status(503).json({ error: "email_unavailable" }); }
    });
    app.post("/api/session/complete", limit.writes, async (req, res) => {
      const data = credentials.safeParse(req.body);
      if (!data.success || !data.data.code || !permittedEmail(data.data.email, auth.admins)) return void res.status(400).json({ error: "invalid_sign_in" });
      if (!emailLinks || !auth.verifyEmailToken) return void res.status(503).json({ error: "auth_not_configured" });
      try {
        const token = await emailLinks.complete(data.data.email.trim().toLowerCase(), data.data.code);
        const verified = await auth.verifyEmailToken(token);
        if (!verified || verified.toLowerCase() !== data.data.email.trim().toLowerCase()) return void res.status(401).json({ error: "invalid_sign_in" });
        res.cookie(SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 60 * 60 * 1000 });
        res.json({ ok: true });
      } catch { res.status(401).json({ error: "invalid_sign_in" }); }
    });
    app.post("/api/session/logout", limit.writes, (_req, res) => {
      res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: true, sameSite: "strict", path: "/" });
      res.json({ ok: true });
    });
  }
  app.use("/api", authenticate(auth), limit.general);
  app.use("/api", (req, res, next) => (req.method === "GET" ? next() : limit.writes(req, res, next)));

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
      dueDate: f.due?.date ?? null,
      formBlanks: f.form_blanks,
    });
  }

  function titleOf(f: FilingRow): string {
    const t = typeof f.meta.title === "string" ? f.meta.title : null;
    return t || f.profile?.title || f.source_name || f.id;
  }

  app.get("/api/me", (_req, res) => {
    const u = currentUser(res);
    res.json({ email: u.email, role: u.role, auth_mode: auth.mode });
  });

  // Options. Everyone signed in can see the settings (never the key). Only admins can change them.
  app.get("/api/settings", async (_req, res) => {
    res.json({ ...(await settings.view()), can_edit: currentUser(res).role === "admin" });
  });
  app.put("/api/settings", requireAdmin, async (req, res) => {
    settings.update(req.body ?? {}, currentUser(res).email);
    res.json({ ...(await settings.view()), can_edit: true });
  });
  app.put("/api/settings/api-key", requireAdmin, async (req, res) => {
    const { key } = ApiKeyBody.parse(req.body ?? {});
    res.json({ key_status: await settings.setKey(key, currentUser(res).email) });
  });
  app.delete("/api/settings/api-key", requireAdmin, async (_req, res) => {
    res.json({ key_status: await settings.clearKey(currentUser(res).email) });
  });
  // One tiny call with the saved key. Admin only, rate limited with the other writes.
  app.post("/api/settings/api-key/test", requireAdmin, async (_req, res) => {
    const key = await settings.apiKey();
    if (!key && !settings.usesVertex()) throw new HttpError(400, "no_key", "Save an API key first.");
    const actor = currentUser(res).email;
    try {
      const provider = settings.usesVertex() ? new VertexProvider(config.VERTEX_PROJECT!, config.VERTEX_LOCATION) : makeProvider(key!);
      await provider.ping(settings.values().translate_model);
    } catch (e) {
      const code = e instanceof LlmError ? e.code : "ai_unavailable";
      store.addSettingsEvent(actor, "api_key_test_failed", code);
      log("api_key_test", { ok: false, code });
      const detail =
        code === "ai_auth_failed" ? (settings.usesVertex() ? "Google Cloud could not authorize the model request." : "The key was not accepted. Check it and save it again.") : code === "ai_rate_limited" ? "Too many requests. Try again in a minute." : "Could not reach the AI service. Try again.";
      throw new HttpError(code === "ai_auth_failed" ? 400 : 502, code, detail);
    }
    store.addSettingsEvent(actor, "api_key_tested", null);
    log("api_key_test", { ok: true });
    res.json({ ok: true });
  });
  app.get("/api/settings/history", requireAdmin, (_req, res) => {
    res.json(settings.history());
  });

  app.get("/api/rules", (_req, res) => {
    res.json(loadRules());
  });

  app.post("/api/filings", upload.single("file"), async (req, res) => {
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
    const kind = file ? detectKind(file.buffer, file.originalname) : null;
    if (file && keepOriginal(kind)) store.saveOriginal(id, kind, file.buffer);
    jobs.enqueue(id, {
      source: file ? { kind: "file", buf: file.buffer, name: source_name ?? "upload" } : { kind: "text", text: fields.text ?? "" },
      filer_type: fields.filer_type,
      method: fields.method,
      envelope,
      received_at,
    });
    log("filing_received", { id, bytes: file?.size ?? fields.text?.length ?? 0, kind: file ? "file" : "text" });
    if (syncJobs) await jobs.idle();
    res.status(202).json({ id, job_state: store.getFiling(id)?.job_state ?? "queued" });
  });

  app.post("/api/filings/batch", upload.single("file"), express.text({ type: ["text/*", "application/x-ndjson", "application/jsonl"], limit: "10mb" }), async (req, res) => {
    const raw = req.file ? req.file.buffer.toString("utf8") : typeof req.body === "string" ? req.body : "";
    if (!raw.trim()) throw new HttpError(400, "missing_input", "Send JSONL as the request body or as a file.");
    let rows;
    try {
      rows = parseJsonl(raw);
    } catch {
      throw new HttpError(400, "invalid_jsonl", "Each line must be a synthetic filing in the seed format.");
    }
    const ids = addBatch(store, jobs, rows, now());
    log("batch_received", { count: ids.length });
    if (syncJobs) await jobs.idle();
    res.status(202).json({ ids });
  });

  function queueRows() {
    return store.listFilings().map((f) => {
      const triage = currentTriage(f);
      return {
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
      };
    });
  }

  app.get("/api/queue", (req, res) => {
    res.json(queueView(queueRows(), QueueQuery.parse(req.query)));
  });

  app.get("/api/summary", (_req, res) => {
    res.json(summarize(queueRows()));
  });

  app.get("/api/filings/:id", (req, res) => {
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    const findings = store.findings(f.id);
    // After a purge the finding notes are gone, so the checklist could read a missing item as ok. Leave it out.
    const checklist =
      f.job_state === "ready" && f.profile && !f.purged_at
        ? buildChecklist({ profile: f.profile, format: f.format, text_layer: f.text_layer, ocr_confidence: f.ocr_confidence, findings, text: f.english_text })
        : null;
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
      findings,
      checklist,
      tr88: f.tr88,
      fee: feeStatus(f.envelope, f.method),
      due: f.due,
      due_suggestion: suggestDeadlineType(findings),
      original: ((o) => (o ? originalInfo(o.kind, o.size) : null))(store.originalInfo(f.id)),
      profile: f.profile,
      triage: currentTriage(f),
      status: f.status,
      job_state: f.job_state,
      error: f.error,
      purged: !!f.purged_at,
      events: store.events(f.id),
    });
  });

  app.post("/api/filings/:id/recheck", async (req, res) => {
    const q = RecheckQuery.parse(req.query);
    if (q.ai !== "off" && !(await settings.view()).ai_available)
      throw new HttpError(400, "ai_not_available", "The AI review is off. An administrator can turn it on in Options.");
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    if (f.original_text == null) throw new HttpError(409, "text_purged", "The text was deleted under the retention policy.");
    store.setJobState(f.id, "queued");
    store.addEvent(f.id, auth.mode === "off" ? "system" : currentUser(res).email, "recheck", null, null, null);
    jobs.enqueue(f.id, {
      source: { kind: "text", text: f.original_text, format: f.format as never, text_layer: f.text_layer !== false },
      filer_type: f.filer_type ?? "self_represented",
      method: f.method ?? "e-filed",
      envelope: f.envelope,
      received_at: f.received_at,
      ai_review: q.ai === "off" ? undefined : q.ai,
    });
    if (syncJobs) await jobs.idle();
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
    const actor = auth.mode === "off" ? (body.actor ?? "Demo user") : currentUser(res).email;
    store.setStatus(f.id, body.status, actor, note);
    log("status_change", { id: f.id, to: body.status });
    res.json({ id: f.id, status: body.status, events: store.events(f.id) });
  });

  // The uploaded original, shown next to the text. Never logged; only the id and size are.
  app.get("/api/filings/:id/original", (req, res) => {
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    if (f.purged_at) throw new HttpError(409, "text_purged", "The original file was deleted under the retention policy.");
    const o = store.getOriginal(f.id);
    if (!o) throw new HttpError(404, "no_original", "No original file was kept for this filing.");
    res.set(originalHeaders(o.kind, o.size, f.source_name ?? `filing.${o.kind}`));
    log("original_served", { id: f.id, bytes: o.size });
    res.end(o.bytes);
  });

  // The clerk sets or clears a due date. Triage uses it only to raise an incomplete filing.
  app.post("/api/filings/:id/due", (req, res) => {
    const body = DueBody.parse(req.body ?? {});
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    const actor = auth.mode === "off" ? (body.actor ?? "Demo user") : currentUser(res).email;
    const due = body.date ? { date: body.date, type: body.type } : null;
    store.setDue(f.id, due, actor);
    log(due ? "due_date_set" : "due_date_cleared", { id: f.id });
    const updated = store.getFiling(f.id)!;
    res.json({ id: f.id, due: updated.due, triage: currentTriage(updated), events: store.events(f.id) });
  });

  // The clerk confirms that a filing with no problems found by checks is complete. Moves it to processed; never rejects.
  app.post("/api/filings/:id/confirm-complete", (req, res) => {
    const body = ConfirmBody.parse(req.body ?? {});
    const f = store.getFiling(req.params.id);
    if (!f) throw new HttpError(404, "not_found");
    if (f.job_state !== "ready") throw new HttpError(409, "not_ready", "The checks have not finished.");
    if (currentTriage(f)?.band !== "complete")
      throw new HttpError(409, "problems_found", "The checks found items to review. Use Processed or Return for correction instead.");
    if (!CONFIRMABLE.includes(f.status)) throw new HttpError(409, "already_decided", "This filing already has a decision.");
    const actor = auth.mode === "off" ? (body.actor ?? "Demo user") : currentUser(res).email;
    store.setStatus(f.id, "processed", actor, body.note?.trim() || null, "confirm_complete");
    log("confirm_complete", { id: f.id });
    res.json({ id: f.id, status: "processed", events: store.events(f.id) });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "not_found")));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.code, detail: err.detail });
    if (err instanceof z.ZodError)
      return void res.status(400).json({ error: "invalid_input", detail: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    if (err instanceof multer.MulterError) {
      const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return void res.status(status).json({ error: err.code.toLowerCase(), detail: status === 413 ? `Files must be ${LIMITS.maxFileBytes / 1024 / 1024} MB or smaller.` : undefined });
    }
    log("http_error", { code: "internal" });
    res.status(500).json({ error: "internal" });
  });

  return app;
}

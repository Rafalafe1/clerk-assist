// SQLite access. The only module that touches the database.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Envelope, Finding, Profile, Tr88 } from "./checks/types.js";
import type { FormBlanks } from "./checks/forms/blanks.js";
import type { FileKind } from "./ingest/extract.js";
import type { Triage } from "./triage/score.js";

export const STATUSES = ["new", "in_review", "processed", "returned_for_correction", "rejected"] as const;
export type Status = (typeof STATUSES)[number];
export const JOB_STATES = ["queued", "processing", "ready", "error"] as const;
export type JobState = (typeof JOB_STATES)[number];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS filings (
  id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL,
  source_name TEXT,
  mime TEXT,
  filer_type TEXT,
  method TEXT,
  envelope_json TEXT NOT NULL DEFAULT '{}',
  meta_json TEXT NOT NULL DEFAULT '{}',
  original_text TEXT,
  english_text TEXT,
  language TEXT,
  language_confidence REAL,
  translated INTEGER NOT NULL DEFAULT 0,
  translation_status TEXT,
  text_layer INTEGER,
  ocr_confidence REAL,
  format_json TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  job_state TEXT NOT NULL DEFAULT 'queued',
  error TEXT,
  triage_score INTEGER,
  triage_band TEXT,
  triage_pin TEXT,
  triage_reasons_json TEXT,
  tr88_json TEXT,
  profile_json TEXT,
  processed_at TEXT,
  content_hash TEXT,
  purged_at TEXT,
  due_date TEXT,
  due_type TEXT,
  form_blanks_json TEXT
);
CREATE TABLE IF NOT EXISTS segments (
  filing_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  orig_start INTEGER NOT NULL,
  orig_end INTEGER NOT NULL,
  en_start INTEGER NOT NULL,
  en_end INTEGER NOT NULL,
  lang TEXT,
  translated INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (filing_id, idx)
);
CREATE TABLE IF NOT EXISTS originals (
  filing_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  size INTEGER NOT NULL,
  bytes BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filing_id TEXT NOT NULL,
  behavior TEXT NOT NULL,
  category TEXT NOT NULL,
  en_start INTEGER,
  en_end INTEGER,
  orig_start INTEGER,
  orig_end INTEGER,
  rule_ids_json TEXT NOT NULL,
  clerk_note TEXT,
  share_note TEXT,
  question TEXT,
  source TEXT,
  extra_json TEXT
);
CREATE INDEX IF NOT EXISTS findings_filing ON findings(filing_id);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filing_id TEXT NOT NULL,
  at TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS events_filing ON events(filing_id);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT
);
`;

export interface SettingRow {
  key: string;
  value: string;
  updated_by: string | null;
  updated_at: string;
}

export interface SettingsEvent {
  id: number;
  at: string;
  actor: string;
  action: string;
  /** Names and non-secret values only, for example "ai_enabled: false to true". Never a key. */
  detail: string | null;
}

export interface NewFiling {
  id: string;
  received_at: string;
  source_name: string | null;
  mime: string | null;
  filer_type: string;
  method: string;
  envelope: Envelope;
  /** Extra seed metadata (title, case type, format hints). Never filing text. */
  meta: Record<string, unknown>;
}

export interface Segment {
  idx: number;
  orig_start: number;
  orig_end: number;
  en_start: number;
  en_end: number;
  lang: string | null;
  translated: boolean;
}

export interface StoredFinding extends Finding {
  id?: number;
  orig_start: number | null;
  orig_end: number | null;
}

export interface ProcessResult {
  original_text: string;
  english_text: string;
  language: string;
  language_confidence: number | null;
  translated: boolean;
  translation_status: string;
  text_layer: boolean;
  ocr_confidence: number | null;
  format: Record<string, unknown>;
  findings: StoredFinding[];
  segments: Segment[];
  tr88: Tr88;
  profile: Profile;
  triage: Triage;
  /** Blank-field counts per official form. Older results have none. */
  form_blanks?: FormBlanks[];
  content_hash: string;
}

export interface FilingRow {
  id: string;
  received_at: string;
  source_name: string | null;
  mime: string | null;
  filer_type: string | null;
  method: string | null;
  envelope: Envelope;
  meta: Record<string, unknown>;
  original_text: string | null;
  english_text: string | null;
  language: string | null;
  language_confidence: number | null;
  translated: boolean;
  translation_status: string | null;
  text_layer: boolean | null;
  ocr_confidence: number | null;
  format: Record<string, unknown> | null;
  status: Status;
  job_state: JobState;
  error: string | null;
  triage: Triage | null;
  tr88: Tr88 | null;
  profile: Profile | null;
  processed_at: string | null;
  content_hash: string | null;
  purged_at: string | null;
  due: { date: string; type: string } | null;
  /** Blank-field counts per official form. Counts only, kept after a purge. */
  form_blanks: FormBlanks[];
}

export interface EventRow {
  id: number;
  filing_id: string;
  at: string;
  actor: string | null;
  action: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
}

type Raw = Record<string, unknown>;

function j<T>(v: unknown, fallback: T): T {
  return typeof v === "string" && v ? (JSON.parse(v) as T) : fallback;
}

function toRow(r: Raw): FilingRow {
  const triage =
    r.triage_band != null
      ? ({
          score: r.triage_score as number,
          band: r.triage_band,
          pin: (r.triage_pin as string | null) ?? null,
          ...j<{ bandLabel: string; reasons: Triage["reasons"] }>(r.triage_reasons_json, { bandLabel: "", reasons: [] }),
        } as Triage)
      : null;
  return {
    id: r.id as string,
    received_at: r.received_at as string,
    source_name: (r.source_name as string | null) ?? null,
    mime: (r.mime as string | null) ?? null,
    filer_type: (r.filer_type as string | null) ?? null,
    method: (r.method as string | null) ?? null,
    envelope: j<Envelope>(r.envelope_json, {}),
    meta: j<Record<string, unknown>>(r.meta_json, {}),
    original_text: (r.original_text as string | null) ?? null,
    english_text: (r.english_text as string | null) ?? null,
    language: (r.language as string | null) ?? null,
    language_confidence: (r.language_confidence as number | null) ?? null,
    translated: !!r.translated,
    translation_status: (r.translation_status as string | null) ?? null,
    text_layer: r.text_layer == null ? null : !!r.text_layer,
    ocr_confidence: (r.ocr_confidence as number | null) ?? null,
    format: j<Record<string, unknown> | null>(r.format_json, null),
    status: r.status as Status,
    job_state: r.job_state as JobState,
    error: (r.error as string | null) ?? null,
    triage,
    tr88: j<Tr88 | null>(r.tr88_json, null),
    profile: j<Profile | null>(r.profile_json, null),
    processed_at: (r.processed_at as string | null) ?? null,
    content_hash: (r.content_hash as string | null) ?? null,
    purged_at: (r.purged_at as string | null) ?? null,
    form_blanks: typeof r.form_blanks_json === "string" ? (JSON.parse(r.form_blanks_json) as FormBlanks[]) : [],
    due: typeof r.due_date === "string" ? { date: r.due_date, type: (r.due_type as string | null) ?? "clerk" } : null,
  };
}

export class Store {
  readonly db: Database.Database;

  constructor(file: string) {
    if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(SCHEMA);
    this.migrate();
  }

  /** Adds columns that older databases lack. */
  private migrate(): void {
    const cols = new Set((this.db.prepare("PRAGMA table_info(filings)").all() as { name: string }[]).map((c) => c.name));
    if (!cols.has("due_date")) this.db.exec("ALTER TABLE filings ADD COLUMN due_date TEXT");
    if (!cols.has("due_type")) this.db.exec("ALTER TABLE filings ADD COLUMN due_type TEXT");
    if (!cols.has("form_blanks_json")) this.db.exec("ALTER TABLE filings ADD COLUMN form_blanks_json TEXT");
  }

  /** Set or clear the clerk's due date. The audit note holds only the date and type, never filing text. */
  setDue(id: string, due: { date: string; type: string } | null, actor: string): void {
    const tx = this.db.transaction(() => {
      const ok = this.db.prepare("UPDATE filings SET due_date = ?, due_type = ? WHERE id = ?").run(due?.date ?? null, due?.type ?? null, id);
      if (!ok.changes) throw new Error("not_found");
      this.addEvent(id, actor, due ? "due_date_set" : "due_date_cleared", null, null, due ? `${due.date} (${due.type})` : null);
    });
    tx();
  }

  close(): void {
    this.db.close();
  }

  insertFiling(f: NewFiling, actor = "system"): void {
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO filings (id, received_at, source_name, mime, filer_type, method, envelope_json, meta_json, status, job_state)
           VALUES (@id, @received_at, @source_name, @mime, @filer_type, @method, @envelope_json, @meta_json, 'new', 'queued')`,
        )
        .run({ ...f, envelope_json: JSON.stringify(f.envelope), meta_json: JSON.stringify(f.meta) });
      this.addEvent(f.id, actor, "received", null, "new", null);
    });
    tx();
  }

  setJobState(id: string, state: JobState, error: string | null = null): void {
    this.db.prepare("UPDATE filings SET job_state = ?, error = ? WHERE id = ?").run(state, error, id);
  }

  saveResult(id: string, r: ProcessResult, at: string): void {
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE filings SET original_text=@original_text, english_text=@english_text, language=@language,
             language_confidence=@language_confidence, translated=@translated, translation_status=@translation_status,
             text_layer=@text_layer, ocr_confidence=@ocr_confidence, format_json=@format_json, job_state='ready', error=NULL,
             triage_score=@triage_score, triage_band=@triage_band, triage_pin=@triage_pin, triage_reasons_json=@triage_reasons_json,
             tr88_json=@tr88_json, profile_json=@profile_json, processed_at=@at, content_hash=@content_hash,
             form_blanks_json=@form_blanks_json
           WHERE id=@id`,
        )
        .run({
          id,
          at,
          original_text: r.original_text,
          english_text: r.english_text,
          language: r.language,
          language_confidence: r.language_confidence,
          translated: r.translated ? 1 : 0,
          translation_status: r.translation_status,
          text_layer: r.text_layer ? 1 : 0,
          ocr_confidence: r.ocr_confidence,
          format_json: JSON.stringify(r.format),
          triage_score: r.triage.score,
          triage_band: r.triage.band,
          triage_pin: r.triage.pin,
          triage_reasons_json: JSON.stringify({ bandLabel: r.triage.bandLabel, reasons: r.triage.reasons }),
          tr88_json: JSON.stringify(r.tr88),
          profile_json: JSON.stringify(r.profile),
          content_hash: r.content_hash,
          form_blanks_json: JSON.stringify(r.form_blanks ?? []),
        });
      this.db.prepare("DELETE FROM findings WHERE filing_id = ?").run(id);
      this.db.prepare("DELETE FROM segments WHERE filing_id = ?").run(id);
      const fi = this.db.prepare(
        `INSERT INTO findings (filing_id, behavior, category, en_start, en_end, orig_start, orig_end, rule_ids_json,
           clerk_note, share_note, question, source, extra_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      );
      for (const f of r.findings) {
        const { behavior, category, start, end, orig_start, orig_end, rule_ids, clerk_note, share_note, question, source, id: _id, ...extra } = f;
        void _id;
        fi.run(id, behavior, category, start, end, orig_start, orig_end, JSON.stringify(rule_ids), clerk_note, share_note, question ?? null, source, JSON.stringify(extra));
      }
      const si = this.db.prepare(
        "INSERT INTO segments (filing_id, idx, orig_start, orig_end, en_start, en_end, lang, translated) VALUES (?,?,?,?,?,?,?,?)",
      );
      for (const s of r.segments) si.run(id, s.idx, s.orig_start, s.orig_end, s.en_start, s.en_end, s.lang, s.translated ? 1 : 0);
    });
    tx();
  }

  getFiling(id: string): FilingRow | null {
    const r = this.db.prepare("SELECT * FROM filings WHERE id = ?").get(id) as Raw | undefined;
    return r ? toRow(r) : null;
  }

  listFilings(): FilingRow[] {
    return (this.db.prepare("SELECT * FROM filings").all() as Raw[]).map(toRow);
  }

  findings(id: string): StoredFinding[] {
    const rows = this.db.prepare("SELECT * FROM findings WHERE filing_id = ? ORDER BY id").all(id) as Raw[];
    return rows.map((r) => ({
      ...j<Record<string, unknown>>(r.extra_json, {}),
      id: r.id as number,
      behavior: r.behavior as string,
      category: r.category as string,
      start: (r.en_start as number | null) ?? null,
      end: (r.en_end as number | null) ?? null,
      orig_start: (r.orig_start as number | null) ?? null,
      orig_end: (r.orig_end as number | null) ?? null,
      rule_ids: j<string[]>(r.rule_ids_json, []),
      clerk_note: (r.clerk_note as string) ?? "",
      share_note: (r.share_note as string) ?? "",
      question: (r.question as string | null) ?? undefined,
      source: (r.source as string) ?? "",
    }));
  }

  /** Keep the uploaded file so the clerk can see it next to the text. Purged with the text. */
  saveOriginal(id: string, kind: FileKind, bytes: Buffer): void {
    this.db.prepare("INSERT OR REPLACE INTO originals (filing_id, kind, size, bytes) VALUES (?,?,?,?)").run(id, kind, bytes.length, bytes);
  }

  originalInfo(id: string): { kind: FileKind; size: number } | null {
    return (this.db.prepare("SELECT kind, size FROM originals WHERE filing_id = ?").get(id) as { kind: FileKind; size: number } | undefined) ?? null;
  }

  getOriginal(id: string): { kind: FileKind; size: number; bytes: Buffer } | null {
    return (this.db.prepare("SELECT kind, size, bytes FROM originals WHERE filing_id = ?").get(id) as { kind: FileKind; size: number; bytes: Buffer } | undefined) ?? null;
  }

  segments(id: string): Segment[] {
    const rows = this.db.prepare("SELECT * FROM segments WHERE filing_id = ? ORDER BY idx").all(id) as Raw[];
    return rows.map((r) => ({
      idx: r.idx as number,
      orig_start: r.orig_start as number,
      orig_end: r.orig_end as number,
      en_start: r.en_start as number,
      en_end: r.en_end as number,
      lang: (r.lang as string | null) ?? null,
      translated: !!r.translated,
    }));
  }

  events(id: string): EventRow[] {
    return this.db.prepare("SELECT * FROM events WHERE filing_id = ? ORDER BY id").all(id) as EventRow[];
  }

  addEvent(id: string, actor: string | null, action: string, from: string | null, to: string | null, note: string | null): void {
    this.db
      .prepare("INSERT INTO events (filing_id, at, actor, action, from_status, to_status, note) VALUES (?,?,?,?,?,?,?)")
      .run(id, new Date().toISOString(), actor, action, from, to, note);
  }

  setStatus(id: string, to: Status, actor: string, note: string | null, action = "status_change"): void {
    const tx = this.db.transaction(() => {
      const cur = this.db.prepare("SELECT status FROM filings WHERE id = ?").get(id) as { status: string } | undefined;
      if (!cur) throw new Error("not_found");
      this.db.prepare("UPDATE filings SET status = ? WHERE id = ?").run(to, id);
      this.addEvent(id, actor, action, cur.status, to, note);
    });
    tx();
  }

  getSetting(key: string): SettingRow | null {
    return (this.db.prepare("SELECT * FROM settings WHERE key = ?").get(key) as SettingRow | undefined) ?? null;
  }

  setSetting(key: string, value: string, actor: string): void {
    this.db
      .prepare(
        "INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
      )
      .run(key, value, actor, new Date().toISOString());
  }

  deleteSetting(key: string): void {
    this.db.prepare("DELETE FROM settings WHERE key = ?").run(key);
  }

  addSettingsEvent(actor: string, action: string, detail: string | null): void {
    this.db.prepare("INSERT INTO settings_events (at, actor, action, detail) VALUES (?,?,?,?)").run(new Date().toISOString(), actor, action, detail);
  }

  settingsEvents(limit = 50): SettingsEvent[] {
    return this.db.prepare("SELECT * FROM settings_events ORDER BY id DESC LIMIT ?").all(limit) as SettingsEvent[];
  }

  /** Delete filing text and finding text older than the retention window. Keeps ids, statuses, scores, and the audit log. */
  purge(retentionDays: number, now: Date): number {
    const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
    const ids = (
      this.db.prepare("SELECT id FROM filings WHERE purged_at IS NULL AND received_at < ?").all(cutoff) as { id: string }[]
    ).map((r) => r.id);
    const tx = this.db.transaction(() => {
      for (const id of ids) {
        this.db
          .prepare("UPDATE filings SET original_text = NULL, english_text = NULL, purged_at = ? WHERE id = ?")
          .run(now.toISOString(), id);
        this.db.prepare("DELETE FROM originals WHERE filing_id = ?").run(id);
        this.db
          .prepare("UPDATE findings SET clerk_note = NULL, share_note = NULL, question = NULL, extra_json = NULL WHERE filing_id = ?")
          .run(id);
        this.addEvent(id, "system", "purged", null, null, null);
      }
    });
    tx();
    return ids.length;
  }
}

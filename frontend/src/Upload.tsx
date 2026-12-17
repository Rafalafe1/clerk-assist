import { HELP } from "./labels";
import { usePageTitle } from "./a11y";
import { useState } from "react";
import { ApiError, api, IS_DEMO } from "./api";
import { go } from "./nav";

const FILER_TYPES: [string, string][] = [
  ["self_represented", "Self-represented"],
  ["attorney", "Attorney"],
  ["entity_non_attorney_representative", "Business representative (not an attorney)"],
];
const METHODS: [string, string][] = [
  ["e-filed", "E-filed"],
  ["conventional (paper)", "Paper"],
  ["conventional (paper), in person", "Paper, in person"],
  ["conventional (paper), scanned by clerk", "Paper, scanned by clerk"],
];
const FEES: [string, string][] = [
  ["paid", "Paid"],
  ["unpaid", "Not paid"],
  ["waived", "Waived by court order"],
  ["not_required", "No fee required"],
];

export function Upload({ hosted = false, maxUploadBytes }: { hosted?: boolean; maxUploadBytes: number }) {
  usePageTitle("Upload a filing");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitOne(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    if (file instanceof File && file.size > maxUploadBytes) {
      setMsg(`Files must be ${maxUploadBytes / 1024 / 1024} MB or smaller.`);
      return;
    }
    if (file instanceof File && file.size === 0) form.delete("file");
    if (!form.get("file") && !String(form.get("text") ?? "").trim()) {
      setMsg("Choose a file or paste the filing text.");
      return;
    }
    if (!String(form.get("title") ?? "").trim()) form.delete("title");
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.upload(form);
      go(`#filing-${encodeURIComponent(r.id)}`);
    } catch (err) {
      setMsg(err instanceof ApiError ? (err.detail ?? err.code) : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitBatch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = new FormData(e.currentTarget).get("batch");
    if (!(file instanceof File) || !file.size) {
      setMsg("Choose a JSONL file.");
      return;
    }
    if (file.size > maxUploadBytes) {
      setMsg(`Files must be ${maxUploadBytes / 1024 / 1024} MB or smaller.`);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api.batch(file);
      go("#queue");
    } catch (err) {
      setMsg(err instanceof ApiError ? (err.detail ?? err.code) : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  if (IS_DEMO)
    return (
      <section className="upload">
        <h1>Upload a filing</h1>
        <div className="card">
          <p>Uploads are off in this hosted demo. It shows a snapshot of 14 synthetic filings already checked by the real backend.</p>
          <p>
            Locally, a clerk can upload a PDF, a scanned PDF or image (read with OCR), a Word file, plain text, or a JSONL batch. Each upload
            is checked in the background and appears in the queue in a few seconds.
          </p>
          <p>
            <a href="#queue">Back to the queue</a>
          </p>
        </div>
      </section>
    );

  return (
    <section className="upload">
      <h1>Upload a filing</h1>
      {hosted ? (
        <div className="hosted-note" role="note">
          <strong>Shared test site.</strong> Upload synthetic test filings only. Do not upload real filings or personal information. Uploads are
          temporary and may differ between requests or users. Scanned PDFs and images cannot be read here because OCR is off on this site;
          use text, Word, or PDFs with a text layer.
        </div>
      ) : (
        <p className="muted">Synthetic test filings only. Do not upload real filings or personal information.</p>
      )}
      <form onSubmit={(e) => void submitOne(e)} className="card">
        <label>
          File (PDF, image, DOCX, or TXT, up to {maxUploadBytes / 1024 / 1024} MB)
          <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.docx,.txt" />
        </label>
        <label>
          Or paste the text
          <textarea name="text" rows={8} />
        </label>
        <label>
          Title (optional)
          <input name="title" maxLength={200} />
        </label>
        <div className="row">
          <Select name="filer_type" label="Filed by" options={FILER_TYPES} hint={HELP.filerType} />
          <Select name="method" label="Filing method" options={METHODS} hint={HELP.method} />
          <Select name="fee" label="Filing fee" options={FEES} hint={HELP.fee} />
        </div>
        <button type="submit" disabled={busy}>
          Upload and check
        </button>
      </form>
      <form onSubmit={(e) => void submitBatch(e)} className="card">
        <h2>Load a batch</h2>
        <label>
          JSONL file in the seed format (for example seed/filings.jsonl)
          <input type="file" name="batch" accept=".jsonl" />
        </label>
        <button type="submit" disabled={busy}>
          Load batch
        </button>
      </form>
      {msg && (
        <p className="warn" role="alert">
          {msg}
        </p>
      )}
    </section>
  );
}

/** A labeled select with a visible hint tied to it by aria-describedby (WCAG 3.3.2). */
function Select({ name, label, options, hint }: { name: string; label: string; options: [string, string][]; hint?: string }) {
  const hintId = `${name}-hint`;
  return (
    <label className="with-hint">
      {label}
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
      <select name={name} aria-describedby={hint ? hintId : undefined}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

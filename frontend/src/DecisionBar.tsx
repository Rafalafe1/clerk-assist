import { useState } from "react";
import { ApiError, api, type FilingDetail, type Status } from "./api";
import { BAND_LABEL, HELP, STATUS_LABEL } from "./labels";
import { InfoTip } from "./Tooltip";
import { signedIn, useMe } from "./me";
import { ACTOR_KEY } from "./storage";

function readActor(): string {
  try {
    return localStorage.getItem(ACTOR_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveActor(v: string) {
  try {
    localStorage.setItem(ACTOR_KEY, v);
  } catch {
    /* storage unavailable; nothing to do */
  }
}

/** A decision is a status change, or confirming that a filing with no problems found is complete. */
type Choice = Status | "confirm_complete";

const LABEL: Partial<Record<Choice, string>> = {
  confirm_complete: "Confirm complete",
  in_review: "In review",
  processed: "Processed",
  returned_for_correction: "Return for correction",
  rejected: "Reject (TR 88(A)(1))",
};

/** Sticky bar: what this filing is, where it stands, and the clerk's decision. Click a decision, then confirm. */
export function DecisionBar({ f, onChange }: { f: FilingDetail; onChange: (result: { status: Status; events: FilingDetail["events"] }) => void }) {
  const [pending, setPending] = useState<Choice | null>(null);
  const [actor, setActor] = useState(readActor);
  const me = useMe();
  const named = signedIn(me);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = f.job_state === "ready";
  const canConfirm = f.triage?.band === "complete" && (f.status === "new" || f.status === "in_review");
  const options: Choice[] = [...(canConfirm ? (["confirm_complete"] as const) : []), "in_review", "processed", "returned_for_correction"];
  if (f.tr88?.reject) options.push("rejected");

  async function confirm() {
    if (!pending) return;
    if (!named && !actor.trim()) {
      setMsg("Enter your name first. It goes in the audit log.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      if (!named) saveActor(actor.trim());
      const who = named ? "" : actor.trim();
      const result = pending === "confirm_complete"
        ? await api.confirmComplete(f.id, who, note.trim())
        : await api.setStatus(f.id, pending, who, note.trim());
      setNote("");
      setPending(null);
      onChange(result);
    } catch (e) {
      setMsg(e instanceof ApiError ? (e.detail ?? e.code) : "Could not change the status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="decision-bar" role="region" aria-label="Filing and clerk decision">
      <div className="db-top">
        <a href="#queue" className="small">
          ← Queue
        </a>
        <h1 title={f.meta.title}>{f.meta.title}</h1>
        {f.triage && (f.status === "new" || f.status === "in_review") && (
          <span className="nowrap">
            <span className={`band band-${f.triage.band}`}>{BAND_LABEL[f.triage.band]}</span>{" "}
            <InfoTip about={`the band ${BAND_LABEL[f.triage.band]}`}>{HELP.bands[f.triage.band] ?? HELP.band}</InfoTip>
          </span>
        )}
        <span className="small">
          Status: <strong className="decision-status" role="status">{STATUS_LABEL[f.status]}</strong> <InfoTip about="status">{HELP.status}</InfoTip>
        </span>
      </div>
      {ready && (
        <div className="db-actions">
          <span className="small muted">Decide:</span>
          {options.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={pending === s}
              disabled={busy || f.status === s}
              className={s === "rejected" ? "danger" : s === "confirm_complete" ? undefined : "secondary"}
              onClick={() => {
                setPending(pending === s ? null : s);
                setMsg(null);
              }}
            >
              {LABEL[s]}
            </button>
          ))}
          {!f.tr88?.reject && <span className="small muted">No TR 88(A)(1) ground, so rejection is not available.</span>}
        </div>
      )}
      {pending && (
        <form
          className="db-confirm"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          {named ? (
            <p className="small muted">
              Recorded in the audit log as <strong>{me.email}</strong>.
            </p>
          ) : (
            <label>
              Your name
              <input value={actor} onChange={(e) => setActor(e.target.value)} autoComplete="name" maxLength={80} required />
            </label>
          )}
          <label className="grow">
            Note {pending === "returned_for_correction" ? "(say what is missing)" : "(optional)"}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} autoFocus />
          </label>
          <button type="submit" disabled={busy} className={pending === "rejected" ? "danger" : undefined}>
            {pending === "confirm_complete" ? "Confirm complete and mark processed" : `Confirm: ${STATUS_LABEL[pending]}`}
          </button>
          <button type="button" className="link" onClick={() => setPending(null)}>
            Cancel
          </button>
        </form>
      )}
      {msg && (
        <p className="warn" role="alert">
          {msg}
        </p>
      )}
    </div>
  );
}

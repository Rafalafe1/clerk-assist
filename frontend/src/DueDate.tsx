import { useState } from "react";
import { DEADLINE_TYPES, daysUntil, deadlineType } from "../../backend/src/deadlines";
import { COURT_TIME_ZONE } from "../../backend/src/triage/config";
import { ApiError, api, type FilingDetail, type Rule } from "./api";
import { signedIn, useMe } from "./me";
import { ACTOR_KEY } from "./storage";

function readActor(): string {
  try {
    return localStorage.getItem(ACTOR_KEY) ?? "";
  } catch {
    return "";
  }
}

function formatDay(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function whenText(iso: string): string {
  const n = daysUntil(iso, new Date(), COURT_TIME_ZONE);
  if (n === 0) return "due today";
  if (n < 0) return `past due by ${-n} ${n === -1 ? "day" : "days"}`;
  return `in ${n} ${n === 1 ? "day" : "days"}`;
}

/** Due date line: shows the clerk's due date and lets the clerk set, change, or clear it. */
export function DueDate({ f, rules, onChange }: { f: FilingDetail; rules: Record<string, Rule>; onChange: () => Promise<void> }) {
  const me = useMe();
  const named = signedIn(me);
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(f.due?.date ?? "");
  const [type, setType] = useState(f.due?.type ?? f.due_suggestion ?? "clerk");
  const [actor, setActor] = useState(readActor);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const due = f.due;
  const dt = deadlineType(editing ? type : due?.type);
  const cite = dt.rule_ids.map((id) => rules[id]?.cite ?? id).join("; ");
  const overdue = due ? daysUntil(due.date, new Date(), COURT_TIME_ZONE) <= 0 : false;

  async function save(next: string | null) {
    if (!named && !actor.trim()) {
      setMsg("Enter your name first. It goes in the audit log.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api.setDue(f.id, next, type, named ? "" : actor.trim());
      setEditing(false);
      await onChange();
    } catch (e) {
      setMsg(e instanceof ApiError ? (e.detail ?? e.code) : "Could not save the due date.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`due-line${due && overdue ? " due-now" : ""}`} role="group" aria-label="Due date">
      {!editing && (
        <p className="due-show">
          <span className="small muted">Due date</span>{" "}
          {due ? (
            <>
              <strong>
                {formatDay(due.date)} ({whenText(due.date)})
              </strong>
              <span className="small muted">
                {" "}
                · {dt.label}
                {cite ? ` · ${cite}` : ""}
              </span>
            </>
          ) : (
            <span className="muted">None set</span>
          )}
          <button type="button" className="link small" onClick={() => setEditing(true)}>
            {due ? "Change" : "Set due date"}
          </button>
          {!due && f.due_suggestion && deadlineType(f.due_suggestion).hint && (
            <span className="small due-hint">{deadlineType(f.due_suggestion).hint}</span>
          )}
        </p>
      )}
      {editing && (
        <form
          className="due-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save(date || null);
          }}
        >
          {!named && (
            <label>
              Your name
              <input value={actor} onChange={(e) => setActor(e.target.value)} autoComplete="name" maxLength={80} required />
            </label>
          )}
          <label>
            Due date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            Kind of deadline
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {DEADLINE_TYPES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy}>
            Save due date
          </button>
          {due && (
            <button type="button" className="secondary" disabled={busy} onClick={() => void save(null)}>
              Clear
            </button>
          )}
          <button type="button" className="link" onClick={() => setEditing(false)}>
            Cancel
          </button>
          {dt.detail && <p className="small muted due-detail">{dt.detail} You enter the date; the app does not count the days.</p>}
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

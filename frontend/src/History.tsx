import type { EventRow } from "./api";
import { formatWhen, STATUS_LABEL } from "./labels";

const ACTIONS: Record<string, string> = {
  received: "Received",
  status_change: "Changed status",
  confirm_complete: "Confirmed complete",
  due_date_set: "Set due date",
  due_date_cleared: "Cleared due date",
  recheck: "Checked again",
  checked: "Checks finished",
  purged: "Text deleted under the retention policy",
};

/** Audit log as a timeline, newest first. Shows who decided what, and their note. */
export function History({ events }: { events: EventRow[] }) {
  if (!events.length) return <p className="muted">No history yet.</p>;
  const list = [...events].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  return (
    <ol className="timeline">
      {list.map((e) => (
        <li key={e.id} className={e.action === "status_change" || e.action === "confirm_complete" ? "decision" : undefined}>
          <div className="t-head">
            <strong>{!e.actor || e.actor === "system" ? "System" : e.actor}</strong>
            <span className="muted small">{formatWhen(e.at)}</span>
          </div>
          <div className="t-body">
            {ACTIONS[e.action] ?? e.action.replace(/_/g, " ")}
            {e.from_status && e.to_status && (
              <>
                {" "}
                <span className="chip">{STATUS_LABEL[e.from_status] ?? e.from_status}</span> →{" "}
                <span className="chip strong">{STATUS_LABEL[e.to_status] ?? e.to_status}</span>
              </>
            )}
          </div>
          {e.note && <blockquote className="t-note">{e.note}</blockquote>}
        </li>
      ))}
    </ol>
  );
}

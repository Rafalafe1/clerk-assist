import type { ChecklistItem, CheckState, Rule } from "./api";

export const STATE: Record<CheckState, { mark: string; label: string }> = {
  missing: { mark: "✗", label: "Missing" },
  could_not_verify: { mark: "?", label: "Could not verify" },
  ok: { mark: "✓", label: "No problem found" },
};
export const ORDER: CheckState[] = ["missing", "could_not_verify", "ok"];

/** Opens the note's group and scrolls to it. */
function jumpToNote(n: number) {
  const el = document.getElementById(`note-${n}`);
  if (!el) return;
  const group = el.closest("details");
  if (group) group.open = true;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1600);
}

export function Checklist({ items, rules, noteNumber }: { items: ChecklistItem[]; rules: Record<string, Rule>; noteNumber: (findingId: number) => number | undefined }) {
  if (!items.length) return null;
  const counts = ORDER.map((s) => [s, items.filter((i) => i.state === s).length] as const).filter(([, n]) => n > 0);
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <details className="checklist" open>
      <summary>
        Checklist
        {counts.map(([s, n]) => (
          <span key={s} className={`count cl-${s}`}>
            {n} {STATE[s].label.toLowerCase()}
          </span>
        ))}
      </summary>
      <p className="small muted cl-note">From the automatic checks. You confirm each item.</p>
      {groups.map((g) => (
        <section key={g} aria-label={`${g} checklist`}>
          <h2 className="cl-group">{g}</h2>
          <ul className="cl-list">
            {items
              .filter((i) => i.group === g)
              .map((i) => {
                const notes = i.finding_ids.map(noteNumber).filter((n): n is number => n != null);
                return (
                  <li key={i.id} className={`cl-item cl-${i.state}`}>
                    <span className="cl-state">
                      <span aria-hidden="true">{STATE[i.state].mark}</span> {STATE[i.state].label}
                    </span>
                    <span className="cl-label">
                      {i.label}
                      {i.reason && <span className="small muted"> {i.reason}</span>}
                      <span className="small muted cl-rules"> {i.rule_ids.map((id) => rules[id]?.cite ?? id).join("; ")}</span>
                    </span>
                    {notes.length > 0 && (
                      <span className="cl-notes">
                        {notes.map((n) => (
                          <button key={n} type="button" className="link small" onClick={() => jumpToNote(n)} aria-label={`Go to note ${n}`}>
                            Note {n}
                          </button>
                        ))}
                      </span>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </details>
  );
}

// Field-by-field compare of filing text against an official form. Pure.
//
// Text fields: "filled" when the printed label is found and something other than blank-line marks goes with it
// (after it on the same or next line, or on the line above for caption and signature blocks). "blank" when the
// label is found with nothing in the blank. Choice fields: "filled" when any check line has a mark, "blank" when
// the check lines are there with no mark. "could_not_verify" when the form's text is not found at all (the filer
// may not have used the form, or the scan lost it).
import type { Profile } from "../types.js";
import type { ChoiceField, FieldResult, FormDef, FormField, TextField } from "./types.js";

/** Underscores, dots, dashes, empty checkboxes, brackets, and a printed dollar sign mark a blank to fill in. */
const BLANK_MARKS = /[_.,;\-–—\s:$☐□[\]()]+/g;
/** An item number at the start of a line, such as "3." or "10.". */
const ITEM_NUMBER = /^\s*\d{1,2}\.\s*/;
/** A list letter such as "a." or "b." next to a check blank. */
const LIST_LETTER = /(^|[\s_])[a-d]\.(?=[\s_]|$)/gi;

const NOT_FOUND = "This part of the form was not found in the text. Check the original.";

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

function isBlank(s: string): boolean {
  return s.replace(BLANK_MARKS, "") === "";
}

/** The rest of the line after a printed label, or null when the line does not start with it. */
function afterLabel(line: string, labels: string[]): string | null {
  const l = norm(line.replace(ITEM_NUMBER, ""));
  for (const p of labels) {
    const n = norm(p);
    if (l.startsWith(n)) return l.slice(n.length);
  }
  return null;
}

function stripIgnored(s: string, ignore: string[] = []): string {
  let out = norm(s);
  for (const w of ignore) out = out.split(norm(w)).join(" ");
  return out;
}

function compareText(lines: string[], field: TextField, allLabels: string[]): FieldResult["state"] {
  for (let i = 0; i < lines.length; i++) {
    const rest = afterLabel(lines[i]!, field.printed);
    if (rest == null) continue;
    if (field.position === "above") {
      const prev = lines.slice(0, i).reverse().find((l) => l.trim() !== "");
      return prev != null && afterLabel(prev, allLabels) == null && !isBlank(prev) ? "filled" : "blank";
    }
    const own = stripIgnored(rest, field.ignore);
    if (!isBlank(own)) return "filled";
    // A printed blank on the label's own line is where the value goes.
    if (/_{2,}/.test(own)) return "blank";
    // Nothing after the label: the value may be on the next non-empty line, unless that line is another field's label.
    const next = lines.slice(i + 1).find((l) => l.trim() !== "");
    if (next != null && afterLabel(next, allLabels) == null && !isBlank(stripIgnored(next, field.ignore))) return "filled";
    return "blank";
  }
  return "could_not_verify";
}

function compareChoice(lines: string[], field: ChoiceField): FieldResult["state"] {
  let found = false;
  for (const line of lines) {
    const l = norm(line);
    for (const o of field.options) {
      const at = l.indexOf(norm(o));
      if (at < 0) continue;
      found = true;
      // A mark is anything in front of the option text other than blank marks and a list letter.
      if (!isBlank(l.slice(0, at).replace(ITEM_NUMBER, "").replace(LIST_LETTER, "$1"))) return "filled";
    }
  }
  return found ? "blank" : "could_not_verify";
}

function labelsOf(f: FormField): string[] {
  return f.kind === "choice" ? [] : f.printed;
}

export function compareField(lines: string[], field: FormField, allLabels: string[]): FieldResult {
  const state = field.kind === "choice" ? compareChoice(lines, field) : compareText(lines, field, allLabels);
  return { id: field.id, label: field.label, state, reason: state === "could_not_verify" ? NOT_FOUND : null };
}

export function compareForm(text: string, form: FormDef, profile?: Profile): FieldResult[] {
  const lines = text.split(/\r?\n/).filter((l) => !form.footer?.test(l.trim()));
  const allLabels = form.fields.flatMap(labelsOf);
  return form.fields.filter((f) => !profile || !f.applies || f.applies(profile)).map((f) => compareField(lines, f, allLabels));
}

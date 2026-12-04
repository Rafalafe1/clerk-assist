// Blank-field counts per official form, for triage. Pure. Counts only, so they can be kept after the text is purged.
import type { Profile } from "../types.js";
import { compareForm } from "./compare.js";
import { formsFor } from "./registry.js";
import type { FormDef } from "./types.js";

export interface FormBlanks {
  form_id: string;
  title: string;
  count: number;
  rule_ids: string[];
}

/** Forms whose fields were found in the text and that have at least one blank. A form not found counts nothing. */
export function formBlanks(text: string, profile: Profile, forms?: readonly FormDef[]): FormBlanks[] {
  return formsFor(profile, forms).flatMap((form) => {
    const results = compareForm(text, form, profile);
    const count = results.filter((r) => r.state === "blank").length;
    return count ? [{ form_id: form.id, title: form.title, count, rule_ids: form.rule_ids }] : [];
  });
}

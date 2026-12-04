// Official forms in scope for the field-by-field compare.
//
// A form may be added only with its official source URL, its effective or revision date,
// and a verification note saying who checked the field list against the official form and when. Field labels
// come from the official form, never from memory (CLAUDE.md rule 2). Add a form in its own commit.
// TODO(open-questions #7): the client picked PO-0100 first; a person must still confirm its field list.
import type { Profile } from "../types.js";
import { PO_0100 } from "./po-0100.js";
import type { FormDef } from "./types.js";

export const FORMS: readonly FormDef[] = [PO_0100];

export function formsFor(p: Profile, forms: readonly FormDef[] = FORMS): FormDef[] {
  return forms.filter((f) => f.applies(p));
}

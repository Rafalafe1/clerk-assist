// County-specific checklist items, keyed by the 2-digit county code in the case number (Administrative Rule 8).
//
// Empty on purpose. A county item may be added only after its local rule is in seed/rules_corpus.json
// with an official source URL, an effective date, and a verification note, in its own commit (CLAUDE.md rule 2).
// TODO(open-questions #8): the client must say which counties it serves and which local rules apply.
import type { ItemDef } from "./types.js";

export const COUNTY_ITEMS: Readonly<Record<string, readonly ItemDef[]>> = {};

/** County code from the first case number, for example "49" from 49K05-2610-SC-006120. */
export function countyCode(caseNumbers: string[]): string | null {
  const m = /^(\d{2})[A-Z]/.exec(caseNumbers[0] ?? "");
  return m?.[1] ?? null;
}

export function countyItems(code: string | null): readonly ItemDef[] {
  return code ? (COUNTY_ITEMS[code] ?? []) : [];
}

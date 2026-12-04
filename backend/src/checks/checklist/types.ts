// Checklist types. A checklist item says what a rule asks for and what the automatic checks found.
import type { FormDef } from "../forms/types.js";
import type { Finding, Profile } from "../types.js";

export const CHECK_STATES = ["ok", "missing", "could_not_verify"] as const;
export type CheckState = (typeof CHECK_STATES)[number];

export const CHECK_GROUPS = ["Statewide", "Notice of claim", "Protection order", "Letter", "Official form", "County", "Other"] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];

/** A finding with its stored id, so the checklist can point back to it. Unsaved findings use their index. */
export type IdFinding = Finding & { id?: number };

export interface ChecklistContext {
  profile: Profile;
  format: Record<string, unknown> | null;
  text_layer: boolean | null;
  ocr_confidence: number | null;
  findings: IdFinding[];
  /** Filing text, for the official form compare. Left out, no form fields are listed. */
  text?: string | null;
  /** Forms to compare against. Defaults to the registry; tests pass their own. */
  forms?: readonly FormDef[];
}

export interface ItemDef {
  id: string;
  group: CheckGroup;
  label: string;
  /** Rule ids from seed/rules_corpus.json. Never empty. */
  rule_ids: string[];
  applies: (ctx: ChecklistContext) => boolean;
  /** Which findings speak to this item. */
  match: (f: Finding) => boolean;
  /** State when a matching flag is found. Defaults to "missing". */
  flagState?: CheckState;
  /** Optional reason the checks cannot tell, checked before findings. */
  cannotTell?: (ctx: ChecklistContext) => string | null;
}

export interface ChecklistItem {
  id: string;
  group: CheckGroup;
  label: string;
  rule_ids: string[];
  state: CheckState;
  finding_ids: number[];
  reason: string | null;
}

/** Title-based document kind. Same title tests checker.js uses. */
export function kindOf(p: Profile) {
  const t = p.title;
  const answer = /ANSWER/.test(t);
  return {
    notice: /NOTICE OF CLAIM/.test(t),
    answer,
    complaint: /COMPLAINT/.test(t) && !answer,
    pleadingLike: !p.letter && /ANSWER|COMPLAINT|MOTION|RESPONSE/.test(t),
  };
}

export const byCategory =
  (...cats: string[]) =>
  (f: Finding) =>
    cats.includes(f.category);

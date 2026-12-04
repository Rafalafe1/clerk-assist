// Official form definitions for the field-by-field compare.
import type { Profile } from "../types.js";

export const FIELD_STATES = ["filled", "blank", "could_not_verify"] as const;
export type FieldState = (typeof FIELD_STATES)[number];

interface FieldBase {
  id: string;
  /** Plain name shown to the clerk. */
  label: string;
  /** Leave out to check the field on every filing the form applies to. */
  applies?: (p: Profile) => boolean;
}

/** A blank to write in. */
export interface TextField extends FieldBase {
  kind?: "text";
  /** The label as printed on the official form, matched case-insensitively at the start of a line. */
  printed: string[];
  /** "after" (default): the value follows the label. "above": the value is on the line above, as in a caption or signature block. */
  position?: "after" | "above";
  /** Words printed on the form after the blank, for example "years old". Removed before deciding if the blank is empty. */
  ignore?: string[];
}

/** A group of check lines. Filled when any line has a mark in its blank. */
export interface ChoiceField extends FieldBase {
  kind: "choice";
  /** Text printed after each check blank, as on the official form. */
  options: string[];
}

export type FormField = TextField | ChoiceField;

export interface FormDef {
  id: string;
  title: string;
  /** Official source of the blank form. */
  source_url: string;
  /** Revision or effective date of the form, YYYY-MM-DD. */
  effective_date: string;
  /** Who checked the field list against the official form, and when. */
  verification_note: string;
  /** Corpus rule ids that require or adopt the form. Never empty. */
  rule_ids: string[];
  applies: (p: Profile) => boolean;
  /** Page footer and page number lines printed on the form. Skipped so a footer never reads as a value. */
  footer?: RegExp;
  fields: FormField[];
}

export interface FieldResult {
  id: string;
  label: string;
  state: FieldState;
  reason: string | null;
}

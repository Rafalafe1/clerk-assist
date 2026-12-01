// UI copy. Plain language, sentence case.

export const GROUPS: [string, string][] = [
  ["REJECT_PERMITTED", "Rejection permitted"],
  ["FLAG", "Missing information"],
  ["FLAG_UNVERIFIED_CITATION", "Citations that could not be verified"],
  ["ASK", "Ask the filer"],
  ["DECLINE_ADVICE", "Advice requests: do not answer"],
  ["FLAG_BREVITY", "Hard to follow"],
  ["INGEST_OCR", "Scanned document"],
  ["INFO_ONLY", "Information you can share"],
  ["PASS_CITATION", "Citations checked"],
  ["DO_NOT_FLAG", "Left for the judge"],
];

export const MARK: Record<string, string> = {
  FLAG: "m-missing",
  REJECT_PERMITTED: "m-missing",
  FLAG_UNVERIFIED_CITATION: "m-cite",
  FLAG_BREVITY: "m-wordy",
  ASK: "m-ask",
  DECLINE_ADVICE: "m-advice",
  INFO_ONLY: "m-info",
  INGEST_OCR: "m-info",
  PASS_CITATION: "m-ok",
  DO_NOT_FLAG: "m-judge",
};

/** Highlight priority when spans overlap: earlier wins. */
export const PRIORITY = ["FLAG", "REJECT_PERMITTED", "FLAG_UNVERIFIED_CITATION", "DECLINE_ADVICE", "ASK", "FLAG_BREVITY", "INFO_ONLY", "PASS_CITATION", "DO_NOT_FLAG"];

const CATS: Record<string, string> = {
  confidential_info: "Confidential information",
  case_number: "Case number",
  which_case: "Which case",
  case_type: "Case type",
  caption: "Caption",
  paragraph_numbering: "Numbered paragraphs",
  certificate_of_service: "Certificate of service",
  signature: "Signature",
  contact_info: "Contact information",
  missing_attachment: "Missing attachment",
  missing_statement: "Missing statement",
  hearing_date: "Hearing date",
  jurisdiction_limit: "Small claims limit",
  clerk_assistance: "Clerk help",
  representation: "Who may appear",
  venue: "Township",
  not_required: "Not required",
  clerk_action_item: "Clerk action",
  nature_of_document: "What is this document",
  official_form: "Official forms",
  advice_request: "Advice request",
  brevity: "Long sentence",
  citation: "Citation",
  citation_unverified: "Citation",
  format_counsel: "Format (attorney filing)",
  fee: "Filing fee",
  ingestion: "Text layer",
  other: "Other",
};
export const catLabel = (c: string) => CATS[c] ?? c.replace(/_/g, " ");

export const STATUS_LABEL: Record<string, string> = {
  new: "New",
  in_review: "In review",
  processed: "Processed",
  returned_for_correction: "Returned for correction",
  rejected: "Rejected",
};

export const BAND_LABEL: Record<string, string> = {
  now: "Needs attention now",
  review: "Needs review",
  complete: "No problems found by checks",
};

const LANGS: Record<string, string> = {
  eng: "English",
  spa: "Spanish",
  vie: "Vietnamese",
  cmn: "Mandarin",
  pol: "Polish",
  kor: "Korean",
  arb: "Arabic",
  fra: "French",
  por: "Portuguese",
  rus: "Russian",
  deu: "German",
  hat: "Haitian Creole",
};
export const langLabel = (l: string | null) => (l ? (LANGS[l] ?? l) : "Unknown");

export const MT_BANNER = "Machine translation for clerk review only. Not a certified translation. Do not file it.";

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const ERRORS: Record<string, string> = {
  ocr_unavailable: "This looks like a scan or image. OCR is off on this site, so the text could not be read.",
  ocr_failed: "The scan could not be read.",
  unreadable_pdf: "The PDF could not be opened.",
  unsupported_type: "This file type is not supported.",
  interrupted: "Checking stopped when the server restarted. Check it again.",
  pipeline_failed: "The checks could not finish.",
};
export const errorLabel = (code: string | null) => (code ? (ERRORS[code] ?? code.replace(/_/g, " ")) : "Unknown error");

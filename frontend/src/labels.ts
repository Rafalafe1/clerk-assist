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

/**
 * How soon a note needs the clerk's eye. A display aid only: it never changes queue order
 * (triage weights live in backend/src/triage/config.ts) and never says what to decide.
 */
export type Severity = "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["high", "medium", "low", "info"];
export const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low", info: "Info" };
export const SEVERITY_HELP: Record<Severity, string> = {
  high: "Look at this first: a rejection ground, exposed confidential information, or a request for legal advice.",
  medium: "Missing information or a citation that could not be verified.",
  low: "Worth a look: a hard-to-follow sentence or scanned text.",
  info: "For your information. Nothing is missing.",
};
const BEHAVIOR_SEVERITY: Record<string, Severity> = {
  REJECT_PERMITTED: "high",
  DECLINE_ADVICE: "high",
  FLAG: "medium",
  FLAG_UNVERIFIED_CITATION: "medium",
  ASK: "medium",
  FLAG_BREVITY: "low",
  INGEST_OCR: "low",
  INFO_ONLY: "info",
  PASS_CITATION: "info",
  DO_NOT_FLAG: "info",
};
/** Categories that raise a note to high, whatever group it is in. */
const HIGH_CATEGORIES = new Set(["confidential_info", "fee"]);
export function severityOf(f: { behavior: string; category: string }): Severity {
  if (HIGH_CATEGORIES.has(f.category) && f.behavior !== "PASS_CITATION" && f.behavior !== "DO_NOT_FLAG" && f.behavior !== "INFO_ONLY") return "high";
  return BEHAVIOR_SEVERITY[f.behavior] ?? "info";
}
/** The group's severity is the highest of its notes. */
export function groupSeverity(items: { behavior: string; category: string }[]): Severity {
  return SEVERITIES.find((s) => items.some((i) => severityOf(i) === s)) ?? "info";
}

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

/** Tooltip help text. Plain language for a busy clerk. Says what something means, never what to decide. */
export const HELP = {
  priority:
    "Rank comes from a priority score. Points are added for problems the automatic rule checks found, such as missing information or exposed confidential items, and for waiting time. AI notes never add points. Protection orders are pinned first.",
  band: "Bands group the queue: Needs attention now, Needs review, and No problems found by checks. A band is a sorting aid, not a decision.",
  bands: {
    now: "High priority score, or a protection order. Look at these first.",
    review: "The checks found something worth a look.",
    complete: "The automatic checks found nothing to flag. You still make the final call.",
  } as Record<string, string>,
  tr88: "Trial Rule 88(A)(1) lists the only grounds on which a clerk may reject an e-filed document: unpaid fee with no waiver order, the wrong case management system, or the filer asked for rejection. Clerk Assist never rejects on its own.",
  status: "Your decision on this filing. Every change is saved in the History tab with your name and the time.",
  sort: "Priority puts the highest score first. Oldest first and Newest first sort by time received.",
  mt: "A computer made this English version so you can check the filing for completeness. It may contain errors. It is not a certified translation and must not be filed.",
  ruleCheck: "Found by a fixed rule check. Each note cites a rule from the Indiana rules list.",
  aiNote: "Suggested by AI. It may be wrong. Read the filing yourself before acting on it. AI notes never change the queue order.",
  filerType: "Who filed the document: a person without a lawyer, an attorney, or a non-attorney representing a business.",
  method: "How the document reached the court: e-filed, or on paper.",
  fee: "Whether the filing fee was paid, waived by court order, or not required.",
};

export const sourceLabel = (source: string): { text: string; ai: boolean } =>
  source === "AI judgment" ? { text: "AI suggestion, clerk review required", ai: true } : { text: "Rule check", ai: false };

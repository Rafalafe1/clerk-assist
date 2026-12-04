// Placeholders for text sent to an outside AI service (CLAUDE.md rule 6). Pure functions.
// Social Security numbers and complete account numbers become [[PII0]], [[PII1]], ... and never leave the machine.
// Other exact tokens (case numbers, phone numbers, emails, web links, dollar amounts, numeric dates) become [[P0]], ...
// so translation cannot alter them. restore() puts every original back.

export interface Protected {
  text: string;
  /** Placeholder to original text. */
  tokens: Map<string, string>;
  /** How many [[PII]] placeholders were made. Count only; never the values. */
  piiCount: number;
}

// Masks more than the checker flags: masking too much is safe, masking too little leaks.
const PII: RegExp[] = [
  /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, // SSN with dashes or spaces
  /\b(?:\d{4}[ -]){3}\d{4}\b/g, // card-style account number
  /\b\d{9,19}\b/g, // SSN without separators, or a complete account number
];

const OTHER: RegExp[] = [
  /\b\d{2}[A-Z]\d{2}-\d{4}-[A-Z]{2}-\d{1,6}\b/g, // Indiana case number (Administrative Rule 8)
  /\bhttps?:\/\/[^\s)\]]+/gi,
  /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g,
  /(?:\(\d{3}\)\s?|\b\d{3}[-.])\d{3}[-.]\d{4}\b/g, // phone
  /\$\s?\d[\d,]*(?:\.\d{2})?/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, // numeric date
];

const PLACEHOLDER = /\[\[(?:PII|P)\d+\]\]/g;

function replaceAll(text: string, patterns: RegExp[], prefix: string, tokens: Map<string, string>, start: number): { text: string; next: number } {
  let n = start;
  let out = text;
  for (const re of patterns) {
    out = out.replace(new RegExp(re.source, re.flags), (m) => {
      const key = `[[${prefix}${n++}]]`;
      tokens.set(key, m);
      return key;
    });
  }
  return { text: out, next: n };
}

/** Mask only SSNs and complete account numbers. Used for the AI review pass, which needs the rest of the text as is. */
export function maskPii(text: string): Protected {
  const tokens = new Map<string, string>();
  const r = replaceAll(text, PII, "PII", tokens, 0);
  return { text: r.text, tokens, piiCount: r.next };
}

/** Mask PII and every other exact token. Used for translation. */
export function protect(text: string): Protected {
  const tokens = new Map<string, string>();
  const a = replaceAll(text, PII, "PII", tokens, 0);
  const b = replaceAll(a.text, OTHER, "P", tokens, 0);
  return { text: b.text, tokens, piiCount: a.next };
}

/** Put the originals back. Unknown placeholders are left as written. */
export function restore(text: string, tokens: Map<string, string>): string {
  return text.replace(PLACEHOLDER, (m) => tokens.get(m) ?? m);
}

/** True when every placeholder appears exactly once and nothing new was invented. */
export function placeholdersIntact(output: string, tokens: Map<string, string>): boolean {
  const seen = output.match(PLACEHOLDER) ?? [];
  if (seen.length !== tokens.size) return false;
  const set = new Set(seen);
  return set.size === tokens.size && [...tokens.keys()].every((k) => set.has(k));
}

/** Last line of defense before any outside call: no SSN- or account-shaped number may remain. */
export function assertNoPii(text: string): void {
  for (const re of PII) if (new RegExp(re.source, re.flags.replace("g", "")).test(text)) throw new Error("pii_not_masked");
}

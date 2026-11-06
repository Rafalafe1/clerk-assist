// Logger that never prints filing text (CLAUDE.md rule 5).
// Only numbers, booleans, null, and short id-like strings pass. Anything else is replaced.

export type LogValue = number | boolean | null | undefined | string;

const SAFE_STRING = /^[A-Za-z0-9_.:/-]{0,64}$/;
export const REDACTED = "[redacted]";

type Sink = (line: string) => void;
let sink: Sink = (line) => process.stdout.write(line + "\n");

export function setLogSink(s: Sink): void {
  sink = s;
}

export function scrub(fields: Record<string, LogValue>): Record<string, LogValue> {
  const out: Record<string, LogValue> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!SAFE_STRING.test(k)) continue;
    out[k] = typeof v === "string" && !SAFE_STRING.test(v) ? REDACTED : v;
  }
  return out;
}

export function log(event: string, fields: Record<string, LogValue> = {}): void {
  sink(JSON.stringify({ at: new Date().toISOString(), event: SAFE_STRING.test(event) ? event : REDACTED, ...scrub(fields) }));
}

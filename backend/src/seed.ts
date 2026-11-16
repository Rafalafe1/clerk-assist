import fs from "node:fs";
import { z } from "zod";
import { dataFile } from "./paths.js";
import { EnvelopeSchema, ExpectedSchema, FormatSchema } from "./checks/types.js";

export const SeedFilingSchema = z.object({
  id: z.string(),
  case_type: z.string(),
  case_type_label: z.string().optional(),
  title: z.string(),
  county: z.string().optional(),
  court: z.string().optional(),
  case_number: z.string().nullable().optional(),
  stage: z.string().optional(),
  filer_type: z.string(),
  method: z.string(),
  envelope: EnvelopeSchema,
  format: FormatSchema.nullable().optional(),
  text_layer: z.boolean().nullable().optional(),
  files: z.record(z.string(), z.string()).optional(),
  synthetic: z.literal(true),
  text: z.string(),
  expected: z.array(ExpectedSchema).default([]),
});
export type SeedFiling = z.infer<typeof SeedFilingSchema>;

export function parseJsonl(raw: string): SeedFiling[] {
  return raw
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => SeedFilingSchema.parse(JSON.parse(l)));
}

export function loadSeedFilings(): SeedFiling[] {
  return parseJsonl(fs.readFileSync(dataFile([new URL("../../seed/filings.jsonl", import.meta.url), new URL("../seed-data/filings.jsonl", import.meta.url)], "seed/filings.jsonl"), "utf8"));
}

export function metaOf(f: SeedFiling) {
  return { filer_type: f.filer_type, method: f.method, envelope: f.envelope, format: f.format, text_layer: f.text_layer };
}

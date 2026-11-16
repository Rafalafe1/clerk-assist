import fs from "node:fs";
import { z } from "zod";
import { dataFile } from "./paths.js";

export const RuleSchema = z.object({
  id: z.string().min(1),
  cite: z.string().min(1),
  effective: z.string().min(1),
  summary: z.string().min(1),
  url: z.string().url(),
  verification: z.string().min(1),
  checked: z.string().optional(),
});
export type Rule = z.infer<typeof RuleSchema>;

let cache: Rule[] | null = null;

export function loadRules(): Rule[] {
  if (!cache) {
    const raw: unknown = JSON.parse(fs.readFileSync(dataFile([new URL("../../seed/rules_corpus.json", import.meta.url), new URL("../seed-data/rules_corpus.json", import.meta.url)], "seed/rules_corpus.json"), "utf8"));
    cache = z.array(RuleSchema).parse(raw);
  }
  return cache;
}

export function ruleIds(): string[] {
  return loadRules().map((r) => r.id);
}

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SEED_DIR } from "./paths.js";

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
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(SEED_DIR, "rules_corpus.json"), "utf8"));
    cache = z.array(RuleSchema).parse(raw);
  }
  return cache;
}

export function ruleIds(): string[] {
  return loadRules().map((r) => r.id);
}

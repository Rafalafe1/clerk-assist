// Builds the per-filing checklist from the checker's profile and findings. Pure; adds no new checks.
import { LOW_OCR_CONFIDENCE } from "../../triage/config.js";
import { COMMON_ITEMS } from "./common.js";
import { countyCode, countyItems } from "./county.js";
import { LETTER_ITEMS } from "./letter.js";
import { NOTICE_ITEMS } from "./notice-of-claim.js";
import { PROTECTION_ORDER_ITEMS } from "./protection-order.js";
import type { ChecklistContext, ChecklistItem, ItemDef } from "./types.js";

export * from "./types.js";

const FLAGS = ["FLAG", "FLAG_UNVERIFIED_CITATION"];
/** Findings that say something may be missing or needs asking. Advisory and action notes are not checklist items. */
const OPEN = [...FLAGS, "ASK"];
const NOT_ITEMS = ["clerk_action_item", "brevity"];

export const STATEWIDE_ITEMS: readonly ItemDef[] = [...COMMON_ITEMS, ...NOTICE_ITEMS, ...PROTECTION_ORDER_ITEMS, ...LETTER_ITEMS];

function lowText(ctx: ChecklistContext): boolean {
  return ctx.text_layer === false && (ctx.ocr_confidence == null || ctx.ocr_confidence < LOW_OCR_CONFIDENCE);
}

const humanize = (s: string) => s.replace(/_/g, " ");

export function buildChecklist(ctx: ChecklistContext): ChecklistItem[] {
  const defs = [...STATEWIDE_ITEMS, ...countyItems(countyCode(ctx.profile.case_numbers))].filter((d) => d.applies(ctx));
  const all = ctx.findings.map((f, i) => ({ ...f, id: f.id ?? i }));
  const open = all.filter((f) => OPEN.includes(f.behavior) && !NOT_ITEMS.includes(f.category));
  const covered = new Set<number>();
  const low = lowText(ctx);

  const items: ChecklistItem[] = defs.map((d) => {
    const hits = open.filter((f) => d.match(f));
    hits.forEach((f) => covered.add(f.id));
    const base = { id: d.id, group: d.group, label: d.label, finding_ids: hits.map((f) => f.id) };
    const rules = [...new Set([...d.rule_ids, ...hits.flatMap((f) => f.rule_ids)])];
    if (hits.some((f) => FLAGS.includes(f.behavior))) return { ...base, rule_ids: rules, state: d.flagState ?? "missing", reason: null };
    if (hits.length) return { ...base, rule_ids: rules, state: "could_not_verify", reason: "The checks have a question for the filer." };
    const why = d.cannotTell?.(ctx) ?? (low ? "The text came from a scan with low or no OCR confidence. Check the original." : null);
    if (why) return { ...base, rule_ids: rules, state: "could_not_verify", reason: why };
    return { ...base, rule_ids: rules, state: "ok", reason: null };
  });

  // Anything the checks raised that no item covers still shows, so the checklist never hides a problem.
  for (const f of open) {
    if (covered.has(f.id) || !f.rule_ids.length) continue;
    items.push({
      id: `other_${f.category}_${f.id}`,
      group: "Other",
      label: `Other check: ${humanize(f.category)}`,
      rule_ids: f.rule_ids,
      state: FLAGS.includes(f.behavior) ? "missing" : "could_not_verify",
      finding_ids: [f.id],
      reason: null,
    });
  }
  return items;
}

/** Convenience for tests and the eval: give raw checker findings stable ids. */
export function withIds<T extends object>(findings: T[]): (T & { id: number })[] {
  return findings.map((f, i) => ({ ...f, id: i }));
}

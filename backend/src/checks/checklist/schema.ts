// zod schema for a checklist item. Kept apart from types.ts so the browser demo does not bundle zod.
import { z } from "zod";
import { CHECK_GROUPS, CHECK_STATES, type ChecklistItem } from "./types.js";

export const ChecklistItemSchema: z.ZodType<ChecklistItem> = z.object({
  id: z.string(),
  group: z.enum(CHECK_GROUPS),
  label: z.string(),
  rule_ids: z.array(z.string()).min(1),
  state: z.enum(CHECK_STATES),
  finding_ids: z.array(z.number()),
  reason: z.string().nullable(),
});

// Protection order petitions (IC 34-26-5-3).
import type { ItemDef } from "./types.js";

export const PROTECTION_ORDER_ITEMS: ItemDef[] = [
  {
    id: "po_official_form",
    group: "Protection order",
    label: "Filed on the official protection order forms",
    rule_ids: ["IC34265"],
    applies: (c) => c.profile.protection_order,
    match: (f) => f.category === "official_form",
  },
  {
    id: "po_other_cases",
    group: "Protection order",
    label: "Lists other civil or criminal cases involving either party or a child",
    rule_ids: ["IC34265"],
    applies: (c) => c.profile.protection_order,
    match: (f) => f.category === "missing_statement" && f.clerk_note.includes("34-26-5-3"),
  },
];

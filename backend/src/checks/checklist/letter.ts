// Letters to the judge with no pleading title.
import { byCategory, type ItemDef } from "./types.js";

export const LETTER_ITEMS: ItemDef[] = [
  {
    id: "letter_request",
    group: "Letter",
    label: "Says what the filer is asking for and which case",
    rule_ids: ["IOCSFILING"],
    applies: (c) => c.profile.letter,
    match: byCategory("nature_of_document"),
  },
];

// Small claims notice of claim: required contents under S.C. 2(B) and representation under S.C. 8(C).
import type { Finding } from "../types.js";
import { byCategory, kindOf, type ItemDef } from "./types.js";

const isNotice: ItemDef["applies"] = (c) => kindOf(c.profile).notice;

/** checker.js names the subdivision in each missing-statement note, for example "(S.C. 2(B)(9))". */
const statement = (sub: string) => (f: Finding) => f.category === "missing_statement" && f.clerk_note.includes(`2(B)(${sub})`);

export const NOTICE_ITEMS: ItemDef[] = [
  {
    id: "sc_plaintiff_contact",
    group: "Notice of claim",
    label: "Plaintiff's phone and email (or an email exemption)",
    rule_ids: ["SC2"],
    applies: isNotice,
    match: byCategory("contact_info"),
  },
  {
    id: "sc_hearing_date",
    group: "Notice of claim",
    label: "Hearing date and time",
    rule_ids: ["SC2"],
    applies: isNotice,
    match: byCategory("hearing_date"),
  },
  { id: "sc_b5", group: "Notice of claim", label: "Statement on who may represent the parties (S.C. 2(B)(5))", rule_ids: ["SC2"], applies: isNotice, match: statement("5") },
  { id: "sc_b6", group: "Notice of claim", label: "Instruction to bring documents to the trial (S.C. 2(B)(6))", rule_ids: ["SC2"], applies: isNotice, match: statement("6") },
  { id: "sc_b9", group: "Notice of claim", label: "Default judgment warning (S.C. 2(B)(9))", rule_ids: ["SC2"], applies: isNotice, match: statement("9") },
  { id: "sc_b10", group: "Notice of claim", label: "Jury trial right and the 10-day deadline (S.C. 2(B)(10))", rule_ids: ["SC2"], applies: isNotice, match: statement("10") },
  { id: "sc_b11", group: "Notice of claim", label: "Sanctions statement for designated employees (S.C. 2(B)(11))", rule_ids: ["SC2"], applies: isNotice, match: statement("11") },
  {
    id: "sc_representation",
    group: "Notice of claim",
    label: "Plaintiff appears through someone S.C. 8(C) allows",
    rule_ids: ["SC8C"],
    applies: isNotice,
    match: byCategory("representation"),
  },
];

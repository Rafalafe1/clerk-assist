// Filing fee status for the top of the filing view. Pure: reads only the envelope and filing method.
import type { Envelope } from "./types.js";

export type FeeState = "paid" | "waived" | "not_required" | "not_paid" | "unknown";

export interface FeeStatus {
  state: FeeState;
  label: string;
  /**
   * True only when the unpaid fee is a TR 88(A)(1)(a) rejection ground (e-filed, no waiver order).
   * TODO(open-questions #13): case type is not read here, so a protection order petition with a
   * fee-required envelope can show the ground. No corpus rule covers the protection order fee yet.
   */
  tr88_ground: boolean;
  rule_ids: string[];
}

const RULES = ["TR88"];

export function feeStatus(env: Envelope, method: string | null | undefined): FeeStatus {
  if (env.fee_required === false) return { state: "not_required", label: "No filing fee required", tr88_ground: false, rule_ids: RULES };
  if (env.fee_waiver_order === true) return { state: "waived", label: "Fee waiver order on file", tr88_ground: false, rule_ids: RULES };
  if (env.fee_paid === true) return { state: "paid", label: "Fee paid", tr88_ground: false, rule_ids: RULES };
  if (env.fee_paid === false) {
    // Same test as checker.js: the TR 88 ground applies to e-filed documents only.
    const ground = env.fee_required === true && /^e-filed/.test(method ?? "");
    return {
      state: "not_paid",
      label: ground ? "Fee not paid and no fee waiver order (TR 88(A)(1)(a) ground)" : "Fee not paid",
      tr88_ground: ground,
      rule_ids: RULES,
    };
  }
  return { state: "unknown", label: "Fee status not in the filing envelope", tr88_ground: false, rule_ids: RULES };
}

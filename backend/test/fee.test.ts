import { describe, expect, it } from "vitest";
import { feeStatus } from "../src/checks/fee.js";
import { loadRules } from "../src/rules.js";

describe("feeStatus", () => {
  it("reads paid", () => {
    expect(feeStatus({ fee_required: true, fee_paid: true, fee_waiver_order: false }, "e-filed").state).toBe("paid");
  });

  it("reads a waiver order before payment", () => {
    const s = feeStatus({ fee_required: true, fee_paid: false, fee_waiver_order: true }, "e-filed");
    expect(s.state).toBe("waived");
    expect(s.tr88_ground).toBe(false);
  });

  it("reads no fee required", () => {
    expect(feeStatus({ fee_required: false, fee_paid: true }, "e-filed").state).toBe("not_required");
  });

  it("marks an unpaid e-filed fee as a TR 88 ground", () => {
    const s = feeStatus({ fee_required: true, fee_paid: false, fee_waiver_order: false }, "e-filed");
    expect(s).toMatchObject({ state: "not_paid", tr88_ground: true });
    expect(s.label).toContain("TR 88(A)(1)(a)");
  });

  it("does not call an unpaid paper filing a TR 88 ground", () => {
    const s = feeStatus({ fee_required: true, fee_paid: false, fee_waiver_order: false }, "paper");
    expect(s).toMatchObject({ state: "not_paid", tr88_ground: false, label: "Fee not paid" });
  });

  it("says when the envelope has no fee data", () => {
    expect(feeStatus({}, "e-filed").state).toBe("unknown");
    expect(feeStatus({ fee_required: true, fee_paid: null }, "e-filed").state).toBe("unknown");
  });

  it("cites only rules in the corpus", () => {
    const ids = new Set(loadRules().map((r) => r.id));
    for (const env of [{}, { fee_paid: true }, { fee_paid: false, fee_required: true }])
      for (const id of feeStatus(env, "e-filed").rule_ids) expect(ids.has(id)).toBe(true);
  });
});

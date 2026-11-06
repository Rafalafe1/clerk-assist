import { describe, expect, it } from "vitest";
import { detectLanguage, detectSegments } from "../src/language/detect.js";
import { compareQueue, scoreFiling, type TriageInput } from "../src/triage/score.js";

const base: TriageInput = {
  findings: [],
  profile: { protection_order: false },
  tr88: { reject: false, reason: "" },
  textLayer: true,
  ocrConfidence: null,
  translated: false,
  translationIncomplete: false,
  receivedAt: "2026-11-06T00:00:00Z",
  now: new Date("2026-11-06T12:00:00Z"),
  cites: {},
};
const flag = (category: string) => ({ behavior: "FLAG", category, start: null, end: null, rule_ids: [], clerk_note: "", share_note: "", source: "" });

describe("triage scoring", () => {
  it("scores a clean filing 0 in Looks complete", () => {
    const t = scoreFiling(base);
    expect(t).toMatchObject({ score: 0, band: "complete", pin: null });
  });

  it("caps each signal", () => {
    const t = scoreFiling({ ...base, findings: Array.from({ length: 10 }, () => flag("caption")) });
    expect(t.score).toBe(40);
  });

  it("adds waiting time, 2 points a day, capped at 20", () => {
    expect(scoreFiling({ ...base, receivedAt: "2026-11-03T12:00:00Z" }).score).toBe(6);
    expect(scoreFiling({ ...base, receivedAt: "2026-09-01T00:00:00Z" }).score).toBe(20);
  });

  it("raises priority for incomplete translation and never lowers it", () => {
    expect(scoreFiling({ ...base, translationIncomplete: true }).score).toBeGreaterThan(scoreFiling(base).score);
  });

  it("raises priority for low OCR confidence", () => {
    expect(scoreFiling({ ...base, ocrConfidence: 60 }).score).toBe(6);
    expect(scoreFiling({ ...base, ocrConfidence: 95 }).score).toBe(0);
  });

  it("pins protection orders, and the pin can be turned off", () => {
    expect(scoreFiling({ ...base, profile: { protection_order: true } }).pin).toBeTruthy();
    expect(scoreFiling({ ...base, profile: { protection_order: true }, pinProtectionOrders: false }).pin).toBeNull();
  });

  it("sorts pinned, then band, then score, then oldest", () => {
    const row = (id: string, score: number, band: "now" | "review" | "complete", received_at: string, pin: string | null = null) => ({
      id,
      triage: { score, band, pin },
      received_at,
    });
    const rows = [
      row("old-clean", 0, "complete", "2026-11-01T00:00:00Z"),
      row("new-clean", 0, "complete", "2026-11-05T00:00:00Z"),
      row("review", 20, "review", "2026-11-05T00:00:00Z"),
      row("now", 45, "now", "2026-11-05T00:00:00Z"),
      row("pinned", 0, "complete", "2026-11-05T00:00:00Z", "pin"),
    ];
    expect(rows.sort(compareQueue).map((r) => r.id)).toEqual(["pinned", "now", "review", "old-clean", "new-clean"]);
  });
});

describe("language detection", () => {
  it("detects Spanish and Vietnamese documents", () => {
    expect(detectLanguage("El demandante solicita la posesión del inmueble y una sentencia por la renta que no se ha pagado.").lang).toBe("spa");
    expect(detectLanguage("Nguyên đơn yêu cầu tòa án ra phán quyết về tiền thuê nhà chưa trả và quyền chiếm hữu căn hộ.").lang).toBe("vie");
  });

  it("finds a Spanish answer inside an English form", () => {
    const t = "NOTICE OF CLAIM\nEl demandante solicita la posesión del inmueble y una sentencia por la renta que no se ha pagado.\nThe plaintiff asks for possession of the premises and a judgment for the rent.";
    expect(detectSegments(t, "eng").map((s) => s.lang)).toEqual(["eng", "spa", "eng"]);
  });

  it("does not mistake names and addresses for another language", () => {
    const t = "MARCUS T. BELL, et al., Defendants.\nFairbanks & Oyelaran Collections Law, P.C.\nEmail: gfairbanks@example.com";
    expect(detectSegments(t, "eng").every((s) => s.lang === "eng")).toBe(true);
  });
});

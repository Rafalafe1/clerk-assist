// Masking before outside calls (CLAUDE.md rule 6). All numbers here are synthetic.
import { describe, expect, it } from "vitest";
import { assertNoPii, maskPii, placeholdersIntact, protect, restore } from "../src/language/protect.js";

const SAMPLE = [
  "Numero de seguro social 123-45-6789 y 987 65 4321 y 111223333.",
  "Cuenta 4111 1111 1111 1111 y 000123456789012.",
  "Caso 49D01-2611-SC-001234, tel (317) 555-0100, correo ana@example.test, https://example.test/x, $1,250.00, 11/06/2026.",
].join("\n");

describe("maskPii", () => {
  it("masks every SSN and complete account number and restores them exactly", () => {
    const p = maskPii(SAMPLE);
    expect(p.piiCount).toBe(5);
    for (const v of ["123-45-6789", "987 65 4321", "111223333", "4111 1111 1111 1111", "000123456789012"]) expect(p.text).not.toContain(v);
    expect(() => assertNoPii(p.text)).not.toThrow();
    expect(restore(p.text, p.tokens)).toBe(SAMPLE);
  });

  it("leaves case numbers and other text alone", () => {
    expect(maskPii(SAMPLE).text).toContain("49D01-2611-SC-001234");
  });
});

describe("protect", () => {
  it("also protects case numbers, phones, emails, links, money, and dates", () => {
    const p = protect(SAMPLE);
    for (const v of ["49D01-2611-SC-001234", "(317) 555-0100", "ana@example.test", "https://example.test/x", "$1,250.00", "11/06/2026"]) expect(p.text).not.toContain(v);
    expect(restore(p.text, p.tokens)).toBe(SAMPLE);
    expect(placeholdersIntact(p.text, p.tokens)).toBe(true);
  });

  it("detects dropped, duplicated, or invented placeholders", () => {
    const p = protect("SSN 123-45-6789 and case 49D01-2611-SC-001234.");
    expect(placeholdersIntact("SSN [[PII0]] and case.", p.tokens)).toBe(false);
    expect(placeholdersIntact("[[PII0]] [[PII0]] [[P0]]", p.tokens)).toBe(false);
    expect(placeholdersIntact("[[PII0]] [[P0]] [[P9]]", p.tokens)).toBe(false);
    expect(placeholdersIntact("[[P0]] y [[PII0]]", p.tokens)).toBe(true);
  });

  it("assertNoPii throws when a number slips through", () => {
    expect(() => assertNoPii("ssn 123-45-6789")).toThrow("pii_not_masked");
  });
});

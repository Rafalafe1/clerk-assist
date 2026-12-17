import { createSign, generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { firebaseVerifier, permittedEmail } from "../src/auth/email-link.js";

const admins = new Set(["owner@example.test"]);

describe("email-link identity verification", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("restricts addresses to the exact Northeastern domain and the named admins", () => {
    expect(permittedEmail("Student@Northeastern.edu", admins)).toBe(true);
    expect(permittedEmail("person@northeastern.edu.example", admins)).toBe(false);
    expect(permittedEmail("person@sub.northeastern.edu", admins)).toBe(false);
    expect(permittedEmail("owner@example.test", admins)).toBe(true);
  });
  it("accepts only a correctly signed, verified identity for the configured project and domain", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ "cache-control": "max-age=300" }), json: async () => ({ key1: publicKey.export({ type: "spki", format: "pem" }) }) }));
    const sign = (payload: Record<string, unknown>) => {
      const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
      const data = `${b64({ alg: "RS256", kid: "key1", typ: "JWT" })}.${b64(payload)}`;
      const signer = createSign("RSA-SHA256"); signer.update(data); signer.end();
      return `${data}.${signer.sign(privateKey).toString("base64url")}`;
    };
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: "https://securetoken.google.com/test-project", aud: "test-project", sub: "synthetic-user", iat: now, exp: now + 600, email: "student@northeastern.edu", email_verified: true };
    const verify = firebaseVerifier("test-project", admins);
    expect(await verify(sign(payload))).toBe("student@northeastern.edu");
    expect(await verify(sign({ ...payload, email_verified: false }))).toBeNull();
    expect(await verify(sign({ ...payload, email: "student@elsewhere.test" }))).toBeNull();
    expect(await verify(sign({ ...payload, aud: "wrong-project" }))).toBeNull();
    expect(await verify(sign({ ...payload, exp: now - 600 }))).toBeNull();
  });
});

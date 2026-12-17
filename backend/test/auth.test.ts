// Sign-in, roles, security headers, and rate limits (production plan phase P1).
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { IAP_HEADER } from "../src/auth/iap.js";
import { authenticate, requireAdmin, type AuthOptions } from "../src/auth/middleware.js";
import { parseAdmins, userFor } from "../src/auth/user.js";
import { createApp } from "../src/create-app.js";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { Store } from "../src/store.js";
import express from "express";

const lines: string[] = [];
setLogSink((l) => lines.push(l));
const store = new Store(":memory:");
const jobs = new Jobs(store, 1);
afterAll(() => store.close());

const admins = parseAdmins(" Admin@Court.example ,second@court.example");
// Fake verifier: "good-<email>" verifies, anything else fails. Real verification is google-auth-library's job.
const verifyIap = async (a: string) => (a.startsWith("good-") ? a.slice(5) : null);
const iap: AuthOptions = { mode: "iap", admins, devEmail: "dev@example.test", verifyIap };
const big = { perMinute: 1000, writesPerMinute: 1000 };

function app(auth: AuthOptions, limits = big) {
  return createApp({ store, jobs, syncJobs: true, auth, limits });
}

describe("user and roles", () => {
  it("parses admins case-insensitively and assigns roles", () => {
    expect(userFor("ADMIN@court.example", admins)).toEqual({ email: "admin@court.example", role: "admin" });
    expect(userFor("clerk@court.example", admins).role).toBe("clerk");
    expect(parseAdmins("").size).toBe(0);
  });
});

describe("IAP mode", () => {
  const a = app(iap);

  it("keeps /api/health open for Cloud Run probes", async () => {
    await request(a).get("/api/health").expect(200);
  });

  it("answers 401 without the IAP header and with a bad one", async () => {
    expect((await request(a).get("/api/queue")).status).toBe(401);
    expect((await request(a).get("/api/queue").set(IAP_HEADER, "forged")).status).toBe(401);
    expect((await request(a).patch("/api/filings/X").send({ status: "processed" })).status).toBe(401);
  });

  it("lets a verified user in and reports who they are", async () => {
    const me = await request(a).get("/api/me").set(IAP_HEADER, "good-clerk@court.example").expect(200);
    expect(me.body).toEqual({ email: "clerk@court.example", role: "clerk", auth_mode: "iap" });
    const admin = await request(a).get("/api/me").set(IAP_HEADER, "good-admin@court.example").expect(200);
    expect(admin.body.role).toBe("admin");
  });

  it("ignores the dev override header", async () => {
    const me = await request(a).get("/api/me").set(IAP_HEADER, "good-clerk@court.example").set("x-dev-user", "admin@court.example");
    expect(me.body.role).toBe("clerk");
  });

  it("fails closed with 503 when no IAP audience is configured", async () => {
    const res = await request(app({ ...iap, verifyIap: undefined })).get("/api/queue").set(IAP_HEADER, "good-admin@court.example");
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("auth_not_configured");
  });

  it("never logs the assertion or the email", () => {
    const joined = lines.join("\n");
    expect(joined).not.toContain("forged");
    expect(joined).not.toContain("court.example");
  });
});

describe("requireAdmin", () => {
  const a = express();
  a.use(authenticate(iap));
  a.post("/x", requireAdmin, (_req, res) => void res.json({ ok: true }));

  it("blocks clerks with 403 and lets admins through", async () => {
    expect((await request(a).post("/x").set(IAP_HEADER, "good-clerk@court.example")).status).toBe(403);
    expect((await request(a).post("/x").set(IAP_HEADER, "good-admin@court.example")).status).toBe(200);
  });
});

describe("public demo mode", () => {
  it("uses an anonymous non-admin user", async () => {
    const me = await request(app({ ...iap, mode: "off" })).get("/api/me").expect(200);
    expect(me.body).toEqual({ email: "demo", role: "clerk", auth_mode: "off" });
  });
});

describe("security headers", () => {
  it("sends a strict CSP, HSTS, nosniff, and no framing", async () => {
    const res = await request(app(iap)).get("/api/health");
    const csp = res.headers["content-security-policy"];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(res.headers["strict-transport-security"]).toContain("max-age=63072000");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("rate limits", () => {
  it("answers 429 after the per-minute limit, per user", async () => {
    const a = app(iap, { perMinute: 3, writesPerMinute: 3 });
    for (let i = 0; i < 3; i++) await request(a).get("/api/me").set(IAP_HEADER, "good-clerk@court.example").expect(200);
    const res = await request(a).get("/api/me").set(IAP_HEADER, "good-clerk@court.example");
    expect(res.status).toBe(429);
    expect(res.body.error).toBe("rate_limited");
    // A different user has their own allowance.
    await request(a).get("/api/me").set(IAP_HEADER, "good-admin@court.example").expect(200);
  });

  it("applies the tighter write limit to POST and PATCH", async () => {
    const a = app(iap, { perMinute: 100, writesPerMinute: 1 });
    const h = [IAP_HEADER, "good-clerk@court.example"] as const;
    expect((await request(a).patch("/api/filings/none").set(...h).send({ status: "processed" })).status).toBe(404);
    expect((await request(a).patch("/api/filings/none").set(...h).send({ status: "processed" })).status).toBe(429);
    await request(a).get("/api/me").set(...h).expect(200);
  });
});

describe("verified email-link mode", () => {
  const auth: AuthOptions = {
    mode: "email_link", admins, devEmail: "dev@example.test",
    verifyEmailToken: async (token) => token === "valid-token" ? "student@northeastern.edu" : null,
  };
  const emailLinks = {
    send: async () => {},
    complete: async (email: string, code: string) => {
      void email;
      return code === "valid-code" ? "valid-token" : "invalid-token";
    },
  };
  const a = createApp({ store, jobs, syncJobs: true, auth, limits: big, emailLinks });
  it("refuses unverified and forged sessions", async () => {
    await request(a).get("/api/queue").expect(401);
    await request(a).get("/api/queue").set("Cookie", "__Host-clerk_session=forged").expect(401);
    await request(a).post("/api/session/send").send({ email: "bad@northeastern.edu.example" }).expect(400);
    await request(a).post("/api/session/send").send({ email: "bad@example.test" }).expect(400);
  });
  it("requires an identity token matching the address before issuing a secure session", async () => {
    await request(a).post("/api/session/complete").send({ email: "other@northeastern.edu", code: "valid-code" }).expect(401);
    const result = await request(a).post("/api/session/complete").send({ email: "student@northeastern.edu", code: "valid-code" }).expect(200);
    expect(String(result.headers["set-cookie"])).toContain("HttpOnly");
    expect(String(result.headers["set-cookie"])).toContain("Secure");
    expect(String(result.headers["set-cookie"])).toContain("SameSite=Strict");
    const me = await request(a).get("/api/me").set("Cookie", "__Host-clerk_session=valid-token").expect(200);
    expect(me.body).toEqual({ email: "student@northeastern.edu", role: "clerk", auth_mode: "email_link" });
  });
});

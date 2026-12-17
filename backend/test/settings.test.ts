// Options settings and API key storage (production plan phase P2).
import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { IAP_HEADER } from "../src/auth/iap.js";
import type { AuthOptions } from "../src/auth/middleware.js";
import { parseAdmins } from "../src/auth/user.js";
import { createApp } from "../src/create-app.js";
import { Jobs } from "../src/jobs.js";
import { setLogSink } from "../src/log.js";
import { decrypt, encrypt, localEncryptedStore, parseEncKey } from "../src/secrets/local-encrypted.js";
import { secretManagerStore, type SecretClient } from "../src/secrets/secret-manager.js";
import { noSecretStore } from "../src/secrets/types.js";
import { defaults, describeChanges, merge } from "../src/settings/schema.js";
import { Settings } from "../src/settings/service.js";
import { Store } from "../src/store.js";

const lines: string[] = [];
setLogSink((l) => lines.push(l));
const KEY = "sk-ant-api03-SYNTHETICtestKEYabc123_xyz9";
const ENC = crypto.randomBytes(32);
const DEFAULTS = defaults({ AI_ENABLED_DEFAULT: "false", TRANSLATION_ENABLED_DEFAULT: "false", TRANSLATE_MODEL: "claude-haiku-5-5", JUDGE_MODEL: "claude-sonnet-5-5" });
const auth: AuthOptions = { mode: "iap", admins: parseAdmins("admin@court.example"), devEmail: "x@example.test", verifyIap: async (a) => (a.startsWith("good-") ? a.slice(5) : null) };
const ADMIN = [IAP_HEADER, "good-admin@court.example"] as const;
const CLERK = [IAP_HEADER, "good-clerk@court.example"] as const;
const stores: Store[] = [];
afterAll(() => stores.forEach((s) => s.close()));

function setup(opts: { publicDemo?: boolean; envKey?: string; secrets?: "local" | "none" } = {}) {
  const store = new Store(":memory:");
  stores.push(store);
  const secrets = opts.secrets === "none" ? noSecretStore : localEncryptedStore(store, ENC);
  const settings = new Settings({ store, secrets, defaults: DEFAULTS, envKey: opts.envKey, publicDemo: !!opts.publicDemo });
  const app = createApp({ store, jobs: new Jobs(store, 1), syncJobs: true, auth, settings, limits: { perMinute: 1000, writesPerMinute: 1000 } });
  return { store, settings, app };
}

describe("encryption at rest", () => {
  it("round-trips and fails on a wrong key or tampering", () => {
    const blob = encrypt(KEY, ENC);
    expect(blob).not.toContain(KEY);
    expect(decrypt(blob, ENC)).toBe(KEY);
    expect(() => decrypt(blob, crypto.randomBytes(32))).toThrow();
    const parts = blob.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decrypt(parts.join(":"), ENC)).toThrow();
  });
  it("needs a 32-byte encryption key", () => {
    expect(() => parseEncKey(Buffer.alloc(16).toString("base64"))).toThrow();
  });
});

describe("settings schema", () => {
  it("falls back to defaults for saved values that no longer validate", () => {
    expect(merge(DEFAULTS, { judge_model: "retired-model", ai_enabled: true }).judge_model).toBe("claude-sonnet-5-5");
    expect(merge(DEFAULTS, { ai_enabled: true }).ai_enabled).toBe(true);
  });
  it("describes changes without secrets", () => {
    expect(describeChanges(DEFAULTS, { ...DEFAULTS, ai_enabled: true })).toEqual(["ai_enabled: false to true"]);
  });
});

describe("settings API", () => {
  it("enables Vertex without an API key but keeps the public demo disabled", async () => {
    const store = new Store(":memory:");
    stores.push(store);
    const options = { store, secrets: noSecretStore, defaults: { ...DEFAULTS, ai_enabled: true, translation_enabled: true }, vertex: true };
    const hosted = new Settings({ ...options, publicDemo: false });
    expect(await hosted.view()).toMatchObject({ ai_available: true, translation_available: true, key_status: { set: false } });
    const demo = new Settings({ ...options, publicDemo: true });
    expect(await demo.view()).toMatchObject({ ai_available: false, translation_available: false });
  });
  it("shows settings to clerks but never the key", async () => {
    const { app } = setup();
    await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY }).expect(200);
    const res = await request(app).get("/api/settings").set(...CLERK).expect(200);
    expect(res.body.can_edit).toBe(false);
    expect(res.body.key_status).toMatchObject({ set: true, last4: "xyz9", source: "settings" });
    expect(JSON.stringify(res.body)).not.toContain("SYNTHETIC");
  });

  it("lets only admins change settings or the key", async () => {
    const { app } = setup();
    expect((await request(app).put("/api/settings").set(...CLERK).send({ ai_enabled: true })).status).toBe(403);
    expect((await request(app).put("/api/settings/api-key").set(...CLERK).send({ key: KEY })).status).toBe(403);
    expect((await request(app).delete("/api/settings/api-key").set(...CLERK)).status).toBe(403);
    expect((await request(app).get("/api/settings/history").set(...CLERK)).status).toBe(403);
    expect((await request(app).get("/api/settings"))).toHaveProperty("status", 401);
  });

  it("turns AI on only when enabled and a key is set, and reports it in health", async () => {
    const { app } = setup();
    let s = (await request(app).put("/api/settings").set(...ADMIN).send({ ai_enabled: true, judge_model: "claude-opus-5-5" }).expect(200)).body;
    expect(s).toMatchObject({ ai_enabled: true, judge_model: "claude-opus-5-5", ai_available: false });
    expect((await request(app).get("/api/health")).body.ai).toBe(false);
    await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY }).expect(200);
    s = (await request(app).get("/api/settings").set(...ADMIN)).body;
    expect(s.ai_available).toBe(true);
    expect((await request(app).get("/api/health")).body.ai).toBe(true);
    await request(app).delete("/api/settings/api-key").set(...ADMIN).expect(200);
    expect((await request(app).get("/api/settings").set(...ADMIN)).body).toMatchObject({ ai_available: false, key_status: { set: false } });
  });

  it("rejects unknown fields, unknown models, and malformed keys without echoing them", async () => {
    const { app } = setup();
    expect((await request(app).put("/api/settings").set(...ADMIN).send({ judge_model: "gpt-x" })).status).toBe(400);
    expect((await request(app).put("/api/settings").set(...ADMIN).send({ triage_weight: 9 })).status).toBe(400);
    const bad = await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: "not-a-real-key-value-1234567" });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toContain("not-a-real-key");
  });

  it("keeps the key encrypted in the database", async () => {
    const { app, store } = setup();
    await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY }).expect(200);
    const dump = JSON.stringify(store.db.prepare("SELECT * FROM settings").all());
    expect(dump).not.toContain("SYNTHETIC");
  });

  it("audits every change by email, with no key material", async () => {
    const { app } = setup();
    await request(app).put("/api/settings").set(...ADMIN).send({ translation_enabled: true }).expect(200);
    await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY }).expect(200);
    await request(app).delete("/api/settings/api-key").set(...ADMIN).expect(200);
    const h = (await request(app).get("/api/settings/history").set(...ADMIN).expect(200)).body as { actor: string; action: string; detail: string | null }[];
    expect(h.map((e) => e.action)).toEqual(["api_key_cleared", "api_key_set", "setting_changed"]);
    expect(h.every((e) => e.actor === "admin@court.example")).toBe(true);
    expect(JSON.stringify(h)).not.toContain("xyz9");
  });

  it("falls back to the server key and says so", async () => {
    const { app, settings } = setup({ envKey: "sk-ant-server-SYNTHETIC-0000abcd" });
    const s = (await request(app).get("/api/settings").set(...ADMIN)).body;
    expect(s.key_status).toEqual({ set: true, last4: "abcd", updated_at: null, source: "server" });
    expect(await settings.apiKey()).toBe("sk-ant-server-SYNTHETIC-0000abcd");
  });

  it("answers 503 when the server has no key storage", async () => {
    const { app } = setup({ secrets: "none" });
    const res = await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("key_storage_not_configured");
  });

  it("keeps the public demo read-only with AI off", async () => {
    const { app, settings, store } = setup({ publicDemo: true, envKey: KEY });
    store.setSetting("app_settings", JSON.stringify({ ai_enabled: true }), "x");
    expect((await request(app).put("/api/settings").set(...ADMIN).send({ ai_enabled: true })).status).toBe(403);
    expect((await request(app).put("/api/settings/api-key").set(...ADMIN).send({ key: KEY })).status).toBe(403);
    const s = (await request(app).get("/api/settings").set(...ADMIN)).body;
    expect(s).toMatchObject({ ai_enabled: false, ai_available: false, read_only: true });
    expect(await settings.apiKey()).toBeNull();
  });

  it("never logs the key", () => {
    expect(lines.join("\n")).not.toContain("SYNTHETIC");
  });
});

describe("Secret Manager store", () => {
  function fakeClient() {
    const versions: { name: string; data: Buffer; state: string; seconds: number }[] = [];
    const client: SecretClient = {
      addSecretVersion: async ({ parent, payload }) => {
        versions.push({ name: `${parent}/versions/${versions.length + 1}`, data: payload.data, state: "ENABLED", seconds: 1764590400 });
      },
      accessSecretVersion: async () => {
        const v = [...versions].reverse().find((x) => x.state === "ENABLED");
        if (!v) throw Object.assign(new Error("NOT_FOUND"), { code: 5 });
        return [{ name: v.name, payload: { data: v.data } }];
      },
      getSecretVersion: async ({ name }) => [{ createTime: { seconds: versions.find((v) => v.name === name)?.seconds ?? 0 } }],
      listSecretVersions: async () => [versions.filter((v) => v.state === "ENABLED").map((v) => ({ name: v.name }))],
      destroySecretVersion: async ({ name }) => {
        const v = versions.find((x) => x.name === name);
        if (v) v.state = "DESTROYED";
      },
    };
    return { client, versions };
  }

  it("adds a version on save, reads the latest, and destroys all on clear", async () => {
    const { client, versions } = fakeClient();
    const s = secretManagerStore("projects/p/secrets/anthropic", client);
    expect(await s.status()).toMatchObject({ set: false });
    await s.set(KEY);
    expect(await s.get()).toBe(KEY);
    expect(await s.status()).toEqual({ set: true, last4: "xyz9", updated_at: "2025-12-01T12:00:00.000Z", source: "settings" });
    await s.set("sk-ant-api03-SECONDsyntheticKEY-9999");
    expect(await s.get()).toBe("sk-ant-api03-SECONDsyntheticKEY-9999");
    await s.clear();
    expect(versions.every((v) => v.state === "DESTROYED")).toBe(true);
    expect(await s.get()).toBeNull();
  });
});

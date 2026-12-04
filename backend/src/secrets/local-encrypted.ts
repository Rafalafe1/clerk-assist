// Local development: the API key is encrypted with AES-256-GCM and kept in the settings table.
// The encryption key (SETTINGS_ENC_KEY) stays in the environment, never in the database.
import crypto from "node:crypto";
import type { Store } from "../store.js";
import { last4, NO_KEY, type SecretStore } from "./types.js";

const ROW = "anthropic_api_key_enc";
const META = "anthropic_api_key_last4";
const AAD = Buffer.from("clerk-assist:anthropic_api_key");

export function parseEncKey(b64: string): Buffer {
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) throw new Error("SETTINGS_ENC_KEY must be 32 bytes, base64");
  return key;
}

export function encrypt(plain: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(AAD);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decrypt(blob: string, key: Buffer): string {
  const [v, iv, tag, ct] = blob.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad_ciphertext");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  d.setAAD(AAD);
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}

export function localEncryptedStore(store: Store, encKey: Buffer, actor: () => string = () => "system"): SecretStore {
  return {
    kind: "local-encrypted",
    async get() {
      const row = store.getSetting(ROW);
      if (!row) return null;
      try {
        return decrypt(row.value, encKey);
      } catch {
        // Wrong SETTINGS_ENC_KEY or tampered row. Treat as no key; the admin can set it again.
        return null;
      }
    },
    async set(value) {
      store.setSetting(ROW, encrypt(value, encKey), actor());
      store.setSetting(META, last4(value), actor());
    },
    async clear() {
      store.deleteSetting(ROW);
      store.deleteSetting(META);
    },
    async status() {
      const row = store.getSetting(ROW);
      const meta = store.getSetting(META);
      if (!row) return NO_KEY;
      return { set: true, last4: meta?.value ?? null, updated_at: row.updated_at, source: "settings" };
    },
  };
}

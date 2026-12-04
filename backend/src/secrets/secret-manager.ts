// Cloud Run: the API key lives in Google Secret Manager. Each save adds a new version; clearing destroys all versions.
// The service account needs roles/secretmanager.secretAccessor and roles/secretmanager.secretVersionManager on this secret.
import { last4, NO_KEY, type KeyStatus, type SecretStore } from "./types.js";

const CACHE_MS = 5 * 60 * 1000;

/** The parts of the client this store uses, so tests can pass a fake. */
export interface SecretClient {
  addSecretVersion(req: { parent: string; payload: { data: Buffer } }): Promise<unknown>;
  accessSecretVersion(req: { name: string }): Promise<[{ name?: string | null; payload?: { data?: Uint8Array | string | null } | null }, ...unknown[]]>;
  getSecretVersion(req: { name: string }): Promise<[{ createTime?: { seconds?: number | string | null } | null }, ...unknown[]]>;
  listSecretVersions(req: { parent: string; filter?: string }): Promise<[{ name?: string | null }[], ...unknown[]]>;
  destroySecretVersion(req: { name: string }): Promise<unknown>;
}

export function secretManagerStore(secret: string, fake?: SecretClient): SecretStore {
  // Loaded on first use so local runs and the demo never load the Google client.
  let clientP: Promise<SecretClient> | null = fake ? Promise.resolve(fake) : null;
  const getClient = () =>
    (clientP ??= import("@google-cloud/secret-manager").then((m) => new m.SecretManagerServiceClient() as unknown as SecretClient));
  let cache: { at: number; value: string | null; status: KeyStatus } | null = null;

  async function load() {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache;
    try {
      const client = await getClient();
      const [v] = await client.accessSecretVersion({ name: `${secret}/versions/latest` });
      const data = v.payload?.data;
      const value = data ? Buffer.from(data as Uint8Array).toString("utf8") : null;
      let updated_at: string | null = null;
      if (v.name) {
        const [meta] = await client.getSecretVersion({ name: v.name });
        const secs = Number(meta.createTime?.seconds ?? 0);
        updated_at = secs ? new Date(secs * 1000).toISOString() : null;
      }
      cache = { at: Date.now(), value, status: value ? { set: true, last4: last4(value), updated_at, source: "settings" } : NO_KEY };
    } catch {
      // No enabled version yet (NOT_FOUND / FAILED_PRECONDITION) or no access. Never log the error text.
      cache = { at: Date.now(), value: null, status: NO_KEY };
    }
    return cache;
  }

  return {
    kind: "secret-manager",
    get: async () => (await load()).value,
    async set(value) {
      const client = await getClient();
      await client.addSecretVersion({ parent: secret, payload: { data: Buffer.from(value, "utf8") } });
      cache = null;
    },
    async clear() {
      const client = await getClient();
      const [versions] = await client.listSecretVersions({ parent: secret, filter: "state:ENABLED" });
      for (const v of versions) if (v.name) await client.destroySecretVersion({ name: v.name });
      cache = null;
    },
    status: async () => (await load()).status,
  };
}

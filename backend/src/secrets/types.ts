// Where the Anthropic API key is kept. The key is write-only from the browser's point of view:
// it can be set, cleared, and described (last 4 characters, when it was set), never read back.

export interface KeyStatus {
  set: boolean;
  /** Last 4 characters, so an admin can tell which key is in use. */
  last4: string | null;
  updated_at: string | null;
  /** "settings": saved through Options. "server": the ANTHROPIC_API_KEY environment variable. */
  source: "settings" | "server" | null;
}

export interface SecretStore {
  /** "secret-manager", "local-encrypted", or "none" (no place to save a key). */
  readonly kind: "secret-manager" | "local-encrypted" | "none";
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  clear(): Promise<void>;
  status(): Promise<KeyStatus>;
}

export const NO_KEY: KeyStatus = { set: false, last4: null, updated_at: null, source: null };

export function last4(key: string): string {
  return key.slice(-4);
}

export class SecretStoreUnavailable extends Error {
  constructor() {
    super("secret_store_not_configured");
  }
}

/** No place to save a key on this server. Reads return nothing; writes fail. */
export const noSecretStore: SecretStore = {
  kind: "none",
  get: async () => null,
  set: async () => {
    throw new SecretStoreUnavailable();
  },
  clear: async () => {},
  status: async () => NO_KEY,
};

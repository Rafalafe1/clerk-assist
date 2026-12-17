// Builds the Settings service from config: Secret Manager on Cloud Run, encrypted SQLite locally, or no key storage.
import { config, PUBLIC_DEMO } from "../config.js";
import { localEncryptedStore, parseEncKey } from "../secrets/local-encrypted.js";
import { secretManagerStore } from "../secrets/secret-manager.js";
import { noSecretStore, type SecretStore } from "../secrets/types.js";
import type { Store } from "../store.js";
import { defaults } from "./schema.js";
import { Settings } from "./service.js";

export function settingsFromConfig(store: Store): Settings {
  if (!PUBLIC_DEMO && config.LLM_PROVIDER === "vertex" && !config.VERTEX_PROJECT) throw new Error("VERTEX_PROJECT is required for Vertex AI");
  let secrets: SecretStore = noSecretStore;
  if (!PUBLIC_DEMO) {
    if (config.ANTHROPIC_KEY_SECRET) secrets = secretManagerStore(config.ANTHROPIC_KEY_SECRET);
    else if (config.SETTINGS_ENC_KEY) secrets = localEncryptedStore(store, parseEncKey(config.SETTINGS_ENC_KEY));
  }
  return new Settings({
    store,
    secrets,
    defaults: defaults(config),
    envKey: PUBLIC_DEMO ? undefined : config.ANTHROPIC_API_KEY || undefined,
    publicDemo: PUBLIC_DEMO,
    vertex: config.LLM_PROVIDER === "vertex",
  });
}

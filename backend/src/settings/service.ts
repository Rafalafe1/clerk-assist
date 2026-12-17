// Reads and writes Options settings and the API key. The key never leaves this module except through apiKey(),
// which only the LLM provider calls.
import { HttpError } from "../http-error.js";
import { log } from "../log.js";
import type { Store } from "../store.js";
import { SecretStoreUnavailable, last4, type KeyStatus, type SecretStore } from "../secrets/types.js";
import { describeChanges, merge, SettingsPatch, type SettingsValues } from "./schema.js";

const ROW = "app_settings";

export interface SettingsOptions {
  store: Store;
  secrets: SecretStore;
  defaults: SettingsValues;
  /** ANTHROPIC_API_KEY from the environment, used when no key is saved. */
  envKey?: string;
  /** Public Vercel demo: AI is always off and nothing can be changed. */
  publicDemo: boolean;
  vertex?: boolean;
}

export interface SettingsView extends SettingsValues {
  key_status: KeyStatus;
  /** Where a saved key would go: "secret-manager", "local-encrypted", or "none". */
  key_storage: SecretStore["kind"];
  /** AI review can run now: turned on, a key is available, and this is not the public demo. */
  ai_available: boolean;
  translation_available: boolean;
  read_only: boolean;
}

export class Settings {
  constructor(private readonly o: SettingsOptions) {}

  usesVertex(): boolean { return !!this.o.vertex && !this.o.publicDemo; }

  values(): SettingsValues {
    const v = merge(this.o.defaults, this.saved());
    if (this.usesVertex()) {
      v.translate_model = "gemini-3.1-flash-lite";
      v.judge_model = "gemini-3.1-flash-lite";
    }
    return this.o.publicDemo ? { ...v, ai_enabled: false, translation_enabled: false } : v;
  }

  private saved(): unknown {
    const row = this.o.store.getSetting(ROW);
    if (!row) return null;
    try {
      return JSON.parse(row.value);
    } catch {
      return null;
    }
  }

  async keyStatus(): Promise<KeyStatus> {
    const s = await this.o.secrets.status();
    if (s.set) return s;
    if (this.o.envKey) return { set: true, last4: last4(this.o.envKey), updated_at: null, source: "server" };
    return s;
  }

  /** For the LLM provider only. Never send this to the browser or a log. */
  async apiKey(): Promise<string | null> {
    if (this.o.publicDemo) return null;
    return (await this.o.secrets.get()) ?? this.o.envKey ?? null;
  }

  async view(): Promise<SettingsView> {
    const v = this.values();
    const key = await this.keyStatus();
    const usable = !this.o.publicDemo && (this.usesVertex() || key.set);
    return {
      ...v,
      key_status: key,
      key_storage: this.o.secrets.kind,
      ai_available: usable && v.ai_enabled,
      translation_available: usable && v.translation_enabled,
      read_only: this.o.publicDemo,
    };
  }

  private guard() {
    if (this.o.publicDemo) throw new HttpError(403, "demo_read_only", "Settings cannot be changed on the public demo.");
  }

  update(patch: unknown, actor: string): SettingsValues {
    this.guard();
    const p = SettingsPatch.parse(patch);
    if (this.usesVertex() && [p.translate_model, p.judge_model].some((model) => model && model !== "gemini-3.1-flash-lite"))
      throw new HttpError(400, "unsupported_model", "This service uses Gemini 3.1 Flash-Lite on Google Cloud.");
    if (!this.usesVertex() && [p.translate_model, p.judge_model].includes("gemini-3.1-flash-lite"))
      throw new HttpError(400, "unsupported_model", "Gemini requires the Google Cloud provider.");
    const before = this.values();
    const after = { ...before, ...p };
    const changes = describeChanges(before, after);
    if (changes.length) {
      this.o.store.setSetting(ROW, JSON.stringify(after), actor);
      for (const c of changes) this.o.store.addSettingsEvent(actor, "setting_changed", c);
      log("settings_changed", { count: changes.length });
    }
    return after;
  }

  async setKey(key: string, actor: string): Promise<KeyStatus> {
    this.guard();
    try {
      await this.o.secrets.set(key);
    } catch (e) {
      if (e instanceof SecretStoreUnavailable)
        throw new HttpError(503, "key_storage_not_configured", "This server has no place to save a key. Ask the administrator to set up key storage.");
      log("api_key_save_failed", { storage: this.o.secrets.kind });
      throw new HttpError(502, "key_save_failed", "The key could not be saved. Try again.");
    }
    this.o.store.addSettingsEvent(actor, "api_key_set", null);
    log("api_key_set", { storage: this.o.secrets.kind });
    return this.keyStatus();
  }

  async clearKey(actor: string): Promise<KeyStatus> {
    this.guard();
    try {
      await this.o.secrets.clear();
    } catch {
      log("api_key_clear_failed", { storage: this.o.secrets.kind });
      throw new HttpError(502, "key_clear_failed", "The key could not be removed. Try again.");
    }
    this.o.store.addSettingsEvent(actor, "api_key_cleared", null);
    log("api_key_cleared", { storage: this.o.secrets.kind });
    return this.keyStatus();
  }

  history() {
    return this.o.store.settingsEvents();
  }
}

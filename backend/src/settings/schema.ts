// Settings an administrator can change in Options. Pure: validation, defaults, and change descriptions.
import { z } from "zod";

/** Models supported by the configured provider. */
export const MODELS = ["gemini-3.1-flash-lite", "claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"] as const;
export const AI_MODES = ["quick", "thorough"] as const;

export const SettingsValues = z.object({
  ai_enabled: z.boolean(),
  translation_enabled: z.boolean(),
  ai_mode: z.enum(AI_MODES),
  translate_model: z.enum(MODELS),
  judge_model: z.enum(MODELS),
});
export type SettingsValues = z.infer<typeof SettingsValues>;

export const SettingsPatch = SettingsValues.partial().strict();
export type SettingsPatch = z.infer<typeof SettingsPatch>;

/**
 * Anthropic API keys start with "sk-ant-". Checked for shape only; a key is never echoed in an error.
 * The custom messages keep zod from quoting the value.
 */
export const ApiKeyBody = z
  .object({
    key: z
      .string()
      .trim()
      .min(20, "The key is too short.")
      .max(300, "The key is too long.")
      .regex(/^sk-ant-[A-Za-z0-9_-]+$/, "That does not look like an Anthropic API key. It should start with sk-ant-."),
  })
  .strict();

export function defaults(env: { AI_ENABLED_DEFAULT: string; TRANSLATION_ENABLED_DEFAULT: string; TRANSLATE_MODEL: string; JUDGE_MODEL: string }): SettingsValues {
  const model = (m: string, fallback: (typeof MODELS)[number]) => ((MODELS as readonly string[]).includes(m) ? (m as (typeof MODELS)[number]) : fallback);
  return {
    ai_enabled: env.AI_ENABLED_DEFAULT === "true",
    translation_enabled: env.TRANSLATION_ENABLED_DEFAULT === "true",
    ai_mode: "quick",
    translate_model: model(env.TRANSLATE_MODEL, "claude-haiku-5-5"),
    judge_model: model(env.JUDGE_MODEL, "claude-sonnet-5-5"),
  };
}

/** Saved values over defaults. Anything saved that no longer validates (for example a retired model) falls back to the default. */
export function merge(base: SettingsValues, saved: unknown): SettingsValues {
  const out = { ...base };
  if (saved && typeof saved === "object") {
    for (const k of Object.keys(base) as (keyof SettingsValues)[]) {
      const parsed = SettingsValues.shape[k].safeParse((saved as Record<string, unknown>)[k]);
      if (parsed.success) (out as Record<string, unknown>)[k] = parsed.data;
    }
  }
  return out;
}

/** "ai_enabled: false to true" lines for the settings audit log. Values here are never secret. */
export function describeChanges(before: SettingsValues, after: SettingsValues): string[] {
  return (Object.keys(after) as (keyof SettingsValues)[]).filter((k) => before[k] !== after[k]).map((k) => `${k}: ${String(before[k])} to ${String(after[k])}`);
}

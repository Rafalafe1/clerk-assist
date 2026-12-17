// Turns Options settings into an AiContext for one job: which AI steps may run, with which models and key.
import type { AiContext } from "../pipeline.js";
import type { Settings } from "../settings/service.js";
import { AnthropicProvider } from "./anthropic.js";
import { VertexProvider } from "./vertex.js";
import { config } from "../config.js";
import type { LlmProvider } from "./provider.js";

export type ProviderFactory = (apiKey: string) => LlmProvider;
export const anthropicFactory: ProviderFactory = (key) => new AnthropicProvider(key);

/** Returns a resolver the job runner calls before each job. null means no AI for that job. */
export function aiResolver(settings: Settings, make: ProviderFactory = anthropicFactory): () => Promise<AiContext | null> {
  let cached: { key: string; provider: LlmProvider } | null = null;
  return async () => {
    const v = await settings.view();
    if (!v.ai_available && !v.translation_available) return null;
    if (settings.usesVertex()) {
      if (!cached) cached = { key: "vertex", provider: new VertexProvider(config.VERTEX_PROJECT!, config.VERTEX_LOCATION) };
      return { provider: cached.provider, translate: v.translation_available, review: v.ai_available, translateModel: v.translate_model, judgeModel: v.judge_model };
    }
    const key = await settings.apiKey();
    if (!key) return null;
    if (!cached || cached.key !== key) cached = { key, provider: make(key) };
    return {
      provider: cached.provider,
      translate: v.translation_available,
      review: v.ai_available,
      translateModel: v.translate_model,
      judgeModel: v.judge_model,
    };
  };
}

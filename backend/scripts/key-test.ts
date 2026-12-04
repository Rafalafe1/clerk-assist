// `npm run key-test -w backend`: one tiny call to check an Anthropic API key. Sends no filing text.
// Reads ANTHROPIC_API_KEY from the environment. Prints ok or an error code, never the key.
import { AnthropicProvider } from "../src/llm/anthropic.js";
import { LlmError } from "../src/llm/provider.js";

const key = process.env.ANTHROPIC_API_KEY?.trim();
const model = process.env.TRANSLATE_MODEL ?? "claude-haiku-5-5";
if (!key) {
  console.log("No key. Set ANTHROPIC_API_KEY first.");
  process.exit(2);
}
const t0 = Date.now();
try {
  await new AnthropicProvider(key).ping(model);
  console.log(`Key test: ok (${model}, key ends in ${key.slice(-4)}, ${Date.now() - t0} ms)`);
} catch (e) {
  console.log(`Key test: failed, ${e instanceof LlmError ? e.code : "ai_unavailable"} (${model}, ${Date.now() - t0} ms)`);
  process.exit(1);
}

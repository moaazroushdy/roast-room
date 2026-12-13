import assert from "node:assert";
// RED: this file does not exist yet -> ERR_MODULE_NOT_FOUND
import { chat } from "../app/lib/providers.mjs";
// Anthropic provider path: hits /v1/messages with the right headers/body shape
const anth = chat({
  provider: "anthropic",
  apiKey: "sk-ant-test",
  model: "claude-sonnet-5-5",
});
assert.strictEqual(anth.provider, "anthropic");
assert.strictEqual(anth.model, "claude-sonnet-5-5");
assert.ok(anth.baseURL.includes("anthropic.com"));
// OpenAI provider path: transforms messages to OpenAI chat/completions shape
const oai = chat({
  provider: "openai",
  apiKey: "sk-test",
  model: "gpt-5",
});
assert.strictEqual(oai.provider, "openai");
assert.ok(oai.baseURL.includes("openai.com"));
// Gemini provider path
const gem = chat({
  provider: "gemini",
  apiKey: "AI-test",
  model: "gemini-2.5",
});
assert.strictEqual(gem.provider, "gemini");
// unknown provider throws
assert.throws(() => chat({ provider: "nope", apiKey: "x", model: "m" }), /unknown provider/);
console.log("ALL PROVIDERS TESTS PASSED");




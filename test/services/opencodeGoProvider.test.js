const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const loadProviders = () => import("../../src/services/ai/providers.ts");
const loadModels = () => import("../../src/utils/openCodeGoModels.ts");
const { BYOK_API_KEYS } = require("../../src/config/secretKeys.js");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test("opencode-go is a first-class BYOK secret", () => {
  const entry = BYOK_API_KEYS.find((k) => k.base === "opencode-go");
  assert.ok(entry, "opencode-go present in manifest");
  assert.equal(entry.env, "OPENCODE_GO_API_KEY");
  assert.equal(entry.storeKey, "opencodeGoApiKey");
});

test("the opencode-go model streams over Chat Completions with a session id", async (t) => {
  const { getAIModel } = await loadProviders();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  let sentUrl = null;
  let sentHeaders = null;
  globalThis.fetch = async (input, init = {}) => {
    sentUrl = String(input);
    sentHeaders = init.headers || {};
    const chunk = (delta, finishReason = null) =>
      `data: ${JSON.stringify({
        id: "chatcmpl-opencode-go-test",
        object: "chat.completion.chunk",
        created: 1,
        model: "kimi-k3",
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      })}\n\n`;
    return new Response(`${chunk({ content: "ok" })}${chunk({}, "stop")}data: [DONE]\n\n`, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };

  const model = await getAIModel("opencode-go", "kimi-k3", "test-key");
  const { stream } = await model.doStream({
    prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  });
  for await (const _part of stream) {
    // Drain so the request completes.
  }

  assert.equal(sentUrl, "https://opencode.ai/inference/go/openai/v1/chat/completions");
  assert.match(sentHeaders["x-opencode-session"], UUID_RE);
  assert.equal(sentHeaders.authorization ?? sentHeaders.Authorization, "Bearer test-key");
});

test("the model list keeps tool-calling chat models only", async () => {
  const { offersOpenCodeGoModel } = await loadModels();
  assert.equal(
    offersOpenCodeGoModel({
      id: "kimi-k3",
      type: "chat",
      capabilities: { tools: { supported: true } },
    }),
    true
  );
  assert.equal(
    offersOpenCodeGoModel({
      id: "jev-1.16",
      type: "decision",
      capabilities: { tools: { supported: false } },
    }),
    false
  );
  assert.equal(offersOpenCodeGoModel({ id: "qwen3-embedding-8b", type: "embedding" }), false);
  assert.equal(
    offersOpenCodeGoModel({ id: "x", type: "chat", capabilities: { tools: { supported: false } } }),
    false
  );
  assert.equal(offersOpenCodeGoModel({ type: "chat" }), false);
  assert.equal(offersOpenCodeGoModel(null), false);
});

test("opencode-go is routed as a hosted provider, never as local", async () => {
  const { resolveChatRoute } = await import("../../src/helpers/chatRouting.js");
  assert.equal(resolveChatRoute({ provider: "opencode-go" }).kind, "provider");

  // The chat engine decides tools from its hosted list; a provider missing there is
  // treated as local and loses its tools.
  const engine = fs.readFileSync(
    path.join(__dirname, "../../src/components/chat/chatTurnEngine.ts"),
    "utf8"
  );
  const hosted = engine.match(/const isLocalProvider =[\s\S]*?\]\.includes\(llmConfig\.provider\)/);
  assert.ok(hosted, "hosted provider list found");
  assert.match(hosted[0], /"opencode-go"/);

  const reasoning = fs.readFileSync(
    path.join(__dirname, "../../src/services/ReasoningService.ts"),
    "utf8"
  );
  const stream = reasoning.match(/const BYOK_STREAM_PROVIDERS = \[([\s\S]*?)\] as const;/);
  assert.ok(stream, "BYOK_STREAM_PROVIDERS found");
  assert.match(stream[1], /"opencode-go"/);
});

test("the setup step's model list keeps tool-calling chat models, labelled by name", async () => {
  const { toOpenCodeGoModelOptions } = await loadModels();
  const options = toOpenCodeGoModelOptions({
    data: [
      { id: "kimi-k3", name: "Kimi K3", type: "chat" },
      { id: "kimi-k3", name: "Kimi K3", type: "chat" },
      { id: "glm-5.3", type: "chat" },
      { id: "qwen3-embedding-8b", type: "embedding" },
      { id: "x", type: "chat", capabilities: { tools: { supported: false } } },
      null,
    ],
  });
  assert.deepEqual(
    options.map(({ id, name }) => [id, name]),
    [
      ["kimi-k3", "Kimi K3"],
      ["glm-5.3", "glm-5.3"],
    ]
  );
  assert.deepEqual(toOpenCodeGoModelOptions({}), []);
  assert.deepEqual(toOpenCodeGoModelOptions(null), []);
});

test("the assistant setup step offers OpenCode Go", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../../src/components/onboarding/ProviderSetupStep.tsx"),
    "utf8"
  );
  assert.match(source, /id: "opencode-go"/);
  assert.match(source, /case "opencode-go":\s*\n\s*return \{ value: store\.opencodeGoApiKey/);
});

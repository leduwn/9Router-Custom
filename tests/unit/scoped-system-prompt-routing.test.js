import { describe, it, expect, vi, beforeEach } from "vitest";
const fx = vi.hoisted(() => ({ settings: {}, combos: [], aliases: {}, calls: [], core: vi.fn() }));
vi.mock("@/lib/localDb", () => ({
  getSettings: async () => structuredClone(fx.settings), getModelAliases: async () => fx.aliases,
  getComboByName: async (name) => fx.combos.find((c) => c.name === name) || null,
  getCombos: async () => fx.combos, getProviderNodes: async () => [], getProviderConnections: async () => [], getCustomModels: async () => [],
}));
vi.mock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => fx.combos }));
vi.mock("@/lib/disabledModelsDb", () => ({ getDisabledModels: async () => ({}) }));
vi.mock("@/sse/services/keyAccess.js", () => ({ getKeyAccessContext: async () => ({}), enforceKeyAccess: async () => null, filterAdapterModels: async (_key, models) => models }));
vi.mock("@/sse/services/auth.js", () => ({
  extractApiKey: () => null, getApiKeyAccess: vi.fn(), getProviderCredentials: async () => ({ connectionId: "test" }), markAccountUnavailable: async () => ({ shouldFallback: false }), clearAccountError: vi.fn(),
}));
vi.mock("@/sse/services/tokenRefresh.js", () => ({ checkAndRefreshToken: async (_p, c) => c, updateProviderCredentials: vi.fn() }));
vi.mock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: fx.core }));
const { handleChat } = await import("../../src/sse/handlers/chat.js");
const { injectCustomPrompt } = await import("../../open-sse/rtk/customPrompt.js");
const { FORMATS } = await import("../../open-sse/translator/formats.js");
const binding = (profileId) => ({ mode: "profile", profileId });
const run = (model = "bot", extra = {}) => handleChat(new Request("http://localhost/v1/chat/completions", { method: "POST", body: JSON.stringify({ model, messages: [{ role: "system", content: "client" }, { role: "user", content: "hi" }], stream: false, ...extra }) }));
beforeEach(() => {
  fx.calls = []; fx.aliases = {}; fx.combos = [{ id: "c1", name: "bot", models: ["openai/a", "openai/b"] }];
  fx.settings = { requireApiKey: false, comboStrategy: "fallback", systemPromptPolicy: { schemaVersion: 1, revision: 1, profiles: ["global", "combo", "model"].map((id) => ({ id, name: id, text: id, revision: 1 })), defaultBinding: binding("global"), comboBindings: { c1: binding("combo") }, modelBindings: { "openai/b": binding("model") } } };
  fx.core.mockImplementation(async (args) => {
    fx.calls.push(args);
    if (args.customPromptEnabled) injectCustomPrompt(args.body, FORMATS.OPENAI, args.customPrompt);
    if (args.modelInfo.model === "a") {
      fx.settings.systemPromptPolicy.profiles.find((p) => p.id === "combo").text = "changed mid-request";
      return { success: false, status: 500, error: "try next", response: Response.json({ error: "try next" }, { status: 500 }) };
    }
    return { success: true, response: Response.json({ choices: [{ message: { content: "answer" } }] }) };
  });
});
describe("scoped system prompt routing", () => {
  it("keeps root combo prompt and snapshot across fallback, clones nested request data", async () => {
    expect((await run()).status).toBe(200);
    expect(fx.calls.map((c) => c.customPrompt)).toEqual(["combo", "combo"]);
    expect(fx.calls.map((c) => c.body.messages[0].content)).toEqual(["client\n\ncombo", "client\n\ncombo"]);
    expect(fx.calls[0].body.messages).not.toBe(fx.calls[1].body.messages);
  });
  it("inherits actual selected model policy and direct model ignores combos", async () => {
    fx.settings.systemPromptPolicy.comboBindings = {};
    await run(); expect(fx.calls.map((c) => c.customPrompt)).toEqual(["global", "model"]);
    fx.calls = []; await run("openai/b"); expect(fx.calls[0].customPrompt).toBe("model");
  });
  it("explicit combo off stops both model and global inheritance", async () => {
    fx.settings.systemPromptPolicy.comboBindings.c1 = { mode: "off" };
    await run(); expect(fx.calls.every((c) => !c.customPromptEnabled)).toBe(true);
  });
  it("aliases resolve to canonical model bindings", async () => {
    fx.aliases = { myAlias: { provider: "openai", model: "b" } };
    await run("myAlias"); expect(fx.calls[0].customPrompt).toBe("model");
  });
  it("legacy global remains active before policy migration", async () => {
    delete fx.settings.systemPromptPolicy;
    fx.settings.customPromptEnabled = true; fx.settings.customPrompt = "legacy text";
    await run("openai/b"); expect(fx.calls[0].customPrompt).toBe("legacy text");
  });
  it("keeps the client system message alone when the default is off", async () => {
    const policy = fx.settings.systemPromptPolicy;
    policy.defaultBinding = { mode: "off", profileId: "global" };
    policy.comboBindings = {};
    policy.modelBindings = {};
    fx.settings.customPromptEnabled = true;
    fx.settings.customPrompt = "stale legacy text";

    expect((await run("openai/b")).status).toBe(200);
    expect(fx.calls[0].customPromptEnabled).toBe(false);
    expect(fx.calls[0].body.messages[0].content).toBe("client");
  });
  it("capacity adapter resolves the binding of the model actually selected", async () => {
    fx.settings.capacityAdapter = { vision: { enabled: true, models: ["openai/gpt-4o"] } };
    fx.settings.systemPromptPolicy.modelBindings["openai/gpt-4o"] = binding("model");
    await run("openai/a", { messages: [{ role: "user", content: [{ type: "text", text: "describe" }, { type: "image_url", image_url: { url: "data:image/png;base64,AA==" } }] }] });
    expect(fx.calls[0].modelInfo.model).toBe("gpt-4o");
    expect(fx.calls[0].customPrompt).toBe("model");
  });
  it("nested combo uses outer binding", async () => {
    fx.combos[0].models = ["inner"];
    fx.combos.push({ id: "c2", name: "inner", models: ["openai/b"] });
    fx.settings.systemPromptPolicy.comboBindings.c2 = binding("model");
    await run(); expect(fx.calls[0].customPrompt).toBe("combo");
  });
  it("Fusion applies root policy independently to every panel and judge", async () => {
    fx.settings.comboStrategies = { bot: { fallbackStrategy: "fusion", judgeModel: "openai/judge" } };
    fx.combos[0].models = ["openai/b", "openai/c"];
    await run();
    expect(fx.calls).toHaveLength(3);
    expect(fx.calls.every((c) => c.customPrompt === "combo")).toBe(true);
    expect(fx.calls[0].body.messages).not.toBe(fx.calls[1].body.messages);
  });
});

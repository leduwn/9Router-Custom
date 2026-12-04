import { describe, it, expect, vi } from "vitest";
vi.mock("@/sse/services/model.js", () => ({ getModelInfo: async (name) => ({ provider: "openai", model: name.split("/").at(-1) }) }));
const { previewSystemPrompts } = await import("@/lib/systemPrompts/preview.js");
describe("bounded system prompt preview", () => {
  it("limits recursive expansion and serialized response bytes with an explicit warning", async () => {
    const policy = { schemaVersion: 1, revision: 1, profiles: [{ id: "p", text: "x".repeat(32768), revision: 1 }], defaultBinding: { mode: "profile", profileId: "p" }, comboBindings: {}, modelBindings: {} };
    const combos = [{ id: "root", name: "root", models: Array(200).fill("child") }, { id: "child", name: "child", models: Array(200).fill("openai/m") }];
    const result = await previewSystemPrompts({ policy, targetType: "combo", targetId: "root", combos, settings: {} });
    expect(new TextEncoder().encode(JSON.stringify(result)).length).toBeLessThan(1100000);
    expect(result.results.length).toBeLessThan(129);
    expect(result.warnings.join(" ")).toContain("limit");
  });
});

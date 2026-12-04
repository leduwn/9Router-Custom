import { describe, it, expect, vi, beforeEach } from "vitest";
const fx = vi.hoisted(() => ({ snapshot: { policy: { schemaVersion: 1, revision: 1, profiles: [{ id: "p1", name: "Code", description: "", text: "hello", revision: 1 }], defaultBinding: { mode: "profile", profileId: "p1" }, comboBindings: {}, modelBindings: {} }, etag: '"current"' }, save: vi.fn() }));
vi.mock("@/lib/db/repos/systemPromptsRepo.js", async (original) => ({ ...(await original()), getSystemPromptPolicy: async () => structuredClone(fx.snapshot), saveSystemPromptPolicy: fx.save }));
vi.mock("@/lib/localDb", () => ({ getSettings: async () => ({ comboStrategies: {} }), getCombos: async () => [{ id: "c1", name: "bot", models: ["openai/a", "openai/b"] }], getComboByName: async () => null }));
vi.mock("@/sse/services/model.js", () => ({ getModelInfo: async (name) => ({ provider: name.split("/")[0], model: name.slice(name.indexOf("/") + 1) }) }));
const api = await import("../../src/app/api/system-prompts/route.js");
const preview = await import("../../src/app/api/system-prompts/preview/route.js");
const request = (body, headers = {}) => new Request("http://localhost/api/system-prompts", { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
beforeEach(() => { vi.clearAllMocks(); fx.save.mockResolvedValue(fx.snapshot); });
describe("prompt admin API", () => {
  it("GET is no-store with opaque ETag and no unrelated settings", async () => {
    const res = await api.GET(); expect(res.headers.get("etag")).toBe('"current"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).policy.profiles[0].text).toBe("hello");
  });
  it("requires preconditions and rejects cross-origin mutation", async () => {
    expect((await api.PUT(request(fx.snapshot.policy))).status).toBe(428);
    expect((await api.PUT(request(fx.snapshot.policy, { "If-Match": '"current"', Origin: "https://other.example" }))).status).toBe(403);
    expect(fx.save).not.toHaveBeenCalled();
  });
  it("saves valid policy and returns conflict status without secret errors", async () => {
    expect((await api.PUT(request(fx.snapshot.policy, { "If-Match": '"current"' }))).status).toBe(200);
    expect(fx.save).toHaveBeenCalledWith({ draft: fx.snapshot.policy, expectedEtag: '"current"' });
    fx.save.mockRejectedValueOnce(Object.assign(new Error("Reload before saving"), { status: 409, etag: '"next"' }));
    const res = await api.PUT(request(fx.snapshot.policy, { "If-Match": '"current"' }));
    expect(res.status).toBe(409); expect(res.headers.get("etag")).toBe('"next"');
  });
  it("rejects oversized and malformed input", async () => {
    expect((await api.PUT(request({}, { "Content-Length": "2000000", "If-Match": '"current"' }))).status).toBe(413);
    expect((await api.PUT(request({}, { "If-Match": '"current"' }))).status).toBe(400);
  });
  it("previews every fallback using draft without writes", async () => {
    const res = await preview.POST(request({ draft: fx.snapshot.policy, targetType: "combo", targetId: "c1" }));
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result.results.map((r) => r.selectedModel)).toEqual(["openai/a", "openai/b"]);
    expect(result.results.every((r) => r.text === "hello" && r.source === "default")).toBe(true);
    expect(fx.save).not.toHaveBeenCalled();
  });
  it("rejects combo names in a model-only preview target", async () => {
    const res = await preview.POST(request({ draft: fx.snapshot.policy, targetType: "model", targetId: "bot" }));
    expect(res.status).toBe(400);
  });
});

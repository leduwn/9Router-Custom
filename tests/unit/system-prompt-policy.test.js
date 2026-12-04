import { describe, it, expect } from "vitest";
import { validateSystemPromptPolicy, policyFromLegacySettings, resolveSystemPrompt } from "../../open-sse/services/systemPromptPolicy.js";

const profile = (id, text = id) => ({ id, name: id, description: "", text, revision: 1 });
const bind = (profileId) => ({ mode: "profile", profileId });
const policy = () => ({ schemaVersion: 1, revision: 1, profiles: [profile("global"), profile("combo"), profile("model")], defaultBinding: bind("global"), comboBindings: {}, modelBindings: {} });

describe("system prompt policy", () => {
  it.each([
    [bind("combo"), bind("model"), "combo", "combo"],
    [{ mode: "off" }, bind("model"), "", "combo"],
    [{ mode: "inherit" }, bind("model"), "model", "model"],
    [{ mode: "inherit" }, { mode: "off" }, "", "model"],
    [{ mode: "inherit" }, { mode: "inherit" }, "global", "default"],
    [undefined, undefined, "global", "default"],
  ])("resolves combo=%j model=%j", (combo, model, text, source) => {
    const p = policy();
    if (combo) p.comboBindings.c1 = combo;
    if (model) p.modelBindings["openai/test"] = model;
    const before = structuredClone(p);
    expect(resolveSystemPrompt(p, { rootComboId: "c1", canonicalModel: "openai/test" })).toMatchObject({ enabled: !!text, text, source });
    expect(p).toEqual(before);
  });
  it("direct model ignores unrelated combo binding", () => {
    const p = policy(); p.comboBindings.c1 = bind("combo"); p.modelBindings["openai/test"] = bind("model");
    expect(resolveSystemPrompt(p, { canonicalModel: "openai/test" }).text).toBe("model");
  });
  it("does not inherit past a missing profile", () => {
    const p = policy(); p.comboBindings.c1 = bind("missing");
    expect(resolveSystemPrompt(p, { rootComboId: "c1", canonicalModel: "openai/test" })).toMatchObject({ enabled: false, reason: "missing-profile", source: "combo" });
  });
  it.each([true, false])("preserves exact legacy text, enabled=%s", (enabled) => {
    const text = "  tiếng Việt\r\n\n{{plain text}}  ";
    const p = policyFromLegacySettings({ customPrompt: text, customPromptEnabled: enabled });
    expect(p.profiles[0].text).toBe(text);
    expect(p.defaultBinding.profileId).toBe(p.profiles[0].id);
    expect(resolveSystemPrompt(p, {}).text).toBe(enabled ? text : "");
    expect(validateSystemPromptPolicy(p).ok).toBe(true);
  });
  it("blank legacy prompt stays inactive without a generated profile", () => {
    expect(policyFromLegacySettings({ customPrompt: " \n", customPromptEnabled: true })).toMatchObject({ profiles: [], defaultBinding: { mode: "off" } });
  });
  it("accepts defaults switched off with a remembered profile", () => {
    const p = policy(); p.defaultBinding = { mode: "off", profileId: "global" };
    expect(validateSystemPromptPolicy(p).ok).toBe(true);
    expect(resolveSystemPrompt(p, {}).enabled).toBe(false);
  });
  it.each([
    (p) => { p.defaultBinding = { mode: "inherit" }; },
    (p) => { p.profiles[0].text = " \n"; },
    (p) => { p.profiles.push(profile("global")); },
    (p) => { p.modelBindings["test*"] = bind("global"); },
    (p) => { p.comboBindings.c1 = bind("missing"); },
    (p) => { p.profiles[0].name = "x".repeat(81); },
    (p) => { p.profiles[0].description = "x".repeat(301); },
    (p) => { p.profiles[0].text = "ế".repeat(11000); },
    (p) => { p.profiles = Array.from({ length: 129 }, (_, i) => profile(`p${i}`)); },
    (p) => { p.comboBindings = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`c${i}`, bind("global")])); },
    (p) => { p.comboBindings = JSON.parse('{"__proto__":{"mode":"off"}}'); },
    (p) => { p.revision = -1; },
    (p) => { p.schemaVersion = 99; },
  ])("rejects invalid policies", (change) => {
    const p = policy(); change(p);
    expect(validateSystemPromptPolicy(p).ok).toBe(false);
  });
  it("measures UTF-8 byte limit without changing text", () => {
    const p = policy(); p.profiles[0].text = "á".repeat(16384);
    expect(validateSystemPromptPolicy(p).ok).toBe(true);
    p.profiles[0].text += "a";
    expect(validateSystemPromptPolicy(p).ok).toBe(false);
  });
  it.each([null, [], 1, "bad", {}])("rejects malformed input %j", (input) => {
    expect(validateSystemPromptPolicy(input).ok).toBe(false);
  });
  it("fails open on malformed runtime configuration", () => {
    expect(resolveSystemPrompt(null, {}).enabled).toBe(false);
  });
});

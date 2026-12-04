import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir, repo, settings, combos;
const originalDataDir = process.env.DATA_DIR;
beforeEach(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-prompts-"));
  process.env.DATA_DIR = tempDir;
  delete global._dbAdapter; vi.resetModules();
  repo = await import("@/lib/db/repos/systemPromptsRepo.js");
  settings = await import("@/lib/db/repos/settingsRepo.js");
  combos = await import("@/lib/db/repos/combosRepo.js");
});
afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = originalDataDir;
});
const addProfile = (policy, id = "draft-profile") => {
  policy.profiles.push({ id, name: "Coding VI", description: "", text: "  tiếng Việt\r\n", revision: 0 });
  return id;
};
const save = (snapshot) => repo.saveSystemPromptPolicy({ draft: snapshot.policy, expectedEtag: snapshot.etag });

describe("system prompt repository", () => {
  it("reads legacy without writing, preserves disabled text and activates remembered choice", async () => {
    const { getAdapter } = await import("@/lib/db/driver.js");
    const db = await getAdapter();
    db.run("INSERT INTO settings(id, data) VALUES(1, ?)", [JSON.stringify({ customPrompt: " old\r\n ", customPromptEnabled: false, outboundProxyEnabled: true })]);
    let snapshot = await repo.getSystemPromptPolicy();
    expect(snapshot.policy.profiles[0].text).toBe(" old\r\n ");
    expect((await settings.getSettings()).systemPromptPolicy).toBeUndefined();
    snapshot = await save(snapshot);
    expect((await save(snapshot)).policy.profiles).toHaveLength(1);
    await settings.updateSettings({ customPromptEnabled: true });
    expect((await repo.getSystemPromptPolicy()).policy.defaultBinding.mode).toBe("profile");
    expect((await settings.getSettings()).outboundProxyEnabled).toBe(true);
  });
  it("rejects stale writes and preserves unrelated concurrent settings", async () => {
    const a = await repo.getSystemPromptPolicy(); const b = await repo.getSystemPromptPolicy();
    addProfile(a.policy); await settings.updateSettings({ customSentinel: { keep: "yes" } });
    await save(a);
    await expect(save(b)).rejects.toMatchObject({ status: 409 });
    expect((await settings.getSettings()).customSentinel).toEqual({ keep: "yes" });
    await expect(repo.saveSystemPromptPolicy({ draft: a.policy })).rejects.toMatchObject({ status: 428 });
  });
  it("legacy edits copy a shared default instead of changing model prompts", async () => {
    let s = await repo.getSystemPromptPolicy(); const id = addProfile(s.policy);
    s.policy.defaultBinding = { mode: "profile", profileId: id };
    s.policy.modelBindings["openai/test"] = { mode: "profile", profileId: id };
    s = await save(s);
    const modelId = s.policy.modelBindings["openai/test"].profileId;
    await settings.updateSettings({ customPrompt: "replacement" });
    s = await repo.getSystemPromptPolicy();
    expect(s.policy.profiles.find((p) => p.id === modelId).text).toBe("  tiếng Việt\r\n");
    expect(s.policy.defaultBinding.profileId).not.toBe(modelId);
    expect((await settings.getSettings()).customPrompt).toBe("replacement");
    await settings.updateSettings({ customPromptEnabled: false });
    expect((await settings.getSettings()).customPrompt).toBe("replacement");
    await settings.updateSettings({ customPromptEnabled: true });
    expect((await settings.getSettings()).customPromptEnabled).toBe(true);
  });
  it("stores combo and binding atomically and cleans binding on delete", async () => {
    let s = await repo.getSystemPromptPolicy(); const id = addProfile(s.policy); s = await save(s);
    const pid = s.policy.profiles[0].id;
    const combo = await combos.createCombo({ name: "bot", models: ["openai/test"], systemPromptBinding: { mode: "profile", profileId: pid }, promptEtag: s.etag });
    s = await repo.getSystemPromptPolicy();
    expect(s.policy.comboBindings[combo.id]).toEqual({ mode: "profile", profileId: pid });
    await combos.updateCombo(combo.id, { name: "renamed" });
    expect((await repo.getSystemPromptPolicy()).policy.comboBindings[combo.id].profileId).toBe(pid);
    await expect(combos.createCombo({ name: "broken", models: [], systemPromptBinding: { mode: "profile", profileId: "missing" }, promptEtag: s.etag })).rejects.toBeTruthy();
    expect(await combos.getComboByName("broken")).toBeNull();
    await combos.deleteCombo(combo.id);
    expect((await repo.getSystemPromptPolicy()).policy.comboBindings[combo.id]).toBeUndefined();
  });
  it("imports and exports policy, stale tab cannot overwrite equal-revision restore", async () => {
    let s = await repo.getSystemPromptPolicy(); addProfile(s.policy); s = await save(s);
    const db = await import("@/lib/db/index.js"); const backup = await db.exportDb();
    backup.settings.systemPromptPolicy.profiles[0].text = "restored";
    await db.importDb(backup);
    await expect(save(s)).rejects.toMatchObject({ status: 409 });
    expect((await repo.getSystemPromptPolicy()).policy.profiles[0].text).toBe("restored");
    const bad = structuredClone(backup); bad.settings.systemPromptPolicy.defaultBinding = { mode: "profile", profileId: "missing" };
    await expect(db.importDb(bad)).rejects.toBeTruthy();
    expect((await repo.getSystemPromptPolicy()).policy.profiles[0].text).toBe("restored");
  });
  it("prevents raw settings policy bypass", async () => {
    await expect(settings.updateSettings({ systemPromptPolicy: {} })).rejects.toMatchObject({ status: 400 });
  });
  it("validates and migrates the first legacy administrative write", async () => {
    await expect(settings.updateSettings({ customPromptEnabled: true })).rejects.toMatchObject({ status: 400 });
    await expect(settings.updateSettings({ customPrompt: { text: "bad" } })).rejects.toMatchObject({ status: 400 });
    await expect(settings.updateSettings({ customPrompt: "a".repeat(32769) })).rejects.toMatchObject({ status: 400 });
    await settings.updateSettings({ customPrompt: "valid", customPromptEnabled: false });
    expect((await repo.getSystemPromptPolicy()).legacy).toBe(false);
  });
});

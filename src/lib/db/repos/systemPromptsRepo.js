import { createHash, randomUUID } from "node:crypto";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import { effectiveSystemPromptPolicy, validateSystemPromptPolicy } from "open-sse/services/systemPromptPolicy.js";
import { SYSTEM_PROMPT_MODES as MODE } from "open-sse/config/systemPromptConstants.js";

export class PromptPolicyError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}
export function readPromptSettings(db) {
  return parseJson(db.get("SELECT data FROM settings WHERE id = 1")?.data, {});
}
export function promptPolicySnapshot(settings) {
  const policy = effectiveSystemPromptPolicy(settings);
  const etag = `"sp-${createHash("sha256").update(JSON.stringify(policy)).digest("hex")}"`;
  return { policy: structuredClone(policy), etag, legacy: !Object.hasOwn(settings, "systemPromptPolicy") };
}
export function requirePromptEtag(current, expected) {
  if (!expected) throw new PromptPolicyError(428, "If-Match is required");
  if (promptPolicySnapshot(current).etag !== expected) throw new PromptPolicyError(409, "Prompt configuration changed; reload before saving", { etag: promptPolicySnapshot(current).etag });
}
export function checkedPromptPolicy(draft) {
  const checked = validateSystemPromptPolicy(draft);
  if (!checked.ok) throw new PromptPolicyError(400, checked.errors.join("; "));
  return checked.value;
}
function normalizedPolicy(draft, current) {
  const policy = checkedPromptPolicy(draft);
  const old = effectiveSystemPromptPolicy(current);
  const now = new Date().toISOString();
  const remap = new Map();
  policy.profiles = policy.profiles.map((p) => {
    const prev = old?.profiles?.find((v) => v.id === p.id);
    const id = prev ? prev.id : randomUUID(); remap.set(p.id, id);
    const same = prev && prev.name === p.name.trim() && prev.description === p.description && prev.text === p.text;
    return { id, name: p.name.trim(), description: p.description, text: p.text, revision: same ? prev.revision : (prev?.revision || 0) + 1, createdAt: prev?.createdAt || now, updatedAt: same ? (prev.updatedAt || now) : now };
  });
  const rebind = (b) => b.profileId ? { mode: b.mode, profileId: remap.get(b.profileId) } : { mode: b.mode };
  policy.defaultBinding = rebind(policy.defaultBinding);
  for (const field of ["comboBindings", "modelBindings"]) {
    policy[field] = Object.fromEntries(Object.entries(policy[field]).filter(([, b]) => b.mode !== MODE.INHERIT).map(([id, b]) => [id, rebind(b)]));
  }
  policy.revision = old?.revision || 0;
  if (JSON.stringify(policy) !== JSON.stringify(old) || !current.systemPromptPolicy) policy.revision++;
  return checkedPromptPolicy(policy);
}
export function legacyPromptProjection(policy) {
  const p = policy.profiles.find((p) => p.id === policy.defaultBinding.profileId);
  return { customPromptEnabled: policy.defaultBinding.mode === MODE.PROFILE && !!p, customPrompt: p?.text || "" };
}
function writeSettings(db, settings) {
  db.run("INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", [stringifyJson(settings)]);
}
export function savePromptPolicyInTransaction(db, draft, current = readPromptSettings(db)) {
  const policy = normalizedPolicy(draft, current);
  const next = { ...current, systemPromptPolicy: policy, ...legacyPromptProjection(policy) };
  writeSettings(db, next);
  return promptPolicySnapshot(next);
}
export async function getSystemPromptPolicy() { return promptPolicySnapshot(readPromptSettings(await getAdapter())); }
export async function saveSystemPromptPolicy({ draft, expectedEtag }) {
  const db = await getAdapter();
  return db.transaction(() => {
    const current = readPromptSettings(db); requirePromptEtag(current, expectedEtag);
    return savePromptPolicyInTransaction(db, draft, current);
  });
}

// Called inside settingsRepo's existing transaction: no extra async read/write.
export function applyLegacyPromptSettings(current, updates) {
  if (!current.systemPromptPolicy || (!Object.hasOwn(updates, "customPrompt") && !Object.hasOwn(updates, "customPromptEnabled"))) return { ...current, ...updates };
  const policy = structuredClone(current.systemPromptPolicy);
  let p = policy.profiles.find((p) => p.id === policy.defaultBinding.profileId);
  if (Object.hasOwn(updates, "customPrompt")) {
    if (typeof updates.customPrompt !== "string") throw new PromptPolicyError(400, "Custom prompt must be text");
    const text = updates.customPrompt;
    if (!text.trim()) { policy.defaultBinding = { mode: MODE.OFF }; p = null; }
    else {
      const shared = p && [policy.comboBindings, policy.modelBindings].some((map) => Object.values(map).some((b) => b.profileId === p.id));
      if (!p || (shared && p.text !== text)) {
        p = { id: randomUUID(), name: "Prompt mặc định", description: "", text, revision: 0 }; policy.profiles.push(p);
      } else p.text = text;
      policy.defaultBinding.profileId = p.id;
    }
  }
  if (Object.hasOwn(updates, "customPromptEnabled")) {
    if (typeof updates.customPromptEnabled !== "boolean") throw new PromptPolicyError(400, "customPromptEnabled must be boolean");
    if (updates.customPromptEnabled && !p) throw new PromptPolicyError(400, "Choose a nonblank prompt before enabling the default");
    policy.defaultBinding.mode = updates.customPromptEnabled ? MODE.PROFILE : MODE.OFF;
  }
  const nextPolicy = normalizedPolicy(policy, current);
  return { ...current, ...updates, systemPromptPolicy: nextPolicy, ...legacyPromptProjection(nextPolicy) };
}

export function updateComboPromptInTransaction(db, { comboId, binding, expectedEtag, remove = false }) {
  const current = readPromptSettings(db);
  if (remove && !current.systemPromptPolicy?.comboBindings?.[comboId]) return;
  if (!remove) requirePromptEtag(current, expectedEtag);
  const policy = structuredClone(effectiveSystemPromptPolicy(current));
  if (remove || binding?.mode === MODE.INHERIT) delete policy.comboBindings[comboId];
  else policy.comboBindings[comboId] = binding;
  return savePromptPolicyInTransaction(db, policy, current);
}

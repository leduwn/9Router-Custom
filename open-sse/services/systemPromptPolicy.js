import { SYSTEM_PROMPT_SCHEMA_VERSION, SYSTEM_PROMPT_MODES as MODE, SYSTEM_PROMPT_LIMITS as LIMIT, LEGACY_SYSTEM_PROMPT_ID } from "../config/systemPromptConstants.js";

const own = (o, key) => o != null && Object.hasOwn(o, key);
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeId = (id) => typeof id === "string" && /^[\w-]{1,100}$/.test(id) && !["__proto__", "constructor", "prototype"].includes(id);
const bytes = (s) => new TextEncoder().encode(s).length;
export const isCanonicalPromptModel = (key) => typeof key === "string" && key.length <= 512 && /^[^\s/*\x00-\x1f]+\/[^\s*\x00-\x1f]+$/.test(key);

export function validateSystemPromptPolicy(input) {
  const errors = [];
  const bad = (message) => { errors.push(message); };
  if (!plain(input)) return { ok: false, errors: ["Policy must be an object"] };
  try { if (bytes(JSON.stringify(input)) > LIMIT.policyBytes) bad("Policy exceeds 1 MiB"); }
  catch { return { ok: false, errors: ["Policy must be JSON serializable"] }; }
  if (input.schemaVersion !== SYSTEM_PROMPT_SCHEMA_VERSION) bad("Unsupported policy schemaVersion");
  if (!Number.isSafeInteger(input.revision) || input.revision < 0) bad("Invalid policy revision");
  if (!Array.isArray(input.profiles) || input.profiles.length > LIMIT.profiles) bad("Invalid profile count (maximum 128)");
  const profiles = new Set();
  for (const p of Array.isArray(input.profiles) ? input.profiles : []) {
    if (!plain(p)) { bad("Invalid profile"); continue; }
    if (!safeId(p.id) || profiles.has(p.id)) bad("Invalid or duplicate profile ID");
    profiles.add(p.id);
    if (typeof p.name !== "string" || !p.name.trim() || p.name.length > LIMIT.name) bad("Profile name must contain 1–80 characters");
    if (typeof p.description !== "string" || p.description.length > LIMIT.description) bad("Profile description exceeds 300 characters");
    if (typeof p.text !== "string" || !p.text.trim() || p.text.includes("\0") || bytes(p.text) > LIMIT.textBytes) bad("Profile text must be nonblank, NUL-free and at most 32 KiB UTF-8");
    if (!Number.isSafeInteger(p.revision) || p.revision < 0) bad("Invalid profile revision");
  }
  function checkBinding(b, global = false) {
    if (!plain(b) || !Object.values(MODE).includes(b.mode) || (global && b.mode === MODE.INHERIT)) { bad("Invalid binding mode"); return; }
    const needsProfile = b.mode === MODE.PROFILE || (global && own(b, "profileId"));
    if (needsProfile && (!safeId(b.profileId) || !profiles.has(b.profileId))) bad("Binding references a missing profile");
    if (!global && b.mode !== MODE.PROFILE && own(b, "profileId")) bad("Only profile bindings may reference a profile");
  }
  checkBinding(input.defaultBinding, true);
  let count = 0;
  for (const [field, checkKey] of [["comboBindings", safeId], ["modelBindings", isCanonicalPromptModel]]) {
    if (!plain(input[field])) { bad(`Invalid ${field}`); continue; }
    const entries = Object.entries(input[field]); count += entries.length;
    for (const [key, binding] of entries) { if (!checkKey(key)) bad(`Invalid target in ${field}`); checkBinding(binding); }
  }
  if (count > LIMIT.bindings) bad("Too many prompt bindings (maximum 1000)");
  return errors.length ? { ok: false, errors } : { ok: true, value: structuredClone(input) };
}

export function policyFromLegacySettings(settings = {}) {
  const text = typeof settings.customPrompt === "string" ? settings.customPrompt : "";
  const hasText = !!text.trim();
  return {
    schemaVersion: SYSTEM_PROMPT_SCHEMA_VERSION, revision: 0,
    profiles: hasText ? [{ id: LEGACY_SYSTEM_PROMPT_ID, name: "Prompt hiện tại", description: "", text, revision: 1 }] : [],
    defaultBinding: hasText ? { mode: settings.customPromptEnabled ? MODE.PROFILE : MODE.OFF, profileId: LEGACY_SYSTEM_PROMPT_ID } : { mode: MODE.OFF },
    comboBindings: {}, modelBindings: {},
  };
}

export function effectiveSystemPromptPolicy(settings = {}) {
  return own(settings, "systemPromptPolicy") ? settings.systemPromptPolicy : policyFromLegacySettings(settings);
}

export function resolveSystemPrompt(policy, { rootComboId, canonicalModel } = {}) {
  const base = { enabled: false, text: "", source: "none", profileId: null, profileRevision: null, policyRevision: policy?.revision ?? 0, reason: "not-configured" };
  if (!plain(policy) || !Array.isArray(policy.profiles)) return { ...base, reason: "invalid-policy" };
  for (const [source, binding] of [
    ["combo", rootComboId && own(policy.comboBindings, rootComboId) ? policy.comboBindings[rootComboId] : null],
    ["model", canonicalModel && own(policy.modelBindings, canonicalModel) ? policy.modelBindings[canonicalModel] : null],
    ["default", policy.defaultBinding],
  ]) {
    if (!binding || binding.mode === MODE.INHERIT) continue;
    if (binding.mode === MODE.OFF) return { ...base, source, reason: "off" };
    if (binding.mode !== MODE.PROFILE) return { ...base, source, reason: "invalid-binding" };
    const p = policy.profiles.find((p) => p?.id === binding.profileId);
    if (!p || typeof p.text !== "string" || !p.text.trim()) return { ...base, source, reason: "missing-profile" };
    return { ...base, enabled: true, source, text: p.text, profileId: p.id, profileRevision: p.revision, reason: "selected" };
  }
  return base;
}

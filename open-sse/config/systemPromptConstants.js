export const SYSTEM_PROMPT_SCHEMA_VERSION = 1;
export const SYSTEM_PROMPT_MODES = Object.freeze({ INHERIT: "inherit", OFF: "off", PROFILE: "profile" });
export const SYSTEM_PROMPT_LIMITS = Object.freeze({ name: 80, description: 300, textBytes: 32 * 1024, profiles: 128, bindings: 1000, policyBytes: 1024 * 1024 });
export const LEGACY_SYSTEM_PROMPT_ID = "legacy-custom-prompt";
export const SYSTEM_PROMPT_PREVIEW_LIMITS = Object.freeze({ depth: 16, visits: 512, results: 128, responseBytes: 1024 * 1024 });

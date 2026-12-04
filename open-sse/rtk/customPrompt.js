// Custom system prompt injector: appends a user-authored instruction into the
// system message of the final request body, just before dispatch.
//
// Independent of the built-in savers (caveman, ponytail): it has its own toggle
// and text, so it works whether or not those are enabled.

import { injectSystemPromptWithResult } from "./systemInject.js";

export function injectCustomPromptWithResult(body, format, text) {
  if (typeof text !== "string" || !text.trim()) return { status: "unsupported", reason: "empty" };
  return injectSystemPromptWithResult(body, format, text);
}

export function injectCustomPrompt(body, format, text) {
  return ["applied", "already-present"].includes(injectCustomPromptWithResult(body, format, text).status);
}

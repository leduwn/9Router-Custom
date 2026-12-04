import { NextResponse } from "next/server";
import { PromptPolicyError } from "@/lib/db/repos/systemPromptsRepo.js";
import { SYSTEM_PROMPT_LIMITS } from "open-sse/config/systemPromptConstants.js";

export function checkPromptOrigin(request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new PromptPolicyError(403, "Cross-origin mutation is not allowed");
  if (!origin) return;
  let parsed;
  try { parsed = new URL(origin); } catch { throw new PromptPolicyError(403, "Invalid origin"); }
  const host = request.headers.get("host") || new URL(request.url).host;
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.host !== host) throw new PromptPolicyError(403, "Cross-origin mutation is not allowed");
}
export async function readPromptJson(request) {
  const maxBytes = SYSTEM_PROMPT_LIMITS.policyBytes + 64 * 1024;
  if (Number(request.headers.get("content-length")) > maxBytes) throw new PromptPolicyError(413, "Request is too large");
  const reader = request.body?.getReader();
  if (!reader) throw new PromptPolicyError(400, "JSON body is required");
  let size = 0, text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new PromptPolicyError(413, "Request is too large"); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new PromptPolicyError(400, "JSON object is required");
    return body;
  } catch (error) {
    if (error instanceof PromptPolicyError) throw error;
    throw new PromptPolicyError(400, "Invalid JSON body");
  } finally { reader.releaseLock(); }
}
export function promptJson(data, { status = 200, etag } = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", ...(etag ? { ETag: etag } : {}) } });
}
export function promptError(error) {
  const known = [400, 403, 404, 409, 413, 428].includes(error.status);
  if (!known) console.error("[SystemPrompts] operation failed", error?.name);
  return promptJson({ error: known ? error.message : "System prompt operation failed" }, { status: known ? error.status : 500, etag: error.etag });
}

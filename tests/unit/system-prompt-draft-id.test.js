import { it, expect, vi } from "vitest";
import { newSystemPromptDraftId } from "../../src/shared/utils/systemPromptDraft.js";
it("can create and duplicate drafts on LAN HTTP without crypto.randomUUID", () => {
  vi.stubGlobal("crypto", undefined);
  try {
    const first = newSystemPromptDraftId();
    expect(first).toMatch(/^draft-[\w-]+$/);
    expect(newSystemPromptDraftId()).not.toBe(first);
  } finally { vi.unstubAllGlobals(); }
});

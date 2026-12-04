let sequence = 0;

// Only a local draft identifier. The server assigns permanent UUIDs on save.
export function newSystemPromptDraftId() {
  return `draft-${Date.now().toString(36)}-${++sequence}`;
}

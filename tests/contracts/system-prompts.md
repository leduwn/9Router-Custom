# System prompt administration contract

Existing dashboard/CLI authentication applies. An inference API key is not an admin credential. Responses are `Cache-Control: no-store`; mutations with a foreign Origin are rejected. These endpoints never call a provider.

- `GET /api/system-prompts` → `{policy,etag,legacy}` and `ETag` header. Legacy settings produce a virtual snapshot without a DB write.
- `PUT /api/system-prompts`: raw policy JSON plus `If-Match` from GET → normalized snapshot. Missing precondition 428; stale snapshot 409; invalid policy 400; excessive request bytes 413. Server owns profile IDs, revisions and timestamps. Never retry a 409 with a new ETag and stale body automatically.
- `POST /api/system-prompts/preview`: `{draft: policy, targetType: "combo"|"model", targetId: comboId|modelIdentifier}` → `{results,warnings}`. Each result includes `selectedModel`, `phase`, `source`, `text`, profile/policy revisions and reason. Candidate preview does not predict runtime adapter/fallback success or provider-specific transforms.
- `POST /api/combos`, `PUT /api/combos/:id`: optional `systemPromptBinding`, paired with `If-Match`, saves combo and binding atomically. Omitting binding preserves it. Only chat combos support binding; names and model arrays retain their existing shape.
- `/api/settings` PATCH cannot directly write `systemPromptPolicy`; legacy `customPromptEnabled/customPrompt` patch the default through a compatibility adapter once policy exists. Scoped bindings stay unchanged; legacy editing a shared profile copies it for the default.

Policy schema and limits: `open-sse/config/systemPromptConstants.js` and `open-sse/services/systemPromptPolicy.js`. Modes are inherit/profile/off; global default cannot inherit and may remember a profile while off. Priority is outer combo, actual canonical model, default. Prompt text is plain text, not executable code or a security policy.

Validation evidence: `tests/unit/system-prompt-api.test.js`, `system-prompt-repo.test.js`, `system-prompt-policy.test.js`, `scoped-system-prompt-routing.test.js`. The adjacent collection can be run against a disposable deployment with an authenticated session; it is not evidence of a live production run.

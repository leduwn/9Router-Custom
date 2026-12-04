import { resolveSystemPrompt } from "open-sse/services/systemPromptPolicy.js";
import { getModelInfo } from "@/sse/services/model.js";
import { PromptPolicyError } from "@/lib/db/repos/systemPromptsRepo.js";
import { SYSTEM_PROMPT_PREVIEW_LIMITS as LIMIT } from "open-sse/config/systemPromptConstants.js";

export async function previewSystemPrompts({ policy, targetType, targetId, combos, settings }) {
  const root = targetType === "combo" ? combos.find((c) => c.id === targetId) : null;
  if (targetType !== "combo" && targetType !== "model") throw new PromptPolicyError(400, "Choose a combo or model");
  if (targetType === "combo" && !root) throw new PromptPolicyError(404, "Combo not found");
  if (root?.kind && !["chat", "llm"].includes(root.kind)) throw new PromptPolicyError(400, "System prompts only apply to chat combos");
  if (typeof targetId !== "string" || !targetId) throw new PromptPolicyError(400, "Target is required");
  if (targetType === "model" && combos.some((c) => c.name === targetId)) throw new PromptPolicyError(400, "Choose a concrete model, not a combo name");
  const results = [], warnings = [];
  let visits = 0, responseBytes = 0, limited = false;
  const warnLimit = () => { if (!limited) warnings.push("Preview limit reached; remaining branches were omitted. Narrow the target to preview them."); limited = true; };
  async function visit(name, parents = [], phase = "user") {
    if (limited) return;
    if (++visits > LIMIT.visits || parents.length > LIMIT.depth || results.length >= LIMIT.results) { warnLimit(); return; }
    if (parents.includes(name)) { warnings.push(`Combo cycle: ${[...parents, name].join(" → ")}`); return; }
    const combo = combos.find((c) => c.name === name);
    if (combo) {
      const config = settings.comboStrategies?.[name] || {};
      const fusion = (config.fallbackStrategy || settings.comboStrategy) === "fusion";
      for (const m of combo.models || []) { if (limited) break; await visit(m, [...parents, name], fusion ? "panel" : phase); }
      if (fusion && combo.models?.length > 1) await visit(config.judgeModel || combo.models[0], [...parents, name], "judge");
      return;
    }
    const info = await getModelInfo(name);
    if (!info?.provider) { warnings.push(`Unresolved model: ${name}`); return; }
    const selectedModel = `${info.provider}/${info.model}`;
    const result = { requestedTarget: root?.name || targetId, rootComboId: root?.id || null, selectedModel, phase, ...resolveSystemPrompt(policy, { rootComboId: root?.id, canonicalModel: selectedModel }) };
    responseBytes += new TextEncoder().encode(JSON.stringify(result)).length;
    if (responseBytes > LIMIT.responseBytes) { warnLimit(); return; }
    results.push(result);
  }
  await visit(root?.name || targetId);
  if (!results.length) warnings.push("No model candidates found");
  warnings.push("Preview lists candidate routes; actual fallback, capacity adapters and provider transforms are determined at request time.");
  return { results, warnings };
}

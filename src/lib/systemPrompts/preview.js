import { resolveSystemPrompt } from "open-sse/services/systemPromptPolicy.js";
import { getModelInfo } from "@/sse/services/model.js";
import { PromptPolicyError } from "@/lib/db/repos/systemPromptsRepo.js";

export async function previewSystemPrompts({ policy, targetType, targetId, combos, settings }) {
  const root = targetType === "combo" ? combos.find((c) => c.id === targetId) : null;
  if (targetType !== "combo" && targetType !== "model") throw new PromptPolicyError(400, "Choose a combo or model");
  if (targetType === "combo" && !root) throw new PromptPolicyError(404, "Combo not found");
  if (root?.kind && !["chat", "llm"].includes(root.kind)) throw new PromptPolicyError(400, "System prompts only apply to chat combos");
  if (typeof targetId !== "string" || !targetId) throw new PromptPolicyError(400, "Target is required");
  const results = [], warnings = [];
  async function visit(name, parents = [], phase = "user") {
    if (parents.includes(name)) { warnings.push(`Combo cycle: ${[...parents, name].join(" → ")}`); return; }
    const combo = combos.find((c) => c.name === name);
    if (combo) {
      const config = settings.comboStrategies?.[name] || {};
      const fusion = (config.fallbackStrategy || settings.comboStrategy) === "fusion";
      for (const m of combo.models || []) await visit(m, [...parents, name], fusion ? "panel" : phase);
      if (fusion && combo.models?.length > 1) await visit(config.judgeModel || combo.models[0], [...parents, name], "judge");
      return;
    }
    const info = await getModelInfo(name);
    if (!info?.provider) { warnings.push(`Unresolved model: ${name}`); return; }
    const selectedModel = `${info.provider}/${info.model}`;
    results.push({ requestedTarget: root?.name || targetId, rootComboId: root?.id || null, selectedModel, phase, ...resolveSystemPrompt(policy, { rootComboId: root?.id, canonicalModel: selectedModel }) });
  }
  await visit(root?.name || targetId);
  if (!results.length) warnings.push("No model candidates found");
  warnings.push("Preview lists candidate routes; actual fallback, capacity adapters and provider transforms are determined at request time.");
  return { results, warnings };
}

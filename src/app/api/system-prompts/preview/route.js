import { getSettings, getCombos } from "@/lib/localDb";
import { checkedPromptPolicy } from "@/lib/db/repos/systemPromptsRepo.js";
import { checkPromptOrigin, readPromptJson, promptJson, promptError } from "@/lib/systemPrompts/http.js";
import { previewSystemPrompts } from "@/lib/systemPrompts/preview.js";

export const dynamic = "force-dynamic";
export async function POST(request) {
  try {
    checkPromptOrigin(request);
    const { draft, targetType, targetId } = await readPromptJson(request);
    const policy = checkedPromptPolicy(draft);
    const [combos, settings] = await Promise.all([getCombos(), getSettings()]);
    return promptJson(await previewSystemPrompts({ policy, targetType, targetId, combos, settings }));
  } catch (error) { return promptError(error); }
}

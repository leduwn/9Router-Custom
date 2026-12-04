import { getSystemPromptPolicy, saveSystemPromptPolicy, checkedPromptPolicy, PromptPolicyError } from "@/lib/db/repos/systemPromptsRepo.js";
import { checkPromptOrigin, readPromptJson, promptJson, promptError } from "@/lib/systemPrompts/http.js";

export const dynamic = "force-dynamic";
export async function GET() {
  try { const snapshot = await getSystemPromptPolicy(); return promptJson(snapshot, snapshot); }
  catch (error) { return promptError(error); }
}
export async function PUT(request) {
  try {
    checkPromptOrigin(request);
    const expectedEtag = request.headers.get("if-match");
    if (!expectedEtag) throw new PromptPolicyError(428, "If-Match is required");
    const draft = checkedPromptPolicy(await readPromptJson(request));
    const snapshot = await saveSystemPromptPolicy({ draft, expectedEtag });
    return promptJson(snapshot, snapshot);
  } catch (error) { return promptError(error); }
}

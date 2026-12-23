"use client";

import { useId } from "react";
import Link from "next/link";
import { SYSTEM_PROMPT_MODES as MODE } from "open-sse/config/systemPromptConstants.js";

export default function SystemPromptBindingField({ binding = { mode: MODE.INHERIT }, profiles = [], onChange, global = false, disabled = false }) {
  const id = useId();
  return <fieldset disabled={disabled} className="space-y-2 rounded-lg border border-border p-3">
    <legend className="px-1 text-sm font-medium">System Prompt</legend>
    {(global ? [[MODE.PROFILE, "Use default instructions"], [MODE.OFF, "Disable by default"]] : [[MODE.INHERIT, "Inherit"], [MODE.PROFILE, "Use specific instructions"], [MODE.OFF, "Disable here"]]).map(([mode, label]) => <label key={mode} className="flex items-center gap-2 text-sm">
      <input type="radio" name={id} value={mode} checked={binding.mode === mode} onChange={() => onChange({ mode, ...((mode === MODE.PROFILE || global) && binding.profileId ? { profileId: binding.profileId } : {}) })} />{label}
    </label>)}
    {(binding.mode === MODE.PROFILE || global) && <label className="block text-xs text-text-muted">Instructions from library
      <select aria-label="Instructions from library" value={binding.profileId || ""} onChange={(e) => onChange({ mode: binding.mode, ...(e.target.value ? { profileId: e.target.value } : {}) })} className="mt-1 w-full rounded border border-border bg-surface px-2 py-2 text-sm text-text-main">
        <option value="">Choose instructions…</option>
        {profiles.map((p) => <option key={p.id} value={p.id} data-i18n-skip="true">{p.name}</option>)}
      </select>
    </label>}
    <p className="text-xs text-text-muted">{global ? "Applies when both combo and model inherit. Disabling retains the selected instructions." : "The outermost combo takes precedence, then the model, then the default. Disabling here stops inheritance."}</p>
    <Link href="/dashboard/system-prompts" className="inline-block text-xs text-primary underline">Library and preview</Link>
  </fieldset>;
}

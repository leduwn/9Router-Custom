"use client";

import { useId } from "react";
import Link from "next/link";
import { SYSTEM_PROMPT_MODES as MODE } from "open-sse/config/systemPromptConstants.js";

export default function SystemPromptBindingField({ binding = { mode: MODE.INHERIT }, profiles = [], onChange, global = false, disabled = false }) {
  const id = useId();
  return <fieldset disabled={disabled} className="space-y-2 rounded-lg border border-border p-3">
    <legend className="px-1 text-sm font-medium">System Prompt</legend>
    {(global ? [[MODE.PROFILE, "Dùng prompt mặc định"], [MODE.OFF, "Tắt mặc định"]] : [[MODE.INHERIT, "Kế thừa"], [MODE.PROFILE, "Dùng prompt riêng"], [MODE.OFF, "Tắt tại đây"]]).map(([mode, label]) => <label key={mode} className="flex items-center gap-2 text-sm">
      <input type="radio" name={id} value={mode} checked={binding.mode === mode} onChange={() => onChange({ mode, ...((mode === MODE.PROFILE || global) && binding.profileId ? { profileId: binding.profileId } : {}) })} />{label}
    </label>)}
    {(binding.mode === MODE.PROFILE || global) && <label className="block text-xs text-text-muted">Prompt trong thư viện
      <select aria-label="Prompt trong thư viện" value={binding.profileId || ""} onChange={(e) => onChange({ mode: binding.mode, ...(e.target.value ? { profileId: e.target.value } : {}) })} className="mt-1 w-full rounded border border-border bg-surface px-2 py-2 text-sm text-text-main">
        <option value="">Chọn prompt…</option>
        {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>}
    <p className="text-xs text-text-muted">{global ? "Chỉ áp dụng khi combo và model kế thừa. Tắt vẫn nhớ lựa chọn." : "Combo ngoài cùng ưu tiên hơn model, sau đó mới đến mặc định. Tắt tại đây dừng kế thừa."}</p>
    <Link href="/dashboard/system-prompts" className="inline-block text-xs text-primary underline">Thư viện và xem trước</Link>
  </fieldset>;
}

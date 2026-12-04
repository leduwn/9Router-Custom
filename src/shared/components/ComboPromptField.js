"use client";

import { useState, useEffect } from "react";
import SystemPromptBindingField from "./SystemPromptBindingField";

export default function ComboPromptField({ comboId, onChange }) {
  const [snapshot, setSnapshot] = useState(null);
  const [binding, setBinding] = useState({ mode: "inherit" });
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/system-prompts", { cache: "no-store", signal: controller.signal }).then(async (r) => {
      const data = await r.json(); if (!r.ok) throw new Error(data.error || "Không tải được prompt"); return data;
    }).then((data) => {
      if (controller.signal.aborted) return;
      const initial = data.policy.comboBindings[comboId] || { mode: "inherit" };
      setSnapshot(data); setBinding(initial); onChange({ systemPromptBinding: initial, promptEtag: data.etag });
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [comboId, onChange, attempt]);
  const reload = () => { setSnapshot(null); setError(""); onChange(null); setAttempt((n) => n + 1); };
  if (error) return <div role="alert" className="text-sm text-red-500">{error} <button type="button" className="underline" onClick={reload}>Tải lại cấu hình prompt</button></div>;
  if (!snapshot) return <p role="status" className="text-xs text-text-muted">Đang tải cấu hình prompt…</p>;
  return <div className="space-y-2"><SystemPromptBindingField binding={binding} profiles={snapshot.policy.profiles} onChange={(value) => { setBinding(value); onChange({ systemPromptBinding: value, promptEtag: snapshot.etag }); }} />
    {binding.mode === "inherit" && <p className="text-xs text-text-muted">Các model fallback có thể dùng prompt khác nhau. Fusion áp dụng cho cả panel và judge.</p>}
    <button type="button" className="text-xs text-primary underline" onClick={reload}>Tải cấu hình mới nhất (bỏ lựa chọn chưa lưu)</button>
  </div>;
}

"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import Modal from "./Modal";
import Button from "./Button";
import SystemPromptBindingField from "./SystemPromptBindingField";

const PromptContext = createContext(null);
export function SystemPromptModelScope({ providerId, children }) {
  const [snapshot, setSnapshot] = useState(null), [error, setError] = useState("");
  const reload = useCallback(async (signal) => {
    try {
      const res = await fetch("/api/system-prompts", { cache: "no-store", signal });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Không tải được prompt");
      if (!signal?.aborted) { setSnapshot(data); setError(""); }
      return data;
    } catch (e) { if (!signal?.aborted) setError(e.message); return null; }
  }, []);
  useEffect(() => { const controller = new AbortController(); Promise.resolve().then(() => reload(controller.signal)); return () => controller.abort(); }, [reload, providerId]);
  return <PromptContext.Provider value={{ snapshot, setSnapshot, error, reload, providerId }}>{children}</PromptContext.Provider>;
}

export default function ModelPromptControl({ model }) {
  const context = useContext(PromptContext);
  const [open, setOpen] = useState(false), [binding, setBinding] = useState({ mode: "inherit" });
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  if (!context) return null;
  const { snapshot, setSnapshot, providerId } = context;
  const key = `${providerId}/${model.slice(model.indexOf("/") + 1)}`;
  const current = snapshot?.policy.modelBindings[key];
  const label = !snapshot ? "Prompt…" : !current || current.mode === "inherit" ? "Kế thừa" : current.mode === "off" ? "Prompt tắt" : "Prompt riêng";
  const dirty = JSON.stringify(binding) !== JSON.stringify(current || { mode: "inherit" });
  const close = () => { if (!saving && (!dirty || window.confirm("Bỏ lựa chọn prompt chưa lưu?"))) setOpen(false); };
  async function save() {
    setSaving(true); setError("");
    try {
      const policy = { ...snapshot.policy, modelBindings: { ...snapshot.policy.modelBindings, [key]: binding } };
      const res = await fetch("/api/system-prompts", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": snapshot.etag }, body: JSON.stringify(policy) });
      const data = await res.json(); if (!res.ok) throw new Error(res.status === 409 ? "Cấu hình đã đổi ở nơi khác. Lựa chọn vẫn được giữ; tải mới để thử lại." : data.error || "Không lưu được prompt");
      setSnapshot(data); setOpen(false);
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  return <><button type="button" title={`System Prompt: ${key}`} className="rounded border border-border px-1.5 py-1 text-[10px] text-primary" onClick={() => { setBinding(current || { mode: "inherit" }); setError(""); setOpen(true); }}>{label}</button>
    {open && <Modal isOpen onClose={close} title="System Prompt cho model"><div className="space-y-3"><p className="break-all font-mono text-xs">{key}</p>{context.error && <p role="alert" className="text-sm text-red-500">{context.error}</p>}{error && <p role="alert" className="text-sm text-red-500">{error}</p>}{snapshot && <SystemPromptBindingField binding={binding} profiles={snapshot.policy.profiles} disabled={saving} onChange={setBinding} />}<p className="text-xs text-text-muted">Áp dụng cho chat. Combo đã chọn prompt riêng có ưu tiên cao hơn. Có hiệu lực từ request tiếp theo.</p><div className="flex flex-wrap justify-end gap-2"><Button size="sm" variant="ghost" disabled={saving} onClick={async () => { if (dirty && !window.confirm("Tải cấu hình mới và bỏ lựa chọn chưa lưu?")) return; const latest = await context.reload(); if (latest) { setBinding(latest.policy.modelBindings[key] || { mode: "inherit" }); setError(""); } }}>Tải mới</Button><Button size="sm" variant="ghost" disabled={saving} onClick={close}>Hủy</Button><Button size="sm" disabled={saving || !snapshot || (binding.mode === "profile" && !binding.profileId)} onClick={save}>{saving ? "Đang lưu…" : "Lưu và áp dụng"}</Button></div></div></Modal>}
  </>;
}

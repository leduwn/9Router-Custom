"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Button, Input, Modal } from "@/shared/components";
import SystemPromptBindingField from "@/shared/components/SystemPromptBindingField";
import { validateSystemPromptPolicy } from "open-sse/services/systemPromptPolicy.js";
import { SYSTEM_PROMPT_LIMITS as LIMIT } from "open-sse/config/systemPromptConstants.js";
import { newSystemPromptDraftId } from "@/shared/utils/systemPromptDraft.js";
import { translate, translateMessage } from "@/i18n/runtime";

const box = "rounded-xl border border-border bg-surface p-4";
const selectClass = "w-full rounded-lg border border-border bg-surface p-2 text-sm text-text-main";
const chatCombo = (c) => !c.kind || ["chat", "llm"].includes(c.kind);
const bindingLabel = (b, profiles) => !b || b.mode === "inherit" ? "Inherit" : b.mode === "off" ? "Disable here" : profiles.find((p) => p.id === b.profileId)?.name || "Missing instruction profile";
const previewPhases = { user: "Request", panel: "Panel model", judge: "Judge model" };
const previewSources = { none: "No assignment", combo: "Combo", model: "Model", default: "Default" };
const previewReasons = {
  "not-configured": "No instruction configured",
  "invalid-policy": "Invalid instruction settings",
  "invalid-binding": "Invalid assignment",
  "missing-profile": "Missing instruction profile",
  off: "Disabled",
  selected: "Using assigned instructions",
};
function references(policy, id, combos) {
  const names = [];
  if (policy.defaultBinding.profileId === id) names.push(`Default${policy.defaultBinding.mode === "off" ? " (disabled)" : ""}`);
  for (const [key, b] of Object.entries(policy.comboBindings)) if (b.profileId === id) names.push(`Combo: ${combos.find((c) => c.id === key)?.name || key}`);
  for (const [key, b] of Object.entries(policy.modelBindings)) if (b.profileId === id) names.push(`Model: ${key}`);
  return names;
}

export default function SystemPromptsClient({ initialModel = "" }) {
  const [snapshot, setSnapshot] = useState(null), [draft, setDraft] = useState(null);
  const [combos, setCombos] = useState([]), [models, setModels] = useState([]);
  const [tab, setTab] = useState(initialModel ? "assign" : "library"), [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [editor, setEditor] = useState(null), [editorBase, setEditorBase] = useState("");
  const [modelTarget, setModelTarget] = useState(initialModel), [comboTarget, setComboTarget] = useState("");
  const [previewType, setPreviewType] = useState(initialModel ? "model" : "combo"), [previewTarget, setPreviewTarget] = useState(initialModel);
  const [preview, setPreview] = useState(null), [previewBusy, setPreviewBusy] = useState(false);
  const previewSequence = useRef(0);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(snapshot?.policy);
  const editorDirty = !!editor && JSON.stringify(editor) !== editorBase;
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true); setError("");
    try {
      const [p, c, m] = await Promise.all([fetch("/api/system-prompts", { cache: "no-store" }), fetch("/api/combos", { cache: "no-store" }), fetch("/api/models", { cache: "no-store" })]);
      const data = await p.json(); if (!p.ok) throw new Error(data.error || "Could not load instruction settings");
      const comboData = c.ok ? await c.json() : { combos: [] }, modelData = m.ok ? await m.json() : { models: [] };
      if (sequence !== loadSequence.current) return;
      setSnapshot(data); setDraft(data.policy); setCombos((comboData.combos || []).filter(chatCombo));
      setModels((modelData.models || []).filter((v) => !v.kind || ["chat", "llm"].includes(v.kind)));
      if (!c.ok || !m.ok) setNotice("Some targets could not be loaded. Enter a model directly or reload the page.");
    } catch (e) { if (sequence === loadSequence.current) setError(e.message); }
    finally { if (sequence === loadSequence.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const loadState = loadSequence, previewState = previewSequence;
    Promise.resolve().then(load);
    return () => { loadState.current++; previewState.current++; };
  }, [load]);
  useEffect(() => {
    if (!dirty && !editorDirty) return;
    const before = (event) => { event.preventDefault(); event.returnValue = ""; };
    const navigate = (event) => {
      const link = event.target.closest?.("a[href]");
      if (link && link.href !== window.location.href && !window.confirm(translate("Leave and discard the unsaved draft?"))) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", before); document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", before); document.removeEventListener("click", navigate, true); };
  }, [dirty, editorDirty]);
  useEffect(() => { previewSequence.current++; }, [draft, previewType, previewTarget]);
  const previewKey = JSON.stringify([draft, previewType, previewTarget]);
  const shownPreview = preview?.key === previewKey ? preview : null;

  async function save(next = draft) {
    const checked = validateSystemPromptPolicy(next);
    if (!checked.ok) { setError(checked.errors.join("; ")); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const res = await fetch("/api/system-prompts", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": snapshot.etag }, body: JSON.stringify(next) });
      const data = await res.json();
      if (!res.ok) throw new Error(res.status === 409 ? "Settings changed elsewhere. Your draft is still here. Copy any edits you want to keep before reloading." : data.error || "Could not save instructions");
      setSnapshot(data); setDraft(data.policy); setEditor(null); setNotice("Saved. Changes apply starting with the next request.");
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }
  function changeBinding(field, key, value) {
    setDraft((p) => ({ ...p, [field]: field === "defaultBinding" ? value : { ...p[field], [key]: value } }));
    setNotice("");
  }
  function openEditor(profile) { setEditor(structuredClone(profile)); setEditorBase(JSON.stringify(profile)); }
  function closeEditor() { if (!saving && (!editorDirty || window.confirm(translate("Discard unsaved instruction edits?")))) setEditor(null); }
  async function saveEditor() {
    const exists = draft.profiles.some((p) => p.id === editor.id);
    const next = { ...draft, profiles: exists ? draft.profiles.map((p) => p.id === editor.id ? editor : p) : [...draft.profiles, editor] };
    await save(next);
  }
  function removeProfile(profile) {
    const used = references(draft, profile.id, combos);
    if (used.length) { setError(`Remove or change these assignments before deleting: ${used.join(", ")}`); return; }
    if (window.confirm(translateMessage("Remove “{name}” from the draft?", { name: profile.name }))) setDraft({ ...draft, profiles: draft.profiles.filter((p) => p.id !== profile.id) });
  }
  async function resolveModelTarget() {
    if (!modelTarget.trim()) return;
    setError(""); setPreviewBusy(true);
    try {
      const res = await fetch("/api/system-prompts/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft, targetType: "model", targetId: modelTarget.trim() }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error);
      const key = data.results?.[0]?.selectedModel; if (!key) throw new Error("Could not resolve model identifier");
      setModelTarget(key); setDraft((p) => ({ ...p, modelBindings: { ...p.modelBindings, [key]: p.modelBindings[key] || { mode: "inherit" } } }));
      setNotice(translateMessage("Resolved model: {model}. Choose a setting, then click Save and apply.", { model: key }));
    } catch (e) { setError(e.message); } finally { setPreviewBusy(false); }
  }
  async function runPreview() {
    const sequence = ++previewSequence.current;
    setPreviewBusy(true); setError("");
    try {
      const res = await fetch("/api/system-prompts/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft, targetType: previewType, targetId: previewTarget }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error);
      if (sequence === previewSequence.current) setPreview({ ...data, key: previewKey });
    } catch (e) { if (sequence === previewSequence.current) setError(e.message); }
    finally { setPreviewBusy(false); }
  }
  if (loading) return <p role="status" className="p-6">Loading system prompts…</p>;
  if (!draft) return <div role="alert" className="p-6">{error}<Button onClick={load}>Retry</Button></div>;
  const matchingProfiles = draft.profiles.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()));
  const modelKeys = Object.keys(draft.modelBindings).filter((key) => key.toLowerCase().includes(search.toLowerCase()));
  const selectedCombo = combos.find((c) => c.id === comboTarget);
  return <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold">System Prompts</h1><p className="mt-1 text-sm text-text-muted">Chat instructions · Combo → model → default</p></div>
      <div className="flex gap-2"><Button variant="ghost" disabled={saving} onClick={() => { if ((!dirty && !editorDirty) || window.confirm(translate("Reload and discard the draft?"))) load(); }}>Reload</Button><Button disabled={!dirty || saving} onClick={() => save()}>{saving ? "Saving…" : "Save and apply"}</Button></div>
    </div>
    {dirty && <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm">Unsaved changes. Preview uses your draft. Live requests change after you save.</p>}
    {error && <p role="alert" className="rounded-lg border border-red-500/30 p-3 text-sm text-red-500">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm">{notice}</p>}
    <div className="flex gap-2" role="tablist" aria-label="System Prompts">{[["library", "Library"], ["assign", "Assignments"], ["preview", "Preview"]].map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={`rounded-lg px-4 py-2 text-sm ${tab === key ? "bg-primary/10 text-primary" : "text-text-muted"}`} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab !== "preview" && <Input id="prompt-search" label="Search" placeholder="Instruction, combo, or model name…" value={search} onChange={(e) => setSearch(e.target.value)} />}
    {tab === "library" && <section className={box}><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-medium">Library ({draft.profiles.length}/{LIMIT.profiles})</h2><Button disabled={saving || draft.profiles.length >= LIMIT.profiles} onClick={() => openEditor({ id: newSystemPromptDraftId(), name: "", description: "", text: "", revision: 0 })}>Create instruction</Button></div>
      {!matchingProfiles.length && <p className="text-sm text-text-muted">No matching instructions. Create one and assign it to a combo or model.</p>}
      <div className="space-y-3">{matchingProfiles.map((p) => <article key={p.id} className="flex flex-wrap justify-between gap-3 border-t border-border py-3"><div className="min-w-0"><h3 data-i18n-skip="true" className="break-words font-medium">{p.name}</h3><p data-i18n-skip="true" className="break-words text-sm text-text-muted">{p.description}</p><p className="mt-1 text-xs text-text-muted">{references(draft, p.id, combos).length} assignments · revision {p.revision}{p.updatedAt ? ` · ${new Date(p.updatedAt).toLocaleString("vi-VN")}` : ""}</p></div><div className="flex gap-2"><Button size="sm" variant="ghost" disabled={saving} onClick={() => openEditor(p)}>Edit</Button><Button size="sm" variant="ghost" disabled={saving || draft.profiles.length >= LIMIT.profiles} onClick={() => openEditor({ ...p, id: newSystemPromptDraftId(), name: `${p.name.slice(0, 70)} (copy)`, revision: 0 })}>Duplicate</Button><Button size="sm" variant="ghost" disabled={saving} onClick={() => removeProfile(p)}>Delete</Button></div></article>)}</div>
    </section>}
    {tab === "assign" && <div className="grid gap-4 lg:grid-cols-2"><section className={box}><h2 className="mb-3 font-medium">Global default</h2><SystemPromptBindingField global binding={draft.defaultBinding} profiles={draft.profiles} disabled={saving} onChange={(b) => changeBinding("defaultBinding", null, b)} /></section>
      <section className={box}><h2 className="mb-3 font-medium">By combo</h2><select aria-label="Choose combo" className={selectClass} value={comboTarget} onChange={(e) => setComboTarget(e.target.value)}><option value="">Choose a combo…</option>{combos.filter((c) => c.name.toLowerCase().includes(search.toLowerCase())).map((c) => <option key={c.id} value={c.id}>{c.name} · {bindingLabel(draft.comboBindings[c.id], draft.profiles)}</option>)}</select>
        {selectedCombo && <div className="mt-3"><SystemPromptBindingField binding={draft.comboBindings[comboTarget]} profiles={draft.profiles} disabled={saving} onChange={(b) => changeBinding("comboBindings", comboTarget, b)} /><p className="mt-2 text-xs text-text-muted">A combo keeps its own instructions during fallback. With inheritance, models may use different instructions. Fusion has a panel and a judge.</p><button className="mt-2 text-sm text-primary underline" onClick={() => { setPreviewType("combo"); setPreviewTarget(comboTarget); setTab("preview"); }}>Preview this combo</button></div>}
        {Object.keys(draft.comboBindings).filter((id) => !combos.some((c) => c.id === id)).map((id) => <div key={id} className="mt-3 text-xs text-amber-500">Combo not found: {id} <button className="underline" onClick={() => setDraft((p) => { const map = { ...p.comboBindings }; delete map[id]; return { ...p, comboBindings: map }; })}>Remove assignment</button></div>)}
      </section>
      <section className={`${box} lg:col-span-2`}><h2 className="mb-3 font-medium">By model</h2><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1"><Input id="prompt-model" label="Provider/model or alias to resolve" value={modelTarget} onChange={(e) => setModelTarget(e.target.value)} list="prompt-model-catalog" placeholder="provider/model-id" /></div><Button disabled={saving || previewBusy || !modelTarget.trim()} onClick={resolveModelTarget}>Choose model</Button></div><datalist id="prompt-model-catalog">{models.map((m) => <option key={m.fullModel} value={m.fullModel}>{m.name || m.model}</option>)}</datalist>
        <div className="mt-4 grid gap-3 md:grid-cols-2">{modelKeys.map((key) => <div key={key}><p className="mb-2 break-all font-mono text-xs">{key}</p><SystemPromptBindingField binding={draft.modelBindings[key]} profiles={draft.profiles} disabled={saving} onChange={(b) => changeBinding("modelBindings", key, b)} /><button className="mt-2 text-xs text-text-muted underline" disabled={saving} onClick={() => setDraft((p) => { const map = { ...p.modelBindings }; delete map[key]; return { ...p, modelBindings: map }; })}>Remove assignment and inherit</button></div>)}</div>
        <p className="mt-3 text-xs text-text-muted">Assignments use the canonical model ID. If an alias points to another model, that model’s settings apply. A combo’s own instructions take precedence.</p>
      </section>
    </div>}
    {tab === "preview" && <section className={`${box} space-y-4`}><p className="text-sm text-text-muted">This preview shows the instructions the gateway would add. It sends no request to the model and uses no tokens.</p><div className="flex flex-wrap gap-2"><select aria-label="Target type" className={`${selectClass} sm:w-40`} value={previewType} onChange={(e) => { setPreviewType(e.target.value); setPreviewTarget(""); }}><option value="combo">Combo</option><option value="model">Model</option></select>{previewType === "combo" ? <select aria-label="Combo to preview" className={`${selectClass} sm:w-64`} value={previewTarget} onChange={(e) => setPreviewTarget(e.target.value)}><option value="">Choose a combo…</option>{combos.map((c) => <option key={c.id} value={c.id} data-i18n-skip="true">{c.name}</option>)}</select> : <input aria-label="Model to preview" className={`${selectClass} sm:w-72`} value={previewTarget} onChange={(e) => setPreviewTarget(e.target.value)} placeholder="provider/model" list="prompt-preview-models" />}<datalist id="prompt-preview-models">{models.map((m) => <option key={m.fullModel} value={m.fullModel} />)}</datalist><Button disabled={!previewTarget || previewBusy || saving} onClick={runPreview}>{previewBusy ? "Preparing preview…" : "Preview"}</Button></div>
      {shownPreview?.warnings?.map((w) => <p key={w} className="text-xs text-amber-500">{w}</p>)}{shownPreview?.results?.map((r, i) => <article key={`${r.selectedModel}-${i}`} className="rounded-lg border border-border p-3"><p className="break-all font-mono text-sm"><code>{r.selectedModel}</code> · {previewPhases[r.phase]}</p><p className="my-2 text-xs text-text-muted">{previewSources[r.source]} · {previewReasons[r.reason]} · <span>Profile revision</span>{" "}{r.profileRevision ?? "—"} · <span>Policy revision</span>{" "}{r.policyRevision}</p>{r.text && <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-2 p-3 text-xs">{r.text}</pre>}{!r.text && <p className="text-sm text-text-muted">No instructions added from the library.</p>}{r.text && <button className="mt-2 text-sm text-primary underline" onClick={async () => { try { await navigator.clipboard.writeText(r.text); setNotice("Instructions copied."); } catch { setError("Could not access the clipboard. Select and copy the text from the preview."); } }}>Copy</button>}</article>)}
    </section>}
    <p className="text-xs text-text-muted">Instructions do not grant tool access. Their content uses input tokens and can affect caching. If request body logging is enabled, logs may include these instructions.</p>
    {editor && <Modal isOpen onClose={closeEditor} title="Edit system prompt" size="full"><div className="space-y-4"><Input autoFocus id="prompt-name" label="Instruction name" maxLength={LIMIT.name} value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })} /><Input id="prompt-description" label="Description" maxLength={LIMIT.description} value={editor.description} onChange={(e) => setEditor({ ...editor, description: e.target.value })} /><label htmlFor="prompt-text" className="block text-sm font-medium">Plain text instructions</label><textarea id="prompt-text" rows={12} value={editor.text} onChange={(e) => setEditor({ ...editor, text: e.target.value })} className="w-full rounded-lg border border-border bg-surface-2 p-3 font-mono text-sm" /><p className="text-xs text-text-muted">{editor.text.length} characters · {new TextEncoder().encode(editor.text).length}/{LIMIT.textBytes} UTF-8 bytes. Instructions are treated as plain text.</p><p className="break-words text-sm">Assigned to: {references(draft, editor.id, combos).join(", ") || "Not assigned"}</p><p className="text-xs text-text-muted">Saving applies all pending edits on this page starting with the next request.</p>{error && <p role="alert" className="text-sm text-red-500">{error}</p>}<div className="flex justify-end gap-2"><Button variant="ghost" disabled={saving} onClick={closeEditor}>Cancel</Button><Button disabled={saving || !editor.name.trim() || !editor.text.trim() || new TextEncoder().encode(editor.text).length > LIMIT.textBytes} onClick={saveEditor}>{saving ? "Saving…" : "Save and apply"}</Button></div></div></Modal>}
  </div>;
}

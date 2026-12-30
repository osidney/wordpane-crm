"use client";
import Link from "next/link"

import { AppearanceButton, AppearanceEditor } from "./stage-appearance";
import { defaultAppearance, isStageEmoji, type StageAppearance } from "@/lib/stage-appearance";
import { useState } from "react";
import { ArrowDown, ArrowUp, Columns3, Plus, Settings2, Trash2 } from "lucide-react";
import type { StageDto } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";

export function StageManager({
  stages,
  onClose,
  onChanged,
}: {
  stages: StageDto[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<StageDto | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ id: string; original: StageAppearance } | null>(null);
  const editing = editor?.id;
  const [draft, setDraft] = useState<StageAppearance>(defaultAppearance);
  const [newAppearance, setNewAppearance] = useState<StageAppearance>(defaultAppearance);
  const [saving, setSaving] = useState(false);
  const editedStage = stages.find(stage => stage.id === editing);
  const colorChanged = editor && draft.color !== editor.original.color;
  const emojiChanged = editor && draft.emoji !== editor.original.emoji;
  const dirty = !!(editedStage || editing === "new") && !!(colorChanged || emojiChanged);
  const invalidEmoji = !!draft.emoji && !isStageEmoji(draft.emoji);

  function customize(stage?: StageDto) {
    if (saving) return;
    const id = stage?.id ?? "new";
    const original = stage ? { color: stage.color ?? null, emoji: stage.emoji ?? null } : newAppearance;
    setDraft(original);
    setEditor(editing === id ? null : { id, original });
    setError(null);
  }

  async function saveAppearance(stage: StageDto, close = false) {
    if (saving || invalidEmoji) return;
    if (!dirty) {
      setEditor(null);
      return;
    }
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/pipeline/stages/${stage.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        color: colorChanged ? draft.color : undefined,
        emoji: emojiChanged ? draft.emoji : undefined,
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setError("Não foi possível salvar a aparência da etapa.");
      return;
    }
    setEditor(null);
    onChanged();
    if (close) onClose();
  }

  async function rename(stage: StageDto, name: string) {
    if (!name.trim() || name.trim() === stage.name) return;
    setError(null);
    const res = await fetch(`/api/pipeline/stages/${stage.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("Não foi possível renomear a etapa.");
      return;
    }
    onChanged();
  }

  async function move(stage: StageDto, dir: -1 | 1) {
    const sorted = [...stages].sort((a, b) => a.position - b.position);
    const idx = sorted.findIndex((s) => s.id === stage.id);
    const swap = sorted[idx + dir];
    if (!swap) return;
    setError(null);
    const responses = await Promise.all([
      fetch(`/api/pipeline/stages/${stage.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ position: swap.position }),
      }),
      fetch(`/api/pipeline/stages/${swap.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ position: stage.position }),
      }),
    ]).catch(() => null);
    if (!responses?.every((res) => res.ok)) setError("Não foi possível atualizar a ordem das etapas.");
    onChanged();
  }

  async function add() {
    if (!newName.trim() || adding || editing === "new") return;
    setAdding(true);
    setError(null);
    const res = await fetch("/api/pipeline/stages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...newAppearance, name: newName.trim(), funnelId: stages[0]?.funnelId }),
    }).catch(() => null);
    setAdding(false);
    if (!res?.ok) {
      setError("Não foi possível adicionar a etapa.");
      return;
    }
    setNewName("");
    setNewAppearance(defaultAppearance);
    onChanged();
  }

  async function remove(stage: StageDto, moveToId: string | null) {
    setError(null);
    const url = moveToId
      ? `/api/pipeline/stages/${stage.id}?moveTo=${moveToId}`
      : `/api/pipeline/stages/${stage.id}`;
    const res = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (res?.status === 409) {
      const data = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      if (data?.error?.code === "stage_has_leads") {
        setDeleting(stage);
        setMoveTo("");
        return;
      }
      setError(data?.error?.message ?? "Não foi possível excluir");
      return;
    }
    if (!res?.ok) {
      setError("Não foi possível excluir a etapa.");
      return;
    }
    setDeleting(null);
    setMoveTo("");
    onChanged();
  }

  const sorted = [...stages].sort((a, b) => a.position - b.position);

  return (
    <CrmDialog
      title="Gerenciar etapas"
      description="Organize as etapas deste funil de vendas."
      icon={Columns3}
      onClose={onClose}
      busy={adding || saving}
      footer={
        dirty && editedStage ? (
          <Button size="sm" disabled={adding || saving || invalidEmoji}
            onClick={() => void saveAppearance(editedStage, true)}>
            {saving ? "Salvando…" : "Salvar e concluir"}
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={onClose} disabled={adding || saving || dirty}>Concluir</Button>
        )
      }
    >
      <form
        className="mb-4 space-y-1.5 rounded-xl border bg-subtle p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <label className="block text-sm font-medium" htmlFor="new-stage-name">Nova etapa</label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AppearanceButton name="nova etapa" value={editing === "new" ? draft : newAppearance}
            disabled={saving || dirty} expanded={editing === "new"} onClick={() => customize()} />
          <Input
            id="new-stage-name"
            className="min-w-32 flex-1 bg-card"
            placeholder="Ex.: Em negociação"
            value={newName}
            disabled={adding}
            onChange={(event) => setNewName(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={!newName.trim() || adding || editing === "new"}>
            <Plus size={16} /> {adding ? "Adicionando…" : "Adicionar"}
          </Button>
        </div>
        {editing === "new" && <AppearanceEditor value={draft} change={setDraft} busy={adding}
          onCancel={() => setEditor(null)} onSave={() => { setNewAppearance(draft); setEditor(null); }} />}
      </form>
      <p className="mb-2 text-xs text-text-2">{dirty
        ? "Aplique ou cancele a alteração antes de editar outra etapa."
        : "Clique no ícone para escolher cor e emoji. Use as setas para reordenar."}</p>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {sorted.map((stage, index) => (
          <li key={stage.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2">
            <AppearanceButton name={stage.name} kind={stage.kind} value={editing === stage.id ? draft : stage}
              disabled={saving || dirty} expanded={editing === stage.id} onClick={() => customize(stage)} />
            <Input
              key={stage.name}
              aria-label={`Nome da etapa ${stage.name}`}
              defaultValue={stage.name}
              onBlur={(event) => {
                const input = event.currentTarget;
                if (!input.value.trim()) input.value = stage.name;
                void rename(stage, input.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="min-w-28 flex-1"
            />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {stage.kind !== "open" ? (
                <Badge variant={stage.kind === "won" ? "success" : "secondary"}>
                  {stage.kind === "won" ? "Ganho" : "Perdido"}
                </Badge>
              ) : (
                <Button variant="ghost" size="icon" className="size-8 text-danger-text" aria-label={`Excluir etapa ${stage.name}`} title="Excluir etapa" onClick={() => void remove(stage, null)}>
                  <Trash2 size={16} />
                </Button>
              )}
              <Button variant="ghost" size="icon" className="size-8" disabled={index === 0} aria-label={`Mover ${stage.name} para cima`} title="Mover para cima" onClick={() => void move(stage, -1)}>
                <ArrowUp size={16} />
              </Button>
              <Button variant="ghost" size="icon" className="size-8" disabled={index === sorted.length - 1} aria-label={`Mover ${stage.name} para baixo`} title="Mover para baixo" onClick={() => void move(stage, 1)}>
                <ArrowDown size={16} />
              </Button>
            </div>
            {editing === stage.id && <AppearanceEditor value={draft} change={setDraft} busy={saving}
              onCancel={() => setEditor(null)} onSave={() => void saveAppearance(stage)} />}
          </li>
        ))}
      </ul>

      {deleting && (
        <div className="mt-3 space-y-2 rounded-xl border border-warning-soft bg-warning-tint p-3">
          <p className="text-sm text-warning-text">A etapa “{deleting.name}” contém negociações. Escolha para onde movê-las antes de excluir.</p>
          <label htmlFor="stage-destination" className="block text-xs font-medium">Etapa de destino</label>
          <select id="stage-destination" value={moveTo} onChange={(event) => setMoveTo(event.target.value)} className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
            <option value="">Selecione uma etapa</option>
            {sorted.filter((stage) => stage.id !== deleting.id).map((stage) => (
              <option key={stage.id} value={stage.id}>{stage.name}</option>
            ))}
          </select>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setDeleting(null); setMoveTo(""); }}>Cancelar exclusão</Button>
            <Button variant="destructive" size="sm" disabled={!moveTo} onClick={() => void remove(deleting, moveTo)}>Mover e excluir</Button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
      <Link href="/settings/funnels" className="mt-4 inline-flex items-center gap-2 text-sm text-brand-text hover:underline">
        <Settings2 size={16} aria-hidden /> Configurar funis de vendas e conversões
      </Link>
    </CrmDialog>
  );
}

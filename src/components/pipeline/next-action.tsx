"use client";

import { askCrm } from "@/components/ui/ask-crm";
import { useState } from "react";
import { Bell } from "lucide-react";
import type { BoardLead } from "./pipeline-client";
import type { TeamDirectory } from "@/lib/work-queue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function localInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export type ActionLead = Pick<
  BoardLead,
  "id" | "additionalActions" | "nextAction" | "nextDue" | "reminderMinutes" | "nextOwner" | "conversationOwner" | "nextVersion"
>;

type ActionProps = {
  lead: ActionLead;
  team: TeamDirectory;
  onChanged: (saved: boolean) => Promise<void>;
  onCancel?: () => void;
};

export function NextAction(props: ActionProps) {
  const {lead, team} = props;
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(lead.nextAction ? "current" : "new");
  const actions = lead.nextAction ? [{...lead, id:"current"}, ...lead.additionalActions ?? []] : [];
  const selected = actions.find(item => item.id === target);
  const draft = {
    ...lead, nextAction:selected?.nextAction ?? null, nextDue:selected?.nextDue ?? null,
    nextOwner:selected?.nextOwner ?? null, reminderMinutes:selected ? selected.reminderMinutes : 15,
  };
  return <>
    {actions.length > 0 && (
      <div className="grid gap-2 border-b p-4">
        {actions.map(item => (
          <button key={item.id} type="button" disabled={busy} aria-pressed={target === item.id}
            onClick={() => setTarget(item.id)}
            className="min-w-0 rounded-lg border p-2 text-left text-sm hover:bg-subtle aria-pressed:border-brand aria-pressed:bg-brand-soft">
            <span className="block break-words font-medium">{item.nextAction}</span>
            <span className="text-xs text-text-3">
              {item.nextDue ? new Date(item.nextDue).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}) : "Sem prazo"}
              {" · "}{team.members.find(m => m.id === item.nextOwner)?.name ?? "Sem responsável"}
            </span>
          </button>
        ))}
        <Button type="button" size="sm" variant="outline" disabled={busy || target === "new"} onClick={() => setTarget("new")}>
          + Adicionar ação
        </Button>
      </div>
    )}
    <ActionForm key={target} {...props} lead={draft} target={target} busy={busy} setBusy={setBusy} />
  </>;
}

function ActionForm({
  target, busy, setBusy,
  lead,
  team,
  onChanged,
  onCancel,
}: ActionProps & { target: string; busy: boolean; setBusy: (value:boolean) => void }) {
  const [title, setTitle] = useState(lead.nextAction ?? "");
  const [due, setDue] = useState(localInput(lead.nextDue));
  const [minutes, setMinutes] = useState(lead.reminderMinutes);
  const [owner, setOwner] = useState(lead.nextOwner ?? lead.conversationOwner ?? team.current);
  const [error, setError] = useState("");
  const canSave = Boolean(title.trim() && due && owner);
  const inDialog = Boolean(onCancel);

  async function save(done: boolean) {
    if (busy || (!done && !canSave)) return;
    setBusy(true);
    setError("");
    try {
      const action = done ? null : { title, owner, reminderMinutes: minutes, due: new Date(due).toISOString() };
      const response = await fetch(`/api/pipeline/leads/${lead.id}/next-action`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: lead.nextVersion, target, action }),
      });
      if (!response.ok) {
        setError((await response.json()).error.message);
        if (response.status === 409) (await askCrm({title:"Oferta atualizada", message:"Outra pessoa alterou a oferta. Confira os dados atualizados.", confirmLabel:"Entendi", tone:"info", cancelLabel: ""}));
      }
      if (response.ok) window.dispatchEvent(new Event("action-reminders-changed"));
      if (response.ok || response.status === 409) await onChanged(response.ok);
    } catch {
      setError("Não foi possível salvar a próxima ação.");
    } finally {
      setBusy(false);
    }
  }

  const field = inDialog
    ? "h-10 min-w-0 w-full rounded-xl border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft disabled:opacity-50"
    : "block w-full rounded-md border bg-background p-2 text-sm";
  const label = inDialog ? "grid min-w-0 gap-1.5 text-sm font-medium" : "grid gap-1 text-xs";

  return (
    <form
      className={inDialog ? undefined : "border-b p-4"}
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <div className={inDialog ? "space-y-4 px-4 py-5 sm:px-5" : "space-y-3"}>
        <h3 className="kicker">{lead.nextAction ? "Editar ação" : "Nova ação"}</h3>
        <label className={label}>
          O que precisa ser feito?
          <Input
            maxLength={200}
            className={inDialog ? "h-10 rounded-xl" : field}
            value={title}
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex.: ligar para confirmar a proposta"
          />
        </label>
        <div className={inDialog ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
          <label className={label}>
            Prazo
            <Input
              type="datetime-local"
              className={inDialog ? "h-10 min-w-0 rounded-xl" : field}
              value={due}
              disabled={busy}
              onChange={(event) => setDue(event.target.value)}
            />
          </label>
          <label className={label}>
            Responsável pela ação
            <select className={field} value={owner} disabled={busy} onChange={(event) => setOwner(event.target.value)}>
              <option value="">Selecione</option>
              {team.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
        </div>
        <label className={inDialog ? label + " rounded-xl border border-border bg-subtle p-3" : label}>
          <span className={inDialog ? "flex items-center gap-2" : undefined}>
            {inDialog && <Bell size={16} className="text-brand-text" aria-hidden />}
            Lembrar o responsável
          </span>
          <select
            className={field}
            value={minutes ?? ""}
            disabled={busy}
            onChange={(event) => setMinutes(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Sem lembrete</option>
            {[5, 15, 30, 60, 1440].map((n) => (
              <option key={n} value={n}>{n === 1440 ? "1 dia" : n === 60 ? "1 hora" : n + " minutos"} antes</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      </div>
      <div className={inDialog
        ? "flex flex-wrap items-center justify-end gap-2 border-t bg-subtle px-4 py-3 sm:px-5"
        : "mt-3 flex flex-wrap gap-2"}
      >
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancelar</Button>}
        {lead.nextAction && (
          <Button type="button" size={inDialog ? "default" : "sm"} variant="outline" disabled={busy} onClick={() => void save(true)}>
            Concluir ação
          </Button>
        )}
        <Button type="submit" size={inDialog ? "default" : "sm"} disabled={busy || !canSave}>
          {busy ? "Salvando…" : "Salvar ação"}
        </Button>
      </div>
    </form>
  );
}

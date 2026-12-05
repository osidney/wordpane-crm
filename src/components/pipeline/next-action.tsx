"use client";
import { useState } from "react";
import type { BoardLead } from "./pipeline-client";
import type { TeamDirectory } from "@/lib/work-queue";
import { Button } from "@/components/ui/button";

function localInput(iso:string|null){
  if(!iso) return "";
  const date=new Date(iso);
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export type ActionLead = Pick<BoardLead,"id"|"nextAction"|"nextDue"|"reminderMinutes"|"nextOwner"|"conversationOwner"|"nextVersion">;
export function NextAction({
  lead,
  team,
  onChanged,
  inDialog = false,
}: {
  lead: ActionLead;
  team: TeamDirectory;
  onChanged: (saved: boolean) => Promise<void>;
  inDialog?: boolean;
}) {
  const [title,setTitle]=useState(lead.nextAction??"");
  const [due,setDue]=useState(localInput(lead.nextDue));
  const [minutes,setMinutes]=useState(lead.reminderMinutes);
  const [owner,setOwner]=useState(lead.nextOwner??lead.conversationOwner??team.current);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function save(done:boolean){
    setBusy(true);setError("");
    try{
      const action=done?null:{title,owner,reminderMinutes:minutes,due:new Date(due).toISOString()};
      const res=await fetch(`/api/pipeline/leads/${lead.id}/next-action`,{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({version:lead.nextVersion,action})});
      if(!res.ok){setError((await res.json()).error.message);if(res.status===409) window.alert("Outra pessoa alterou a oferta. Confira os dados atualizados.");}
      if(res.ok) window.dispatchEvent(new Event("action-reminders-changed"));
      if(res.ok||res.status===409) await onChanged(res.ok);
    }catch{setError("Não foi possível salvar a próxima ação.");}finally{setBusy(false);}
  }
  const field =
    "mt-1 block w-full rounded-md border border-border bg-background px-2.5 py-2 text-sm text-foreground";
  const labelClass = "block text-xs font-medium text-text-2";
  const fields = (
    <>
      <label className={labelClass}>
        O que precisa ser feito?
        <input
          maxLength={200}
          className={field}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex.: ligar para confirmar a proposta"
        />
      </label>
      <label className={labelClass}>
        Prazo
        <input
          type="datetime-local"
          className={field}
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </label>
      <label className={labelClass}>
        Responsável pela ação
        <select
          className={field}
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="">Selecione</option>
          {team.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Lembrar o responsável
        <select
          className={field}
          value={minutes ?? ""}
          onChange={(e) =>
            setMinutes(e.target.value ? Number(e.target.value) : null)
          }
        >
          <option value="">Sem lembrete</option>
          {[5, 15, 30, 60, 1440].map((n) => (
            <option key={n} value={n}>
              {n === 1440
                ? "1 dia"
                : n === 60
                  ? "1 hora"
                  : n + " minutos"}{" "}
              antes
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || !title.trim() || !due || !owner}
          onClick={() => void save(false)}
        >
          Salvar ação
        </Button>
        {lead.nextAction && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void save(true)}
          >
            Concluir ação
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger-text">
          {error}
        </p>
      )}
    </>
  );
  if (inDialog) return <div className="grid gap-3">{fields}</div>;
  return (
    <section className="space-y-3 border-b p-4">
      <h3 className="kicker">Próxima ação</h3>
      {fields}
    </section>
  );
}

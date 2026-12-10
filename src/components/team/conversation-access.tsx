"use client";

import { ChevronDown, LockKeyhole } from "lucide-react";
import { useState } from "react";
import type { TeamDirectory } from "@/lib/work-queue";

type Grant = { confidential: boolean; members: string[] };

export function ConversationAccess({ id, team, group }: { id: string; team: TeamDirectory; group?: boolean }) {
  const [grant, setGrant] = useState<Grant | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const url = "/api/conversations/" + encodeURIComponent(id) + "/access";

  async function load() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setGrant(await response.json());
    } catch {
      setMessage("Não foi possível carregar o acesso. Feche e abra novamente para tentar de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(grant),
      });
      if (!response.ok) throw new Error();
      setMessage("Visibilidade salva.");
    } catch {
      setMessage("Não foi possível salvar a visibilidade.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={`group/access border bg-card px-3 py-2.5 text-sm ${group ? "rounded-lg" : "rounded-xl"}`}
      onToggle={event => { if (event.currentTarget.open && !grant && !busy) void load(); }}>
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
        <LockKeyhole className="shrink-0" size={15} aria-hidden />
        <span className="flex-1">{group ? "Visibilidade no CRM" : "Visibilidade da conversa"}</span>
        <ChevronDown size={14} className="shrink-0 group-open/access:rotate-180" aria-hidden />
      </summary>
      {!grant && busy && <p className="mt-3 text-muted-foreground">Carregando…</p>}
      {grant && <div className="mt-3 space-y-3">
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={grant.confidential} disabled={busy} className="mt-0.5"
            onChange={event => setGrant({ ...grant, confidential: event.target.checked })} />
          <span><strong className="font-medium">Conversa confidencial</strong><span className="block text-xs text-muted-foreground">Acesso para o responsável, as pessoas autorizadas e o proprietário.</span></span>
        </label>
        <fieldset disabled={busy} className="rounded-lg border p-2">
          <legend className="px-1 text-xs font-medium">Compartilhar com</legend>
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {team.members.map(member => <label key={member.id} className="flex items-center gap-2">
              <input type="checkbox" checked={grant.members.includes(member.id)} onChange={event => {
                const checked = event.target.checked;
                setGrant({ ...grant, members: checked ? [...grant.members, member.id] : grant.members.filter(person => person !== member.id) });
              }} />
              <span>{member.name}</span>
            </label>)}
          </div>
        </fieldset>
        <button type="button" disabled={busy} onClick={() => void save()}
          className="rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50">Salvar visibilidade</button>
      </div>}
      {message && <p role="status" className="mt-2 text-xs text-muted-foreground">{message}</p>}
    </details>
  );
}

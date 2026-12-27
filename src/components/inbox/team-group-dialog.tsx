"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Search, UserPlus, UsersRound } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { searchPeers, teamGroupCreate, type TeamPeer } from "@/lib/team-messages";
import { changeTeam, TeamRequestError } from "./team-feed";

export function InviteTeammates() {
  return <Link className={buttonVariants({ variant: "outline" })} href="/settings/team">
    <UserPlus size={16} aria-hidden /> Convidar pessoas
  </Link>;
}

export function TeamGroupDialog({ peers, canInvite, onClose, onCreated }: {
  peers: TeamPeer[];
  canInvite: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const formId = useId();
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const people = searchPeers(peers, query).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const selected = new Set(members);
  const memberIds = peers.filter(p => selected.has(p.id)).map(p => p.id).sort();
  const ready = name.trim() && memberIds.length > 0 && !busy;

  async function create() {
    if (!ready) return;
    const payload = JSON.stringify([name.trim(), memberIds]);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: crypto.randomUUID() };
    const input = teamGroupCreate.safeParse({ name, memberIds, clientId: attempt.current.id });
    if (!input.success) {
      setError("Confira o nome e os participantes do grupo.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await changeTeam<{ id: string }>("POST", input.data);
      onCreated(result.id);
    } catch (reason) {
      setError(reason instanceof TeamRequestError && reason.status < 500
        ? "Confira se todos os participantes ainda têm acesso à Caixa de entrada."
        : "Não foi possível confirmar a criação. Tente novamente.");
      setBusy(false);
    }
  }

  if (!peers.length) return (
    <CrmDialog icon={UsersRound} title="Novo grupo" compact onClose={onClose}
      footer={canInvite ? <InviteTeammates /> : <Button variant="outline" onClick={onClose}>Entendi</Button>}>
      <p className="text-sm text-text-2">Para criar um grupo, você precisa de pelo menos mais uma pessoa
        com acesso à Caixa de entrada. {canInvite ? "Adicione alguém em Configurações → Equipe."
          : "Peça ao responsável pelo CRM para liberar o acesso de um colega."}</p>
    </CrmDialog>
  );

  return (
    <CrmDialog title="Novo grupo" icon={UsersRound} onClose={onClose} busy={busy}
      description="Somente os participantes podem ver o grupo e as mensagens."
      footer={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button form={formId} type="submit" disabled={!ready}>{busy ? "Criando…" : "Criar grupo"}</Button>
      </>}>
      <form id={formId} className="grid gap-4" onSubmit={event => { event.preventDefault(); void create(); }}>
        <label className="grid gap-1.5 text-sm font-semibold">Nome do grupo
          <Input data-dialog-autofocus value={name} onChange={e => setName(e.target.value)}
            disabled={busy} maxLength={80} required className="font-normal" placeholder="Ex. Equipe comercial" />
        </label>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Participantes</h3>
            <span aria-live="polite" className="text-xs font-semibold text-brand-text">{memberIds.length + 1} de 100</span>
          </div>
          <p className="mb-3 text-xs text-text-2">Você já participa. Escolha pelo menos mais uma pessoa.</p>
          <label className="relative block">
            <Search aria-hidden size={16} className="absolute left-3 top-3 text-text-3" />
            <Input type="search" value={query} onChange={e => setQuery(e.target.value)} className="pl-9"
              placeholder="Buscar participante" aria-label="Buscar participante" />
          </label>
          <div className="mt-2 max-h-[min(35dvh,17rem)] overflow-y-auto overscroll-contain">
            {!people.length && <p role="status" className="p-3 text-sm text-text-2">Nenhuma pessoa encontrada.</p>}
            {people.map(person => (
              <label key={person.id} className="flex cursor-pointer items-center gap-3 rounded-xl p-2 text-sm hover:bg-subtle has-[:checked]:bg-brand-soft">
                <ContactAvatar seed={person.id} name={person.name} src={person.photo} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{person.name}</span>
                <input type="checkbox" checked={selected.has(person.id)} className="size-4 shrink-0 accent-brand"
                  disabled={busy || (memberIds.length >= 99 && !selected.has(person.id))}
                  onChange={e => setMembers(e.target.checked ? [...memberIds, person.id] : memberIds.filter(id => id !== person.id))} />
              </label>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      </form>
    </CrmDialog>
  );
}

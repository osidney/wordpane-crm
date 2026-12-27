"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useData } from "@/components/prospecting/common";
import { Button } from "@/components/ui/button";

type Contact = { id: string; name: string; phone?: string | null };

export function PropertyContacts({ initial }: { initial: Contact[] }) {
  const [contacts,setContacts] = useState(initial);
  const [search,setSearch] = useState("");
  const term = search.trim();
  const { data,error } = useData<{contacts:Contact[]}>(term.length >= 2
    ? "/api/contacts?"+new URLSearchParams({page:"1",q:term}) : null);
  const matches = data?.contacts.filter(contact => !contacts.some(current => current.id === contact.id));
  return <div className="grid gap-2">
    <label className="grid gap-1 text-sm font-medium">Contatos da propriedade
      <input type="search" className="min-h-10 rounded-xl border border-border-strong bg-background px-3 py-2"
        value={search} maxLength={100} placeholder="Buscar por nome ou telefone" onChange={event => setSearch(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}/>
    </label>
    {term.length >= 2 && <div className="max-h-48 overflow-y-auto rounded-xl border bg-subtle p-2">
      {error ? <p role="alert" className="text-sm">{error}</p> : !matches ? <p className="text-sm">Buscando contatos…</p>
        : !matches.length ? <p className="text-sm">Nenhum contato disponível para esta busca.</p>
        : matches.map(contact => <button key={contact.id} type="button" disabled={contacts.length >= 25}
          className="block w-full rounded-lg p-2 text-left text-sm hover:bg-background"
          onClick={() => { setContacts(previous => [...previous,contact]); setSearch(""); }}>
          {contact.name}{contact.phone && <span className="ml-2 text-text-3">{contact.phone}</span>}
        </button>)}
    </div>}
    <p aria-live="polite" className="text-xs text-text-2">
      {contacts.length ? contacts.length+" de 25 contatos vinculados" : "Selecione pelo menos um contato existente."}
    </p>
    <div className="flex min-w-0 flex-wrap gap-2">
      {contacts.map(contact => <div key={contact.id} className="flex min-w-0 items-center gap-1 rounded-xl bg-subtle pl-3 text-sm [overflow-wrap:anywhere]">
        <input type="hidden" name="contacts" value={contact.id}/>{contact.name}
        <Button type="button" size="icon" variant="ghost" aria-label={"Remover "+contact.name}
          onClick={() => setContacts(previous => previous.filter(person => person.id !== contact.id))}><X size={14}/></Button>
      </div>)}
    </div>
  </div>;
}

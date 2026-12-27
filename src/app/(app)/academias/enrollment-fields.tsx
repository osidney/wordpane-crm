"use client";

import { useState } from "react";
import { formFieldClass } from "@/components/ui/form-field";

type Contact = { id: string; name: string };
type Lead = { id: string; contact: string; stage: string; funnel: string };

export function EnrollmentFields({ contacts, leads, initial }: { contacts: Contact[]; leads?: Lead[]; initial?: string }) {
  const [contact, setContact] = useState(initial ?? "");
  const matches = leads?.filter(lead => lead.contact === contact);
  return <>
    <label className="grid min-w-0 gap-1 text-sm font-medium">Contato
      <select className={formFieldClass} name="contact" required value={contact} onChange={event => setContact(event.target.value)}>
        <option value="">Selecione</option>
        {contacts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {matches?.length ? <label className="grid min-w-0 gap-1 text-sm font-medium">Negociação do contato
      <select key={contact} className={formFieldClass} name="lead" defaultValue="">
        <option value="">Sem negociação</option>
        {matches.map(lead => <option key={lead.id} value={lead.id}>{lead.funnel} · {lead.stage}</option>)}
      </select>
    </label> : <input type="hidden" name="lead" value="" />}
  </>;
}

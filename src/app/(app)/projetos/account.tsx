"use client";

import { useState } from "react";
import { formFieldClass } from "@/components/ui/form-field";

type Option = {id:string;name:string};
const label = "grid min-w-0 gap-1.5 text-sm font-medium";

export function ProjectAccount({accounts,contacts,proposal,canCreate}:{
  accounts: Option[]; contacts: Option[]; proposal: boolean; canCreate: boolean;
}) {
  const [selected,setSelected] = useState("");
  return <>
    <label className={label}>Conta do cliente
      <select className={formFieldClass} name="account" value={selected} required={!canCreate}
        onChange={event=>setSelected(event.target.value)}>
        <option value="">{canCreate?"Criar conta com o contato selecionado":"Selecione uma conta"}</option>
        {accounts.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label>
    {!selected && canCreate && <>
      <label className={label}>Nome da nova conta
        <input className={formFieldClass} name="company" maxLength={140} placeholder="Usar nome do contato"/>
      </label>
      {!proposal && <label className={label}>Contato para a nova conta
        <select className={formFieldClass} name="contact" required>
          <option value="">Selecione um contato</option>
          {contacts.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>}
    </>}
  </>;
}

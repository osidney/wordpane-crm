"use client";

import { useState, type FormEvent } from "react";
import { LockKeyhole, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";

type Member = { id:string; name:string; email:string };
type Connection = { key:string; name:string; channel:string; restricted:boolean; memberIds:string[] };

export function ConnectionPermissions({ accounts,members }: {accounts:Connection[];members:Member[]}) {
  return <div className="grid gap-4 xl:grid-cols-2">
    {accounts.map(account=><ConnectionCard key={account.key} account={account} members={members}/>)}
  </div>;
}

function ConnectionCard({ account,members }: {account:Connection;members:Member[]}) {
  const [mode,setMode]=useState(account.restricted ? account.memberIds.length===1 ? "individual" : "shared" : "all");
  const [ids,setIds]=useState(account.memberIds);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
  const changeMode=(value:string)=>{
    setMessage(null);
    setMode(value);
    if(value==="individual") setIds(current=>current.slice(0,1));
  };
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setMessage(null);
    try {
      const response=await fetch("/api/settings/connection-access",{
        method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({key:account.key,restricted:mode!=="all",memberIds:mode==="all"?[]:ids}),
      });
      if(!response.ok) throw new Error((await response.json()).error?.message || "Não foi possível salvar.");
      setMessage({text:"Acesso atualizado.",error:false});
    }catch(error){setMessage({text:error instanceof Error?error.message:"Não foi possível salvar.",error:true});}
    finally{setBusy(false);}
  }
  return <form onSubmit={save} className="grid content-start gap-4 rounded-2xl border bg-surface p-5">
    <header className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
        {mode==="all"?<UsersRound size={19}/>:<LockKeyhole size={19}/>}
      </span>
      <div className="min-w-0"><h2 className="break-words font-semibold">{account.name}</h2><p className="text-sm text-text-2">{account.channel}</p></div>
    </header>
    <label className="grid gap-1 text-sm font-medium">Quem pode usar esta conexão
      <select className="w-full rounded-xl border bg-surface px-3 py-2" value={mode} onChange={e=>changeMode(e.target.value)}>
        <option value="all">Toda a equipe com acesso ao módulo</option>
        <option value="individual">Um usuário</option>
        <option value="shared">Usuários selecionados</option>
      </select>
    </label>
    {mode==="individual"&&<label className="grid gap-1 text-sm">Usuário autorizado
      <select className="w-full rounded-xl border bg-surface px-3 py-2" value={ids[0]??""} required onChange={e=>setIds(e.target.value?[e.target.value]:[])}>
        <option value="">Selecione um usuário</option>
        {members.map(member=><option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}
      </select>
    </label>}
    {mode==="shared"&&<fieldset className="max-h-48 space-y-2 overflow-auto rounded-xl border p-3">
      <legend className="px-1 text-sm">Usuários autorizados</legend>
      {members.length===0&&<p className="text-sm text-text-2">Nenhum usuário da equipe cadastrado.</p>}
      {members.map(member=><label className="flex items-center gap-2 text-sm" key={member.id}>
        <input type="checkbox" checked={ids.includes(member.id)} onChange={event=>setIds(current=>event.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/>
        <span className="min-w-0 break-words">{member.name} <span className="text-text-2">· {member.email}</span></span>
      </label>)}
      {!ids.length&&<p className="text-sm text-text-2">Apenas o proprietário terá acesso.</p>}
    </fieldset>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" size="sm" disabled={busy||(mode==="individual"&&!ids.length)}>{busy?"Salvando…":"Salvar acesso"}</Button>
      {message&&<span className="text-sm" role={message.error?"alert":"status"}>{message.text}</span>}
    </div>
  </form>;
}

"use client";

import { useEffect, useState } from "react";
import { ArrowRight, MessageCirclePlus, Plus } from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { StartConversation } from "@/components/contacts/start-conversation";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConversationDto } from "@/lib/types";

export type OutboundNumber = {key:string;name:string;uaz:boolean};
type Props = {numbers:OutboundNumber[];instagram:boolean;conversations:ConversationDto[];onStarted:(id:string)=>Promise<void>};
type Match = {name:string; id?:string; conversationId?:string};

export function NewConversation(props:Props) {
  const [open,setOpen]=useState(false);
  if(!props.numbers.length && !props.instagram) return null;
  return <>
    <Button size="icon" className="size-8 shrink-0 !rounded-[7px]" title="Nova conversa" aria-label="Nova conversa" onClick={()=>setOpen(true)}><Plus size={17}/></Button>
    {open && <Panel {...props} close={()=>setOpen(false)}/>}
  </>;
}

function Panel({numbers,instagram,conversations,onStarted,close}:Props & {close:()=>void}) {
  const [ig,setIg]=useState(!numbers.length);
  const [key,setKey]=useState(numbers[0]?.key);
  const account=numbers.find(n=>n.key===key);
  const provider=account?.uaz;
  const [raw,setRaw]=useState("+55");
  const digits=raw.replace(/\D/g,"");
  const phone=!raw.startsWith("+") && digits.length<=11 ? "55"+digits : digits;
  const brazil = phone.startsWith("55");
  const valid=brazil ? /^55[1-9]\d{9,10}$/.test(phone) : /^[1-9]\d{6,14}$/.test(phone);
  const [match,setMatch]=useState<Match>();
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [compose,setCompose]=useState(false);
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState("");
  const [igAccount,setIgAccount]=useState("");
  const direct=conversations.filter(c=>c.channel==="instagram"&&!c.group);
  const igAccounts=[...new Set(direct.flatMap(c=>c.accountName?[c.accountName]:[]))];
  const results=direct.filter(c=>(!igAccount || c.accountName===igAccount) && (c.contact.name+" "+(c.instagramOrigin?.username || "")).toLowerCase().includes(search.trim().replace(/^@/,"").toLowerCase())).slice(0,20);

  useEffect(()=>{
    if(ig || !valid || provider===undefined) return;
    const ctrl=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const res=await fetch("/api/inbox/quick-contact",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({phone,key}),signal:ctrl.signal});
        const data=await res.json();
        if(!res.ok) throw Error(data.error?.message || "Não foi possível consultar o contato.");
        if(!ctrl.signal.aborted){setMatch(data);setName(data.name);}
      } catch(e){if(!ctrl.signal.aborted)setError((e as Error).message);}
    },550);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[phone,key,valid,ig,provider]);

  function reset(){setMatch(undefined);setName("");setError("");setCompose(false);}
  async function start(id:string){setBusy(true);try{await onStarted(id);close();}finally{setBusy(false);}}
  async function prepare(){
    if(match?.id)return match.id;
    const res=await fetch("/api/contacts",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({phone,name:name.trim()||phone,useProfileName:!name.trim()||name===match?.name,
        accountKey:account?.uaz ? account.key : undefined})});
    const data=await res.json();
    if(!res.ok)throw Error(data.error?.message||"Não foi possível salvar o contato.");
    setMatch({...match,name,id:data.contact.id});
    return data.contact.id as string;
  }
  const target=ig ? results.find(c=>c.id===selected)?.id : match?.conversationId;
  return <CrmDialog compact title="Nova conversa" icon={MessageCirclePlus} onClose={close} busy={busy}
    footer={<>
      <Button variant="outline" disabled={busy} onClick={()=>compose?setCompose(false):close()}>{compose?"Voltar":"Cancelar"}</Button>
      {!compose && <Button disabled={busy || (ig ? !target : !account || !match)} onClick={()=>target ? void start(target) : setCompose(true)}>
        {ig?"Abrir Direct":"Abrir conversa"} <ArrowRight size={16}/></Button>}
    </>}>
    <div className="grid min-w-0 gap-4 text-sm">
      {!compose && <div className="flex gap-1 rounded-xl bg-subtle p-1">
        {(["whatsapp","instagram"] as const).map(channel=>(channel==="instagram"?instagram:numbers.length>0) &&
          <button key={channel} type="button" disabled={busy} aria-pressed={ig===(channel==="instagram")}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2 font-semibold aria-pressed:bg-card aria-pressed:shadow-sm"
            onClick={()=>{if(ig!==(channel==="instagram")){reset();setIg(!ig);}}}>
            <span aria-hidden="true" className="flex"><ChannelBadge channel={channel} className="!size-5"/></span>{channel==="instagram"?"Instagram":"WhatsApp"}
          </button>)}
      </div>}
      {ig ? <>
        {igAccounts.length>0 && <label className="grid gap-2 font-semibold">Conta do Instagram
          <select className="h-10 rounded-lg border bg-card px-3" value={igAccount} onChange={e=>{setIgAccount(e.target.value);setSelected("");}}>
            <option value="">Todas as contas</option>
            {igAccounts.map(a=> <option key={a}>{a}</option>)}
          </select>
        </label>}
        <Input placeholder="Buscar por nome ou @usuário" aria-label="Buscar nas conversas" value={search} onChange={e=>{setSearch(e.target.value);setSelected("");}}/>
        <div className="grid max-h-60 gap-1 overflow-auto">
          {results.map(c=><button key={c.id} aria-pressed={selected===c.id} onClick={()=>setSelected(c.id)}
            className="flex items-center gap-2 rounded-lg border p-3 text-left aria-pressed:border-brand aria-pressed:bg-brand-tint">
            <ChannelBadge channel="instagram"/><span className="min-w-0 flex-1 truncate"><strong>{c.contact.name}</strong>
              {c.instagramOrigin?.username && <small className="block">@{c.instagramOrigin.username.replace(/^@/,"")}</small>}</span>
            <span className="text-xs">{c.windowOpen||c.humanWindow?.open?"Pode responder":"Só histórico"}</span>
          </button>)}
          {!results.length && <span>Nenhuma conversa encontrada.</span>}
        </div>
        <p className="text-xs text-text-2">A busca mostra conversas já disponíveis na caixa de entrada.</p>
      </> : compose && account ? <>
        <p className="rounded-xl bg-brand-tint p-3"><strong>{name || raw}</strong> · {account.name}</p>
        <StartConversation contactId={match?.id||""} provider={account.uaz} onBusy={setBusy} prepare={prepare} onStarted={start}/>
      </> : <>
        <label className="grid gap-2 font-semibold">Conexão de saída
          <select className="h-10 min-w-0 rounded-lg border bg-card px-3" value={key} onChange={e=>{reset();setKey(e.target.value);}}>
            {numbers.map(n=><option key={n.key} value={n.key}>{n.name}</option>)}
          </select>
        </label>
        <label className="grid gap-2 font-semibold">Número do WhatsApp
          <span className="relative block">
            {brazil && (
              <svg aria-hidden="true" viewBox="0 0 28 20" width="22" height="16"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded-[2px]">
                <rect width="28" height="20" fill="#009739" />
                <path d="M2 10 14 2 26 10 14 18Z" fill="#ffdf00" />
                <circle cx="14" cy="10" r="5" fill="#012169" />
                <path d="M9.4 8.1Q14.8 7.9 18.6 12" fill="none" stroke="white" strokeWidth=".95" />
                <path d="M11.5 10h.1m1.5 2.3h.1m2.6-.4h.1m-.6-4.2h.1" stroke="white" strokeWidth=".7" strokeLinecap="round" />
              </svg>
            )}
            <Input type="tel" className={brazil ? "!pl-11" : undefined} data-dialog-autofocus value={raw} placeholder="+55 (51) 99999-0000"
            onChange={e=>{const value=e.target.value;if(value.replace(/\D/g,"")!==digits || value.startsWith("+")!==raw.startsWith("+"))reset();setRaw(value);}}/>
          </span>
        </label>
        {error ? <p role="alert" className="text-danger-text">{error}</p> : !match ?
          <p role="status">{valid?"Consultando contato…":"Informe o número com DDD. Para outros países, inclua + e o DDI."}</p> :
          <div className="grid gap-2 rounded-xl bg-brand-tint p-3">
            {match.id ? <strong>{match.name} · Contato do CRM</strong> :
              <label className="grid gap-2">{match.name?"Nome no WhatsApp":"Nome (opcional)"}
                <Input value={name} maxLength={120} placeholder="Usar o número até receber o nome" onChange={e=>setName(e.target.value)}/>
              </label>}
            <p className="text-xs text-text-2">{match.conversationId?"Abrir o histórico existente.":match.id?"Use a ficha existente.":"O contato será criado ao iniciar o envio da primeira mensagem."}</p>
          </div>}
      </>}
    </div>
  </CrmDialog>;
}

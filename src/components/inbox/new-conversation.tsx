"use client";

import { InstagramDirectory } from "./instagram-directory";
import { useEffect, useState } from "react";
import { ArrowRight, MessageCirclePlus, Plus } from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConversationDto } from "@/lib/types";

export type OutboundNumber = {key:string;name:string;uaz:boolean};
type Props = {numbers:OutboundNumber[];instagram:boolean;comments:boolean;conversations:ConversationDto[];onStarted:(id:string)=>Promise<void>};
type Match = {name:string; id?:string; conversationId?:string};

export function NewConversation({expanded, ...props}:Props & {expanded?:boolean}) {
  const [open,setOpen]=useState(false);
  if(!props.numbers.length && !props.instagram) return null;
  return <>
    <Button type="button" size={expanded ? "default" : "icon"} className={expanded ? "wp-start-chat" : "size-8 shrink-0 !rounded-[7px]"} title="Nova conversa" aria-label="Nova conversa" onClick={()=>setOpen(true)}><Plus size={17} aria-hidden />{expanded && <span>Nova conversa</span>}</Button>
    {open && <Panel {...props} close={()=>setOpen(false)}/>}
  </>;
}

function Panel({numbers,instagram,comments,conversations,onStarted,close}:Props & {close:()=>void}) {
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

  function reset(){setMatch(undefined);setName("");setError("");}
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
  async function openWhatsApp(){
    if(!match || !account || busy) return;
    setBusy(true);
    setError("");
    try {
      let id=match.conversationId;
      if(!id){
        const openContactId=await prepare();
        const res=await fetch("/api/inbox/quick-contact",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({phone,key,openContactId}),
        });
        const data=await res.json();
        if(!res.ok || !data.conversationId) throw Error(data.error?.message || "Não foi possível abrir a conversa.");
        id=data.conversationId as string;
      }
      await onStarted(id);
      close();
    } catch(e){
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <CrmDialog stable compact title="Nova conversa" icon={MessageCirclePlus} onClose={close} busy={busy}
    footer={!ig && <>
      <Button variant="outline" disabled={busy} onClick={close}>Cancelar</Button>
      <Button disabled={busy || !account || !match} onClick={()=>void openWhatsApp()}>
        {busy ? "Abrindo…" : "Abrir conversa"} <ArrowRight size={16}/></Button>
    </>}>
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="flex gap-1 rounded-xl bg-subtle p-1">
        {(["whatsapp","instagram"] as const).map(channel=>(channel==="instagram"?instagram:numbers.length>0) &&
          <button key={channel} type="button" disabled={busy} aria-pressed={ig===(channel==="instagram")}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2 font-semibold aria-pressed:bg-card aria-pressed:shadow-sm"
            onClick={()=>{if(ig!==(channel==="instagram")){reset();setIg(!ig);}}}>
            <span aria-hidden="true" className="flex"><ChannelBadge channel={channel} className="!size-5"/></span>{channel==="instagram"?"Instagram":"WhatsApp"}
          </button>)}
      </div>
      {ig ? <InstagramDirectory conversations={conversations} comments={comments} busy={busy} setBusy={setBusy} open={start}/>
      : <>
        <label className="grid gap-2 font-semibold">Conexão de saída
          <select disabled={busy} className="h-10 min-w-0 rounded-lg border bg-card px-3" value={key} onChange={e=>{reset();setKey(e.target.value);}}>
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
            <Input disabled={busy} type="tel" className={brazil ? "!pl-11" : undefined} data-dialog-autofocus value={raw} placeholder="+55 (51) 99999-0000"
            onChange={e=>{const value=e.target.value;if(value.replace(/\D/g,"")!==digits || value.startsWith("+")!==raw.startsWith("+"))reset();setRaw(value);}}/>
          </span>
        </label>
        {error ? <p role="alert" className="text-danger-text">{error}</p> : !match ?
          <p role="status">{valid?"Consultando contato…":"Informe o número com DDD. Para outros países, inclua + e o DDI."}</p> :
          <div className="grid gap-2 rounded-xl bg-brand-tint p-3">
            {match.id ? <strong>{match.name} · Contato do CRM</strong> :
              <label className="grid gap-2">{match.name?"Nome no WhatsApp":"Nome (opcional)"}
                <Input disabled={busy} value={name} maxLength={120} placeholder="Usar o número até receber o nome" onChange={e=>setName(e.target.value)}/>
              </label>}
            <p className="text-xs text-text-2">{match.conversationId?"Abrir o histórico existente.":match.id?"Use a ficha existente.":"Ao abrir a conversa, o CRM salvará o contato sem enviar mensagens."}</p>
          </div>}
      </>}
    </div>
  </CrmDialog>;
}

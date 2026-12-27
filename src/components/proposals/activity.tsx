"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Check, History, RotateCcw } from "lucide-react";
import Link from "next/link";
import { brl, localDate, paymentMethods, type Document } from "@/lib/proposals";
import { Button } from "@/components/ui/button";
import s from "./proposals.module.css";
import a from "./activity.module.css";

type Revision={number:number;at:string;document:Pick<Document,"title"|"totalCents"|"items"|"description"|"terms"|"deliveryTerms"|"validUntil"|"dueDate"|"billingType">};
type Activity={calendar:boolean;openedAt:string|null;days:number|null;done:string|null;returnOn:string|null;sent:string|null;revisions:Revision[]};
const stamp=(value:string)=>new Date(value).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});

export function ProposalActivity({id,canEdit}:{id:string;canEdit:boolean}){
  const [data,setData]=useState<Activity|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const url="/api/proposals/"+id+"/activity";
  useEffect(()=>{
    const c=new AbortController();
    fetch(url,{cache:"no-store",signal:c.signal}).then(res=>{
      if(!res.ok) throw new Error();
      return res.json();
    }).then(setData).catch(()=>{if(!c.signal.aborted)setError(true)});
    return ()=>c.abort();
  },[url]);
  async function update(change:{days:number|null}|{done:boolean}){
    setBusy(true); setError(false);
    try{
      const resp=await fetch(url,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(change)});
      if(!resp.ok) throw new Error();
      setData(await resp.json());
      window.dispatchEvent(new Event("action-reminders-changed"));
    }catch{setError(true)}finally{setBusy(false)}
  }
  return <section className={s.panel} aria-label="Acompanhamento comercial">
    <div className={a.box}>
      <h2><CalendarClock size={18}/> Acompanhamento comercial</h2>
      {error && <p role="alert">Não foi possível atualizar o acompanhamento. Recarregue para tentar novamente.</p>}
      {!data && !error && <p>Carregando histórico…</p>}
      {data && <>
        <p>{data.openedAt ? "Primeira abertura do link em "+stamp(data.openedAt)+" · A abertura não identifica quem acessou." : "Nenhuma abertura do link registrada."}</p>
        {canEdit && <div className={a.rule}>
          <label>{data.calendar?"Retorno na Agenda":"Lembrete de retorno"}
            <select value={data.days??""} disabled={busy} onChange={e=>void update({days:Number(e.target.value)||null})}>
              <option value="">Desativado</option>
              {Array.from({length:30},(_,i)=><option key={i} value={i+1}>{i+1} {i?"dias":"dia"} antes da validade</option>)}
            </select>
          </label>
          {(data.done || data.returnOn) && <Button type="button" variant="outline" disabled={busy} onClick={()=>void update({done:!data.done})}>
            {data.done?<RotateCcw size={15}/>:<Check size={15}/>} {data.done?"Reabrir retorno":"Concluir retorno"}
          </Button>}
        </div>}
        <div aria-live="polite">
          {data.done ? <p>Retorno concluído em {stamp(data.done)}</p> : data.returnOn ?
            !data.calendar ? <p>Retorno em {localDate(data.returnOn)}</p> : <Link href={"/agenda?vista=dia&tipo=proposal&data="+data.returnOn}>Ver retorno de {localDate(data.returnOn)} na Agenda →</Link> :
            canEdit && data.days && <p>{data.sent?"Não há um dia disponível antes do vencimento.":"O lembrete será criado após o envio pelo CRM, se houver prazo antes do vencimento."}</p>}
        </div>
        {canEdit && <small>O lembrete é interno. Ele é encerrado após o retorno ou aceite. Horário de Brasília.</small>}
        <h2><History size={18}/> Histórico comercial <span>{data.revisions[0]?.number??0}</span></h2>
        {data.revisions.map(({number,at,document:d},i)=><details key={number}>
          <summary>Versão {number}{i===0?" · Atual":""} · {stamp(at)} · {brl(d.totalCents)}</summary>
          <strong>{d.title}</strong>
          <p>{d.description}</p>
          {Array.isArray(d.items) && d.items.map((item,j)=><p key={j}>{item.quantity} × {item.name} · {brl(item.unitCents)} por unidade {item.description}</p>)}
          <p>{paymentMethods[d.billingType]} · Validade {localDate(d.validUntil)} · Cobrança {localDate(d.dueDate)}</p>
          <p>{d.deliveryTerms}</p><p>{d.terms}</p>
        </details>)}
        {(data.revisions[0]?.number??0)>20 && <small>Exibindo as 20 versões mais recentes.</small>}
      </>}
    </div>
  </section>
}

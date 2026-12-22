"use client";

import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ListChecks } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import type { Action, Journey } from "@/server/onboarding/first-access";

async function request(action:Action|"visit",href?:string) {
  const result=await fetch("/api/profile/first-access",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,href}),
  });
  if(!result.ok) throw Error();
  if(result.status===204) return;
  return result.json() as Promise<Journey>;
}

export function FirstAccess({name,company}:{name:string;company:string}){
  const pathname=usePathname();
  const [anchor,setAnchor]=useState<HTMLElement|null>(null);
  const [journey,setJourney]=useState<Journey>();
  const [visible,setVisible]=useState(false);
  const [selected,setSelected]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [confirmReset,setConfirmReset]=useState(false);
  const active=useRef(false);
  const touring=useRef<string|null>(null);
  const run=useCallback(async (action:Action,href?:string)=>{
    if(active.current)return;
    active.current=true;
    setBusy(true);
    setError(false);
    setConfirmReset(false);
    try {
      const data=await request(action,href);
      if(!data)return;
      setJourney(data);
      setSelected(data.last_step??"");
      if(action==="launch"){
        setVisible(false);
        touring.current=href??null;
        window.dispatchEvent(new CustomEvent("wp:tour",{detail:{href}}));
      } else if(action==="init"){
        setVisible(!!data.steps && data.status==="started" && !document.querySelector("dialog[open]"));
      } else setVisible(action!=="later" && action!=="dismiss" && !!data.steps);
    } catch {
      if(action!=="init"){setError(true);setVisible(true)}
    } finally {
      active.current=false;
      setBusy(false);
    }
  },[]);
  useEffect(()=>{
    const open=()=>{touring.current=null;void run("open")};
    const finish=(event:Event)=>{
      const href=(event as CustomEvent<{href:string}>).detail?.href;
      if(!href || touring.current!==href)return;
      touring.current=null;
      void run("finish",href);
    };
    window.addEventListener("wp:onboarding",open);
    window.addEventListener("wp:tour-finished",finish);
    void run("init");
    return ()=>{
      window.removeEventListener("wp:onboarding",open);
      window.removeEventListener("wp:tour-finished",finish);
    };
  },[run]);
  const visited=useRef(new Set<string>());
  useEffect(()=>{
    setAnchor(pathname==="/meu-dia"?document.getElementById("first-access-reminder"):null);
    if(!journey)return;
    const href="/"+pathname.split("/")[1];
    if(visited.current.has(href))return;
    visited.current.add(href);
    void request("visit",href).catch(()=>visited.current.delete(href));
  },[pathname,journey]);
  const steps=journey?.steps??[];
  const count=journey?.completed?.length??0;
  const index=Math.max(0,steps.findIndex(step=>step.key===selected));
  const step=steps[index];
  if(!visible){
    return anchor && (journey?.status==="started"||journey?.status==="later") ? createPortal(
      <Button type="button" variant="outline" disabled={busy} onClick={()=>void run("open")}><ListChecks size={16}/> Retomar primeiros passos <ArrowRight size={15}/></Button>,anchor
    ):null;
  }
  function close(){
    if(error || journey?.status==="completed")setVisible(false);
    else void run("later");
  }
  return <CrmDialog title={"Boas-vindas"+(name.trim()?", "+name.trim().split(/\s/)[0]:"")+"!"}
    description={[company,journey?.profile].filter(Boolean).join(" · ")}
    icon={ListChecks} busy={busy} onClose={close}
    footer={<>
      {step && !confirmReset && <Button type="button" variant="ghost" disabled={busy} onClick={()=>setConfirmReset(true)}>Reiniciar guia</Button>}
      {journey?.status!=="completed" && !error && <Button type="button" variant="ghost" disabled={busy} onClick={()=>void run("dismiss")}>Dispensar</Button>}
      <Button type="button" variant="outline" disabled={busy} onClick={close}>{journey?.status==="completed"||error?"Fechar":"Continuar depois"}</Button>
    </>}>
    {error?<div role="alert">Não foi possível atualizar o guia. <Button type="button" disabled={busy} onClick={()=>void run("open")}>Tentar novamente</Button></div>:
      confirmReset?<div className="space-y-3">
        <p>Reiniciar os primeiros passos? As configurações e os cadastros serão mantidos.</p>
        <Button type="button" disabled={busy} onClick={()=>void run("restart")}>Reiniciar</Button>{" "}
        <Button type="button" variant="outline" onClick={()=>setConfirmReset(false)}>Cancelar</Button>
      </div>:journey && step && <>
        <p className="text-sm font-medium">{count} de {steps.length} etapas concluídas</p>
        <progress className="my-2 h-2 w-full accent-[var(--accent)]" aria-label="Progresso dos primeiros passos" value={count} max={steps.length}/>
        {journey.status==="completed"?<div role="status" className="py-4">
          <h3 className="text-lg font-semibold">Primeiros passos concluídos!</h3>
          <p className="text-sm text-text-2">Você pode rever este guia pela Central de ajuda.</p>
        </div>:<div className="grid gap-4 sm:grid-cols-[44%_1fr]">
          <nav aria-label="Primeiros passos" className="grid content-start gap-1">
            {steps.map((item,i)=>{
              const done=journey.completed.includes(item.key);
              return <button key={item.key} type="button" aria-current={index===i?"step":undefined}
                className="flex items-center gap-2 rounded-xl p-2 text-left text-sm font-medium hover:bg-subtle aria-[current=step]:bg-brand-tint aria-[current=step]:text-brand-text"
                disabled={busy} onClick={()=>setSelected(item.key)}>
                <span className="grid size-6 shrink-0 place-items-center rounded-full border text-xs">
                  {done?<><Check size={14} aria-hidden/><span className="sr-only">Concluída</span></>:i+1}
                </span>{item.title}
              </button>
            })}
          </nav>
          <section className="space-y-3 rounded-xl border bg-subtle p-3" aria-live="polite">
            <p className="text-xs font-medium text-brand-text">Etapa {index+1} de {steps.length}</p>
            <h3 className="font-semibold">{step.title}</h3>
            <p className="text-sm text-text-2">{step.description}</p>
            {step.automatic&&<p className="text-xs text-text-2">Ao retomar o guia, verificamos a configuração automaticamente.</p>}
            <Button type="button" disabled={busy} onClick={()=>void run("launch",step.href)}>Ver na tela <ArrowRight size={15}/></Button>
            {step.key==="team" && !journey.completed.includes("team") && <Button type="button" variant="outline" disabled={busy} onClick={()=>void run("solo",step.href)}>Trabalho sozinho</Button>}
          </section>
        </div>}
      </>}
  </CrmDialog>
}

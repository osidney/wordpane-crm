"use client";

import {SegmentSelector} from "@/components/label-segments"
import {LabelSelector} from "@/components/contact-labels"
import { StageBadge } from "@/components/pipeline/stage-badge";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, CalendarClock, Check, CircleStop, Clock3, GitBranch, GripVertical,
  ListTodo, MessageSquareText, Plus, Route, Send, Sparkles, X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { RecordStatus } from "@/components/ui/record-status";
import { cn } from "@/lib/utils";
import { followupModes, isAutomaticFollowup, stepsSchema, type FollowupStep } from "@/lib/followup";
import { followupCommand } from "./command";
import { followupField, followupLabel, StepFields } from "./step-fields";
import type { FollowupRule, FollowupStage } from "./types";

type Draft={segment?:string;label?:string;name:string;steps:FollowupStep[]};
const icons={manual:ListTodo,review:MessageSquareText,automatic:Sparkles,message:Send};
const summaries={
  manual:"O responsável recebe uma pendência para acompanhar o cliente.",
  review:"A IA prepara uma mensagem e espera a revisão da equipe.",
  automatic:"A IA prepara e envia uma mensagem com base na conversa.",
  message:"O CRM envia a mensagem que você configurar.",
};

function Connector() {
  return <div className="flex h-6 justify-center" aria-hidden><span className="h-full w-px bg-border-strong"/></div>;
}

function MessageSummary({step}:{step:FollowupStep}) {
  return <span className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-text-2">
    {step.mode==="message" && step.message?.trim() ? step.message : summaries[step.mode]}
  </span>;
}

export function FollowupBuilder({stage,rule,listHref,showHeader}:{
  stage:FollowupStage;rule?:FollowupRule;listHref:string;showHeader:boolean;
}) {
  const router=useRouter();
  const [refreshing,startTransition]=useTransition();
  const stored:Draft={segment:rule?.segment_id??undefined,label:rule?.label_id??undefined,name:rule?.name ?? "Retorno · "+stage.name,steps:rule?.steps ?? []};
  const [draft,setDraft]=useState(stored);
  const [selected,select]=useState(0);
  const [dragged,setDragged]=useState<number|null>(null);
  const [over,setOver]=useState<number|null>(null);
  const [pending,setPending]=useState(false);
  const [feedback,setFeedback]=useState<{tone:"ok"|"error";text:string}|null>(null);
  const inspector=useRef<HTMLElement>(null);
  const changed=JSON.stringify(draft)!==JSON.stringify(stored);
  const busy=pending||refreshing;
  const current=draft.steps[selected];

  function update(next:Draft) {
    setDraft(next);
    setFeedback(null);
  }
  function inspect(index:number,scroll=false) {
    select(index);
    if (scroll && window.matchMedia("(max-width: 1023px)").matches)
      requestAnimationFrame(()=>inspector.current?.scrollIntoView({block:"nearest"}));
  }
  function add() {
    if (busy||draft.steps.length>=3) return;
    update({...draft,steps:[...draft.steps,{mode:"review",hours:draft.steps.length ? 48 : 24}]});
    inspect(draft.steps.length,true);
  }
  function move(from:number,to:number) {
    if (busy||from===to||!draft.steps[from]||!draft.steps[to]) return;
    const steps=[...draft.steps];
    const [item]=steps.splice(from,1);
    if (!item) return;
    steps.splice(to,0,item);
    update({...draft,steps});
    select(index=>index===from ? to : index>=Math.min(from,to) && index<=Math.max(from,to) ? index+(from<to?-1:1) : index);
  }
  function remove() {
    const steps=draft.steps.filter((_,index)=>index!==selected);
    update({...draft,steps});
    select(Math.max(0,Math.min(selected,steps.length-1)));
  }
  async function save() {
    if (busy) return;
    const parsed=stepsSchema.safeParse(draft.steps);
    if (!draft.name.trim() || !parsed.success) {
      if (!parsed.success && typeof parsed.error.issues[0]?.path[0]==="number") inspect(parsed.error.issues[0].path[0],true);
      setFeedback({tone:"error",text:!draft.name.trim()?"Dê um nome à cadência.":draft.steps.some(step=>step.mode==="message"&&!step.message?.trim())
        ?"Escreva a mensagem de cada retorno automático.":"Adicione pelo menos um retorno e informe um intervalo de 1 a 720 horas."});
      return;
    }
    setPending(true);
    try {
      await followupCommand({op:"rule",segment:draft.segment,label:draft.label,funnel:stage.funnelId,stage:stage.id,id:rule?.id,title:draft.name,steps:parsed.data});
      update({...draft,name:draft.name.trim(),steps:parsed.data});
      setFeedback({tone:"ok",text:"Cadência salva para novas entradas nesta etapa."});
      startTransition(()=>router.refresh());
    } catch (failure) {
      setFeedback({tone:"error",text:failure instanceof Error?failure.message:"Não foi possível salvar."});
    } finally {setPending(false);}
  }
  async function disable() {
    if (!rule||busy) return;
    setPending(true);
    try {
      await followupCommand({op:"disable",rule:rule.id});
      setFeedback({tone:"ok",text:"Cadência desativada."});
      startTransition(()=>router.refresh());
    } catch (failure) {
      setFeedback({tone:"error",text:failure instanceof Error?failure.message:"Não foi possível desativar."});
    } finally {setPending(false);}
  }

  return <div className="space-y-4">
    {showHeader && <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold">Construtor de follow-up</h2>
        <p className="mt-1 text-sm text-text-2">{stage.funnel} · <StageBadge name={stage.name} color={stage.color} /></p>
      </div>
      <Link href={listHref} className={buttonVariants({variant:"outline",size:"sm"})}>
        <ArrowLeft size={15} aria-hidden/> Voltar às automações
      </Link>
    </div>}
    <div className="rounded-xl border bg-card p-4">
        <label className={cn(followupLabel,"max-w-lg")}>Nome da cadência
          <input name="cadence-name" value={draft.name} maxLength={140} onChange={event=>update({...draft,name:event.target.value})} disabled={busy} className={followupField}/>
        </label><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className={followupLabel}>Etiqueta<LabelSelector value={draft.label||""} onChange={label=>update({...draft,label:label||undefined})} all="Todas as etiquetas"/></label>
        <label className={followupLabel}>Segmento dinâmico<SegmentSelector value={draft.segment||""} onChange={segment=>update({...draft,segment:segment||undefined})}/></label></div>
        <p className="mt-2 text-xs text-muted-foreground">O retorno para quando o contato deixa de atender aos filtros ou recebe uma etiqueta de bloqueio.</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section aria-label="Fluxo visual" className="min-w-0 rounded-xl border bg-subtle p-3 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Route size={17} aria-hidden/> Sequência de retornos</h3>
            <RecordStatus tone={rule?.active?"active":"neutral"}>{changed?"Alterações pendentes":rule?.active?"Ativa":rule?"Desativada":"Nova cadência"}</RecordStatus>
          </div>
          <div className="mx-auto max-w-lg">
            <div className="flex items-start gap-3 rounded-xl border bg-card p-3">
              <span className="inline-flex rounded-lg bg-brand-tint p-2 text-brand-text"><GitBranch size={17} aria-hidden/></span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-2">Entrada no funil</p>
                <p className="break-words font-semibold"><StageBadge name={stage.name} color={stage.color} /></p>
              </div>
            </div>
            <ol aria-label="Ordem dos retornos">
              {draft.steps.map((step,index)=>{
                const Icon=icons[step.mode];
                return <li key={index}
                  onDragOver={event=>{if (dragged!==null&&!busy) {event.preventDefault();event.dataTransfer.dropEffect="move";setOver(index);}}}
                  onDragLeave={event=>{if (!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget)) setOver(null);}}
                  onDrop={event=>{event.preventDefault();if (dragged!==null) move(dragged,index);setDragged(null);setOver(null);}}>
                  <Connector/>
                  <div className="flex items-center justify-center gap-1.5 text-xs font-medium tabular-nums text-text-2">
                    <Clock3 size={14} aria-hidden/>{step.hours ? "Aguardar "+step.hours+" h" : "Definir intervalo"}
                  </div>
                  <Connector/>
                  <div className={cn("flex items-stretch rounded-xl border bg-card",selected===index&&"border-brand",over===index&&"bg-brand-tint")}>
                    <button type="button" aria-pressed={selected===index} onClick={()=>inspect(index,true)}
                      className="flex min-w-0 flex-1 items-start gap-3 rounded-l-xl p-3 text-left focus-visible:outline focus-visible:outline-ring">
                      <span className="shrink-0 rounded-lg bg-brand-tint p-2 text-brand-text"><Icon size={17} aria-hidden/></span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">Retorno {index+1} · {followupModes[step.mode]}</span>
                        <MessageSummary step={step}/>
                      </span>
                    </button>
                    {draft.steps.length>1 && <span draggable={!busy} aria-hidden
                      onDragStart={event=>{event.dataTransfer.setData("text/plain","follow-up");event.dataTransfer.effectAllowed="move";setDragged(index);}}
                      onDragEnd={()=>{setDragged(null);setOver(null);}}
                      className="hidden cursor-grab items-center px-2.5 text-text-2 sm:flex"><GripVertical size={17}/></span>}
                  </div>
                </li>;
              })}
            </ol>
            <Connector/>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy||draft.steps.length>=3} onClick={add}><Plus size={15}/> Adicionar retorno</Button>
              {draft.steps.length>=3 && <span className="text-xs text-text-2">3 de 3 retornos</span>}
            </div>
            <Connector/>
            <div className="flex items-start gap-3 rounded-xl border bg-card p-3">
              <span className="inline-flex rounded-lg bg-subtle p-2 text-text-2"><CircleStop size={17} aria-hidden/></span>
              <div><p className="text-sm font-semibold">Encerrar acompanhamento</p>
                <p className="mt-1 text-xs text-text-2">Após o último retorno, se o cliente responder ou se a oportunidade mudar de etapa.</p></div>
            </div>
          </div>
        </section>
        <section ref={inspector} aria-label="Configuração do retorno" className="min-w-0 scroll-mt-4 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
          {current ? <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock size={17} aria-hidden/> Configurar retorno {selected+1}</h3>
              <div className="flex flex-wrap gap-1">
                <Button type="button" size="sm" variant="ghost" aria-label="Mover retorno para cima" disabled={busy||selected===0} onClick={()=>move(selected,selected-1)}><ArrowUp size={15}/></Button>
                <Button type="button" size="sm" variant="ghost" aria-label="Mover retorno para baixo" disabled={busy||selected===draft.steps.length-1} onClick={()=>move(selected,selected+1)}><ArrowDown size={15}/></Button>
                <Button type="button" size="sm" variant="ghost" aria-label="Remover retorno selecionado" disabled={busy} onClick={remove}><X size={15}/></Button>
              </div>
            </div>
            <fieldset disabled={busy}>
              <StepFields stacked step={current} index={selected}
                onChange={step=>update({...draft,steps:draft.steps.map((item,index)=>index===selected?step:item)})}/>
            </fieldset>
            {isAutomaticFollowup(current.mode) && <p className="rounded-xl bg-subtle p-3 text-xs leading-relaxed text-text-2">
              O disparo exige autorização do contato, IA ativa e canal disponível. O CRM respeita o horário da Agenda e o atendimento pela equipe.
            </p>}
          </> : <div className="space-y-2">
            <h3 className="text-sm font-semibold">Configuração do retorno</h3>
            <p className="text-sm text-text-2">Adicione um retorno ao fluxo para definir o intervalo e a ação.</p>
          </div>}
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3 sm:px-4">
        <div className="min-w-0 text-sm text-text-2">
          {feedback ? <p role={feedback.tone==="error"?"alert":"status"} className={feedback.tone==="error"?"text-danger-text":"text-brand-text"}>{feedback.text}</p>
            : "A cadência se aplica a novas entradas com responsável e conversa vinculada."}
        </div>
        <div className="flex flex-wrap gap-2">
          {rule?.active && <Button variant="outline" size="sm" disabled={busy} onClick={()=>void disable()}>Desativar cadência</Button>}
          <Button size="sm" disabled={busy||!draft.steps.length||Boolean(rule?.active&&!changed)} onClick={()=>void save()}>
            <Check size={16} aria-hidden/>{busy?"Salvando…":rule?.active?"Salvar alterações":"Ativar cadência"}
          </Button>
        </div>
      </div>
  </div>;
}

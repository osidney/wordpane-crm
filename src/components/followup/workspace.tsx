"use client";
import Link from "next/link";
import type { TeamDirectory } from "@/lib/work-queue";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarClock, Plus, RotateCcw, Send, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConversationDialog } from "@/components/inbox/conversation-dialog";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { StepFields } from "./step-fields";
import { followupCommand as command } from "./command";
import { RecordStatus } from "@/components/ui/record-status";
import { followupModes, followupStates, isAutomaticFollowup, type FollowupRow, type FollowupStep, type FollowupInput } from "@/lib/followup";

export const FollowupModuleContext = createContext(false);
const field = "min-h-10 w-full rounded-xl border border-border-strong bg-background px-3 py-2 text-sm";
const label = "grid min-w-0 gap-1.5 text-sm font-medium";

function Dialog({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if (!ref.current?.open) ref.current?.showModal();},[]);
  return <ConversationDialog ref={ref} title={title} icon={RotateCcw} onClose={close}>
    <div className="space-y-4 p-4 sm:p-6">{children}</div>
  </ConversationDialog>;
}

function CadenceForm({conversation,team,done}:{conversation:string;team?:TeamDirectory;done:()=>void}) {
  const [steps,setSteps]=useState<FollowupStep[]>([{mode:"review",hours:24}]);
  const [failure,setFailure]=useState("");
  const [saving,setSaving]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const title=String(fields.get("name") ?? "");
    setFailure("");setSaving(true);
    try {
      await command({op:"create",title,conversation,steps,owner:String(fields.get("owner") ?? "") || undefined});
      done();
    } catch (error) { setFailure(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <label className={label}>Nome do acompanhamento<input name="name" className={field} placeholder="Ex. Retomar proposta de implantação" required maxLength={140}/></label>
    {team && <label className={label}>Responsável<select className={field} name="owner" defaultValue={team.current}>
      {team.members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}
    </select></label>}
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold">Etapas do follow-up</legend>
      {steps.map((step,index)=><div className="space-y-2 rounded-xl border bg-subtle p-3" key={index}>
        <div className="flex items-center justify-between gap-2">
          <strong className="text-sm">{index===0 ? "Primeiro retorno" : "Retorno " + (index+1)}</strong>
          {steps.length>1 && <Button variant="ghost" size="sm" type="button" aria-label={"Remover retorno "+(index+1)}
            onClick={()=>setSteps(items=>items.filter((_,i)=>i!==index))}><X size={16}/></Button>}
        </div>
        <StepFields step={step} index={index} onChange={updated=>setSteps(items=>items.map((item,i)=>i===index?updated:item))}/>
      </div>)}
      {steps.length<3 && <Button variant="outline" size="sm" type="button" onClick={()=>setSteps(items=>[...items,{mode:"manual",hours:48}])}><Plus size={15}/> Adicionar retorno</Button>}
    </fieldset>
    {steps.some(step=>isAutomaticFollowup(step.mode)) && <p className="rounded-xl border bg-subtle p-3 text-sm text-text-2">
      O envio automático exige autorização registrada, IA ativa e canal disponível. Os envios seguem o horário de atendimento configurado na Agenda.
    </p>}
    {failure && <p role="alert" className="text-sm text-danger-text">{failure}</p>}
    <div className="flex justify-end"><Button disabled={saving}>{saving?"Salvando…":"Salvar acompanhamento"}</Button></div>
  </form>;
}

const eventNames:Record<string,string>={created:"Criado",sent:"Mensagem enviada",replied:"Cliente respondeu",completed:"Retorno concluído",
  stopped:"Encerrado",review:"Rascunho pronto",action:"Ação da equipe",paused:"Pausado",pending:"Reativado",uncertain:"Envio a conferir"};

export function FollowupItem({row,timezone,reload,compact=false}:{row:FollowupRow;timezone:string;reload:()=>void;compact?:boolean}) {
  const tasks=useContext(TasksModuleContext);
  const [review,setReview]=useState(false);
  const [draft,setDraft]=useState(row.draft ?? "");
  const [failure,setFailure]=useState("");
  const [pending,setPending]=useState(false);
  const date=new Intl.DateTimeFormat("pt-BR",{timeZone:timezone,dateStyle:"short",timeStyle:"short"});
  async function update(input:FollowupInput) {
    setFailure("");setPending(true);
    try { await command(input);setReview(false);reload(); }
    catch (error) { setFailure(error instanceof Error?error.message:"Não foi possível atualizar."); }
    finally {setPending(false);}
  }
  const operable=row.can_operate;
  const editable=operable && ["pending","action","review","paused","uncertain"].includes(row.state);
  return <article className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0"><h3 className="break-words font-semibold">{row.title}</h3>
        <p className="mt-1 text-sm text-text-2">{row.contact} · {row.owner ?? "Sem responsável"}</p></div>
      <RecordStatus tone={row.state==="review"||row.state==="action"?"attention":row.state==="done"?"active":"neutral"}>{followupStates[row.state]}</RecordStatus>
    </header>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-2">
      <span className="inline-flex items-center gap-1"><CalendarClock size={14}/>{date.format(new Date(row.due_at))}</span>
      <span>Retorno {row.step+1} de {row.steps.length} · {followupModes[row.steps[row.step]?.mode ?? "manual"]}</span>
    </div>
    {row.detail && <p className="text-sm text-text-2">{row.detail}</p>}
    <div className="flex flex-wrap gap-2">
      {!compact && <Link href={"/inbox?conversation="+encodeURIComponent(row.conversation_id)} className={buttonVariants({variant:"outline",size:"sm"})}>Abrir conversa</Link>}
      {operable && row.state==="review" && row.draft && <Button size="sm" onClick={()=>{setDraft(row.draft!);setReview(true);}}>Revisar mensagem</Button>}
      {operable && !compact && tasks && row.state==="action" && <Link href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"conversation",origem:row.conversation_id,titulo:row.title})} className={buttonVariants({size:"sm",variant:"outline"})}>Criar tarefa</Link>}
      {operable && row.state==="action" && <Button size="sm" onClick={()=>void update({op:"complete",id:row.id})} disabled={pending}>Concluir retorno</Button>}
      {editable && row.state!=="uncertain" && <Button size="sm" variant="outline" disabled={pending}
        onClick={()=>void update({op:row.state==="paused"?"resume":"pause",id:row.id})}>{row.state==="paused"?"Retomar":"Pausar"}</Button>}
      {editable && <Button size="sm" variant="ghost" disabled={pending} onClick={()=>void update({op:"stop",id:row.id})}>Encerrar</Button>}
    </div>
    {!!row.events.length && <details className="text-xs text-text-2">
      <summary className="cursor-pointer font-medium">Histórico do retorno</summary>
      <ul className="mt-2 space-y-2">{row.events.map((event,i)=><li key={event.at+i}>
        {date.format(new Date(event.at))} · {eventNames[event.kind] ?? "Atualizado"} {event.detail && "· "+event.detail}
      </li>)}</ul>
    </details>}
    {failure && <p role="alert" className="text-sm text-danger-text">{failure}</p>}
    {review && <Dialog title="Revisar mensagem de follow-up" close={()=>setReview(false)}>
      <form className="space-y-3" onSubmit={event=>{event.preventDefault();void update({op:"send",id:row.id,draft});}}>
        <label className={label}>Mensagem para {row.contact}
          <textarea autoFocus className={field} value={draft} onChange={event=>setDraft(event.target.value)} rows={5} maxLength={900} required/>
        </label>
        {failure && <p role="alert" className="text-sm text-danger-text">{failure}</p>}
        <div className="flex justify-end"><Button disabled={pending||!draft.trim()}><Send size={15}/> Enviar mensagem</Button></div>
      </form>
    </Dialog>}
  </article>;
}

export function FollowupList({rows,timezone}:{rows:FollowupRow[];timezone:string}) {
  const router=useRouter();
  return <div className="grid gap-3">{rows.map(row=><FollowupItem key={row.id} row={row} timezone={timezone} reload={()=>router.refresh()}/>)}</div>;
}

export function ConversationFollowup({conversation}:{conversation:string}) {
  const enabled=useContext(FollowupModuleContext);
  const [open,setOpen]=useState(false);
  const [create,setCreate]=useState(false);
  const [error,setError]=useState("");
  const [version,setVersion]=useState(0);
  const [records,setRecords]=useState<{consent:boolean;rows:FollowupRow[];timezone:string;team?:TeamDirectory;operable:boolean}|null>(null);
  const [updating,setUpdating]=useState(false);
  useEffect(()=>{
    if (!open) return;
    const signal=new AbortController();
    fetch("/api/follow-up?conversa="+encodeURIComponent(conversation),{signal:signal.signal}).then(async response=>{
      if (!response.ok) throw new Error("Não foi possível carregar os retornos.");
      setRecords(await response.json());
    }).catch(failure=>{if (!signal.signal.aborted) setError(failure.message);});
    return ()=>signal.abort();
  },[open,conversation,version]);
  if (!enabled) return null;
  const reload=()=>{setError("");setVersion(current=>current+1);};
  return <>
    <Button variant="outline" size="sm" onClick={()=>setOpen(true)}><RotateCcw size={16}/> Follow-up</Button>
    {open && <Dialog title="Follow-up da conversa" close={()=>{setOpen(false);setCreate(false);setError("");}}>
      {!records && !error && <p role="status" className="text-sm text-text-2">Carregando retornos…</p>}
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {records && <>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-subtle p-3">
          <div><strong className="text-sm">Retornos automáticos</strong>
            <p className="text-xs text-text-2">{records.consent?"Autorização do cliente registrada":"Autorização pendente"}</p></div>
          {records.operable && <Button size="sm" variant="outline" disabled={updating} onClick={async()=>{
            setUpdating(true);
            try {await command({op:"permission",conversation,allowed:!records.consent});reload();}
            catch(failure){setError(failure instanceof Error?failure.message:"Não foi possível atualizar.");}
            finally{setUpdating(false);}
          }}>{records.consent?"Revogar autorização":"Registrar autorização"}</Button>}
        </div>
        {records.rows.map(row=><FollowupItem key={row.id} row={row} timezone={records.timezone} reload={reload} compact/>)}
        {records.operable && !records.rows.length && (create
          ? <CadenceForm conversation={conversation} team={records.team} done={()=>{setCreate(false);reload();}}/>
          : <Button onClick={()=>setCreate(true)}><Plus size={16}/> Criar follow-up</Button>)}
      </>}
      <Link href="/follow-up?guia=fila" className={buttonVariants({size:"sm",variant:"ghost"})}>Ver fila de follow-ups</Link>
    </Dialog>}
  </>;
}

import Link from "next/link";
import { CalendarClock, FileCheck2 } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { buttonVariants } from "@/components/ui/button";
import { ScheduleBlock, ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/workspace";
import { legalChecklists,legalDeadlineSources,legalDocumentStates,legalEventStates,legalHref } from "@/lib/legal";
import { dayIsoInTz } from "@/lib/time/slots";
import { businessSchedule } from "@/lib/business-agenda";
import { formatMoneyCents } from "@/lib/money";
import type { legalWorkspace,LegalDeadline } from "@/server/legal/workspace";
import { editLegal,editLegalWorkspace } from "./actions";

type Workspace = NonNullable<Awaited<ReturnType<typeof legalWorkspace>>>;
const muted="text-sm text-text-2";
const pills="inline-flex w-fit rounded-full border bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-text";
const options=(items:Record<string,{label:string}|string>)=>Object.entries(items).map(([value,item])=>
  <option key={value} value={value}>{typeof item==="string"?item:item.label}</option>);

export function DeadlineCards({items,date,caseMode=false,write,tasks,userId,origin,agenda,timezone}:{
  origin?:string;agenda?:boolean;timezone?:string;
  items:LegalDeadline[];date:Intl.DateTimeFormat;caseMode?:boolean;write?:boolean;tasks?:boolean;userId?:string;
}) {
  if (!items.length) return <p className={muted}>Nenhum prazo registrado.</p>;
  return <ul className="grid gap-3">
    {items.map(item=>{
      const internal=item.internalAt && new Date(item.internalAt).getTime()<new Date(item.at).getTime();
      const due=new Date(internal?item.internalAt!:item.at);
      const overdue=due.getTime()<Date.now()&&["pending","confirmed"].includes(item.state);
      const status=item.state==="pending"&&item.confirmedBy ? "Aguardando segunda conferência" : legalEventStates[item.state];
      const action=editLegalWorkspace.bind(null,item.caseId,"deadlineState");
      return <li key={item.id} id={"prazo-"+item.id} className="scroll-mt-4 space-y-2 rounded-xl border bg-subtle p-3 target:border-brand-text">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <CalendarClock size={18} className="mt-0.5 shrink-0 text-brand-text" aria-hidden/>
            <div className="min-w-0"><strong className="break-words">{item.title}</strong>
              <p className={muted}>{legalDeadlineSources[item.source]} · {item.process??"Sem processo vinculado"} · {item.assignee??"Sem responsável"}</p>
            </div>
          </div>
          <span className={overdue?pills+" !bg-danger-tint !text-danger-text":pills}>{overdue?"Vencido · ":""}{status}</span>
        </div>
        <dl className="grid gap-1 text-sm sm:grid-cols-3">
          <div><dt className="text-text-2">Prazo final</dt><dd>{date.format(new Date(item.at))}</dd></div>
          {item.internalAt&&<div><dt className="text-text-2">Prazo interno</dt><dd>{date.format(new Date(item.internalAt))}</dd></div>}
          {item.publicationAt&&<div><dt className="text-text-2">Publicação</dt><dd>{date.format(new Date(item.publicationAt))}</dd></div>}
        </dl>
        {!caseMode&&<div className="flex flex-wrap gap-2">
          <Link href={(origin?origin+"&caso="+encodeURIComponent(item.caseId):legalHref(item.caseId))+"&secao=prazos#prazo-"+item.id}
            className={buttonVariants({variant:"outline",size:"sm"})+" !h-auto min-h-9 !whitespace-normal break-words"}>Abrir {item.caseTitle}</Link>
          {agenda && timezone && <Link href={businessSchedule("legal",dayIsoInTz(due,timezone))+"#legal-"+item.id+(internal?"-internal":"")}
            className={buttonVariants({variant:"outline",size:"sm"})}>Ver na agenda</Link>}
        </div>}
        {caseMode&&write&&["pending","confirmed"].includes(item.state)&&<div className="flex flex-wrap gap-2">
          {item.state==="pending"&&!item.confirmedBy&&<ActionForm action={action} label="Confirmar prazo" secondary>
            <input type="hidden" name="record" value={item.id}/><input type="hidden" name="state" value="confirm"/>
          </ActionForm>}
          {item.state==="pending"&&item.confirmedBy&&item.confirmedBy!==userId&&<ActionForm action={action} label="Fazer segunda conferência" secondary>
            <input type="hidden" name="record" value={item.id}/><input type="hidden" name="state" value="review"/>
          </ActionForm>}
          {item.state==="confirmed"&&<ActionForm action={action} label="Concluir prazo" secondary>
            <input type="hidden" name="record" value={item.id}/><input type="hidden" name="state" value="done"/>
          </ActionForm>}
          <ActionForm action={action} label="Cancelar prazo" secondary>
            <input type="hidden" name="record" value={item.id}/><input type="hidden" name="state" value="cancel"/>
          </ActionForm>
        </div>}
        {caseMode&&tasks&&item.state==="confirmed"&&due.getTime()>Date.now()&&(item.taskId?
          <Link className={buttonVariants({variant:"outline",size:"sm"})} href={"/tarefas/"+item.taskId}>Abrir lembrete</Link>:
          <details><summary className="cursor-pointer text-sm font-medium text-brand-text">Criar lembrete em Tarefas</summary>
            <ActionForm action={editLegal.bind(null,item.caseId,"reminder")} label="Criar lembrete" secondary>
              <input type="hidden" name="record" value={item.id}/>
              <ScheduleLabel title="Antecedência"><select name="minutes" className={field}><option value="15">15 minutos</option><option value="60">1 hora</option><option value="1440">1 dia</option></select></ScheduleLabel>
            </ActionForm>
          </details>)}
      </li>;
    })}
  </ul>;
}

export function LegalCaseWorkspace({id,section,data,date,write,finance,tasks,members,userId}:{
  id:string;section:string;data:Workspace;date:Intl.DateTimeFormat;write:boolean;finance:boolean;tasks:boolean;members:{id:string;name:string}[];userId:string;
}) {
  const action=(op:string)=>editLegalWorkspace.bind(null,id,op);
  if(section==="prazos") return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
    <ScheduleBlock title="Processos e referências">
      {data.processes.length?<ul className="divide-y">{data.processes.map(process=><li className="py-2" key={process.id}>
        <strong className="break-words">{process.label}</strong><p className={muted}>{[process.kind==="judicial"?"Judicial":"Extrajudicial",process.court,process.number].filter(Boolean).join(" · ")}</p>
        {write&&<details className="mt-2"><summary className="cursor-pointer text-sm text-brand-text">Editar processo</summary>
          <ActionForm action={action("process")} label="Salvar processo" secondary>
            <input type="hidden" name="record" value={process.id}/>
            <ScheduleLabel title="Nome ou referência"><input className={field} name="label" defaultValue={process.label} maxLength={140} required/></ScheduleLabel>
            <ScheduleLabel title="Tipo"><select className={field} name="kind" defaultValue={process.kind}><option value="judicial">Judicial</option><option value="extrajudicial">Extrajudicial</option></select></ScheduleLabel>
            <ScheduleLabel title="Número ou referência externa"><input className={field} name="number" defaultValue={process.number} maxLength={40}/></ScheduleLabel>
            <ScheduleLabel title="Órgão ou tribunal"><input className={field} name="court" defaultValue={process.court} maxLength={100}/></ScheduleLabel>
          </ActionForm>
        </details>}
      </li>)}</ul>:<p className={muted}>Nenhum processo vinculado.</p>}
      {write&&<ActionForm action={action("process")} label="Vincular processo" secondary>
        <ScheduleLabel title="Nome ou referência"><input className={field} name="label" maxLength={140} required/></ScheduleLabel>
        <ScheduleLabel title="Tipo"><select className={field} name="kind"><option value="judicial">Judicial</option><option value="extrajudicial">Extrajudicial</option></select></ScheduleLabel>
        <ScheduleLabel title="Número ou referência externa"><input className={field} name="number" maxLength={40}/></ScheduleLabel>
        <ScheduleLabel title="Órgão ou tribunal"><input className={field} name="court" maxLength={100}/></ScheduleLabel>
      </ActionForm>}
    </ScheduleBlock>
    <ScheduleBlock title="Prazos e publicações">
      {write&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">Registrar prazo</summary>
        <div className="mt-3"><ActionForm action={action("deadline")} label="Salvar prazo">
          <ScheduleLabel title="Título"><input name="title" className={field} required maxLength={140}/></ScheduleLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Fonte da comunicação"><select className={field} name="source">{options(legalDeadlineSources)}</select></ScheduleLabel>
            <ScheduleLabel title="Processo"><select className={field} name="process"><option value="">Sem vínculo</option>{data.processes.map(p=><option value={p.id} key={p.id}>{p.label}</option>)}</select></ScheduleLabel>
            <ScheduleLabel title="Responsável"><select className={field} name="assignee"><option value="">Responsável pelo caso</option>{members.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></ScheduleLabel>
            <ScheduleLabel title="Data da publicação"><input name="publication" type="datetime-local" className={field}/></ScheduleLabel>
            <ScheduleLabel title="Prazo final"><input name="at" type="datetime-local" required className={field}/></ScheduleLabel>
            <ScheduleLabel title="Prazo interno"><input name="internal" type="datetime-local" className={field}/></ScheduleLabel>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="review"/>Exigir segunda conferência</label>
        </ActionForm></div>
      </details>}
      <DeadlineCards items={data.deadlines} date={date} caseMode write={write} tasks={tasks} userId={userId}/>
    </ScheduleBlock>
  </div>;

  if(section==="documentos") return <ScheduleBlock title="Checklist de documentos do cliente">
    {write&&<div className="grid items-start gap-3 md:grid-cols-2">
      <ActionForm action={action("request")} label="Solicitar documento">
        <ScheduleLabel title="Documento solicitado"><input name="title" required maxLength={140} className={field}/></ScheduleLabel>
        <ScheduleLabel title="Instruções ao cliente"><textarea name="instructions" rows={2} maxLength={600} className={field}/></ScheduleLabel>
      </ActionForm>
      <ActionForm action={action("checklist")} label="Adicionar itens do modelo" secondary>
        <ScheduleLabel title="Modelo de checklist"><select name="template" className={field}>{options(legalChecklists)}</select></ScheduleLabel>
      </ActionForm>
    </div>}
    {data.requests.length?<ul className="grid gap-3">{data.requests.map(item=><li key={item.id} id={"prazo-"+item.id} className="scroll-mt-4 space-y-2 rounded-xl border bg-subtle p-3 target:border-brand-text">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>{item.title}</strong><span className={pills}>{legalDocumentStates[item.state]}</span></div>
      {item.instructions&&<p className={muted}>{item.instructions}</p>}
      {item.note&&<p className={muted}>{item.note}</p>}
      {item.documentId&&<a className={buttonVariants({variant:"outline",size:"sm"})} href={"/api/advocacia/documentos/"+item.documentId}>
        <FileCheck2 size={16} aria-hidden/> Baixar documento enviado
      </a>}
      {write&&item.state==="received"&&<ActionForm action={action("requestReview")} label="Salvar revisão" secondary>
        <input type="hidden" name="record" value={item.id}/>
        <ScheduleLabel title="Resultado da revisão"><select className={field} name="state"><option value="approved">Aprovado</option><option value="correction">Precisa corrigir</option></select></ScheduleLabel>
        <ScheduleLabel title="Orientação ao cliente"><input name="note" maxLength={600} className={field}/></ScheduleLabel>
      </ActionForm>}
    </li>)}</ul>:<p className={muted}>Nenhum documento solicitado.</p>}
  </ScheduleBlock>;

  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <ScheduleBlock title="Horas e despesas">
      {write&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">Registrar tempo dedicado</summary>
        <ActionForm action={action("time")} label="Registrar tempo" secondary>
          <ScheduleLabel title="Atividade"><input name="description" required className={field} maxLength={140}/></ScheduleLabel>
          <ScheduleLabel title="Duração em minutos"><input name="minutes" type="number" min={1} max={1440} required className={field}/></ScheduleLabel>
        </ActionForm>
      </details>}
      {write&&finance&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">Registrar despesa</summary>
        <ActionForm action={action("expense")} label="Registrar despesa" secondary>
          <ScheduleLabel title="Descrição"><input name="description" required className={field} maxLength={140}/></ScheduleLabel>
          <ScheduleLabel title="Valor em reais"><input name="amount" inputMode="decimal" required className={field}/></ScheduleLabel>
          <label className="flex items-center gap-2 text-sm"><input name="reimbursable" type="checkbox"/>Despesa reembolsável</label>
        </ActionForm>
      </details>}
      {data.entries.length?<ul className="divide-y">{data.entries.map(item=><li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span>{item.description}<time className="block text-text-2">{date.format(new Date(item.at))}</time></span>
        <span>{item.kind==="time"?item.minutes+" min":formatMoneyCents(item.amount??0,"BRL")}{item.reimbursable?" · reembolsável":""}</span>
      </li>)}</ul>:<p className={muted}>Nenhum lançamento registrado.</p>}
    </ScheduleBlock>
    <ScheduleBlock title="Honorários e cobranças">
      {data.proposal&&<p className={muted}>Proposta de honorários · <strong>{formatMoneyCents(data.proposal.amount,"BRL")}</strong>
        {data.proposal.status==="accepted"?" · Aceita":""}</p>}
      {data.charges.length?<ul className="divide-y">{data.charges.map(charge=><li key={charge.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span>{charge.description}<small className="block text-text-2">Vencimento · {charge.due.split("-").reverse().join("/")}</small></span>
        <span>{formatMoneyCents(charge.amount,"BRL")}</span>
      </li>)}</ul>:<p className={muted}>As cobranças de produção da negociação vinculada aparecem aqui.</p>}
    </ScheduleBlock>
  </div>;
}

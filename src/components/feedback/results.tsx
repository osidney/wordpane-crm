"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, MessageSquareWarning, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { feedbackLabels, feedbackTypeLabels } from "@/lib/support-feedback";
import type { feedbackReport } from "@/server/feedback/report";

export type FeedbackFilters = {kind:string;operator:string;connection:string};
type Report = NonNullable<Awaited<ReturnType<typeof feedbackReport>>>;
const states:Record<string,string> = {pending:"Na fila",sending:"Enviando",sent:"Convite enviado",failed:"Falha no envio",
  uncertain:"Envio a confirmar",cancelled:"Cancelado"};
const decimal = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2});
const percentage = (part:number,total:number) => total ? Math.round(part / total * 100) + "%" : "—";

export function FeedbackResults({data,loading,error,filters,onFilters,onRefresh}:{
  data:Report|null;loading:boolean;error:string|null;filters:FeedbackFilters;
  onFilters:(next:FeedbackFilters)=>void;onRefresh:()=>void;
}) {
  const [review,setReview]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [reviewError,setReviewError]=useState("");
  async function save(event:FormEvent<HTMLFormElement>,id:string) {
    event.preventDefault();
    const resolution = new FormData(event.currentTarget).get("resolution");
    setBusy(true);setNotice("");setReviewError("");
    try {
      const response=await fetch("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"review",id,resolution})});
      if (!response.ok) throw Error((await response.json()).error?.message);
      setReview(null);setNotice("Acompanhamento registrado.");onRefresh();
    } catch (failure) {
      setReviewError((failure as Error).message || "Não foi possível registrar o acompanhamento.");
    } finally {setBusy(false);}
  }
  if (!data) return <p className="rounded-2xl border bg-card p-5 text-sm text-text-2" role={error ? "alert" : "status"}>
    {error ?? "Carregando avaliações…"}
  </p>;
  const {stats} = data;
  const trend = data.series.filter(point=>point.rated>0).slice(-14);
  return <div className="space-y-4" aria-busy={loading}>
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5" aria-label="Indicadores de satisfação">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Star className="text-brand-text" size={20} aria-hidden/> Satisfação no atendimento</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm"><span>Tipo de atendimento</span>
          <select className="w-full" value={filters.kind} onChange={event=>onFilters({...filters,kind:event.target.value})}>
            <option value="">Todos</option>
            {Object.entries(feedbackTypeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>Atendente</span>
          <select className="w-full" value={filters.operator} onChange={event=>onFilters({...filters,operator:event.target.value})}>
            <option value="">Todos</option>
            {data.operators.map(({id,name})=><option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>Conexão de WhatsApp</span>
          <select className="w-full" value={filters.connection} onChange={event=>onFilters({...filters,connection:event.target.value})}>
            <option value="">Todas</option>
            {data.connections.map(({id,name})=><option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Nota média",stats.average === null ? "—" : decimal.format(stats.average) + " / 5"],
          ["Notas 4 e 5",percentage(stats.positive,stats.rated)],
          ["Respostas",percentage(stats.rated,stats.invited)],
          ["Avaliações recebidas",stats.rated],
        ].map(([label,value])=><div key={label} className="rounded-xl border bg-subtle p-3">
          <dt className="text-xs text-text-2">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      <p className="text-sm text-text-2">{stats.rated} respostas de {stats.invited} convites enviados · {stats.pending} na fila · {stats.failed} com falha ou sem confirmação</p>
      {error&&<p role="alert" className="text-sm text-danger-text">{error}</p>}
    </section>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5" aria-label="Distribuição de notas">
        <h3 className="font-semibold">Distribuição de notas</h3>
        {feedbackLabels.map((label,index)=>{
          const count=data.distribution.find(item=>item.score===index+1)?.count ?? 0;
          return <div key={label} className="grid grid-cols-[minmax(7rem,auto)_1fr_2rem] items-center gap-2 text-xs">
            <span>{label}</span><div className="h-2 overflow-hidden rounded-full bg-subtle" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{width:stats.rated ? (count/stats.rated*100)+"%" : "0%"}} />
            </div><span className="text-right tabular-nums">{count}</span>
          </div>;
        })}
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5" aria-label="Resultados por atendente">
        <h3 className="font-semibold">Resultados por atendente</h3>
        {data.people.length ? <ul className="divide-y">{data.people.map(person=><li key={person.id ?? "unassigned"} className="flex justify-between gap-3 py-2 text-sm">
          <span className="break-words">{person.name}</span>
          <span className="shrink-0 tabular-nums">{decimal.format(person.average ?? 0)} / 5 · {person.rated} {person.rated===1?"avaliação":"avaliações"}</span>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma avaliação recebida neste período.</p>}
      </section>
    </div>
    {trend.length>0&&<section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">Evolução da nota média</h3>
      <p className="text-xs text-text-2">Até 14 datas com avaliações no período, pela data de fechamento do atendimento.</p>
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-[repeat(14,minmax(0,1fr))]" aria-label="Notas médias por dia">
        {trend.map(point=><li className="grid justify-items-center gap-1 rounded-lg border bg-subtle px-1 py-2 text-xs" key={point.day}>
          <span className="tabular-nums" aria-label={`${point.average} de 5 com ${point.rated} respostas`}>{decimal.format(point.average ?? 0)}</span>
          <div className="flex h-16 w-3 items-end rounded-full bg-card" aria-hidden>
            <div className="w-full rounded-full bg-brand" style={{height:((point.average ?? 0)/5*100)+"%"}} />
          </div>
          <time dateTime={point.day}>{point.day.slice(5).split("-").reverse().join("/")}</time>
        </li>)}
      </ul>
    </section>}
    <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold"><MessageSquareWarning size={18} className="text-brand-text" aria-hidden/>
        Avaliações e acompanhamento <span className="text-sm font-normal text-text-2">· {stats.needsReview} para acompanhar</span>
      </h3>
      {notice&&<p role="status" className="text-sm text-brand-text">{notice}</p>}
      {!data.rows.length&&<p className="text-sm text-text-2">Nenhum convite neste período.</p>}
      {data.rows.map(row=><article key={row.id} className="space-y-2 rounded-xl border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><b>{row.score === null ? states[row.state] : feedbackLabels[row.score-1]}</b>
            <p className="text-xs text-text-2">{feedbackTypeLabels[row.kind]} · {row.name ?? "Sem atendente identificado"} · {new Date(row.closedAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:data.timezone})}</p>
          </div>
          <Link className="inline-flex items-center gap-1 text-sm text-brand-text" href={"/inbox?conversation="+encodeURIComponent(row.conversationId)}>Abrir conversa <ArrowUpRight size={14} aria-hidden/></Link>
        </div>
        {row.comment&&<p className="whitespace-pre-wrap break-words">{row.comment}</p>}
        {row.resolution&&<p className="whitespace-pre-wrap break-words text-text-2">Retorno registrado · {row.resolution}</p>}
        {row.error&&<p className="text-xs text-danger-text">{row.error}</p>}
        {data.canReview && row.needsReview && <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={()=>{setReview(row.id);setReviewError("");}}>Registrar retorno</Button>
          <CreateLinkedTask kind="conversation" id={row.conversationId} title="Acompanhar avaliação de atendimento"/>
        </div>}
        {review===row.id&&row.needsReview&&<form className="space-y-2" onSubmit={event=>save(event,row.id)}>
          <label className="block"><span>Como a equipe acompanhou esta avaliação?</span>
            <textarea className="mt-1 w-full rounded-lg border bg-background p-2" name="resolution" minLength={3} maxLength={1000} rows={2} required/>
          </label>
          {reviewError&&<p role="alert" className="text-danger-text">{reviewError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy}>Salvar retorno</Button>
            <Button type="button" size="sm" variant="ghost" onClick={()=>setReview(null)}>Cancelar</Button>
          </div>
        </form>}
      </article>)}
    </section>
  </div>;
}

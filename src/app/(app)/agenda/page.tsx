import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { ListChecks, CalendarDays, ChevronLeft, ChevronRight, MessageSquare, Receipt, Video } from "lucide-react";
import { getSessionOrNull } from "@/lib/auth/session";
import { addMonths, datesOf, isIsoDate, longDayLabel, monthWeeks, rangeLabel, shiftRange, visibleRange, weekdayShortNames } from "@/lib/time/calendar";
import { todayInTz } from "@/lib/time/slots";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { agendaEntries, type AgendaEntry } from "@/server/agenda/events";
import { CancelSend, RefreshAgenda } from "./cancel";

export const dynamic="force-dynamic";
const types={all:"Tudo",message:"Mensagens",meet:"Reuniões",charge:"Cobranças",action:"Próximas ações"};
const views={semana:"Semana",mes:"Mês",ano:"Ano"};
const icons={message:MessageSquare,meet:Video,charge:Receipt,action:ListChecks};
const colors={message:"bg-sky-500",meet:"bg-teal-500",charge:"bg-amber-500",action:"bg-violet-500"};
const tab="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm";
type Params={vista?:string;data?:string;tipo?:string};
export default async function Agenda({searchParams}:{searchParams:Promise<Params>}) {
  if (!agendaEnabled()) notFound();
  const session=await getSessionOrNull(); if(!session) redirect("/login");
  const org=session.organizationId,{timezone}=await getSettings(org),params=await searchParams;
  const today=todayInTz(new Date(),timezone),day=isIsoDate(params.data)?params.data:today;
  const view=params.vista==="semana"||params.vista==="ano"?params.vista:"mes";
  const filter=params.tipo && Object.hasOwn(types,params.tipo)?params.tipo:"all";
  const year=day.slice(0,4);
  const range=view==="ano"?{from:year+"-01-01",to:year+"-12-31"}:visibleRange(view,day);
  const events=await agendaEntries(org,range.from,range.to,timezone,filter);
  const byDay=new Map<string,AgendaEntry[]>();
  for(const event of events){const group=byDay.get(event.day)??[];group.push(event);byDay.set(event.day,group);}
  const href=(v:string=view,d:string=day,t:string=filter)=>"/agenda?"+new URLSearchParams({vista:v,data:d,tipo:t});
  const shift=(n:1|-1)=>view==="ano"?addMonths(day,12*n):shiftRange(view,day,n).anchor;
  const details=view==="semana"?events:byDay.get(day)??[];
  const dot=(kind:keyof typeof colors)=><i key={kind} className={"inline-block h-1.5 w-1.5 rounded-full "+colors[kind]}/>;
  function cell(date:string,mini:boolean,month:string){
    const items=byDay.get(date)??[], selected=date===day, outside=date.slice(0,7)!==month;
    return <Link key={date} aria-label={longDayLabel(date)+" · "+items.length+" compromissos"} href={href(mini?"mes":view,date)}
      className={(mini?"min-h-7 text-center text-xs":"min-h-20 border-t border-r p-1.5 text-xs sm:min-h-24")+" min-w-0 hover:bg-accent "+(outside?"text-text-3 ":"")+(selected?" bg-accent":"")}>
      <span className={"inline-flex h-6 min-w-6 items-center justify-center rounded-full "+(date===today?"bg-primary text-primary-foreground":"")}>{Number(date.slice(8))}</span>
      {mini ? <span className="flex h-2 justify-center gap-0.5">{[...new Set(items.map(e=>e.kind))].map(dot)}</span> :
       <>{items.slice(0,3).map(e=><span key={e.kind+e.id} className="mt-1 block truncate">{dot(e.kind)} <span className="hidden sm:inline">{e.time} </span>{e.name}</span>)}{items.length>3 && <span>+{items.length-3}</span>}</>}
    </Link>;
  }
  const weekdays=weekdayShortNames().map(d=><span key={d} className="py-1 text-center text-[10px] uppercase text-text-3">{d}</span>);
  return <main className="h-full overflow-y-auto bg-background p-3 sm:p-6">
    <RefreshAgenda/><header className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><CalendarDays className="text-brand-text"/><h1 className="text-2xl font-semibold">Agenda</h1></div><Link className={tab+" border"} href="/bookings">Gerenciar reuniões</Link></header>
    <section className="rounded-xl border bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
      <div className="flex items-center gap-2"><Link aria-label="Período anterior" href={href(view,shift(-1))}><ChevronLeft size={18}/></Link><strong>{view==="ano"?year:rangeLabel(view,day)}</strong><Link aria-label="Próximo período" href={href(view,shift(1))}><ChevronRight size={18}/></Link><Link className={tab+" border"} href={href(view,today)}>Hoje</Link></div>
      <div className="flex rounded-lg bg-muted p-1">{Object.entries(views).map(([k,v])=><Link key={k} aria-current={k===view?"page":undefined} className={tab+(k===view?" bg-background shadow-sm":"")} href={href(k)}>{v}</Link>)}</div>
    </div><nav aria-label="Filtrar agenda" className="flex flex-wrap gap-1 p-2">{Object.entries(types).map(([k,v])=><Link key={k} href={href(view,day,k)} className={tab+(k===filter?" bg-accent font-semibold":"")}>{k!=="all"&&dot(k as keyof typeof colors)}{v}</Link>)}</nav>
    {view==="ano"?<div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({length:12},(_,i)=>{
      const month=year+"-"+String(i+1).padStart(2,"0"),first=month+"-01";
      return <section key={month} className="rounded-lg border p-2"><Link href={href("mes",first)} className="font-semibold capitalize">{new Intl.DateTimeFormat("pt-BR",{month:"long",timeZone:"UTC"}).format(new Date(first+"T12:00Z"))}</Link><div className="grid grid-cols-7">{weekdays}{monthWeeks(first).flat().map(d=>cell(d,true,month))}</div></section>;
    })}</div>:<div className="grid grid-cols-7">{weekdays}{datesOf(range).map(d=>cell(d,false,day.slice(0,7)))}</div>}</section>
    <section aria-label="Detalhes da agenda" className="mt-5"><h2 className="mb-2 font-semibold">{view==="semana"?"Compromissos da semana":longDayLabel(day)}</h2>
      {!details.length && <p className="rounded-xl border p-4 text-sm text-text-3">Nenhum compromisso neste período com os filtros selecionados.</p>}
      {details.map(e=>{const Icon=icons[e.kind];return <article key={e.kind+e.id} className="mb-2 flex gap-3 rounded-xl border bg-card p-3"><Icon size={18} className="mt-1 shrink-0 text-text-2"/><div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-1"><strong>{e.name}</strong><span className="text-xs text-text-3">{e.status}</span></div><p className="text-xs text-text-2">{e.day.split("-").reverse().join("/")} · {e.time||"Vencimento"}</p><p className="my-1 whitespace-pre-wrap break-words text-sm">{e.description}</p><div className="flex flex-wrap gap-3 text-xs text-brand-text">{e.leadId && <Link href={"/pipeline?oferta="+encodeURIComponent(e.leadId)}>Abrir oferta</Link>}{e.conversation && <Link href={"/inbox?conversation="+encodeURIComponent(e.conversation)}>Abrir conversa</Link>}{e.link && /^https?:\/\//i.test(e.link) && <a target="_blank" rel="noreferrer" href={e.link}>{e.kind==="charge"?"Abrir cobrança":"Entrar na reunião"}</a>}{e.canCancel && <CancelSend id={e.id}/>}</div></div></article>;})}
    </section></main>;
}

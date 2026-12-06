import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, ClipboardCheck, Dumbbell, MapPin, Users } from "lucide-react";
import QRCode from "qrcode";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule,needsConversationFilter } from "@/lib/auth/crm-access";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { portalEnabled } from "@/server/customer-portal/access";
import { getSettings } from "@/server/agenda/settings";
import { dayIsoInTz } from "@/lib/time/slots";
import { classRoster,classStates,cycles,gymAttention,gymClasses,gymEnabled,gymMemberships,gymPlans,gymUnits,membershipStates } from "@/server/gym/service";
import { manageGym } from "./actions";
import type { ReactNode } from "react";

const path="/academias";
const pages={overview:"Visão geral",members:"Matrículas",classes:"Turmas e reservas",catalog:"Unidades e planos"} as const;
const field="min-h-10 min-w-0 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const panel="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5";
const grid="grid gap-4 lg:grid-cols-2";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const calendarDate=(date:string)=>date.split("-").reverse().join("/");
const view=(tab:keyof typeof pages)=>path+"?guia="+tab;

function Label({children, name}:{children:ReactNode;name:string}) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{name}{children}</label>;
}
function Block({title,children}:{title:string;children:ReactNode}) {
  return <section className={panel}><h2 className="text-lg font-bold">{title}</h2>{children}</section>;
}
function Operation({op, id, label, children}:{op:string;id?:string;label:string;children?:ReactNode}) {
  return <ActionForm action={manageGym} label={label} secondary={!!id}>
    <input type="hidden" name="op" value={op} />{id && <input type="hidden" name="id" value={id} />}{children}
  </ActionForm>;
}

export default async function Page({searchParams}:{searchParams:Promise<{guia?:string;turma?:string;matricula?:string;busca?:string}>}) {
  const s=await getSessionOrNull();
  if (!s || !canUseModule(s,"gym") || needsConversationFilter(s) || !await gymEnabled(s.organizationId)) notFound();
  const org=s.organizationId,db=getSql(),query=await searchParams;
  const tab=(query.guia??"overview") as keyof typeof pages;
  if (!Object.hasOwn(pages,tab)) notFound();
  const operate=canUseModule(s,"gym",true), finance=asaasEnabled() && canUseModule(s,"finance"), pipeline=canUseModule(s,"pipeline");
  const agenda=agendaEnabled() && canUseModule(s,"calendar");
  const search=query.busca?.trim().slice(0,100)??"";
  const [settings,units,plans,members,classes,contacts,leads,stages]=await Promise.all([
    getSettings(org),gymUnits(org),gymPlans(org),gymMemberships(org,undefined,tab==="members"?search:""),
    gymClasses(org), canUseModule(s,"contacts") ? db<{id:string;name:string}[]>`
      select c.id,c.name from contact c where c.organization_id=${org} and c.archived_at is null
        and strpos(lower(c.name),lower(${search}))>0
        and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      order by c.name,c.id limit 100` : [],
    pipeline && tab==="members" ? db<{id:string;name:string;stage:string}[]>`
      select l.id,c.name,p.name as stage from lead l join contact c on c.id=l.contact_id and c.organization_id=l.organization_id
      join pipeline_stage p on p.id=l.stage_id and p.organization_id=l.organization_id
      where l.organization_id=${org} and l.removed_from_funnel_at is null and c.archived_at is null and strpos(lower(c.name),lower(${search}))>0
      order by l.updated_at desc limit 100` : [],
    pipeline && tab==="members" ? db<{id:string;name:string;funnel:string}[]>`select id,name,funnel_id as funnel from pipeline_stage where organization_id=${org} and kind<>'lost' order by funnel_id,position` : [],
  ]);
  const {timezone}=settings,today=dayIsoInTz(new Date(),timezone);
  const datetime=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const member=query.matricula && members.find(m=>m.id===query.matricula);
  const selected=query.turma && z.uuid().safeParse(query.turma).success ? classes.find(c=>c.id===query.turma) : null;
  const customerPortal=Boolean(member) && await portalEnabled(org);
  const roster=selected ? await classRoster(org,selected.id) : [];
  const attention=tab==="overview" ? await gymAttention(org,timezone) : [];
  const qrUrl=selected?.checkin && !selected.cancelled && operate ? new URL("/portal?guia=academia&checkin="+selected.id+"."+selected.checkin,getEnv().APP_BASE_URL).href : null;
  const qr=qrUrl ? await QRCode.toDataURL(qrUrl,{width:210,margin:2,errorCorrectionLevel:"M"}) : null;
  const contactOptions=<Label name="Contato"><select className={field} name="contact" required><option value="">Selecione</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>;
  const unitOptions=<Label name="Unidade"><select className={field} name="unit" required><option value="">Selecione</option>{units.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></Label>;
  const classLink=(id:string)=>view("classes")+"&turma="+id;
  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
    <PageHeader businessModule icon={Dumbbell} title="Academias" description="Acompanhe matrículas, turmas, frequência e renovações." />
    <nav className="flex flex-wrap gap-2 border-b pb-3" aria-label="Seções de Academias">
      {(Object.entries(pages) as [keyof typeof pages,string][]).map(([key,label])=><Link key={key} href={view(key)} aria-current={tab===key?"page":undefined}
        className={`rounded-lg border px-3 py-2 text-sm font-semibold ${tab===key?"border-brand-soft bg-brand-tint text-brand-text":"border-transparent hover:border-border"}`}>{label}</Link>)}
    </nav>
    {(tab==="members" || tab==="classes") && <form action={path} className="flex max-w-lg items-end gap-2">
      <input type="hidden" name="guia" value={tab} />{selected && <input type="hidden" name="turma" value={selected.id} />}
      <Label name="Buscar contato"><input className={field} name="busca" defaultValue={search} placeholder="Nome do contato" /></Label><button className="min-h-10 rounded-xl border px-3 text-sm font-semibold">Buscar</button>
    </form>}
    {tab==="overview" && <>
      <div className="grid gap-3 sm:grid-cols-3">
        {[{label:"Matrículas ativas",value:members.filter(m=>m.status==="active"&&m.from<=today&&(!m.until||m.until>=today)).length,icon:Users},
          {label:"Próximas turmas",value:classes.filter(c=>!c.cancelled&&new Date(c.starts)>new Date()).length,icon:CalendarDays},
          {label:"Unidades ativas",value:units.filter(u=>u.active).length,icon:MapPin}].map(({label,value,icon:Icon})=>
          <div key={label} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
            <span className="rounded-xl bg-brand-tint p-3 text-brand-text"><Icon size={19} aria-hidden /></span><div><b className="text-2xl tabular-nums">{value}</b><p className="text-sm text-text-2">{label}</p></div>
          </div>)}
      </div>
      <div className={grid}>
        <Block title="Alunos para acompanhar">{attention.length ? <ul className="divide-y">{attention.map(row=><li key={row.id}><Link className="flex justify-between gap-3 py-3" href={view("members")+"&matricula="+row.id}><span><strong>{row.name}</strong><span className="block text-sm text-text-2">{row.hint}</span></span><ChevronRight size={16} aria-hidden /></Link></li>)}</ul> : <p className="text-sm text-text-2">Nenhuma renovação ou pendência de frequência para acompanhar.</p>}</Block>
        <Block title="Próximas aulas">{classes.filter(c=>!c.cancelled&&new Date(c.starts)>new Date()).slice(0,6).map(c=><Link className="block rounded-xl border p-3 hover:bg-muted" href={classLink(c.id)} key={c.id}><strong>{c.title}</strong><p className="text-sm text-text-2">{datetime.format(new Date(c.starts))} · {c.unit}</p></Link>)}{!classes.some(c=>!c.cancelled&&new Date(c.starts)>new Date())&&<p className="text-sm text-text-2">Nenhuma turma futura cadastrada.</p>}</Block>
      </div>
    </>}
    {tab==="catalog" && <div className={grid}>
      <Block title="Unidades">{operate && <Operation op="unit" label="Adicionar unidade"><Label name="Nome da unidade"><input className={field} name="name" required maxLength={160}/></Label><Label name="Endereço"><input className={field} name="address" maxLength={250}/></Label></Operation>}
        <ul className="divide-y">{units.map(u=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={u.id}><div><strong>{u.name}</strong><p className="text-sm text-text-2">{[u.address,u.active?"Ativa":"Inativa"].filter(Boolean).join(" · ")}</p></div>{operate && <Operation op="toggleUnit" id={u.id} label={u.active?"Desativar unidade":"Reativar unidade"}><input type="hidden" name="active" value={String(!u.active)} /></Operation>}</li>)}</ul>
      </Block>
      <Block title="Planos">{operate && <Operation op="plan" label="Criar plano">{unitOptions}<Label name="Nome do plano"><input className={field} name="name" required maxLength={160}/></Label>
        <div className="grid gap-3 sm:grid-cols-2"><Label name="Valor da mensalidade em reais"><input className={field} name="price" type="number" step=".01" min=".01" required/></Label><Label name="Periodicidade"><select className={field} name="cycle">{Object.entries(cycles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Label></div></Operation>}
        <ul className="divide-y">{plans.map(p=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={p.id}><div><strong>{p.name}</strong><p className="text-sm text-text-2">{p.unit} · {money.format(p.price/100)} · {cycles[p.cycle]}{!p.active?" · Inativo":""}</p></div>{operate && <Operation op="togglePlan" id={p.id} label={p.active?"Desativar plano":"Reativar plano"}><input type="hidden" name="active" value={String(!p.active)} /></Operation>}</li>)}</ul>
      </Block>
    </div>}
    {tab==="members" && <>
      {operate && canUseModule(s,"contacts") && <details className={panel} open={!members.length}><summary className="cursor-pointer font-bold">Nova matrícula</summary>
        <Operation op="enroll" label="Criar matrícula"><div className="grid gap-3 md:grid-cols-2">{contactOptions}
          <Label name="Plano"><select className={field} name="plan" required><option value="">Selecione</option>{plans.filter(p=>p.active&&units.some(u=>u.id===p.unitId&&u.active)).map(p=><option key={p.id} value={p.id}>{p.unit} · {p.name} · {money.format(p.price/100)}</option>)}</select></Label>
          <Label name="Início"><input className={field} name="start" type="date" defaultValue={today} required/></Label><Label name="Término, se houver"><input className={field} name="end" type="date"/></Label></div>
          <Label name="Negociação para vincular"><select className={field} name="lead"><option value="">Sem negociação</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name} · {l.stage}</option>)}</select></Label>
        </Operation>
      </details>}
      <Block title="Alunos matriculados">
        {members.length ? <ul className="divide-y">{members.map(m=><li key={m.id}><Link className="flex items-center justify-between gap-3 py-3" href={view("members")+"&matricula="+m.id}><span><strong>{m.name}</strong><span className="block text-sm text-text-2">{m.unit} · {m.plan} · {membershipStates[m.status]}</span></span><ChevronRight size={16} aria-hidden /></Link></li>)}</ul> : <p className="text-sm text-text-2">Nenhuma matrícula para exibir.</p>}
      </Block>
      {member && <Block title={member.name}>
        <p className="text-sm text-text-2">{member.plan} · {member.unit} · {membershipStates[member.status]} · Início em {calendarDate(member.from)}
          {member.until && " · Término em "+calendarDate(member.until)}{member.lastVisit && " · Última presença em "+calendarDate(member.lastVisit)}</p>
        <div className="flex flex-wrap gap-3 text-sm">{canUseModule(s,"contacts") && <Link className="underline" href={"/contacts?contato="+encodeURIComponent(member.contactId)}>Abrir ficha de contato</Link>}
          {customerPortal && <Link className="underline" href={"/atendimento-portal?contato="+encodeURIComponent(member.contactId)+"#acessos"}>Acesso ao Portal do aluno</Link>}
          {member.lead&&pipeline&&<Link className="underline" href={"/pipeline?lead="+encodeURIComponent(member.lead)}>Abrir negociação</Link>}
          {finance&&member.billing&&<Link className="underline" href="/recorrencias">Ver recorrência no Financeiro</Link>}
        </div>
        {operate && member.status!=="ended" && <div className={grid}>
          <Operation op="status" id={member.id} label="Atualizar matrícula"><Label name="Situação"><select className={field} name="status" defaultValue={member.status}>{Object.entries(membershipStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Label></Operation>
          <Operation op="renew" id={member.id} label="Registrar renovação"><Label name="Novo término"><input className={field} name="end" type="date" min={member.until??member.from} required/></Label></Operation>
          {pipeline&&member.lead&&canUseModule(s,"pipeline",true)&&<Operation op="funnel" id={member.id} label="Atualizar etapa"><Label name="Etapa da negociação"><select className={field} name="stage" required><option value="">Selecione</option>{stages.map(stage=><option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></Label></Operation>}
          {finance&&member.lead&&!member.billing&&member.status==="active"&&canUseModule(s,"finance",true)&&<Operation op="billing" id={member.id} label="Criar assinatura no Asaas">
            <p className="text-sm text-text-2">{money.format(member.price/100)} · {cycles[member.cycle]}. A cobrança usa os dados de faturamento do contato.</p>
            <Label name="Ambiente do Asaas"><select className={field} name="environment" required><option value="">Selecione</option><option value="sandbox">Teste</option><option value="production">Produção</option></select></Label>
            <Label name="Primeiro vencimento"><input className={field} name="date" type="date" min={today} required /></Label>
            <Label name="Forma de pagamento"><select className={field} name="billingType"><option value="PIX">Pix</option><option value="BOLETO">Boleto</option><option value="CREDIT_CARD">Cartão de crédito</option></select></Label>
          </Operation>}
        </div>}
      </Block>}
    </>}
    {tab==="classes" && <>
      {operate && <div className={grid}>
        <Block title="Nova turma"><Operation op="class" label="Publicar turma"><div className="grid gap-3 sm:grid-cols-2">{unitOptions}
          <Label name="Modalidade ou título"><input className={field} name="title" required maxLength={160}/></Label>
          <Label name="Instrutor"><input className={field} name="instructor" maxLength={160}/></Label>
          <Label name="Data"><input className={field} type="date" name="day" min={today} required/></Label>
          <Label name="Horário"><input className={field} type="time" name="time" required/></Label>
          <Label name="Duração em minutos"><input className={field} type="number" name="duration" min={15} max={360} defaultValue={60} required/></Label>
          <Label name="Vagas"><input className={field} type="number" name="capacity" min={1} max={500} defaultValue={12} required/></Label>
          <Label name="Repetir semanalmente por"><input className={field} type="number" name="weeks" min={1} max={16} defaultValue={1} required/></Label>
          <label className="self-center text-sm"><input type="checkbox" name="trial"/> Aceitar aulas experimentais</label></div>
        </Operation></Block>
        <div className="space-y-4"><Block title="Presença na recepção"><Operation op="visit" label="Registrar entrada">{unitOptions}{contactOptions}</Operation></Block>
          {agenda&&canUseModule(s,"calendar",true)&&<Block title="Aula experimental individual"><Operation op="trial" label="Agendar na Agenda">{contactOptions}<div className="grid gap-3 sm:grid-cols-2">
            <Label name="Data da aula"><input className={field} name="day" type="date" min={today} required/></Label>
            <Label name="Horário da aula"><input className={field} name="time" type="time" required/></Label></div>
          </Operation></Block>}
        </div>
      </div>}
      <Block title="Programação">
        {classes.length ? <ul className="divide-y">{classes.map(c=><li key={c.id}><Link className="flex items-center justify-between gap-3 py-3" href={classLink(c.id)}>
          <span><strong>{c.title}</strong><span className="block text-sm text-text-2">{datetime.format(new Date(c.starts))} · {c.unit}{c.instructor?" · "+c.instructor:""}</span></span><span className="whitespace-nowrap text-sm">{c.cancelled?"Cancelada":c.reserved+"/"+c.capacity+" vagas"}</span></Link></li>)}</ul> : <p className="text-sm text-text-2">Nenhuma turma cadastrada.</p>}
      </Block>
      {selected && <Block title={selected.title}>
        <p className="text-sm text-text-2">{selected.unit} · {datetime.format(new Date(selected.starts))} · {selected.reserved}/{selected.capacity} vagas ocupadas</p>
        {roster.length>0&&<ul className="divide-y">{roster.map(row=><li key={row.id} className="flex flex-wrap justify-between gap-2 py-3">
          <div><strong>{row.name}</strong><p className="text-sm text-text-2">{classStates[row.status]}{row.trial?" · Aula experimental":""}</p>
            {row.task&&canUseModule(s,"tasks")&&<Link className="text-sm underline" href={"/tarefas/"+row.task}>Abrir tarefa de retorno</Link>}</div>
          {operate&&!selected.cancelled&&row.status==="booked"&&<Operation op="attendance" id={selected.id} label="Atualizar presença">
            <input type="hidden" name="contact" value={row.id}/><select aria-label="Presença" className={field} name="status"><option value="present">Presente</option><option value="no_show">Faltou</option><option value="cancelled">Cancelar reserva</option></select>
          </Operation>}
        </li>)}</ul>}
        {operate&&!selected.cancelled&&new Date(selected.starts)>new Date()&&<div className={grid}>
          <Operation op="reserve" id={selected.id} label="Reservar vaga">{contactOptions}{selected.trial&&<label className="text-sm"><input type="checkbox" name="trial"/> Aula experimental</label>}</Operation>
          <Operation op="cancelClass" id={selected.id} label="Cancelar turma"><p className="text-sm text-text-2">O cancelamento encerra as reservas desta turma.</p></Operation>
        </div>}
        {!!qr&&qrUrl&&<details className="rounded-xl border p-3"><summary className="flex cursor-pointer items-center gap-2"><ClipboardCheck size={17} aria-hidden/> QR Code de presença</summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR Code de check-in desta turma" width={210} height={210} className="mt-3 rounded-lg" />
          <a href={qrUrl} className="text-sm underline">Abrir link de check-in</a><p className="text-sm text-text-2">O aluno entra no portal e confirma a presença na turma.</p>
        </details>}
      </Block>}
    </>}
  </main>;
}

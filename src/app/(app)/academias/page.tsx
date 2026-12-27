import { EmptyState } from "@/components/ui/empty-state";
import { RecordStatus } from "@/components/ui/record-status";
import { tasksEnabled } from "@/server/tasks/access";
import { visibleFollowups } from "@/server/business-followup";
import { businessSchedule } from "@/lib/business-agenda";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary, BusinessSection as Block } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarClock, LayoutDashboard, ChevronRight, ClipboardCheck, Dumbbell, MapPin, Users } from "lucide-react";
import QRCode from "qrcode";
import { formFieldClass as field } from "@/components/ui/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { canManagePortal } from "@/server/customer-portal/staff";
import { gymQuery, enrollmentLabel } from "./filters";
import { EnrollmentFields } from "./enrollment-fields";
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
import { addDaysISO,dayIsoInTz } from "@/lib/time/slots";
import { classRoster,classStates,cycles,gymAttention,gymClasses,gymEnabled,gymMemberships,gymOverview,gymPlans,gymUnits,membershipStates } from "@/server/gym/service";
import { manageGym } from "./actions";
import type { ReactNode } from "react";

const path="/academias";
const pages={overview:"Visão geral",members:"Matrículas",classes:"Turmas e reservas",catalog:"Unidades e planos"} as const;
const smallAction=buttonVariants({variant:"outline",size:"sm"});
const tabIcons={overview:LayoutDashboard,members:Users,classes:CalendarDays,catalog:MapPin};
const grid="grid items-start gap-4 lg:grid-cols-2";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const calendarDate=(date:string)=>date.split("-").reverse().join("/");
const view=(tab:keyof typeof pages, params:Record<string,string>={})=>path+"?"+new URLSearchParams({guia:tab,...params});

function Label({children, name}:{children:ReactNode;name:string}) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{name}{children}</label>;
}
function Operation({op, id, label, children}:{op:string;id?:string;label:string;children?:ReactNode}) {
  return <ActionForm action={manageGym} label={label} secondary={!!id}>
    <input type="hidden" name="op" value={op} />{id && <input type="hidden" name="id" value={id} />}{children}
  </ActionForm>;
}

export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const s=await getSessionOrNull();
  if (!s || !canUseModule(s,"gym") || needsConversationFilter(s) || !await gymEnabled(s.organizationId)) notFound();
  const parsed=gymQuery.safeParse(await searchParams);
  if (!parsed.success || !Object.hasOwn(pages,parsed.data.guia)) notFound();
  const query=parsed.data,tab=query.guia as keyof typeof pages,org=s.organizationId,db=getSql();
  const operate=canUseModule(s,"gym",true), finance=asaasEnabled() && canUseModule(s,"finance"), pipeline=canUseModule(s,"pipeline");
  const agenda=agendaEnabled() && canUseModule(s,"calendar"),canContacts=canUseModule(s,"contacts");
  const search=query.busca, now=new Date(), {timezone}=await getSettings(org), today=dayIsoInTz(now,timezone);
  const filters: Record<string,string> = {};
  if (query.unidade) filters.unidade=query.unidade;
  if (search) filters.busca=search;
  if (query.contato && tab==="members") filters.contato=query.contato;
  if (query.situacao && tab==="members") filters.situacao=query.situacao;
  if (query.aula && tab==="classes") filters.aula=query.aula;
  if (query.data && tab==="classes") filters.data=query.data;
  if (query.proximas && tab==="classes") filters.proximas=query.proximas;
  const [units,plans,members,classes,contacts,leads,stages,overview,attention]=await Promise.all([
    gymUnits(org), tab==="members"||tab==="catalog"?gymPlans(org):[],
    tab==="members"?gymMemberships(org,query.contato,search,{today,unit:query.unidade,status:query.situacao,id:query.matricula}):[],
    tab==="classes"?gymClasses(org,undefined,query.unidade,{timezone,search:query.aula,date:query.data,id:query.turma,upcoming:!!query.proximas}):
      tab==="overview"?gymClasses(org,undefined,undefined,{timezone,upcoming:true}):[],
    operate && canContacts && (tab==="members"||tab==="classes") ? db<{id:string;name:string}[]>`
      select c.id,c.name from contact c where c.organization_id=${org} and c.archived_at is null
        and strpos(lower(c.name),lower(${search}))>0
        ${filters.contato ? db`and c.id=${filters.contato}` : db``}
        and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      order by c.name,c.id limit 100` : [],
    operate && canContacts && pipeline && tab==="members" ? db<{id:string;contact:string;stage:string;funnel:string}[]>`
      select l.id,l.contact_id as contact,p.name as stage,f.name as funnel from lead l join contact c on c.id=l.contact_id and c.organization_id=l.organization_id
      join pipeline_stage p on p.id=l.stage_id and p.organization_id=l.organization_id
      join sales_funnel f on f.id=p.funnel_id and f.organization_id=p.organization_id
      where l.organization_id=${org} and l.removed_from_funnel_at is null and c.archived_at is null and strpos(lower(c.name),lower(${search}))>0
        ${filters.contato ? db`and c.id=${filters.contato}` : db``}
        and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      order by l.updated_at desc limit 100` : [],
    operate && canUseModule(s,"pipeline",true) && tab==="members" && query.matricula ? db<{id:string;name:string}[]>`
      select p.id,p.name from gym_membership m join lead l on l.organization_id=m.organization_id and l.id=m.lead_id and l.contact_id=m.contact_id
      join pipeline_stage current_step on current_step.organization_id=l.organization_id and current_step.id=l.stage_id
      join pipeline_stage p on p.organization_id=current_step.organization_id and p.funnel_id=current_step.funnel_id
      where m.organization_id=${org} and m.id=${query.matricula} and l.removed_from_funnel_at is null and p.kind<>'lost'
        and p.id<>l.stage_id order by p.position` : [],
    tab==="overview"?gymOverview(org,today):null,tab==="overview"?gymAttention(org,timezone,finance):[],
  ]);
  const datetime=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const member=members.find(m=>m.id===query.matricula),selected=classes.find(c=>c.id===query.turma);
  const [customerPortal,roster,canTask]=await Promise.all([
    ((!!member&&canUseModule(s,"inbox")&&canManagePortal(s))||!!selected&&operate) && portalEnabled(org),
    selected ? classRoster(org,selected.id) : [],
    !!member && canContacts && canUseModule(s,"tasks",true) && tasksEnabled(org),
  ]);
  const taskAccess=await visibleFollowups(s,roster.map(row=>row.task));
  const activeUnits=units.filter(unit=>unit.active);
  const activePlans=plans.filter(plan=>plan.active&&activeUnits.some(unit=>unit.id===plan.unitId));
  const classLink=(id:string)=>view("classes",{...(tab==="classes"?filters:{}),turma:id})+"#turma";
  const memberLink=(id:string)=>view("members",{...(tab==="members"?filters:{}),matricula:id})+"#matricula";
  const room=selected && !selected.cancelled && selected.reserved<selected.capacity && activeUnits.some(unit=>unit.id===selected.unitId);
  const qrUrl=customerPortal && selected?.checkin && !selected.cancelled && operate ? new URL("/portal?guia=academia&checkin="+selected.id+"."+selected.checkin,getEnv().APP_BASE_URL).href : null;
  const qr=qrUrl ? await QRCode.toDataURL(qrUrl,{width:210,margin:2,errorCorrectionLevel:"M"}) : null;
  const contactOptions=<Label name="Contato"><select className={field} name="contact" required><option value="">Selecione</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>;
  const unitOptions=<Label name="Unidade"><select className={field} name="unit" required defaultValue={query.unidade??""}><option value="">Selecione</option>{activeUnits.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></Label>;
  const prerequisites=<p className="text-sm text-text-2">Cadastre ou reative uma unidade e um plano em <Link className="font-semibold text-brand-text underline" href={view("catalog")}>Unidades e planos</Link>.</p>;
  const filterForm=<form action={path} key={view(tab,filters)} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_10rem]">
    <input type="hidden" name="guia" value={tab} />
    {filters.contato && <input type="hidden" name="contato" value={filters.contato} />}
    {selected && <input type="hidden" name="turma" value={selected.id} />}
    {tab==="classes" && <>
      <Label name="Turma ou instrutor"><input className={field} type="search" maxLength={100} name="aula" defaultValue={query.aula} placeholder="Modalidade ou nome" /></Label>
      <Label name="Data da aula"><input className={field} type="date" name="data" defaultValue={query.data} /></Label>
    </>}
    {(tab==="members"||operate&&canContacts)&&<Label name={tab==="members"?"Aluno ou contato":"Contato para reserva"}><input className={field} type="search" maxLength={100} name="busca" defaultValue={search} placeholder="Nome do contato" /></Label>}
    <Label name="Unidade"><select className={field} name="unidade" defaultValue={query.unidade??""}><option value="">Todas</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></Label>
    {tab==="classes" && <label className="inline-flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" name="proximas" value="1" defaultChecked={!!query.proximas}/>Somente futuras</label>}
    {tab==="members"&&<Label name="Situação"><select name="situacao" className={field} defaultValue={query.situacao??""}>
      <option value="">Todas</option>{Object.entries(membershipStates).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      <option value="expiring">Vence em até 7 dias</option><option value="expired">Vencida</option>
    </select></Label>}
    <Button variant="outline">Filtrar</Button>
    {Object.keys(filters).length>0 && <Link href={view(tab)} className={buttonVariants({variant:"ghost"})}>Limpar filtros</Link>}
  </form>;
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Dumbbell} title="Academias" description="Matrículas, frequência e renovações dos alunos."
      actions={agenda && <Link href={businessSchedule("gym")} className={buttonVariants({variant:"outline"})}><CalendarDays size={16} aria-hidden/>Ver na Agenda</Link>}/>
    <BusinessNavigation label="Seções de Academias">
      {(Object.entries(pages) as [keyof typeof pages,string][]).map(([key,label])=>{
        const Icon=tabIcons[key];
        return <Link key={key} href={view(key)} aria-current={tab===key?"page":undefined}><Icon size={15} aria-hidden/>{label}</Link>;
      })}
    </BusinessNavigation>
    {tab==="overview" && <>
      <BusinessSummary as="ul">
        {[{label:"Matrículas ativas",value:overview?.active??0,icon:Users,href:view("members",{situacao:"active"})},
          {label:"Vencem em até 7 dias",value:overview?.expiring??0,icon:CalendarClock,href:view("members",{situacao:"expiring"}),attention:true},
          {label:"Próximas turmas",value:overview?.upcoming??0,icon:CalendarDays,href:view("classes",{proximas:"1"})},
          {label:"Unidades ativas",value:activeUnits.length,icon:MapPin,href:view("catalog")}].map(({label,value,icon:Icon,href,attention})=>
          <li key={label}><Link href={href}><BusinessMetric label={label} value={value} icon={Icon} attention={attention && value>0}/></Link></li>)}
      </BusinessSummary>
      <div className={grid}>
        <Block title="Alunos para acompanhar" actions={<Link href={view("members")} className={smallAction}>Matrículas</Link>}>{attention.length ? <ul className="divide-y">{attention.map(row=><li key={row.id}><Link className="flex justify-between gap-3 py-3" href={memberLink(row.id)}><span><strong>{row.name}</strong><span className="block text-sm text-text-2">{row.hint}</span></span><ChevronRight size={16} aria-hidden /></Link></li>)}</ul> : <EmptyState icon={ClipboardCheck} title="Nenhum aluno pendente" description="As renovações e os alertas de frequência aparecem aqui."/>}</Block>
        <Block title="Próximas aulas" actions={<Link href={view("classes")} className={smallAction}>Ver turmas</Link>}>{classes.length ? <ul className="divide-y">{classes.slice(0,6).map(c=><li key={c.id}>
          <Link className="flex flex-wrap items-center justify-between gap-2 py-3" href={classLink(c.id)}>
            <span><strong>{c.title}</strong><span className="block text-sm text-text-2">{datetime.format(new Date(c.starts))} · {c.unit}</span></span>
            <RecordStatus tone={c.reserved>=c.capacity?"attention":"active"}>{c.reserved>=c.capacity?"Lotada":c.reserved+"/"+c.capacity+" vagas ocupadas"}</RecordStatus>
          </Link>
        </li>)}</ul> : <EmptyState icon={CalendarDays} title="Nenhuma turma futura" description="Cadastre os horários de aula na programação." action={operate&&<Link href={view("classes")+"#nova-turma"} className={smallAction}>Nova turma</Link>}/>}</Block>
      </div>
    </>}
    {tab==="catalog" && <div className={grid}>
      <Block title="Unidades">{operate && <Operation op="unit" label="Adicionar unidade"><Label name="Nome da unidade"><input className={field} name="name" required maxLength={160}/></Label><Label name="Endereço"><input className={field} name="address" maxLength={250}/></Label></Operation>}
        {!units.length&&<p className="text-sm text-text-2">Nenhuma unidade cadastrada.</p>}<ul className="divide-y">{units.map(u=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={u.id}><div><strong>{u.name}</strong><p className="text-sm text-text-2">{[u.address,u.active?"Ativa":"Inativa"].filter(Boolean).join(" · ")}</p></div>{operate && <Operation op="toggleUnit" id={u.id} label={u.active?"Desativar unidade":"Reativar unidade"}><input type="hidden" name="active" value={String(!u.active)} /></Operation>}</li>)}</ul>
      </Block>
      <Block title="Planos">{operate && !activeUnits.length && <p className="text-sm text-text-2">Cadastre ou reative uma unidade para criar um plano.</p>}{operate && activeUnits.length>0 && <Operation op="plan" label="Criar plano">{unitOptions}<Label name="Nome do plano"><input className={field} name="name" required maxLength={160}/></Label>
        <div className="grid gap-3 sm:grid-cols-2"><Label name="Valor por período (R$)"><input className={field} name="price" type="number" step=".01" min=".01" required/></Label><Label name="Periodicidade"><select className={field} name="cycle">{Object.entries(cycles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Label></div></Operation>}
        {!plans.length&&<p className="text-sm text-text-2">Nenhum plano cadastrado.</p>}<ul className="divide-y">{plans.map(p=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={p.id}><div><strong>{p.name}</strong><p className="text-sm text-text-2">{p.unit} · {money.format(p.price/100)} · {cycles[p.cycle]}{!p.active?" · Inativo":""}</p></div>{operate && <Operation op="togglePlan" id={p.id} label={p.active?"Desativar plano":"Reativar plano"}><input type="hidden" name="active" value={String(!p.active)} /></Operation>}</li>)}</ul>
      </Block>
    </div>}
    {tab==="members" && <>
      {query.matricula && !member && <p role="status" className="text-sm text-text-2">Esta matrícula não está na consulta atual. <Link className="underline" href={view("members")}>Voltar às matrículas</Link></p>}
      {member && <Block key={member.id} id="matricula" title={member.name} actions={<Link href={view("members",filters)} className={smallAction}>Fechar ficha</Link>}>
        <p className="text-sm text-text-2">{member.plan} · {member.unit} · {money.format(member.price/100)} · {cycles[member.cycle]} · {enrollmentLabel(member,today)} · Início em {calendarDate(member.from)}
          {member.until && " · Término em "+calendarDate(member.until)}{member.lastVisit && " · Última presença em "+calendarDate(member.lastVisit)}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">{canUseModule(s,"contacts") && <Link className="underline" href={"/contacts?contato="+encodeURIComponent(member.contactId)}>Abrir ficha de contato</Link>}
          {canContacts && canUseModule(s,"inbox") && <Link className={smallAction} href={"/inbox?"+new URLSearchParams({contact:member.contactId})}>Abrir conversa</Link>}
          {canTask && <Link className={smallAction} href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"contact",origem:member.contactId,titulo:"Acompanhar matrícula · "+member.name+" · "+member.plan})}>Planejar retorno</Link>}
          {customerPortal && <Link className="underline" href={"/atendimento-portal?contato="+encodeURIComponent(member.contactId)+"#acessos"}>Acesso ao Portal do aluno</Link>}
          {member.lead&&pipeline&&<Link className="underline" href={"/pipeline?oferta="+encodeURIComponent(member.lead)}>Abrir negociação</Link>}
          {finance&&member.billing&&<Link className="underline" href="/recorrencias?aba=assinaturas">Assinaturas no Financeiro</Link>}
          {agenda&&member.status==="active"&&member.until&&<Link className="underline" href={businessSchedule("gym",member.until)}>Ver vencimento na Agenda</Link>}
          <Link className="underline" href={view("classes",{unidade:member.unitId})}>Turmas da unidade</Link>
        </div>
        {operate && member.status!=="ended" && <div className={grid}>
          <Operation op="status" id={member.id} label="Atualizar matrícula"><Label name="Situação"><select className={field} name="status" defaultValue={member.status}>{Object.entries(membershipStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Label></Operation>
          <Operation op="renew" id={member.id} label="Registrar renovação"><Label name="Novo término"><input className={field} name="end" type="date" min={addDaysISO(member.until??member.from,1)} required/></Label></Operation>
          {stages.length>0&&pipeline&&member.lead&&canUseModule(s,"pipeline",true)&&<Operation op="funnel" id={member.id} label="Atualizar etapa"><Label name="Etapa da negociação"><select className={field} name="stage" required><option value="">Selecione</option>{stages.map(stage=><option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></Label></Operation>}
          {finance&&member.lead&&!member.billing&&member.status==="active"&&canUseModule(s,"finance",true)&&<Operation op="billing" id={member.id} label="Criar assinatura no Asaas">
            <p className="text-sm text-text-2">{money.format(member.price/100)} · {cycles[member.cycle]}. A cobrança usa os dados de faturamento do contato.</p>
            <Label name="Ambiente do Asaas"><select className={field} name="environment" required><option value="">Selecione</option><option value="sandbox">Teste</option><option value="production">Produção</option></select></Label>
            <Label name="Primeiro vencimento"><input className={field} name="date" type="date" min={today} required /></Label>
            <Label name="Forma de pagamento"><select className={field} name="billingType"><option value="PIX">Pix</option><option value="BOLETO">Boleto</option><option value="CREDIT_CARD">Cartão de crédito</option></select></Label>
          </Operation>}
        </div>}
      </Block>}
      <Block title={query.contato?"Matrículas do contato":"Alunos matriculados"} actions={operate&&canContacts&&<Link className={smallAction} href="#nova-matricula">Nova matrícula</Link>}>
        {filterForm}
        {members.length ? <ul className="divide-y">{members.map(m=><li key={m.id}><Link className="flex flex-wrap items-center justify-between gap-3 py-3" aria-current={member?.id===m.id?"true":undefined} href={memberLink(m.id)}>
          <span><strong>{m.name}</strong><span className="block text-sm text-text-2">{m.unit} · {m.plan}{m.until&&" · Até "+calendarDate(m.until)}</span></span>
          <span className="flex items-center gap-2"><RecordStatus tone={m.status!=="active"||m.from>today?"neutral":m.until&&m.until<=addDaysISO(today,7)?"attention":"active"}>{enrollmentLabel(m,today)}</RecordStatus><ChevronRight size={16} aria-hidden /></span>
        </Link></li>)}</ul> : <p className="text-sm text-text-2">Nenhuma matrícula encontrada. Confira os filtros ou registre uma nova matrícula.</p>}
        {members.length===150&&<p className="text-sm text-text-2">Exibindo até 150 matrículas. Refine a busca para localizar as demais.</p>}
      </Block>
      {operate && canContacts && <Block title="Nova matrícula" id="nova-matricula">
        {!activePlans.length ? prerequisites : !contacts.length ? <p className="text-sm text-text-2">Nenhum contato disponível. Revise a busca ou <Link className="underline" href="/contacts">abra Contatos</Link>.</p> :
          <Operation key={view(tab,filters)} op="enroll" label="Criar matrícula"><div className="grid gap-3 md:grid-cols-2">
            <EnrollmentFields contacts={contacts} leads={pipeline?leads:undefined} initial={query.contato}/>
            <Label name="Plano"><select className={field} name="plan" required><option value="">Selecione</option>{activePlans.map(p=><option key={p.id} value={p.id}>{p.unit} · {p.name} · {money.format(p.price/100)} · {cycles[p.cycle]}</option>)}</select></Label>
            <Label name="Início"><input className={field} name="start" type="date" defaultValue={today} required/></Label><Label name="Término, se houver"><input className={field} name="end" type="date"/></Label>
          </div></Operation>}
      </Block>}
    </>}
    {tab==="classes" && <>
      {query.turma && !selected && <p role="status" className="text-sm text-text-2">Turma indisponível nesta consulta. <Link href={view("classes")} className="underline">Ver programação</Link></p>}
      {selected && <Block key={selected.id} id="turma" title={selected.title} actions={<Link className={smallAction} href={view("classes",filters)}>Voltar à programação</Link>}>
        <p className="text-sm text-text-2">{selected.unit} · {datetime.format(new Date(selected.starts))}{selected.instructor&&" · "+selected.instructor} · {selected.cancelled?"Cancelada":selected.reserved+"/"+selected.capacity+" vagas ocupadas"}</p>
        {agenda&&!selected.cancelled&&<Link className="text-sm text-brand-text underline" href={businessSchedule("gym",dayIsoInTz(new Date(selected.starts),timezone))}>Ver turma na Agenda</Link>}
        {!roster.length&&<p className="text-sm text-text-2">Esta turma ainda não tem reservas.</p>}
        {roster.length>0&&<ul className="divide-y">{roster.map(row=><li key={row.id} className="flex flex-wrap justify-between gap-2 py-3">
          <div><strong>{row.name}</strong><p className="text-sm text-text-2">{classStates[row.status]}{row.trial?" · Aula experimental":""}</p>
            {canContacts&&<Link className="mr-3 text-sm underline" href={"/contacts?contato="+encodeURIComponent(row.id)}>Abrir contato</Link>}
            {row.task&&taskAccess.has(row.task)&&<Link className="text-sm underline" href={"/tarefas/"+row.task}>Abrir tarefa de retorno</Link>}</div>
          {operate&&!selected.cancelled&&row.status==="booked"&&<Operation op="attendance" id={selected.id} label="Atualizar presença">
            <input type="hidden" name="contact" value={row.id}/><select aria-label="Presença" className={field} name="status"><option value="present">Presente</option><option value="no_show">Faltou</option><option value="cancelled">Cancelar reserva</option></select>
          </Operation>}
        </li>)}</ul>}
        {operate&&!selected.cancelled&&new Date(selected.starts)>new Date()&&<div className={grid}>
          {room&&canContacts&&contacts.length>0?<Operation op="reserve" id={selected.id} label="Reservar vaga">{contactOptions}{selected.trial&&<label className="text-sm"><input type="checkbox" name="trial"/> Aula experimental</label>}</Operation>:<p className="text-sm text-text-2">{!room?"Turma lotada ou unidade inativa.":!canContacts?"A reserva exige acesso a Contatos.":"Nenhum contato encontrado. Confira a busca."}</p>}
          <Operation op="cancelClass" id={selected.id} label="Cancelar turma"><p className="text-sm text-text-2">O cancelamento encerra as reservas desta turma.</p></Operation>
        </div>}
        {!!qr&&qrUrl&&<details className="rounded-xl border p-3"><summary className="flex cursor-pointer items-center gap-2"><ClipboardCheck size={17} aria-hidden/> QR Code de presença</summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR Code de check-in desta turma" width={210} height={210} className="mt-3 rounded-lg" />
          <a href={qrUrl} className="text-sm underline">Abrir link de check-in</a><p className="text-sm text-text-2">O aluno entra no portal e confirma a presença na turma.</p>
        </details>}
      </Block>}
      <Block title="Programação" actions={operate&&<Link href="#nova-turma" className={smallAction}>Nova turma</Link>}>
        {filterForm}
        {!query.data&&<p className="text-sm text-text-2">{query.proximas?"Próximos 120 dias.":"Últimos 14 dias e próximos 120 dias."} Escolha uma data para consultar outro período.</p>}
        {classes.length ? <ul className="divide-y">{classes.map(c=><li key={c.id}><Link className="flex items-center justify-between gap-3 py-3" href={classLink(c.id)} aria-current={selected?.id===c.id?"true":undefined}>
          <span><strong>{c.title}</strong><span className="block text-sm text-text-2">{datetime.format(new Date(c.starts))} · {c.unit}{c.instructor?" · "+c.instructor:""}</span></span><RecordStatus tone={c.cancelled?"neutral":c.reserved>=c.capacity?"attention":"active"}>{c.cancelled?"Cancelada":c.reserved>=c.capacity?"Lotada":c.reserved+"/"+c.capacity+" vagas ocupadas"}</RecordStatus></Link></li>)}</ul> : <p className="text-sm text-text-2">Nenhuma turma cadastrada.</p>}
      </Block>
      {operate && <div className={grid}>
        <Block title="Nova turma" id="nova-turma">{!activeUnits.length?prerequisites:<Operation op="class" label="Publicar turma"><div className="grid gap-3 sm:grid-cols-2">{unitOptions}
          <Label name="Modalidade ou título"><input className={field} name="title" required maxLength={160}/></Label>
          <Label name="Instrutor"><input className={field} name="instructor" maxLength={160}/></Label>
          <Label name="Data"><input className={field} type="date" name="day" min={today} defaultValue={query.data&&query.data>=today?query.data:today} required/></Label>
          <Label name="Horário"><input className={field} type="time" name="time" required/></Label>
          <Label name="Duração em minutos"><input className={field} type="number" name="duration" min={15} max={360} defaultValue={60} required/></Label>
          <Label name="Vagas"><input className={field} type="number" name="capacity" min={1} max={500} defaultValue={12} required/></Label>
          <Label name="Repetir semanalmente por"><input className={field} type="number" name="weeks" min={1} max={16} defaultValue={1} required/></Label>
          <label className="self-center text-sm"><input type="checkbox" name="trial"/> Aceitar aulas experimentais</label></div>
        </Operation>}</Block>
        {canContacts&&<div className="space-y-4">{activeUnits.length>0&&<Block title="Presença na recepção"><Operation op="visit" label="Registrar entrada">{unitOptions}{contactOptions}</Operation></Block>}
          {agenda&&canUseModule(s,"calendar",true)&&<Block title="Aula experimental individual"><Operation op="trial" label="Agendar na Agenda">{contactOptions}<div className="grid gap-3 sm:grid-cols-2">
            <Label name="Data da aula"><input className={field} name="day" type="date" min={today} required/></Label>
            <Label name="Horário da aula"><input className={field} name="time" type="time" required/></Label></div>
          </Operation></Block>}
        </div>}
      </div>}
    </>}
  </BusinessWorkspace>;
}

import { MaskedInput } from "@/components/ui/masked-input";
import { DjenPanel } from "./djen-panel";
import { dayIsoInTz } from "@/lib/time/slots";
import {canReadContact} from "@/server/access/scope";
import { CasePortfolio } from "./portfolio";
import { caseFilters, caseHrefWithFilters, casesHref, casesPerPage, deadlineFilters, deadlineQueues, deadlinesHref, type DeadlineQueue } from "@/lib/legal-portfolio";
import { agendaEnabled } from "@/server/agenda/flag";
import { businessSchedule } from "@/lib/business-agenda";
import { LegalPortalNotice } from "./portal-notice";
import { integrationStatus,legalMovements,legalSignatures } from "@/server/legal/integrations";
import { canConfigure } from "@/lib/auth/roles";
import { JudicialMovements,LegalIntegrationsForm,SignaturePanel } from "./integrations-panel";
import { legalDeadlineQueue,legalWorkspace } from "@/server/legal/workspace";
import { DeadlineCards,LegalCaseWorkspace } from "./case-workspace";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarClock, Plus, FileLock2, ListChecks, Scale, ShieldCheck, TriangleAlert, UsersRound } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { buttonVariants } from "@/components/ui/button";
import { PageControls } from "@/components/ui/page-controls";
import { PageHeader } from "@/components/ui/page-header";
import { ScheduleBlock, ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/workspace";
import { canUseModule } from "@/lib/auth/crm-access";
import { legalEvents, legalEventStates, legalRoles, legalSources, legalStages } from "@/lib/legal";
import { getSettings } from "@/server/agenda/settings";
import { portalEnabled } from "@/server/customer-portal/access";
import { legalContacts, legalDetails } from "@/server/legal/service";
import { mailboxThread } from "@/server/mailbox/access";
import { tasksEnabled } from "@/server/tasks/access";
import { requireVertical } from "@/server/verticals/access";
import { z } from "zod";
import { LegalTriageAi } from "./triage-ai";
import { editLegal, newLegalIntake } from "./actions";

const path="/advocacia";
const muted="text-sm text-text-2";
const button="inline-flex min-h-9 w-fit items-center rounded-xl border bg-card px-3 py-2 text-sm font-semibold text-brand-text hover:bg-brand-tint";
const deadlineIcons={all:ListChecks,pending:CalendarClock,unassigned:UsersRound,late:TriangleAlert};
type Query={prazo?:string;fila?:string;pagina?:string;caso?:string;secao?:string;guia?:string;busca?:string;status?:string;conversa?:string;negociacao?:string;email?:string;contato?:string};
const options=(values:Record<string,string>)=>Object.entries(values).map(([value,label])=><option key={value} value={value}>{label}</option>);

export default async function Advocacy({searchParams}:{searchParams:Promise<Query>}) {
  const [actor,query]=await Promise.all([requireVertical("legal"),searchParams]);
  const org=actor.organizationId;
  const write=canUseModule(actor,"legal",true);
  const canContact=canUseModule(actor,"contacts");
  const pipeline=canUseModule(actor,"pipeline"), proposalsAccess=canUseModule(actor,"proposals");
  const finance=canUseModule(actor,"finance"), inbox=canUseModule(actor,"inbox");
  const integrationsAccess=write&&canConfigure(actor.role)&&canUseModule(actor,"settings",true);
  const view=query.caso?"case":query.guia==="triagem"&&write&&canContact?"triagem":query.guia==="prazos"?"prazos":query.guia==="djen"?"djen":query.guia==="integracoes"&&integrationsAccess?"integracoes":"inicio";
  const section=["prazos","documentos","honorarios","historico","assinaturas"].includes(query.secao??"")?query.secao:"resumo";
  const filters=caseFilters(query);
  const {search}=filters;
  const deadline=deadlineFilters(query);
  const deadlineList=deadlinesHref(deadline.queue,deadline.page);
  const calendar=agendaEnabled()&&canUseModule(actor,"calendar");
  const fromDeadlines=view==="case"&&query.guia==="prazos";
  const casePath=(id:string)=>fromDeadlines?deadlineList+"&caso="+encodeURIComponent(id):caseHrefWithFilters(id,filters);
  const links={proposals:proposalsAccess,team:write};
  const mailbox=z.uuid().safeParse(query.email).success && query.email ? await mailboxThread(actor,query.email) : null;
  const context={conversation:inbox?query.conversa?.slice(0,200):undefined,lead:pipeline?query.negociacao?.slice(0,200):undefined,contact:mailbox?.contactId??query.contato?.slice(0,200)};
  const [detail,contacts,{timezone},portal,tasks,workspace,queue,config,movements,signatures]=await Promise.all([
    query.caso?legalDetails(actor,query.caso,links):null,
    view==="triagem"&&canContact&&write?legalContacts(actor,search,context):[],
    getSettings(org),portalEnabled(org),write&&canUseModule(actor,"tasks",true)&&tasksEnabled(org),
    query.caso&&section!=="resumo"?legalWorkspace(actor,query.caso):null,view==="prazos"?legalDeadlineQueue(actor,deadline.queue,deadline.page):null,
    view==="integracoes"||section==="prazos"||section==="assinaturas"?integrationStatus(org):null,
    query.caso&&["prazos","historico"].includes(section??"")?legalMovements(actor,query.caso):[],
    query.caso&&section==="assinaturas"?legalSignatures(actor,query.caso):[],
  ]);
  if (view==="case"&&!detail) notFound();
  const showContact = detail && canContact && await canReadContact(actor, detail.row.contactId);
  const today = dayIsoInTz(new Date(), timezone);
  const judicial = workspace?.processes.filter(process => process.kind === "judicial") ?? [];
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"medium",timeStyle:"short",timeZone:timezone});
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Scale} title="Advocacia" description="Organize a triagem, as consultas e o acompanhamento dos casos."
      actions={<>
        {detail && <Link className={buttonVariants({variant:"outline"})} href={fromDeadlines?deadlineList:casesHref(filters)}>
          <ChevronLeft size={16} aria-hidden/>{fromDeadlines?"Voltar aos prazos":"Voltar aos casos"}
        </Link>}
        {calendar&&<Link className={buttonVariants({variant:"outline"})} href={businessSchedule("legal")}><CalendarClock size={16} aria-hidden/>Ver na agenda</Link>}
        {write&&canContact&&view!=="triagem"&&<Link className={buttonVariants()} href={path+"?guia=triagem"}><Plus size={16} aria-hidden/>Novo atendimento</Link>}
      </>}/>
    <BusinessNavigation label="Seções de Advocacia">
      <Link href={detail&&!fromDeadlines?casesHref(filters):path} aria-current={view==="inicio"?"page":undefined}>Atendimentos e casos</Link>
      {write&&canContact&&<Link href={path+"?guia=triagem"} aria-current={view==="triagem"?"page":undefined}>Triagem</Link>}
      {canUseModule(actor,"results")&&<Link href="/results?tab=legal">Resultados</Link>}
      <Link href={fromDeadlines?deadlineList:path+"?guia=prazos"} aria-current={view==="prazos"?"page":undefined}>Central de prazos</Link>
      <Link href={path+"?guia=djen"} aria-current={view==="djen"?"page":undefined}>Publicações · DJEN</Link>
      {integrationsAccess&&<Link href={path+"?guia=integracoes"} aria-current={view==="integracoes"?"page":undefined}>Integrações</Link>}
      {detail&&<Link href={casePath(detail.row.id)} aria-current="page">Ficha do caso</Link>}
    </BusinessNavigation>
    {view==="djen"&&<DjenPanel today={today} />}
    {view==="integracoes"&&config&&<LegalIntegrationsForm status={config}/>}
    {queue&&<>
      <BusinessSummary as="ul">
        {(Object.keys(deadlineQueues) as DeadlineQueue[]).map(key=><li key={key}>
          <Link prefetch={false} href={deadlinesHref(key===deadline.queue?"all":key)} aria-current={deadline.queue===key?"page":undefined}>
            <BusinessMetric label={deadlineQueues[key]} value={queue.counts[key]} icon={deadlineIcons[key]} attention={key==="late"&&queue.counts.late>0}/>
          </Link>
        </li>)}
      </BusinessSummary>
      <ScheduleBlock title={"Prazos · "+deadlineQueues[deadline.queue]}>
        <p className={muted}>O prazo mais próximo aparece primeiro, considerando a data interna e a final.</p>
        {queue.items.length
          ? <DeadlineCards items={queue.items} date={date} origin={deadlineList} agenda={calendar} timezone={timezone}/>
          : <p className={muted}>Nenhum prazo nesta página. {(deadline.queue!=="all"||deadline.page>1)&&<Link href={deadlinesHref("all")} className="text-brand-text underline">Ver todos os prazos</Link>}</p>}
        <PageControls page={deadline.page} pages={Math.ceil(queue.counts[deadline.queue]/casesPerPage)||undefined} label="Páginas de prazos"
          previous={deadline.page>1&&<Link href={deadlinesHref(deadline.queue,deadline.page-1)}><ChevronLeft aria-hidden/><span>Anterior</span></Link>}
          next={deadline.page*casesPerPage<queue.counts[deadline.queue]&&<Link href={deadlinesHref(deadline.queue,deadline.page+1)}><span>Próxima</span><ChevronRight aria-hidden/></Link>}/>
      </ScheduleBlock>
    </>}
    {detail&&<section aria-label="Navegação da ficha do caso" className="space-y-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{detail.row.title}</h2><p className={muted}>{detail.row.contact} · {detail.row.practice}</p></div>
      {showContact&&<Link className={buttonVariants({variant:"outline",size:"sm"})} prefetch={false} href={"/negocios?guia=clientes&contato="+encodeURIComponent(detail.row.contactId)}>Registros do cliente</Link>}</div>
      {inbox&&write&&detail.row.portalEnabled&&detail.row.conversation&&detail.row.source==="whatsapp"&&
        <LegalPortalNotice caseId={detail.row.id} conversationId={detail.row.conversation}/>}
      <BusinessNavigation label="Seções da ficha">
        {Object.entries({resumo:"Resumo",prazos:"Processos e prazos",documentos:"Documentos solicitados",assinaturas:"Minutas e assinaturas",honorarios:"Horas e honorários",historico:"Linha do tempo"}).map(([key,label])=>
          <Link key={key} href={casePath(detail.row.id)+(key==="resumo"?"":"&secao="+key)} aria-current={section===key?"page":undefined}>{label}</Link>)}
      </BusinessNavigation>
    </section>}
    {detail&&workspace&&section!=="resumo"&&section!=="historico"&&section!=="assinaturas"&&<LegalCaseWorkspace id={detail.row.id} section={section??"resumo"}
      data={workspace} date={date} write={write} finance={finance} tasks={tasks} members={detail.members} userId={actor.userId} />}
    {detail&&workspace&&config&&section==="prazos"&&<JudicialMovements id={detail.row.id} processes={workspace.processes}
      movements={movements} date={date} write={write} configured={config.datajud}/>}
    {detail&&workspace&&section==="prazos"&&<DjenPanel key={detail.row.id} today={today} caseId={detail.row.id}
      caseProcesses={judicial.map(process => ({ number: process.number, court: process.court }))}
      initialProcess={judicial.length === 1 ? judicial[0]?.number : undefined} />}
    {detail&&config&&section==="assinaturas"&&<SignaturePanel id={detail.row.id} documents={detail.documents}
      signatures={signatures} write={write} config={config}/>}
    {detail&&workspace&&section==="historico"&&<ScheduleBlock title="Linha do tempo do caso">
      {write&&<LegalTriageAi mode="update" />}
      <ol className="divide-y">
        {[
          ...movements.map(item=>({id:item.id,at:item.at,label:item.source+" · "+item.process,text:item.title,url:item.url,day:item.source==="DJEN"})),
          ...detail.events.map(item=>({id:item.id,at:item.at,label:"Compromisso",text:item.title})),
          ...detail.updates.map(item=>({id:item.id,at:item.at,label:item.shared?"Atualização publicada":"Atualização interna",text:item.body})),
          ...workspace.deadlines.map(item=>({id:item.id,at:item.at,label:"Prazo",text:item.title})),
          ...workspace.entries.map(item=>({id:item.id,at:item.at,label:item.kind==="time"?"Tempo registrado":"Despesa",text:item.description})),
        ].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime()).map(item=>
          <li key={item.id} className="flex gap-3 py-3"><span className="mt-1 text-brand-text" aria-hidden>●</span><div className="min-w-0">
            <p className={muted}>{item.label} · {"day" in item && item.day ? new Intl.DateTimeFormat("pt-BR", {timeZone:"UTC"}).format(new Date(item.at)) : date.format(new Date(item.at))}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p>
            {"url" in item && typeof item.url==="string" && <a className="text-sm text-brand-text underline" href={item.url} target="_blank" rel="noreferrer">Certidão oficial</a>}
          </div></li>)}
      </ol>
      {!movements.length&&!detail.events.length&&!detail.updates.length&&!workspace.deadlines.length&&!workspace.entries.length&&<p className={muted}>Nenhuma atividade registrada.</p>}
    </ScheduleBlock>}
    {view==="inicio"&&<CasePortfolio actor={actor} filters={filters} date={date}/>}
    {view==="triagem"&&write&&canContact&&<ScheduleBlock title="Registrar atendimento">
      {query.email && !mailbox?.contactId ? <p className={muted}>Vincule um contato a este e-mail para iniciar a triagem.</p> : <>
        <form className="flex flex-wrap items-end gap-3" action={path}>
          <input type="hidden" name="guia" value="triagem"/>
          {context.conversation&&<input type="hidden" name="conversa" value={context.conversation}/>}
          {context.lead&&<input type="hidden" name="negociacao" value={context.lead}/>}
          {query.email&&<input type="hidden" name="email" value={query.email}/>}
          {context.contact&&<input type="hidden" name="contato" value={context.contact}/>}
          <ScheduleLabel title="Buscar contato no CRM"><input name="busca" className={field} defaultValue={search}/></ScheduleLabel><button className={button}>Buscar contato</button>
        </form>
        <ActionForm action={newLegalIntake} label="Criar atendimento">
          <input type="hidden" name="conversation" value={context.conversation??""}/><input type="hidden" name="lead" value={context.lead??""}/><input type="hidden" name="mail" value={mailbox?.id??""}/>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Contato"><select name="contact" required className={field} defaultValue={contacts.length===1?contacts[0]?.id??"":""}><option value="">Selecione o contato</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></ScheduleLabel>
            <ScheduleLabel title="Origem"><select name="source" className={field} defaultValue={mailbox?"email":context.conversation?"whatsapp":"other"}>{options(legalSources)}</select></ScheduleLabel>
            <ScheduleLabel title="Título interno"><input name="title" className={field} maxLength={140} required/></ScheduleLabel>
            <ScheduleLabel title="Área jurídica"><input name="practice" className={field} maxLength={100} placeholder="Ex. Trabalhista" required/></ScheduleLabel>
          </div>
          <ScheduleLabel title="Relato inicial"><textarea name="summary" maxLength={6000} rows={3} className={field} placeholder="Registre os fatos necessários à triagem. Você pode colar um resumo revisado da conversa."/></ScheduleLabel>
        </ActionForm>
        <LegalTriageAi />
      </>}
    </ScheduleBlock>}
    {detail&&section==="resumo"&&(()=>{
      const {row,parties,events,updates,documents,matches,proposals,members,access,history}=detail;
      const manages=write&&(actor.role==="owner"||actor.userId===row.creatorId||actor.access?.memberId===row.responsibleId);
      const action=(op:string)=>editLegal.bind(null,row.id,op);
      return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <ScheduleBlock title={row.title}>
            <p className={muted}>{row.contact} · {row.practice} · {legalSources[row.source]} · {legalStages[row.stage]}</p>
            <div className="flex flex-wrap gap-2">
              {inbox&&row.conversation&&<Link className={button} href={"/inbox?conversation="+encodeURIComponent(row.conversation)}>Abrir conversa</Link>}
              {canUseModule(actor,"mailbox")&&row.mail&&<Link className={button} href={"/emails?thread="+encodeURIComponent(row.mail)}>Abrir e-mail</Link>}
              {showContact&&<Link className={button} href={"/contacts?contato="+encodeURIComponent(row.contactId)}>Abrir contato</Link>}
              {pipeline&&row.lead&&<Link className={button} href={"/pipeline?oferta="+encodeURIComponent(row.lead)}>Abrir negociação</Link>}
              {proposalsAccess&&row.proposal&&<Link className={button} href={"/propostas?id="+encodeURIComponent(row.proposal)}>Ver proposta de honorários</Link>}
              {proposalsAccess&&!row.proposal&&<Link className={button} href={"/propostas?nova=1&contactId="+encodeURIComponent(row.contactId)}>Preparar honorários</Link>}
              {finance&&row.lead&&<Link className={button} href={"/pipeline/"+encodeURIComponent(row.lead)+"/cobrancas"}>Cobranças do caso</Link>}
            </div>
            {write?<ActionForm action={action("details")} label="Salvar ficha">
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Título interno"><input name="title" className={field} defaultValue={row.title} required maxLength={140}/></ScheduleLabel>
                <ScheduleLabel title="Área jurídica"><input name="practice" className={field} defaultValue={row.practice} required maxLength={100}/></ScheduleLabel>
                <ScheduleLabel title="Etapa"><select name="stage" className={field} defaultValue={row.stage}>{options(legalStages)}</select></ScheduleLabel>
                <ScheduleLabel title="Processo ou referência"><input name="process" className={field} defaultValue={row.processNumber} maxLength={100}/></ScheduleLabel>
              </div>
              <ScheduleLabel title="Resumo interno"><textarea name="summary" className={field} rows={3} defaultValue={row.summary} maxLength={6000}/></ScheduleLabel>
            </ActionForm>:<p className="whitespace-pre-wrap break-words">{row.summary}</p>}
            {manages&&pipeline&&proposalsAccess&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Vincular negociação e proposta</summary>
              <div className="mt-3"><ActionForm action={action("links")} label="Salvar vínculos" secondary>
                <ScheduleLabel title="ID da negociação"><input name="lead" className={field} maxLength={200} defaultValue={row.lead??""} placeholder="ID no link da negociação"/></ScheduleLabel>
                <ScheduleLabel title="Proposta de honorários"><select name="proposal" className={field} defaultValue={row.proposal??""}><option value="">Sem proposta</option>{proposals.map(p=><option key={p.id} value={p.id}>{p.title}{p.status==="accepted"?" · Aceita":""}</option>)}</select></ScheduleLabel>
              </ActionForm></div>
            </details>}
          </ScheduleBlock>
          <ScheduleBlock title="Partes e verificação de conflitos">
            <div className="flex items-start gap-2 rounded-xl border bg-muted p-3 text-sm"><ShieldCheck size={18} aria-hidden/>
              <p>{matches ? "Há possíveis coincidências com registros do escritório. Encaminhe a revisão ao responsável." : "Nenhuma coincidência nas partes cadastradas."} {row.reviewed ? "Revisão confirmada." : "Revisão pendente."}</p>
            </div>
            <ul className="divide-y">{parties.map(p=><li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><strong>{p.name}</strong><span className={muted}>{legalRoles[p.role]}</span></li>)}</ul>
            {write&&<ActionForm action={action("party")} label="Adicionar parte" secondary>
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Nome da parte"><input name="name" className={field} maxLength={180} required/></ScheduleLabel>
                <ScheduleLabel title="Relação com o caso"><select name="role" className={field} defaultValue="opposing">{options(legalRoles)}</select></ScheduleLabel>
              </div>
              <ScheduleLabel title="CPF ou CNPJ para conferência"><MaskedInput mask="document" name="document" className={field} maxLength={22} inputMode="numeric" autoComplete="off"/></ScheduleLabel>
            </ActionForm>}
            {manages&&<ActionForm action={action("review")} label="Confirmar revisão">
              <label className="flex gap-2 text-sm"><input name="acknowledged" type="checkbox" required/>Revisei as partes e os possíveis conflitos.</label>
            </ActionForm>}
          </ScheduleBlock>
          <ScheduleBlock title="Agenda, prazos e retornos">
            {write&&<ActionForm action={action("event")} label="Registrar compromisso">
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Tipo"><select name="kind" className={field}>{options(legalEvents)}</select></ScheduleLabel>
                <ScheduleLabel title="Data e hora"><input required name="at" type="datetime-local" className={field}/></ScheduleLabel>
              </div>
              <ScheduleLabel title="Descrição do compromisso"><input name="title" className={field} maxLength={140} required/></ScheduleLabel>
              <p className={muted}>Fuso {timezone}. A Agenda publica os compromissos após confirmação da equipe.</p>
            </ActionForm>}
            <ul className="divide-y">{events.map(e=><li className="space-y-2 py-3" key={e.id}>
              <div className="flex items-start gap-2"><CalendarClock size={18} aria-hidden/><div><strong>{e.title}</strong><p className={muted}>{legalEvents[e.kind]} · {date.format(new Date(e.at))} · {legalEventStates[e.state]}</p></div></div>
              {write&&<details><summary className="cursor-pointer text-sm">Editar situação e visibilidade</summary><div className="mt-2">
                <ActionForm action={action("eventState")} label="Salvar compromisso" secondary>
                  <input type="hidden" name="record" value={e.id}/>
                  <ScheduleLabel title="Situação"><select name="state" className={field} defaultValue={e.state}>{options(legalEventStates)}</select></ScheduleLabel>
                  <label className="flex items-center gap-2 text-sm"><input name="shared" type="checkbox" defaultChecked={e.shared}/>Mostrar no portal quando confirmado</label>
                </ActionForm>
              </div></details>}
              {tasks&&e.state==="confirmed"&&new Date(e.at).getTime()>Date.now()&&(e.taskId?<span className={muted}>Lembrete criado em Tarefas</span>:
                <ActionForm action={action("reminder")} label="Criar lembrete em Tarefas" secondary>
                  <input type="hidden" name="record" value={e.id}/>
                  <ScheduleLabel title="Antecedência"><select name="minutes" className={field} defaultValue="60"><option value="15">15 minutos</option><option value="60">1 hora</option><option value="1440">1 dia</option></select></ScheduleLabel>
                </ActionForm>)}
            </li>)}</ul>
          </ScheduleBlock>
        </div>
        <div className="space-y-4">
          <ScheduleBlock title="Documentos">
            <p className={muted}>Arquivos internos ficam na ficha. Publique individualmente os arquivos destinados ao cliente.</p>
            {write&&<ActionForm action={action("document")} label="Anexar arquivo" secondary>
              <ScheduleLabel title="Arquivo · até 750 KB"><input type="file" name="attachment" className={field} required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"/></ScheduleLabel>
            </ActionForm>}
            <ul className="divide-y">{documents.map(d=><li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <a className="inline-flex min-w-0 items-center gap-2 font-semibold text-brand-text hover:underline" href={"/api/advocacia/documentos/"+d.id}><FileLock2 className="shrink-0" size={16} aria-hidden/><span className="break-all">{d.filename}</span></a>
              <span className={muted}>{d.uploadedBy==="client"?"Enviado pelo cliente":d.shared?"Publicado":"Interno"}</span>
              {write&&portal&&d.uploadedBy==="staff"&&<ActionForm action={action("documentVisibility")} label={d.shared?"Retirar do portal":"Publicar no portal"} secondary><input type="hidden" name="record" value={d.id}/><input type="hidden" name="value" value={d.shared?"no":"yes"}/></ActionForm>}
            </li>)}</ul>
          </ScheduleBlock>
          <ScheduleBlock title="Atualizações do caso">
            {write&&<ActionForm action={action("update")} label="Registrar atualização">
              <ScheduleLabel title="Atualização"><textarea rows={3} className={field} name="body" maxLength={6000} required/></ScheduleLabel>
              {portal&&<label className="flex items-center gap-2 text-sm"><input name="shared" type="checkbox"/>Mostrar esta atualização ao cliente</label>}
            </ActionForm>}
            <ul className="divide-y">{updates.map(u=><li key={u.id} className="space-y-1 py-3">
              <p className="whitespace-pre-wrap break-words text-sm">{u.body}</p><small className={muted}>{date.format(new Date(u.at))} · {u.shared?"Publicado":"Interno"}</small>
            </li>)}</ul>
          </ScheduleBlock>
          {portal&&manages&&<ScheduleBlock title="Portal do cliente">
            <ActionForm action={action("portal")} label="Salvar acesso ao portal" secondary>
              <ScheduleLabel title="Nome do caso para o cliente"><input name="title" className={field} defaultValue={row.portalTitle} maxLength={140}/></ScheduleLabel>
              <label className="flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={row.portalEnabled}/>Mostrar caso no portal</label>
            </ActionForm>
          </ScheduleBlock>}
          {manages&&<ScheduleBlock title="Equipe e acesso ao caso">
            <p className={muted}>Responsável, criador e colaboradores autorizados têm acesso. A conta proprietária do CRM também pode consultar os casos.</p>
            <ActionForm action={action("access")} label="Salvar acesso" secondary>
              <ScheduleLabel title="Pessoa da equipe"><select name="member" className={field} defaultValue={row.responsibleId??""} required><option value="">Selecione</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}{row.responsibleId===m.id?" · Responsável":access.some(a=>a.id===m.id)?" · Colaborador":""}</option>)}</select></ScheduleLabel>
              <ScheduleLabel title="Ação de acesso"><select name="mode" className={field}><option value="grant">Conceder acesso</option><option value="revoke">Remover acesso de colaborador</option><option value="responsible">Definir responsável</option></select></ScheduleLabel>
            </ActionForm>
            <details><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><ListChecks size={16} aria-hidden/>Histórico de acessos</summary>
              <ul className="mt-2 divide-y">{history.filter(h=>["viewed","download","clientUpload"].includes(h.action)).map(h=>
                <li className={"py-2 "+muted} key={h.id}>{date.format(new Date(h.at))} · {h.name??"Portal ou ex-integrante"} · {h.action==="viewed"?"Visualizou o caso":h.action==="download"?"Baixou documento":"Enviou documento"}</li>)}</ul>
            </details>
          </ScheduleBlock>}
        </div>
      </div>;
    })()}
  </BusinessWorkspace>;
}

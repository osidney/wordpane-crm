import { RecordLabels } from "@/components/record-labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BriefcaseBusiness, CalendarClock, CheckCircle2, Clock3, FolderKanban, ClipboardList, LayoutGrid, ListChecks, FileCheck2, Link2, Wrench, History, UserRound, Eye, Wallet, CircleCheck } from "lucide-react";
import { z } from "zod";
import { requireVertical, verticalActive } from "@/server/verticals/access";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { PageHeader } from "@/components/ui/page-header";
import { BusinessMetric, BusinessSummary, BusinessNavigation, BusinessSection, BusinessWorkspace } from "@/components/ui/business-workspace";
import { RecordStatus } from "@/components/ui/record-status";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "@/components/automation/action-form";
import { formatMoneyCents } from "@/lib/money";
import { agencyProjectStates, agencyDeliveryStates, agencyContactRoles } from "@/server/agency/service";
import { projectDetail, projectList, projectOptions, maintenanceOverview } from "@/server/projects/service";
import { asaasEnabled } from "@/server/asaas/access";
import { readableLead } from "@/server/access/authorize";
import { businessTimezone } from "@/server/analytics/period";
import { agendaEnabled } from "@/server/agenda/flag";
import { portalEnabled } from "@/server/customer-portal/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { formFieldClass } from "@/components/ui/form-field";
import { DeliveryRevision } from "../agencias/delivery";
import { ProjectAccount } from "./account";
import { businessSchedule } from "@/lib/business-agenda";
import { projectLinks, projectQuery } from "@/lib/agency-portfolio";
import { ProjectPortfolio } from "./portfolio";
import { ProjectTaskFacts } from "./task-facts";
import { ProjectStages } from "./stages";
import { ProjectDialog } from "./dialog";
import { projectAction } from "./actions";
import styles from "./projects.module.css";

const field=formFieldClass;
const label="grid min-w-0 gap-1.5 text-sm font-medium";
const dateLabel=(date:string|null)=>date ? date.split("-").reverse().join("/") : "Sem prazo";
const states=agencyProjectStates;
const money=(cents:number)=>formatMoneyCents(cents,"BRL");
const taskLink=(kind:string,id:string,title:string)=>"/tarefas?"+new URLSearchParams({nova:"1",tipo:kind,origem:id,titulo:title});
function Hidden({op,project}:{op:string;project?:string}) {
  return <><input type="hidden" name="op" value={op}/>{project && <input type="hidden" name="project" value={project}/>}</>;
}
function Select({name,title,options,empty,current}:{name:string;title:string;options:{id:string;name:string}[];empty:string;current?:string|null}) {
  return <label className={label}>{title}<select className={field} name={name} defaultValue={current ?? ""}>
    <option value="">{empty}</option>{options.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
  </select></label>;
}
function DetailsFields({title,summary,due}:{title?:string;summary?:string;due?:string|null}) {
  return <>
    <label className={label}>Nome do projeto<input className={field} name="title" data-dialog-autofocus maxLength={140} required defaultValue={title}/></label>
    <label className={label}>Resumo do projeto<textarea className={field} name="body" rows={3} maxLength={4000} defaultValue={summary}/></label>
    <label className={label}>Prazo de entrega<input className={field} name="date" type="date" defaultValue={due ?? ""}/></label>
  </>;
}
function Empty({text}:{text:string}) {return <p className={styles.empty}>{text}</p>;}
const tabs={resumo:"Visão geral",etapas:"Etapas",tarefas:"Tarefas",entregas:"Entregas",horas:"Horas e custos",materiais:"Arquivos e links",manutencao:"Manutenção",historico:"Histórico"} as const;

const tabIcons = { resumo: LayoutGrid, etapas: FolderKanban, tarefas: ListChecks, entregas: FileCheck2,
  horas: Clock3, materiais: Link2, manutencao: Wrench, historico: History };

export default async function Page({searchParams}:{
  searchParams:Promise<{projeto?:string;proposta?:string;guia?:string;busca?:string;modo?:string;situacao?:string;pagina?:string}>;
}) {
  const s=await requireVertical("projects");
  const params=await searchParams;
  const {projeto,proposta,guia,modo}=params;
  const {list,project:projectHref}=projectLinks(projectQuery.parse(params));
  const hasAgenda=agendaEnabled() && canUseModule(s,"calendar");
  if ((projeto && !z.uuid().safeParse(projeto).success) || (proposta && !z.uuid().safeParse(proposta).success)) notFound();
  const write=canUseModule(s,"projects",true);
  const canConnect=canUseModule(s,"contacts",true);
  const options=write ? await projectOptions(s,proposta) : null;
  if (!projeto) {
    const accepted=options?.proposal;
    const create=options && <ProjectDialog title="Novo projeto" trigger={accepted?"Criar a partir da proposta":"Novo projeto"} label="Criar projeto"
      primary initial={!!accepted && !accepted.project}>
      <Hidden op="create"/>
      {accepted && <div className="rounded-xl border bg-subtle p-3 text-sm">
        <strong>Proposta aceita</strong><p>{accepted.title} · {accepted.name}</p>
        <input type="hidden" name="proposal" value={accepted.id}/>
      </div>}
      <DetailsFields title={accepted?.title}/>
      <ProjectAccount accounts={options.accounts} contacts={canConnect && !accepted ? options.contacts : []}
        proposal={!!accepted} canCreate={canConnect || !!accepted}/>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select title="Responsável" name="owner" options={options.members} empty="Sem responsável"/>
        <Select title="Modelo de etapas" name="template" options={options.templates} empty="Sem modelo"/>
      </div>
    </ProjectDialog>;
    return <BusinessWorkspace>
      <PageHeader businessModule icon={FolderKanban} title="Projetos"
        description="Organize a execução do trabalho, os prazos e as aprovações dos clientes."
        actions={<>
          {hasAgenda && <Link className={buttonVariants({variant:"outline"})} href={businessSchedule("projects")}><CalendarClock size={16} aria-hidden/>Ver na agenda</Link>}
          {accepted?.project ? <Link href={projectHref(accepted.project)} className={buttonVariants()}>Abrir projeto da proposta</Link> : create}
        </>}/>
      <ProjectPortfolio actor={s} params={params} write={write}/>
      {options && <BusinessSection title="Modelos de projeto" actions={options && <ProjectDialog title="Novo modelo" label="Salvar modelo">
        <Hidden op="template"/>
        <label className={label}>Nome<input className={field} name="title" required maxLength={140} data-dialog-autofocus /></label>
        <label className={label}>Etapas, uma por linha<textarea className={field} name="body" required rows={6} maxLength={3000}/></label>
      </ProjectDialog>}>
        {options?.templates.length ? <ul className="divide-y">{options.templates.map(t=><li className="py-2 text-sm" key={t.id}>
          <strong>{t.name}</strong><p className="text-text-2">{t.milestones.join(" · ")}</p>
        </li>)}</ul> : <Empty text="Os modelos permitem reutilizar etapas em novos projetos."/>}
      </BusinessSection>}
    </BusinessWorkspace>;
  }

  const [project]=await projectList(s,"",projeto);
  if (!project) notFound();
  const [data,agency,portal,proposal] = await Promise.all([
    projectDetail(s,project),
    canUseModule(s,"agency") && !needsConversationFilter(s) && verticalActive(s.organizationId,"agency"),
    portalEnabled(s.organizationId),
    project.proposalId && canUseModule(s,"proposals") && proposalsEnabled(s.organizationId),
  ]);
  const agenda = hasAgenda && project.state!=="done";
  const tab=typeof guia==="string" && Object.hasOwn(tabs,guia) && (guia!=="tarefas" || data.showTasks) ? guia as keyof typeof tabs : "resumo";
  const timezone = tab === "etapas" || tab === "historico" || tab === "tarefas" ? await businessTimezone(s.organizationId) : "America/Sao_Paulo";
  const historyDate = new Intl.DateTimeFormat("pt-BR", {dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const billingHref = (tab === "resumo" || tab === "horas") && project.billingLead && data.showFinance &&
    canUseModule(s,"pipeline") && asaasEnabled() && await readableLead(s,project.billingLead)
    ? "/pipeline/"+encodeURIComponent(project.billingLead)+"/cobrancas" : null;
  const maintenance=tab==="manutencao" ? await maintenanceOverview(s,project.accountId) : null;
  const canTask=data.showTasks && canUseModule(s,"tasks",true);
  const entries=(kind:string)=>data.entries.filter(entry=>entry.kind===kind);
  const phaseCompleted=data.milestones.filter(step=>step.done).length;
  const finished=data.tasks.filter(task=>task.status==="done").length;
  const adjustments=data.deliveries.filter(delivery=>delivery.state==="changes");
  const nextStage=data.milestones.filter(step=>!step.done && step.due).sort((a,b)=>a.due!.localeCompare(b.due!))[0];
  const edit=write && options && <ProjectDialog title="Editar projeto" label="Salvar alterações">
    <Hidden op="edit" project={project.id}/>
    <DetailsFields title={project.title} summary={project.summary} due={project.due}/>
    <Select title="Responsável" name="owner" options={options.members} empty="Sem responsável" current={project.ownerId}/>
    <label className={label}>Situação<select className={field} name="state" defaultValue={project.state}>
      {Object.entries(states).map(([value,text])=><option key={value} value={value}>{text}</option>)}
    </select></label>
    <label className={label}>Visibilidade<select className={field} name="published" defaultValue={project.published?"yes":"no"}>
      <option value="no">Somente equipe</option><option value="yes">Compartilhado no portal do cliente</option>
    </select></label>
    <p className="text-xs text-text-2">{portal
      ? "O portal exibe o resumo e as entregas encaminhadas aos contatos vinculados à conta."
      : "O portal está desativado. A visibilidade definida aqui passa a valer quando ele for ativado."}</p>
  </ProjectDialog>;
  const taskButton=(kind:string,id:string,title:string)=>canTask && <Link className={buttonVariants({variant:"outline",size:"sm"})}
    href={taskLink(kind,id,title)}>Criar tarefa</Link>;
  const addEntry=(kind:"note"|"link"|"time"|"cost",title:string)=>
    write && (kind!=="cost" || canUseModule(s,"finance",true)) && <ProjectDialog title={title} label="Salvar" icon={kind}>
      <Hidden op="entry" project={project.id}/><input type="hidden" name="kind" value={kind}/>
      <label className={label}>Título<input data-dialog-autofocus className={field} name="title" required maxLength={140}/></label>
      <label className={label}>Descrição<textarea className={field} name="body" rows={3} maxLength={4000}/></label>
      {kind==="link" && <label className={label}>Endereço HTTPS<input className={field} type="url" name="url" required/></label>}
      {(kind==="cost" || kind==="time") && <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Data<input className={field} type="date" name="date" required/></label>
        <label className={label}>{kind==="cost"?"Valor em reais":"Duração em minutos"}<input className={field} name="quantity" inputMode={kind==="cost"?"decimal":"numeric"} required maxLength={15}/></label>
      </div>}
      {kind==="time" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" value="yes"/>Hora faturável</label>}
    </ProjectDialog>;

  return <BusinessWorkspace>
    <PageHeader businessModule icon={BriefcaseBusiness} title={project.title}
      description={project.account+" · "+states[project.state]} actions={<div className="flex flex-wrap gap-2">
        <Link href={list()} className={buttonVariants({variant:"outline"})}>{list()==="/projetos"?"Todos os projetos":"Voltar à carteira"}</Link>{edit}
      </div>}/>
    <BusinessNavigation label="Seções do projeto">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).filter(key=>key!=="tarefas" || data.showTasks).map(key=>{
        const Icon = tabIcons[key];
        return <Link key={key} href={projectHref(project.id,key)} aria-current={tab===key?"page":undefined}>
          <Icon size={15} aria-hidden/>{tabs[key]}
        </Link>;
      })}
    </BusinessNavigation>
    {tab==="resumo" && <>
      <RecordLabels kind="project" key={"project-"+project.id} id={project.id} />
      <BusinessSummary>
        <BusinessMetric label="Prazo" value={dateLabel(project.due)} icon={CalendarClock}/>
        <BusinessMetric label="Etapas concluídas" value={phaseCompleted+" de "+data.milestones.length} icon={FolderKanban}/>
        {data.showTasks && <BusinessMetric label="Minhas tarefas concluídas" value={finished+" de "+data.tasks.length} icon={CheckCircle2}/>}
      </BusinessSummary>
      <div className={"grid gap-4"+(canUseModule(s,"contacts") ? " lg:grid-cols-2" : "")}>
        <BusinessSection title="Dados do projeto">
          {project.summary && <p className="max-w-[70ch] whitespace-pre-wrap break-words text-sm">{project.summary}</p>}
          <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
            <div>
              <dt className="mb-1 flex items-center gap-1.5 text-xs text-text-2"><UserRound size={14} aria-hidden/>Responsável</dt>
              <dd>{project.owner ?? "Sem responsável"}</dd>
            </div>
            <div>
              <dt className="mb-1 flex items-center gap-1.5 text-xs text-text-2"><Eye size={14} aria-hidden/>Visibilidade</dt>
              <dd>{project.published?"Compartilhado no portal":"Visível à equipe"}</dd>
            </div>
          </dl>
          {(adjustments.length>0 || nextStage) && <div className="grid gap-2 rounded-xl bg-subtle p-3 text-sm">
            {adjustments.length>0 && <Link href={projectHref(project.id,"entregas")+"#entrega-"+adjustments[0]!.id}
              className="font-medium text-warning-text hover:underline">{adjustments.length===1 ? "1 entrega com ajustes solicitados" : adjustments.length+" entregas com ajustes solicitados"}</Link>}
            {nextStage && <Link href={projectHref(project.id,"etapas")+"#etapa-"+nextStage.id}
              className="text-brand-text hover:underline">Próxima etapa · {nextStage.title} · {dateLabel(nextStage.due)}</Link>}
          </div>}
          <div className="flex flex-wrap gap-2">
            {agency && <Link className={buttonVariants({variant:"outline",size:"sm"})}
              href={"/agencias?conta="+project.accountId+"#projeto-"+project.id}>Ver conta em Agências</Link>}
            {agenda && project.due && <Link className={buttonVariants({variant:"outline",size:"sm"})}
              href={"/agenda?vista=dia&tipo=project&data="+project.due+"#project-"+project.id}>Prazo na Agenda</Link>}
            {proposal && <Link className={buttonVariants({variant:"outline",size:"sm"})} href={"/propostas?id="+project.proposalId}>Ver proposta</Link>}
            {billingHref && <Link className={buttonVariants({variant:"outline",size:"sm"})} href={billingHref}>Ver cobranças</Link>}
          </div>
        </BusinessSection>
        {canUseModule(s,"contacts") && <BusinessSection title="Contatos da conta" actions={write && canConnect && options && <ProjectDialog icon="contact" title="Vincular contato" label="Vincular">
          <Hidden op="contact" project={project.id}/>
          <Select title="Contato" name="contact" options={options.contacts} empty="Selecione"/>
          <label className={label}>Papel no projeto<select className={field} name="role">
            <option value="main">Principal</option><option value="approval">Aprovação</option><option value="finance">Financeiro</option>
          </select></label>
        </ProjectDialog>}>
          {data.contacts.length ? <ul className="divide-y">{data.contacts.map(c=><li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div><Link className="font-semibold hover:underline" href={"/contacts?"+new URLSearchParams({contato:c.id})}>{c.name}</Link>
              <p className="text-xs text-text-2">{agencyContactRoles[c.role]}</p></div>
            <div className="flex flex-wrap items-center gap-3">
              <Link prefetch={false} href={"/negocios?"+new URLSearchParams({guia:"clientes",contato:c.id})} className="text-brand-text hover:underline">Registros do cliente</Link>
              {c.conversation && <Link className="text-brand-text hover:underline" href={"/inbox?"+new URLSearchParams({conversation:c.conversation})}>Abrir conversa</Link>}
            </div>
          </li>)}</ul> : <Empty text="Nenhum contato disponível nesta conta."/>}
        </BusinessSection>}
      </div>
    </>}
    {tab==="etapas" && <BusinessSection title="Etapas da entrega" actions={<div className="flex flex-wrap gap-2">
      <Link className={buttonVariants({variant:"outline",size:"sm"})} href={projectHref(project.id,"etapas")+(modo==="quadro"?"":"&modo=quadro")}>{modo==="quadro"?"Ver lista":"Ver quadro"}</Link>
      {write && options?.templates.length ? <ProjectDialog icon="stage" title="Aplicar modelo" label="Adicionar etapas">
        <Hidden op="applyTemplate" project={project.id}/><Select name="template" title="Modelo" options={options.templates} empty="Selecione"/>
      </ProjectDialog> : null}
      {write && <ProjectDialog icon="stage" title="Nova etapa" label="Criar etapa">
        <Hidden op="milestone" project={project.id}/>
        <label className={label}>Título<input className={field} name="title" required maxLength={140} data-dialog-autofocus/></label>
        <label className={label}>Prazo<input className={field} name="date" type="date"/></label>
      </ProjectDialog>}
    </div>}>
      <ProjectStages project={project.id} title={project.title} milestones={data.milestones} tasks={data.tasks}
        timezone={timezone} agenda={agenda} board={modo==="quadro"} create={canTask} edit={write} showTasks={data.showTasks}/>
    </BusinessSection>}
    {tab==="tarefas" && data.showTasks && <BusinessSection title="Minhas tarefas vinculadas" actions={taskButton("project",project.id,"Tarefa · "+project.title)}>
      {data.tasks.length ? <ul className="divide-y">{data.tasks.map(t=><li key={t.id} className={styles.taskRow+" flex flex-wrap gap-x-3 gap-y-2 px-2 py-3"}>
        <span className={styles.leadingIcon}><ClipboardList size={16} aria-hidden/></span>
        <div className="min-w-0 flex-[1_1_11rem] space-y-1.5">
          <Link className="block break-words text-sm font-semibold text-brand-text hover:underline" href={"/tarefas/"+t.id}>{t.title}</Link>
          <ProjectTaskFacts due={t.due} assignees={t.assignees} timezone={timezone}/>
        </div>
        <RecordStatus tone={t.status==="done"?"active":"neutral"}>{t.status==="done"?"Concluída":"Em aberto"}</RecordStatus>
      </li>)}</ul> : <Empty text="Você ainda não participa de tarefas deste projeto."/>}
    </BusinessSection>}
    {tab==="entregas" && <BusinessSection title="Entregas e aprovações" actions={write && <ProjectDialog icon="delivery" title="Nova entrega" label="Criar entrega">
      <Hidden op="delivery" project={project.id}/>
      <label className={label}>Título<input className={field} name="title" required maxLength={140} data-dialog-autofocus/></label>
      <label className={label}>Descrição para o cliente<textarea className={field} name="body" rows={3} maxLength={4000}/></label>
      <label className={label}>Link HTTPS da entrega<input className={field} name="url" type="url"/></label>
      <label className={label}>Prazo<input className={field} name="date" type="date"/></label>
    </ProjectDialog>}>
      {data.deliveries.length ? <div className={styles.recordList}>{data.deliveries.map(d=><article key={d.id} id={"entrega-"+d.id} className={styles.record+" scroll-mt-4 rounded-xl target:bg-subtle"}>
        <span className={styles.leadingIcon}><FileCheck2 size={16} aria-hidden/></span>
        <div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{d.title}</strong><RecordStatus tone={d.state==="review" || d.state==="changes"?"attention":d.state==="approved"?"active":"neutral"}>{agencyDeliveryStates[d.state]}</RecordStatus></div>
        <p className="whitespace-pre-wrap break-words text-sm text-text-2">{d.description}</p>
        {d.due && <p className="text-xs text-text-2">Prazo · {dateLabel(d.due)}
          {agency && agenda && d.state!=="approved" && <Link className="ml-3 text-brand-text underline"
            href={"/agenda?vista=dia&tipo=delivery&data="+d.due+"#delivery-agency-delivery:"+d.id}>Ver na Agenda</Link>}
        </p>}
        {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="text-sm text-brand-text underline">Abrir entrega</a>}
        {d.note && <p className={styles.reviewNote+" whitespace-pre-wrap"}>Observação do cliente · {d.note}</p>}
        {write && (d.state==="draft" || d.state==="changes") && <div className="flex flex-wrap items-center gap-2">
          {(d.state==="draft" || (portal && project.published)) && <DeliveryRevision delivery={d} project={project.id} artifact={d.url}/>}
          {!portal || !project.published
            ? <p className="text-xs text-text-2">{portal ? "Compartilhe o projeto para solicitar a aprovação." : "O portal do cliente está desativado."}</p>
            : d.state==="draft" && <ActionForm action={projectAction} label="Enviar para aprovação" secondary>
              <Hidden op="review" project={project.id}/><input type="hidden" name="delivery" value={d.id}/>
            </ActionForm>}
        </div>}
        </div>
      </article>)}</div> : <Empty text="Nenhuma entrega cadastrada."/>}
    </BusinessSection>}
    {tab==="horas" && <>
      <BusinessSummary>
        <BusinessMetric label="Minutos registrados" value={data.totals?.minutes ?? 0} icon={Clock3}/>
        <BusinessMetric label="Minutos faturáveis" value={data.totals?.billable ?? 0} icon={Clock3}/>
        {data.showFinance && <BusinessMetric label="Custos registrados" value={money(data.totals?.cost ?? 0) ?? "—"} icon={BriefcaseBusiness}/>}
      </BusinessSummary>
      {data.showFinance && <p className={styles.reviewNote+" text-sm text-text-2"}>Os custos são registros internos.
        {billingHref && <> Para emitir uma cobrança ao cliente, use <Link className="text-brand-text underline" href={billingHref}>Cobranças da negociação</Link>.</>}
      </p>}
      <BusinessSection title="Lançamentos" actions={<div className="flex flex-wrap gap-2">{addEntry("time","Lançar horas")}{data.showFinance && addEntry("cost","Registrar custo")}</div>}>
        {!entries("time").length && !entries("cost").length && <Empty text="Nenhum lançamento registrado."/>}
        <ul className={styles.recordList}>{data.entries.filter(e=>e.kind==="time" || e.kind==="cost").map(e=><li key={e.id} className={styles.record}>
          <span className={styles.leadingIcon}>{e.kind==="time"?<Clock3 size={16} aria-hidden/>:<Wallet size={16} aria-hidden/>}</span>
          <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-2">
            <div><strong>{e.title}</strong><p className="text-xs text-text-2">{dateLabel(e.date)} {e.actor && " · "+e.actor}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <strong className="tabular-nums">{e.kind==="time"?e.quantity+" min":money(e.quantity ?? 0)}</strong>
              {e.kind==="time" && e.billable && <RecordStatus tone="active">Faturável</RecordStatus>}
            </div>
          </div>
        </li>)}</ul>
      </BusinessSection>
    </>}
    {tab==="materiais" && <BusinessSection title="Arquivos e links de referência" actions={addEntry("link","Adicionar link")}>
      {!entries("link").length && <Empty text="Cadastre links de documentos, ambientes de homologação e outras referências da equipe."/>}
      <ul className={styles.recordList}>{entries("link").map(e=><li key={e.id} className={styles.record}>
        <span className={styles.leadingIcon}><Link2 size={16} aria-hidden/></span>
        <div className="min-w-0 space-y-1"><a href={e.url ?? undefined} target="_blank" rel="noreferrer" className="font-semibold text-brand-text hover:underline">{e.title}</a>
        {e.body && <p className="whitespace-pre-wrap text-text-2">{e.body}</p>}</div>
      </li>)}</ul>
    </BusinessSection>}
    {tab==="manutencao" && <BusinessSection title="Manutenção da conta" actions={<div className="flex flex-wrap gap-2">
      {write && <ProjectDialog icon="maintenance" title="Configurar cotas mensais" label="Salvar cotas">
        <Hidden op="maintenance" project={project.id}/>
        <label className={label}>Ajustes por mês<input className={field} name="adjustments" type="number" min={0} max={500} defaultValue={maintenance?.plan?.adjustments ?? 0} required data-dialog-autofocus/></label>
        <label className={label}>Páginas novas por mês<input className={field} name="pages" type="number" min={0} max={500} defaultValue={maintenance?.plan?.pages ?? 0} required/></label>
      </ProjectDialog>}
      {write && canUseModule(s,"inbox",true) && Boolean(maintenance?.plan && maintenance.requests.length) && <ProjectDialog icon="maintenance" title="Vincular demanda de manutenção" label="Registrar consumo">
        <Hidden op="maintenanceUse" project={project.id}/>
        <Select name="request" title="Solicitação do portal" options={maintenance?.requests ?? []} empty="Selecione"/>
        <label className={label}>Tipo<select className={field} name="kind"><option value="adjustment">Ajuste</option><option value="page">Página nova</option></select></label>
      </ProjectDialog>}
    </div>}>
      {maintenance?.plan ? <>
        <BusinessSummary>
          <BusinessMetric label="Ajustes usados no mês" value={maintenance.plan.adjustmentsUsed+" de "+maintenance.plan.adjustments} icon={FolderKanban}/>
          <BusinessMetric label="Páginas novas usadas no mês" value={maintenance.plan.pagesUsed+" de "+maintenance.plan.pages} icon={FileCheck2}/>
        </BusinessSummary>
        <p className="text-sm text-text-2">A cota é compartilhada pelos projetos desta conta. Registre apenas as demandas cobertas.</p>
        {Boolean(maintenance.usage.length) && <ul className="divide-y">{maintenance.usage.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <Link href={"/atendimento-portal?"+new URLSearchParams({solicitacao:row.id})} className="text-brand-text hover:underline">{row.name}</Link>
          <span>{row.kind==="page"?"Página nova":"Ajuste"} · {row.project}</span>
        </li>)}</ul>}
      </> : <Empty text="Nenhuma cota mensal configurada para esta conta."/>}
    </BusinessSection>}
    {tab==="historico" && <BusinessSection title="Histórico e notas internas" actions={addEntry("note","Adicionar nota")}>
      {!data.entries.some(e=>e.kind==="note" || e.kind==="event") && <Empty text="Nenhuma atividade registrada neste projeto."/>}
      <ol className="divide-y">{data.entries.filter(e=>e.kind==="note" || e.kind==="event").map(e=>{
        const created = new Date(e.created);
        return <li key={e.id} className="flex items-start gap-3 py-3 text-sm">
          <span className={styles.leadingIcon}>{e.kind==="event"?<CircleCheck size={16} aria-hidden/>:<History size={16} aria-hidden/>}</span>
          <div className="min-w-0 space-y-1"><strong>{e.title}</strong><p className="text-xs text-text-2">
            {Number.isFinite(created.getTime()) && <time dateTime={created.toISOString()}>{historyDate.format(created)}</time>}
            {e.actor && " · "+e.actor}</p>
          {e.body && <p className="whitespace-pre-wrap break-words">{e.body}</p>}</div>
        </li>;
      })}</ol>
    </BusinessSection>}
  </BusinessWorkspace>;
}

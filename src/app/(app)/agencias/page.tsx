import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BriefcaseBusiness, CalendarClock, ChevronLeft, ChevronRight, CircleDollarSign, Files } from "lucide-react";
import type { z } from "zod";
import { accountFilters as filters, accountLinks, accountQuery as query } from "@/lib/agency-portfolio";
import { businessSchedule } from "@/lib/business-agenda";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { formatMoneyCents } from "@/lib/money";
import { BusinessWorkspace, BusinessMetric, BusinessSummary, BusinessNavigation, BusinessSection } from "@/components/ui/business-workspace";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { PageControls } from "@/components/ui/page-controls";
import { RecordStatus } from "@/components/ui/record-status";
import { buttonVariants } from "@/components/ui/button";
import { accountPageSize, agencyAccount, agencyEnabled, agencyOverview } from "@/server/agency/service";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { portalEnabled } from "@/server/customer-portal/access";
import { tasksEnabled } from "@/server/tasks/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { verticalActive } from "@/server/verticals/access";
import { ProjectDialog } from "../projetos/dialog";
import { agencyAction } from "./actions";
import { AgencyWorkspace, dateLabel, fieldClass, Search } from "./workspace";

export default async function Page({ searchParams }: { searchParams: Promise<z.input<typeof query>> }) {
  const staff = await getSessionOrNull();
  if (!staff || !canUseModule(staff,"agency") || needsConversationFilter(staff) || !await agencyEnabled(staff.organizationId)) notFound();
  const parsed = query.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const { conta, busca:search, filtro:filter, pagina:page } = parsed.data;
  const {list:href,account:accountHref,context}=accountLinks(parsed.data);
  const agenda=canUseModule(staff,"calendar") && agendaEnabled();
  const org = staff.organizationId;
  const operate = canUseModule(staff,"agency",true);
  const finance = canUseModule(staff,"finance");
  if (conta) {
    const inbox = canUseModule(staff,"inbox");
    const [portal, proposals, tasks, projects] = await Promise.all([
      portalEnabled(org),
      canUseModule(staff,"proposals") && proposalsEnabled(org),
      canUseModule(staff,"tasks") && tasksEnabled(org),
      canUseModule(staff,"projects") && verticalActive(org,"projects"),
    ]);
    const requests = portal && inbox;
    const contacts = canUseModule(staff,"contacts");
    const data = await agencyAccount(staff,conta,{ finance, proposals, requests, contacts },search);
    if (!data) notFound();
    return <BusinessWorkspace>
      <PageHeader businessModule icon={BriefcaseBusiness} title={data.account.name}
        description="Projetos, entregas, solicitações e contratos da conta."
        actions={<Link className={buttonVariants({variant:"outline"})} href={href()}>{href()==="/agencias"?"Todas as contas":"Voltar à carteira"}</Link>} />
      <AgencyWorkspace data={data} search={search} context={context} access={{ operate, financeWrite:canUseModule(staff,"finance",true),
        portal, projects, inbox, recurring:finance && asaasEnabled(), agenda,
        proposals, contacts, requests, tasks, convert: requests && tasks && canUseModule(staff,"inbox",true) && canUseModule(staff,"tasks",true) }} />
    </BusinessWorkspace>;
  }

  const { accounts, metrics, approvals, renewals, today } = await agencyOverview(org,search,finance,filter,page);
  const hasFilters = search || filter!=="todas" || page>1;
  const cards = [
    {key:"atrasos", label:"Entregas atrasadas", value:metrics?.overdue, icon:Files},
    {key:"aprovacoes", label:"Aguardando aprovação", value:metrics?.reviews, icon:BriefcaseBusiness},
    {key:"renovacoes", label:"Renovações a acompanhar", value:metrics?.renewals, icon:CalendarClock},
  ] as const;
  return <BusinessWorkspace>
    <PageHeader businessModule icon={BriefcaseBusiness} title="Agências" description="Acompanhe contas, entregas e renovações de contratos."
      actions={<>
        {agenda && <Link href={businessSchedule("agency")} className={buttonVariants({variant:"outline"})}><CalendarClock size={16} aria-hidden/>Ver na agenda</Link>}
        {operate && <ProjectDialog title="Nova conta" primary label="Criar conta" action={agencyAction}>
        <input type="hidden" name="op" value="account" />
        <label className="grid gap-1.5 text-sm">Nome da conta<input className={fieldClass} name="name" maxLength={140} required data-dialog-autofocus /></label>
        <label className="grid gap-1.5 text-sm">Marca<input className={fieldClass} name="brand" maxLength={140} /></label>
        <label className="grid gap-1.5 text-sm">Canais atendidos<input className={fieldClass} name="channels" maxLength={250} placeholder="Site e Instagram" /></label>
      </ProjectDialog>}
      </>}/>
    <BusinessSummary as="ul">
      {cards.map(({key,label,value,icon}) => <li key={key}>
        <Link href={href(filter===key?"todas":key,1)} aria-current={filter===key?"page":undefined} prefetch={false}>
          <BusinessMetric label={label} value={value ?? 0} icon={icon} attention={key==="atrasos" && !!value}/>
        </Link>
      </li>)}
      {finance && <li><BusinessMetric label="Receita mensal contratada" value={formatMoneyCents(Number(metrics?.monthly ?? 0),"BRL") ?? "—"} icon={CircleDollarSign}/></li>}
    </BusinessSummary>
    <BusinessNavigation label="Filtrar contas">
      {Object.entries(filters).map(([value,name])=><Link key={value} href={href(value,1)} aria-current={filter===value?"page":undefined}>{name}</Link>)}
    </BusinessNavigation>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <BusinessSection title="Contas de clientes" actions={<Search search={search} label="Buscar conta" filter={filter} />}>
        {hasFilters && <p className="text-xs text-text-2">Os filtros se aplicam à lista de contas. Os indicadores e as filas mostram toda a carteira.</p>}
        {accounts.length ? <ul className="divide-y">{accounts.slice(0,accountPageSize).map(account => <li key={account.id}>
          <Link href={accountHref(account.id)} className="flex min-h-12 items-center justify-between gap-2 rounded-xl px-2 py-3 hover:bg-brand-tint focus-visible:bg-brand-tint">
            <div className="grid min-w-0 gap-1.5">
              <strong className="break-words">{account.name}</strong>
              <p className="text-sm text-text-2">{[account.brand,account.channels,account.projects===1?"1 projeto":account.projects+" projetos"].filter(Boolean).join(" · ")}</p>
              {!!(account.overdue || account.changes || account.reviews || account.renewals) && <div className="flex flex-wrap gap-2">
                {account.overdue>0 && <RecordStatus tone="attention">{account.overdue} em atraso</RecordStatus>}
                {account.changes>0 && <RecordStatus tone="attention">{account.changes} com ajustes</RecordStatus>}
                {account.reviews>0 && <RecordStatus tone="active">{account.reviews} em aprovação</RecordStatus>}
                {account.renewals>0 && <RecordStatus>{account.renewals===1?"1 renovação":account.renewals+" renovações"}</RecordStatus>}
              </div>}
            </div>
            <ArrowRight size={16} className="shrink-0 text-text-2" aria-hidden/>
          </Link>
        </li>)}</ul> : <EmptyState icon={BriefcaseBusiness} title={hasFilters ? "Nenhuma conta encontrada" : "Nenhuma conta cadastrada"}
          description={hasFilters ? "Confira a busca e o filtro escolhido." : operate ? "Crie uma conta e vincule os contatos do cliente." : "As contas da equipe aparecerão aqui."}
          action={hasFilters && <Link href="/agencias" className={buttonVariants({variant:"outline"})}>Ver todas as contas</Link>}/>}
        <PageControls page={page} label="Páginas de contas"
          previous={page>1 && <Link href={href(filter,page-1)}><ChevronLeft aria-hidden/><span>Anterior</span></Link>}
          next={accounts.length>accountPageSize && <Link href={href(filter,page+1)}><span>Próxima</span><ChevronRight aria-hidden/></Link>}/>
      </BusinessSection>
      <div className="grid min-w-0 gap-4">
        <BusinessSection title="Aprovações pendentes">
          {approvals.length ? <ul className="divide-y">{approvals.map(item => <li key={item.delivery} className="py-2">
            <Link className="font-semibold hover:underline" href={accountHref(item.id)+"#entrega-"+item.delivery}>{item.title}</Link>
            <p className="text-sm text-text-2">{item.name} · {item.project}
              {item.due && <span className={item.due<today ? "text-warning-text" : ""}> · {item.due<today && "Em atraso · "}{dateLabel(item.due)}</span>}</p>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma entrega aguardando aprovação.</p>}
        </BusinessSection>
        <BusinessSection title="Renovações">
          {renewals.length ? <ul className="divide-y">{renewals.map(item => <li key={item.contract} className="py-2">
            <Link className="font-semibold hover:underline" href={accountHref(item.id)+"#contrato-"+item.contract}>{item.title}</Link>
            <p className="text-sm text-text-2">{item.name} · {dateLabel(item.day)}
              {item.day<today && <span className="text-warning-text"> · Vencida</span>}</p>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma renovação vencida ou prevista nos próximos 30 dias.</p>}
        </BusinessSection>
      </div>
    </div>
  </BusinessWorkspace>;
}

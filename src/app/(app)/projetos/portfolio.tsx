import Link from "next/link";
import { ArrowUpRight, CalendarClock, CalendarX2, CheckCircle2, ChevronLeft, ChevronRight, FolderKanban, UserRound } from "lucide-react";
import { projectFilters as filters, projectLinks, projectQuery } from "@/lib/agency-portfolio";
import { RecordChips } from "@/components/record-labels";
import { BusinessMetric, BusinessNavigation, BusinessSection, BusinessSummary } from "@/components/ui/business-workspace";
import { buttonVariants } from "@/components/ui/button";
import { formFieldClass } from "@/components/ui/form-field";
import { PageControls } from "@/components/ui/page-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordStatus } from "@/components/ui/record-status";
import { todayInTz } from "@/lib/time/slots";
import type { SessionContext } from "@/lib/auth/session";
import { businessTimezone } from "@/server/analytics/period";
import { agencyProjectStates } from "@/server/agency/service";
import { portfolioTotals, projectList, projectPageSize } from "@/server/projects/service";
import styles from "./projects.module.css";

export async function ProjectPortfolio({actor,params,write}:{
  actor: SessionContext; params: { busca?: string; situacao?: string; pagina?: string }; write:boolean;
}) {
  const selection = projectQuery.parse(params);
  const {busca:search,situacao:state,pagina:page} = selection;
  const {list:href,project} = projectLinks(selection);
  const today = todayInTz(new Date(),await businessTimezone(actor.organizationId));
  const [items, totals] = await Promise.all([
    projectList(actor,search,undefined,{state,today,page}),
    portfolioTotals(actor.organizationId,today),
  ]);
  const rows = items.slice(0,projectPageSize);
  const hasFilters = search || state!=="all" || page>1;
  const cards = [
    {key:"active", icon:FolderKanban}, {key:"planned", icon:CalendarClock},
    {key:"late", icon:CalendarX2}, {key:"done", icon:CheckCircle2},
  ] as const;
  return <>
    <BusinessSummary as="ul">
      {cards.map(({key,icon}) => <li key={key}>
        <Link href={href(state===key?"all":key,1)} aria-current={state===key?"page":undefined} prefetch={false}>
          <BusinessMetric label={filters[key]} value={totals?.[key] ?? 0} icon={icon} attention={key==="late" && !!totals?.late}/>
        </Link>
      </li>)}
    </BusinessSummary>
    <BusinessNavigation label="Situação dos projetos">
      {Object.entries(filters).map(([key,name]) => <Link key={key} href={href(key,1)}
        aria-current={state===key?"page":undefined}>{name}</Link>)}
    </BusinessNavigation>
    <BusinessSection title="Carteira de projetos" actions={<form action="/projetos" className="flex flex-wrap items-center gap-2">
      {state!=="all" && <input type="hidden" name="situacao" value={state}/>}
      <input key={search} className={formFieldClass+" sm:w-72"} type="search" name="busca" maxLength={100}
        aria-label="Buscar projetos" placeholder="Projeto, cliente ou responsável" defaultValue={search}/>
      <button className={buttonVariants({variant:"outline"})}>Buscar</button>
      {hasFilters && <Link href="/projetos" className={buttonVariants({variant:"ghost"})}>Limpar</Link>}
    </form>}>
      {search && <p className="text-xs text-text-2">A busca filtra a lista. Os indicadores mostram toda a carteira.</p>}
      {rows.length ? <div className={styles.portfolio}>{rows.map(row=>{
        const late = row.state!=="done" && row.due && row.due<today;
        return <Link key={row.id} href={project(row.id)} className={styles.projectRow}>
          <div className={styles.projectIdentity}>
            <span className={styles.leadingIcon}><FolderKanban size={16} aria-hidden/></span>
            <div className="min-w-0">
              <h3 className="font-semibold">{row.title}</h3>
              <p className="break-words text-sm text-text-2">{row.account}</p>
              <RecordChips kind="project" id={row.id}/>
            </div>
          </div>
          <div className="min-w-0 text-xs text-text-2">
            <span className={"flex flex-wrap items-center gap-1.5"+(late ? " font-medium text-warning-text" : "")}>
              <CalendarClock size={14} aria-hidden/>{row.due
                ? <time dateTime={row.due}>{row.due.split("-").reverse().join("/")}</time> : "Sem prazo"}
              {late && " · Em atraso"}
            </span>
            {row.owner && <span className="mt-1 flex items-start gap-1.5"><UserRound size={14} className="shrink-0" aria-hidden/>{row.owner}</span>}
          </div>
          <RecordStatus tone={row.state==="active" || row.state==="done"?"active":"neutral"}>{agencyProjectStates[row.state]}</RecordStatus>
          <ArrowUpRight size={16} className="text-text-2" aria-hidden/>
        </Link>;
      })}</div> : <EmptyState icon={FolderKanban} title={hasFilters ? "Nenhum projeto encontrado" : "Nenhum projeto cadastrado"}
        description={hasFilters ? "Tente outro nome ou limpe os filtros para ver a carteira." : write
          ? "Crie um projeto para uma conta existente ou a partir de uma proposta aceita." : "Os projetos da equipe aparecerão aqui."}/>}
      <PageControls page={page} label="Páginas de projetos"
        previous={page>1 && <Link href={href(state,page-1)}><ChevronLeft aria-hidden/><span>Anterior</span></Link>}
        next={items.length>projectPageSize && <Link href={href(state,page+1)}><span>Próxima</span><ChevronRight aria-hidden/></Link>}/>
    </BusinessSection>
  </>;
}

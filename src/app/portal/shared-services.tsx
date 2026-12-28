import { serviceStates } from "@/lib/client-services";
import type { portalCommerce } from "@/server/commerce/service";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, CalendarDays, ChevronRight, FileCheck2, FileText, FolderKanban, Headphones, Layers, MessageSquareText, Monitor, Plus, ReceiptText, RefreshCcw, Wallet } from "lucide-react";
import { formatMoneyCents } from "@/lib/money";
import { agencyProjectStates } from "@/server/agency/service";
import { portalProposals } from "@/server/customer-portal/records";
import { portalRequests } from "@/server/customer-portal/requests";
import { portalPermissions, type PortalMember } from "@/server/customer-portal/access";
import type { SharedService } from "@/server/customer-portal/services";
import type { PortalSummary, SummaryRow } from "./portal-summary";

const serviceUrl = (id: string) => "/portal?guia=servicos&servico=" + encodeURIComponent(id);
const newRequest = "/portal?guia=solicitacoes&solicitacao=nova";
const date = (day: string) => day.split("-").reverse().join("/");

function ServiceRow({ service, support, detail }: {service: SharedService; support: boolean; detail?: boolean}) {
  const project = service.projects[0];
  const progress = project?.progress;
  const recurring = service.cycle === "monthly";
  const amount = service.currency && formatMoneyCents(service.amount, service.currency);
  const cycle = recurring ? "Mensal" : "Pagamento único";
  const heading = <>
    <span className="ps-icon" data-type={recurring ? "recurring" : "project"}>
      {recurring ? <RefreshCcw/> : <Layers/>}
    </span>
    <span className="ps-copy"><strong>{service.name}</strong>
      <small>{service.state === "active" && project?.due && project.state !== "done"
        ? "Entrega prevista em " + date(project.due)
        : project ? project.title + " · " + agencyProjectStates[project.state] : support ? "Serviço contratado" : cycle}</small>
    </span>
    <span className="ps-tag" data-state={service.state}>{serviceStates[service.state]}</span>
  </>;
  return <article id={"servico-" + service.id} className="ps-service">
    {detail ? <div className="ps-line">{heading}</div> :
      <Link className="ps-line" href={serviceUrl(service.id)}>{heading}<ChevronRight/></Link>}
    {project && progress && progress.total > 0 && <div className="ps-progress">
      <div><span>{progress.done} de {progress.total} etapas concluídas</span><strong>{Math.round(100 * progress.done / progress.total)}%</strong></div>
      <progress value={progress.done} max={progress.total} aria-label={"Progresso de " + project.title}/>
    </div>}
    {!!(amount || (support && service.state !== "ended")) && <div className="ps-tail">
      {amount && <span><CalendarDays/>{amount}{recurring ? " por mês" : " · Pagamento único"}</span>}
      {support && service.state !== "ended" && <Link className="portal-inline" href={newRequest + "&servico=" + encodeURIComponent(service.id)}>
        <Headphones/>Pedir suporte
      </Link>}
    </div>}
  </article>;
}

export function ServiceList({ services, support, home = false }: { services: SharedService[]; support: boolean; home?: boolean }) {
  if (!services.length) return null;
  return <section className="portal-section ps-card">
    <h2><BriefcaseBusiness/>Meus serviços <span>{services.length}</span>
      {home && <Link className="portal-inline" href="/portal?guia=servicos">Ver todos <ArrowRight/></Link>}
    </h2>
    {(home ? services.slice(0, 4) : services).map(service => <ServiceRow key={service.id} service={service} support={support}/>)}
  </section>;
}

export async function ServiceDetail({service, member, contracts}: {service: SharedService; member: PortalMember; contracts: Awaited<ReturnType<typeof portalCommerce>>["contracts"]}) {
  const access = portalPermissions(member.role);
  const [proposals, requests] = await Promise.all([
    access.finance ? portalProposals(member) : [],
    access.support ? portalRequests(member.org, member.contactId, false, service.id) : [],
  ]);
  const linked = proposals.filter(row => row.serviceId === service.id);
  return <div className="portal-stack">
    <Link className="portal-inline" href="/portal?guia=servicos"><ArrowLeft size={16}/>Voltar aos serviços</Link>
    <section className="portal-section ps-card">
      <ServiceRow service={service} support={access.support} detail/>
      {service.projects.map(project => <div key={project.id}>
        <Link className="ps-line" href={"/portal?guia=agency#projeto-" + project.id}>
          <span className="ps-icon"><FolderKanban/></span>
          <span className="ps-copy"><strong>{project.title}</strong><small>{agencyProjectStates[project.state]} · Ver projeto</small></span><ChevronRight/>
        </Link>
        {project.deliveries.map(delivery => <Link key={delivery.id} className="ps-line" href={"/portal?guia=agency#entrega-" + delivery.id}>
          <span className="ps-icon" data-type="project"><Monitor/></span>
          <span className="ps-copy"><strong>{delivery.title}</strong><small>{delivery.state === "review" && project.canApprove ? "Aguardando aprovação" : "Ver entrega"}</small></span><ChevronRight/>
        </Link>)}
      </div>)}
      {linked.map(proposal => <Link key={proposal.id} className="ps-line" prefetch={false} href={proposal.links?.url ?? "/portal?guia=propostas"}>
        <span className="ps-icon"><FileText/></span>
        <span className="ps-copy"><strong>{proposal.title}</strong><small>{proposal.status === "accepted" ? "Proposta aceita" : "Ver proposta"}</small></span><ChevronRight/>
      </Link>)}
      {access.finance && contracts.map(contract => <Link key={contract.id} className="ps-line" href={"/portal?guia=contratos&contrato=" + contract.id}>
        <span className="ps-icon"><FileCheck2/></span><span className="ps-copy"><strong>{contract.snapshot.name}</strong><small>{contract.state === "pending" ? "Revisar contrato" : "Ver contrato"}</small></span><ChevronRight/>
      </Link>)}
      {access.finance && <Link className="ps-line" href={"/portal?guia=financeiro&servico=" + encodeURIComponent(service.id)}>
        <span className="ps-icon"><Wallet/></span><strong>Financeiro deste serviço</strong><ChevronRight/>
      </Link>}
    </section>
    {!!requests.length && <section className="portal-section ps-card">
      <h2><MessageSquareText/>Solicitações deste serviço</h2>
      {requests.map(request => <Link className="ps-line" key={request.id} href={"/portal?guia=solicitacoes&solicitacao=" + request.id}>
        <span className="ps-copy"><strong>{request.title}</strong><small>{new Date(request.updatedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small></span><ChevronRight/>
      </Link>)}
    </section>}
  </div>;
}

function FinancialCards({data}: {data: PortalSummary}) {
  const proposals = data.pending.filter(item => item.kind === "proposta");
  const bills = data.pending.filter(item => item.kind === "fatura");
  function row(item: SummaryRow, index: number) {
    const proposal = item.kind === "proposta";
    return <Link className="ps-line" key={index} href={item.href} prefetch={false}>
      <span className="ps-icon" data-type={proposal ? "proposal" : "bill"}>{proposal ? <FileText/> : <ReceiptText/>}</span>
      <span className="ps-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
      <ChevronRight/>
    </Link>;
  }
  return <div className="portal-stack">
    <section className="portal-section ps-card">
      <h2><FileText/>Propostas em aberto <span>{proposals.length}</span>
        <Link className="portal-inline" href="/portal?guia=propostas">Ver todas <ArrowRight/></Link>
      </h2>
      {proposals.length ? proposals.slice(0, 3).map(row) : <p className="ps-context">Nenhuma proposta em aberto.</p>}
    </section>
    <section className="portal-section ps-card">
      <h2><Wallet/>Financeiro <Link className="portal-inline" href="/portal?guia=financeiro">Ver faturas <ArrowRight/></Link></h2>
      {bills.length || data.settled.length ? [...bills, ...data.settled].slice(0, 3).map(row) : <p className="ps-context">Nenhuma fatura local em aberto.</p>}
    </section>
  </div>;
}

export function ServiceHome({data, name, services}: {data: PortalSummary; name: string; services: SharedService[]}) {
  const next = data.pending.find(item => item.reviewService);
  return <>
    <header className="ps-title">
      <div>
        <h1>{name.trim() ? "Olá, " + name.trim().split(/\s+/)[0] + "!" : "Olá!"}</h1>
        <p>{new Date().toLocaleDateString("pt-BR", {dateStyle: "full", timeZone: "America/Sao_Paulo"})}</p>
      </div>
      {data.access.support && <Link className="portal-button" href={newRequest}><Plus/>Nova solicitação</Link>}
    </header>
    {next && <section className="ps-hero">
      <div>
        <span><FileCheck2/>Aguardando aprovação</span>
        <h2>{next.title}</h2>
        <p>Confira a prévia e aprove a entrega ou peça ajustes à equipe.</p>
        <Link href={next.href} className="portal-button"><Monitor/>Ver prévia</Link>
      </div>
      <div className="ps-preview">
        <span><Monitor/>Entrega para revisão</span>
        <strong>{next.reviewService}</strong>
        {next.date && <small>Prazo · {date(next.date)}</small>}
      </div>
    </section>}
    <div className={data.access.finance ? "ps-grid" : ""}>
      <ServiceList services={services} support={data.access.support} home/>
      {data.access.finance && <FinancialCards data={data}/>}
    </div>
  </>;
}

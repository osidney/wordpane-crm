import { portalServices, supportOptions } from "@/server/customer-portal/services";
import { ServiceList, ServiceDetail } from "./shared-services";
import { ServiceRequest } from "./service-request";
import "./services.css";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { LoginSurface } from "@/components/settings/login-surface";
import { readPreference } from "@/server/settings/center";
import { portalLoginDefaults } from "@/server/settings/portal-login";
import {AccountPanel, PortalAvatar} from "./account";
import {SecurityPanel} from "./security-panel";
import {BrandLogo} from "@/components/brand-mark";
import {indexSummary} from "./portal-match";
import {RequestRefresh} from "./request-refresh";
import {openBudget} from "./budget";
import { CalendarDays, Calculator, ListChecks, GraduationCap } from "lucide-react";
import { academyEnabled } from "@/server/academy/access";
import { Academy } from "./academy";
import {hasSocial,PortalSocial} from "./social";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { FileCheck2, ShoppingBag, Files, Scale } from "lucide-react";
import { PortalLegal } from "./legal";
import { legalPortal } from "@/server/legal/service";
import { notFound } from "next/navigation";
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, CircleHelp, ClipboardList, ContactRound, FileText, Home, Dumbbell, BriefcaseBusiness, Sparkles, Scissors, PawPrint, Stethoscope, MessageSquarePlus, Package, ReceiptText } from "lucide-react";
import { portalSummary } from "./portal-summary";
import { PortalOverview } from "./portal-overview";
import { Commerce, Fiscal } from "./commerce";
import { PortalPicker } from "./picker";
import { commerceEnabled, fiscalEnabled } from "@/server/commerce-access";
import { listBills } from "@/server/commerce/billing";
import { portalCommerce } from "@/server/commerce/service";
import { z } from "zod";
import { PortalForm, PortalLogin } from "@/components/customer-portal/forms";
import { getBranding } from "@/server/branding";
import { todayInBrazil } from "@/server/asaas/types";
import { resolveAccentSet } from "@/lib/branding";
import { readContactProfile } from "@/server/contact-profile";
import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { portalMembers } from "@/server/customer-portal/members";
import { linkedPortalCustomer, linkedRecords, portalFinance, portalProposals } from "@/server/customer-portal/records";
import { portalRequests, portalThread } from "@/server/customer-portal/requests";
import { addReply, inviteColleague, revokeColleague, savePortalProfile } from "./actions";

import { gymEnabled,gymPortalAccess } from "@/server/gym/service";
import { PortalGym } from "./gym";
import { PortalSchedule } from "./schedule";
import { AestheticsPanel, PetshopPanel } from "./vertical-panels";
import { agencyPortalAccess } from "@/server/agency/service";
import { AgencyPortal } from "@/app/(app)/agencias/portal";
import { aestheticsPortalView } from "@/server/aesthetics/service";
import { PetshopPortalBooking } from "@/app/(app)/petshops/portal-booking";
import { petshopPortalView } from "@/server/petshop/service";
import { enabledVerticals } from "@/server/verticals/access";
import { hasScheduleHistory } from "@/server/vertical-scheduling/service";

const tabs = {
  inicio: { label: "Visão geral", icon: Home },
  pendencias:{label:"Pendências",icon:ListChecks},
  agenda:{label:"Agenda",icon:CalendarDays},
  orcamentos:{label:"Orçamentos",icon:Calculator},
  cursos: { label: "Meus cursos", icon: GraduationCap },
  academia: { label: "Minha academia", icon: Dumbbell },
  publicacoes: { label: "Publicações", icon: Sparkles },
  agency: { label: "Meus projetos", icon: BriefcaseBusiness },
  aesthetics: { label: "Minhas sessões", icon: Sparkles },
  legal: { label: "Meus casos", icon: Scale },
  barber: { label: "Barbearia", icon: Scissors },
  petshop: { label: "Meus pets", icon: PawPrint },
  clinic: { label: "Minhas consultas", icon: Stethoscope },
  servicos: { label: "Meus serviços", icon: Package },
  catalogo: { label: "Contratar serviços", icon: ShoppingBag },
  contratos: { label: "Meus contratos", icon: FileCheck2 },
  propostas: { label: "Propostas", icon: FileText },
  financeiro: { label: "Financeiro", icon: ReceiptText },
  notas: { label: "Notas fiscais", icon: Files },
  solicitacoes: { label: "Solicitações", icon: ClipboardList },
  cadastro: { label: "Minha conta", icon: ContactRound },
} as const;
type Tab = keyof typeof tabs;
const statusLabels = { open: "Aberta", progress: "Em andamento", waiting: "Aguardando você", resolved: "Resolvida" };
const roleLabels = { manager: "Gestor do cadastro", support: "Suporte", finance: "Financeiro" };
const paymentStates: Record<string, string> = { DELETED: "Cancelada", PENDING: "Em aberto", OVERDUE: "Em atraso", RECEIVED: "Paga", CONFIRMED: "Paga", RECEIVED_IN_CASH: "Paga", REFUNDED: "Estornada", REFUND_REQUESTED: "Estorno solicitado", REFUND_IN_PROGRESS: "Estorno em andamento", CHARGEBACK_REQUESTED: "Contestada" };
const providerStates: Record<string, string> = { active: "Ativo", pending: "Pendente", suspended: "Suspenso", canceled: "Cancelado", cancelled: "Cancelado", expired: "Expirado", open: "Aberto", closed: "Fechado", on_hold: "Em espera", unpaid: "Em aberto", ended: "Encerrada", requested: "Pendente" };
const paid = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const payable = new Set(["PENDING", "OVERDUE"]);
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const formatDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value;
const tabUrl = (tab: Tab) => tab === "inicio" ? "/portal" : `/portal?guia=${tab}`;
const requestUrl = (id: string) => `${tabUrl("solicitacoes")}&solicitacao=${id}`;

function Empty({ children }: { children: ReactNode }) {
  return <p className="portal-empty">{children}</p>;
}

function Attachment() {
  return <label>Anexo <small>PDF, imagem ou TXT de até 750 KB</small>
    <input name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" />
  </label>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="portal-section"><h2>{title}</h2>{children}</section>;
}

export default async function Portal({ searchParams }: {
  searchParams: Promise<{ aba?:string; curso?: string; aula?: string; retorno?: string; guia?: string; contrato?: string; solicitacao?: string; pagina?: string; checkin?: string; profissional?: string; servico?: string; dia?: string; caso?: string }>;
}) {
  const org = await portalOrganization();
  if (!org) notFound();
  const [member, brand, query] = await Promise.all([portalSession(org), getBranding(org), searchParams]);
  const colors = resolveAccentSet(brand.accent);
  const style = {
    "--portal-accent": colors.accent, "--portal-accent-text": colors.text,
    "--portal-accent-fg": colors.fg, "--portal-wash": colors.tint,
    "--portal-mix": colors.soft, "--portal-hover": colors.hover,
  } as CSSProperties;

  if (!member) {
    const {data}=await readPreference(org,"portal-login").catch(()=>({data:null}));
    const stored=data?.section==="portal-login"?data.value:null;
    const theme=stored&&!stored.autoFeatures?stored:await portalLoginDefaults(org,brand.accent).then(d=>stored?{...stored,features:d.features}:d);
    return <main><LoginSurface theme={theme} brand={brand} portal>
      <PortalLogin heading={theme.heading} welcome={theme.welcome} requestId={query.solicitacao} checkin={query.checkin} tab={query.guia} contract={query.contrato} course={query.curso} lesson={query.aula} />
    </LoginSurface></main>;
  }

  const access = portalPermissions(member.role);
  const linked = access.support || access.finance ? await linkedPortalCustomer(member) : null;
  const gym = access.support && await gymEnabled(org) && (Boolean(query.checkin) || await gymPortalAccess(org,member.contactId));
  const verticals = access.support ? await enabledVerticals(org) : [];
  const [agency, aesthetics, pets, clinic, legal] = await Promise.all([
    (verticals.includes("agency") || verticals.includes("projects")) ? agencyPortalAccess(org,member.contactId) : false,
    verticals.includes("aesthetics") ? aestheticsPortalView(org,member.contactId) : null,
    verticals.includes("petshop") ? petshopPortalView(org,member.contactId) : null,
    verticals.includes("clinic") ? hasScheduleHistory(org,"clinic",member.contactId) : false,
    verticals.includes("legal") ? legalPortal(member).then(value=>value.list.length>0) : false,
  ]);
  const publicacoes = access.manage && await hasSocial(org,member.contactId);
  const barber = verticals.includes("barber");
  const [commerce,fiscal] = access.finance ? await Promise.all([commerceEnabled(org),fiscalEnabled(org)]) : [false,false];
  const [cursos, services] = await Promise.all([
    academyEnabled(org),
    portalServices(member, agency && ["inicio","agenda","pendencias","servicos"].includes(query.guia ?? "inicio"), brand.currency),
  ]);
  const service = services.find(row => row.id === query.servico);
  const serviceName = (id?: string | null) => services.find(row => row.id === id)?.name;
  const enabled = (Object.keys(tabs) as Tab[]).filter(tab =>
    ({ cursos, academia: gym, publicacoes, agency, aesthetics: !!aesthetics, petshop: !!pets?.pets.length, barber, clinic, legal, inicio: true, agenda:true, pendencias:true, orcamentos:access.manage, solicitacoes: access.support, financeiro: access.finance, propostas: access.finance, servicos: !!linked || commerce || services.length > 0, contratos: commerce, catalogo: commerce && access.manage, notas: fiscal, cadastro: true })[tab]);
  const tab = query.guia ?? "inicio";
  if (!enabled.includes(tab as Tab)) notFound();
  const current = tab as Tab;
  const page = Math.max(1, Math.min(1000, parseInt(query.pagina ?? "1", 10) || 1));
  const CurrentIcon = tabs[current].icon;
  const [sales,bills] = await Promise.all([
    commerce && ["inicio","agenda","pendencias","servicos","contratos","catalogo"].includes(current) ? portalCommerce(member):null,
    commerce && ["inicio","agenda","pendencias","servicos","contratos","financeiro"].includes(current) ? listBills(org,member.contactId):[],
  ]);
  const invoices = bills.map(bill => ({ ...bill, status: bill.providerStatus }));
  const summary = ["inicio","pendencias","agenda"].includes(current) ? await portalSummary(member,sales,bills,cursos,publicacoes,{barber,clinic,aesthetics,pets},services) : null;
  let content: ReactNode;

  if (current === "cursos") {
    content = <Academy brand={brand.name} key={member.id}/>;
  } else if (current === "legal") {
    content = <PortalLegal member={member} id={query.caso} />;
  } else if (current === "publicacoes") {
    content = <PortalSocial org={org} contact={member.contactId} feedback={query.retorno} />;
  } else if (current === "agency") {
    content = <AgencyPortal org={org} contactId={member.contactId} canApprove={access.support} />;
  } else if (current === "aesthetics" && aesthetics) {
    content = <AestheticsPanel data={aesthetics} />;
  } else if (current === "petshop" && pets) {
    content = <div className="portal-stack"><PetshopPanel data={pets} org={org} /><PetshopPortalBooking member={member} pets={pets.pets} packages={pets.packages} /></div>;
  } else if (current === "barber" || current === "clinic") {
    content = <PortalSchedule member={member} module={current} query={query} />;
  } else if (current === "academia") {
    content = <PortalGym member={member} code={query.checkin} />;
  } else if (summary) {
    content = <PortalOverview services={services} data={summary} name={member.name} mode={current} />;
  } else if (current === "orcamentos") {
    const requests = await portalRequests(org,member.contactId,true);
    content = <div className="portal-stack">
      <Section title="Meus pedidos de orçamento">
        {requests.map(row=><Link key={row.id} href={requestUrl(row.id)} className="portal-summary-row"><Calculator/><span>{row.title.slice("Orçamento · ".length)}<small>{dateTime.format(new Date(row.updatedAt))}</small></span><span className="portal-badge">{statusLabels[row.status]}</span><ArrowRight/></Link>)}
        {!requests.length&&<Empty>Nenhum orçamento solicitado. Descreva o que precisa para a equipe avaliar.</Empty>}
      </Section>
      <Section title="Solicitar orçamento">
        <p className="portal-empty">Seu pedido abre uma solicitação com a equipe. Acompanhe a conversa aqui e consulte as condições comerciais em Propostas.</p>
        <PortalForm action={openBudget} label="Solicitar orçamento">
          <label>Serviço ou projeto<input name="title" required minLength={3} maxLength={120}/></label>
          <label>Detalhes do pedido<textarea name="body" required rows={4} maxLength={6000} placeholder="Descreva o escopo, as quantidades e o prazo desejado."/></label>
          <Attachment/>
        </PortalForm>
      </Section>
    </div>
  } else if (current === "solicitacoes") {
    const id = query.solicitacao;
    if (id === "nova") {
      const choices = supportOptions(services);
      content = <ServiceRequest services={choices} hasServices={!!services.length}
        initial={query.servico && choices.some(row => row.id === query.servico) ? query.servico : undefined}>
        <Attachment />
      </ServiceRequest>;
    } else if (id) {
      if (!z.uuid().safeParse(id).success) notFound();
      const thread = await portalThread(org, id, member.contactId);
      if (!thread) notFound();
      content = <div className="portal-stack">
        <Link href={tabUrl("solicitacoes")} className="portal-inline"><ArrowLeft size={16} aria-hidden /> Voltar às solicitações</Link>
        <Section title={thread.request.title}>
          <RequestRefresh/>
          {thread.request.serviceName && <p className="ps-meta">Serviço · {thread.request.serviceName}</p>}
          <span className="portal-badge">{statusLabels[thread.request.status]}</span>
          <ol className="portal-thread">{thread.messages.map(message => <li key={message.id} data-author={message.author}>
            <div><strong>{message.author === "team" ? "Equipe de atendimento" : member.name}</strong><time>{dateTime.format(new Date(message.date))}</time></div>
            <p>{message.body}</p>
            {message.attachmentName && <a className="portal-inline" href={`/portal/anexo/${id}/${message.id}`}><ArrowDownToLine size={16} aria-hidden />{message.attachmentName}</a>}
          </li>)}</ol>
          <PortalForm action={addReply.bind(null, id)} label="Enviar resposta">
            <label>Responder à equipe<textarea name="body" required rows={4} maxLength={6000} /></label>
            <Attachment />
          </PortalForm>
        </Section>
      </div>;
    } else {
      const [requests, legacy] = await Promise.all([portalRequests(org, member.contactId), linkedRecords(member, "tickets", page)]);
      content = <div className="portal-stack">
        <Section title="Histórico de solicitações">
          {requests.map(row => <Link key={row.id} className="portal-summary-row" href={requestUrl(row.id)}><CircleHelp aria-hidden /><span>{row.title}{row.serviceName && <small className="ps-meta">Serviço · {row.serviceName}</small>}</span><span className="portal-badge">{statusLabels[row.status]}</span><ArrowRight aria-hidden /></Link>)}
          {!requests.length && <Empty>Nenhuma solicitação por aqui.</Empty>}
        </Section>
        {legacy && <Section title="Chamados da área de serviços">
          {legacy.state === "unavailable" ? <Empty>Os chamados estão indisponíveis no momento. Tente novamente mais tarde.</Empty> :
            legacy.items.length ? legacy.items.map(row => <div key={row.id} className="portal-data-row"><div><strong>{row.title}</strong><small>{formatDate(row.date)}</small></div><span className="portal-badge">{providerStates[row.status] ?? "Consulte a equipe"}</span></div>) :
              <Empty>Nenhum chamado encontrado.</Empty>}
          <Pagination tab={current} page={page} pages={legacy.pages} />
        </Section>}
      </div>;
    }
  } else if (current === "financeiro") {
    const [finance, legacy] = await Promise.all([portalFinance(member), service ? null : linkedRecords(member, "invoices", page)]);
    const invoiceRow = (row: typeof finance.entries[number]) => <div key={row.id} className="portal-data-row portal-invoice">
      <div><strong>{row.title}</strong>{serviceName(row.serviceId) && <small>Serviço · {serviceName(row.serviceId)}</small>}<small>Vencimento {formatDate(row.date)}</small></div>
      <b>{money.format(row.amount / 100)}</b><span className="portal-badge" data-overdue={row.status === "OVERDUE" || undefined}>{paymentStates[row.status] ?? "Consulte a equipe"}</span>
      {row.url && <a className="portal-inline" href={row.url} target="_blank" rel="noreferrer">{payable.has(row.status) ? "Pagar fatura" : "Abrir fatura"} <ArrowUpRight size={15} aria-hidden /></a>}
    </div>;
    const entries: typeof finance.entries = service
      ? [...finance.entries,...invoices].filter(row => row.serviceId === service.id).sort((a,b)=>b.date.localeCompare(a.date))
      : [...finance.entries,...invoices].sort((a,b)=>b.date.localeCompare(a.date));
    const subscriptions = finance.subscriptions.filter(row => !service || row.serviceId === service.id);
    const open = entries.filter(row => payable.has(row.status));
    const settled = entries.filter(row => paid.has(row.status));
    const others = entries.filter(row => !paid.has(row.status) && !payable.has(row.status));
    content = <div className="portal-stack">
      {service && <div className="portal-section ps-title">
        <div><strong>{service.name}</strong><p>Somente cobranças vinculadas diretamente a este serviço.</p></div>
        <Link href="/portal?guia=financeiro" className="portal-inline">Ver todas as faturas <ArrowRight size={16}/></Link>
      </div>}
      <div className="client-totals">
      <div><small>Em aberto</small><strong>{money.format(open.reduce((sum,r)=>sum+r.amount,0)/100)}</strong></div>
      <div><small>Faturas em atraso</small><strong>{open.filter(r=>r.status==="OVERDUE").length}</strong></div>
      <div><small>Próximo vencimento</small><strong>{[...open].reverse().find(r=>r.date>=todayInBrazil())?.date.split("-").reverse().join("/")??"Sem previsão"}</strong></div>
      </div>
      <Section title="Faturas em aberto">{open.length ? open.map(invoiceRow) : <Empty>Nenhuma fatura em aberto.</Empty>}</Section>
      <Section title="Faturas pagas">{settled.length ? settled.map(invoiceRow) : <Empty>Nenhuma fatura paga registrada.</Empty>}</Section>
      {!!others.length && <Section title="Outras situações">{others.map(invoiceRow)}</Section>}
      <Section title="Assinaturas recorrentes">
        {finance.recurringUnavailable && <Empty>Parte das cobranças recorrentes está indisponível. Tente novamente mais tarde.</Empty>}
        {subscriptions.length ? subscriptions.map(row => {
          const next = open.filter(invoice => invoice.subscriptionId === row.id && invoice.status === "PENDING").at(-1);
          return <div className="portal-data-row" key={row.id}><div><strong>{row.title}</strong>{serviceName(row.serviceId) && <small>Serviço · {serviceName(row.serviceId)}</small>}{next && <small>Próxima cobrança em {formatDate(next.date)}</small>}</div><span className="portal-badge">{providerStates[row.state] ?? "Consulte a equipe"}</span></div>;
        }) : <Empty>Nenhuma assinatura recorrente registrada.</Empty>}
      </Section>
      {legacy && <Section title="Faturas da área de serviços">
        {legacy.state === "unavailable" ? <Empty>As faturas da área de serviços estão indisponíveis no momento.</Empty> :
          legacy.items.length ? legacy.items.map(row => <div className="portal-data-row" key={row.id}><div><strong>Fatura {row.title}</strong><small>Vencimento {formatDate(row.date)}</small></div><span>{row.currency} {row.amount}</span>{row.url && <a className="portal-inline" href={row.url} target="_blank" rel="noreferrer">Pagar fatura <ArrowUpRight size={15} aria-hidden /></a>}</div>) : <Empty>Nenhuma fatura em aberto na área de serviços.</Empty>}
        <Pagination tab={current} page={page} pages={legacy.pages} />
      </Section>}
    </div>;
  } else if (current === "propostas") {
    const proposals = await portalProposals(member);
    const accepted=proposals.filter(p=>p.status==="accepted").length;
    const available=proposals.filter(p=>p.status==="published"&&p.validity>=todayInBrazil()).length;
    content = <div className="portal-stack"><div className="client-totals"><div><small>Para revisar</small><strong>{available}</strong></div><div><small>Aceitas</small><strong>{accepted}</strong></div><div><small>Expiradas</small><strong>{proposals.length-accepted-available}</strong></div></div>
    <Section title="Propostas recebidas">{proposals.length ? proposals.map(row => <div className="portal-data-row" key={row.id}>
      <div><strong>{row.title}</strong>{serviceName(row.serviceId) && <small>Serviço · {serviceName(row.serviceId)}</small>}<small>Validade {formatDate(row.validity)}</small></div>
      <b>{money.format(row.amount / 100)}</b><span className="portal-badge">{row.status === "accepted" ? "Aceita" : row.validity < todayInBrazil() ? "Expirada" : "Disponível para aceite"}</span>
      {row.links && <div className="portal-actions"><a className="portal-inline" href={row.links.url}>Abrir proposta <ArrowUpRight size={15} aria-hidden /></a><a className="portal-inline" href={row.links.pdfUrl}><ArrowDownToLine size={15} aria-hidden /> PDF</a></div>}
    </div>) : <Empty>Nenhuma proposta publicada para este cadastro.</Empty>}</Section></div>;
  } else if (current === "notas") {
    content = <Fiscal selected={query.contrato} org={org} contactId={member.contactId} />;
  } else if ((current === "catalogo" || current === "contratos") && sales) {
    content = <Commerce sales={sales} bills={bills} tab={current} selected={query.contrato} canManage={access.manage} fiscal={fiscal}/>;
  } else if (current === "servicos" && service) {
    content = <ServiceDetail service={service} member={member} contracts={sales?.contracts.filter(row => row.serviceId === service.id) ?? []}/>;
  } else if (current === "servicos") {
    const data = await linkedRecords(member, "orders", page);
    const otherSales = sales && !query.contrato ? {...sales,contracts:sales.contracts.filter(row=>!serviceName(row.serviceId))} : sales;
    content = <div className="portal-stack">
      <ServiceList services={services} support={access.support}/>
      {otherSales && (otherSales.contracts.length > 0 || !services.length) && <Commerce sales={otherSales} bills={bills} tab={current} selected={query.contrato} canManage={access.manage} fiscal={fiscal}/>}
      {data && <Section title={sales?"Outros serviços vinculados":"Serviços contratados"}>
      {data?.state === "unavailable" ? <Empty>O histórico de serviços está indisponível no momento. Tente novamente mais tarde.</Empty> : data?.items.length ? data.items.map(row => <div className="portal-data-row" key={row.id}><div><strong>{row.title}</strong>{row.date && <small>Data de renovação ou encerramento {formatDate(row.date)}</small>}</div><span className="portal-badge">{providerStates[row.status] ?? "Consulte a equipe"}</span></div>) : <Empty>Nenhum serviço encontrado.</Empty>}
      <Pagination tab={current} page={page} pages={data?.pages ?? 0} />
    </Section>}</div>;
  } else {
    const [details, colleagues] = access.manage && query.aba!=="seguranca" ? await Promise.all([readContactProfile(org, member.contactId), query.aba==="canais"?[]:portalMembers(org, member.contactId)]) : [null, []];
    const labels = { email: "E-mail de contato e faturamento", postalCode: "CEP", address: "Logradouro", addressNumber: "Número", complement: "Complemento", province: "Bairro", city: "Cidade", state: "Estado / UF", country: "País" } as const;
    content = <AccountPanel member={member} aba={query.aba} details={details??undefined} security={<SecurityPanel member={member}/>}>
    <div className="portal-stack">
      {!access.manage&&<Section title="Acesso ao portal"><div className="portal-data-row"><strong>{member.email}</strong><span className="portal-badge">{roleLabels[member.role]}</span></div></Section>}
      {details && <Section title="Dados do cadastro">
        <PortalForm action={savePortalProfile} label="Salvar alterações">
          <input type="hidden" name="revision" value={details.revision} />
          <div className="portal-form-grid">{(Object.keys(labels) as (keyof typeof labels)[]).map(key => <label key={key}>{labels[key]}<input name={key} type={key === "email" ? "email" : "text"} defaultValue={details.profile[key]} /></label>)}</div>
        </PortalForm>
      </Section>}
      {access.manage && <Section title="Acessos da empresa">
        {colleagues.map(row => <div className="portal-data-row" key={row.id}><strong>{row.email}</strong><span className="portal-badge">{roleLabels[row.role]}</span>{row.role !== "manager" && <form action={revokeColleague.bind(null, row.id)}><button className="portal-text-button">Remover acesso</button></form>}</div>)}
        <PortalForm action={inviteColleague} label="Convidar colega">
          <div className="portal-form-grid"><label>E-mail<input type="email" name="email" required maxLength={254} /></label><label>Acesso<select name="role"><option value="support">Suporte</option><option value="finance">Financeiro</option></select></label></div>
        </PortalForm>
      </Section>}
    </div></AccountPanel>;
  }

  return <div className="portal-shell portal-workspace" style={style}>
    <div className="portal-layout client-layout" data-services={services.length > 0 || undefined}>
      <PortalPicker serviceMenu={!!services.length} key={member.id+current} active={current} name={member.name} role={roleLabels[member.role]}
        avatar={<PortalAvatar member={member}/>} logo={<BrandLogo branding={brand}/>} initial={summary?indexSummary(summary):undefined}
        options={enabled.map(key=>{const Icon=tabs[key].icon;return {id:key,label:tabs[key].label,url:tabUrl(key),icon:<Icon aria-hidden size={18}/>,count:key==="pendencias"?summary?.pending.length:key==="propostas"?summary?.proposals:undefined}})}/>
      <main id="portal-content" className="portal-main">
        {current !== "cursos" && !(current === "solicitacoes" && query.solicitacao === "nova") && !summary && <header className="portal-banner">
          <div className="portal-banner-copy"><span className="portal-banner-icon"><CurrentIcon size={23} aria-hidden /></span><div><h1>{tabs[current].label}</h1>
          {current==="cadastro"&&<p>Gerencie seus dados, canais e a segurança do acesso.</p>}</div></div>
          {current==="servicos" && commerce && access.manage && <Link href={tabUrl("catalogo")} className="portal-button"><ShoppingBag size={17}/>Contratar serviço</Link>}
          {current==="orcamentos"&&<Link href={tabUrl("propostas")} className="portal-inline">Ver propostas <ArrowRight size={16}/></Link>}
          {current==="propostas"&&access.manage&&<Link href={tabUrl("orcamentos")} className="portal-inline">Pedir orçamento <ArrowRight size={16}/></Link>}
          {current==="financeiro"&&fiscal&&<Link href={tabUrl("notas")} className="portal-inline"><Files size={16}/>Notas fiscais</Link>}
          {access.support && current === "solicitacoes" && query.solicitacao !== "nova" &&
            <Link className="portal-button portal-banner-button" href={requestUrl("nova")}><MessageSquarePlus size={18} aria-hidden /> Nova solicitação</Link>}
        </header>}
        {content}
      </main>
    </div>
  </div>;
}

function Pagination({ tab, page, pages }: { tab: Tab; page: number; pages: number }) {
  if (pages <= 1) return null;
  return <nav className="portal-pagination" aria-label="Paginação">
    <PageControls page={page} pages={pages}
      previous={page > 1 && <Link href={`${tabUrl(tab)}&pagina=${page - 1}`}><PageLeft aria-hidden/><span>Anterior</span></Link>}
      next={page < pages && <Link href={`${tabUrl(tab)}&pagina=${page + 1}`}><span>Próxima</span><PageRight aria-hidden/></Link>} />
  </nav>;
}

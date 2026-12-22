import { GraduationCap } from "lucide-react";
import { academyEnabled } from "@/server/academy/access";
import { Academy } from "./academy";
import {hasSocial,PortalSocial} from "./social";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { FileCheck2, ShoppingBag, Files, Scale } from "lucide-react";
import { PortalLegal } from "./legal";
import { legalPortal } from "@/server/legal/service";
import { notFound } from "next/navigation";
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, KeyRound, CircleHelp, ClipboardList, ContactRound, FileText, Home, Dumbbell, BriefcaseBusiness, Sparkles, Scissors, PawPrint, Stethoscope, LogOut, MessageSquarePlus, Package, ReceiptText } from "lucide-react";
import {sharedProgress} from "@/server/task-flows/store";
import { Commerce, Fiscal, ServicesPreview } from "./commerce";
import { PortalPicker } from "./picker";
import { commerceEnabled, fiscalEnabled } from "@/server/commerce-access";
import { listBills } from "@/server/commerce/billing";
import { portalCommerce } from "@/server/commerce/service";
import { z } from "zod";
import { PortalForm, PortalLogin } from "@/components/customer-portal/forms";
import { getBranding } from "@/server/branding";
import { todayInBrazil } from "@/server/asaas/types";
import { portalWelcomeText, resolveAccentSet } from "@/lib/branding";
import { readContactProfile } from "@/server/contact-profile";
import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { portalMembers } from "@/server/customer-portal/members";
import { linkedPortalCustomer, linkedRecords, portalFinance, portalNextMeeting, portalProposals } from "@/server/customer-portal/records";
import { portalRequests, portalThread } from "@/server/customer-portal/requests";
import { addReply, inviteColleague, leavePortal, openRequest, revokeColleague, savePortalProfile } from "./actions";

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
  cadastro: { label: "Meu cadastro", icon: ContactRound },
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

function Brand({ name }: { name: string }) {
  return <span className="portal-brand">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/api/branding/app-icon?size=192" alt="" width={36} height={36} />
    <strong>{name}</strong>
  </span>;
}

export default async function Portal({ searchParams }: {
  searchParams: Promise<{ curso?: string; aula?: string; retorno?: string; guia?: string; contrato?: string; solicitacao?: string; pagina?: string; checkin?: string; profissional?: string; servico?: string; dia?: string; caso?: string }>;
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
    const [plans, invoices] = await Promise.all([commerceEnabled(org), fiscalEnabled(org)]);
    return <main className="portal-shell portal-login" style={style}>
    <header className="portal-login-brand"><Brand name={brand.name} /></header>
    <section className="portal-login-form" aria-label="Acesso ao portal">
      <div className="portal-login-card">
        <span className="portal-login-key"><KeyRound size={23} aria-hidden /></span>
        <PortalLogin requestId={query.solicitacao} checkin={query.checkin} tab={query.guia} contract={query.contrato} course={query.curso} lesson={query.aula} />
      </div>
    </section>
    <section className="portal-login-intro" aria-labelledby="portal-login-title">
      <div>
        <h1 id="portal-login-title">Portal do cliente</h1>
        <p>{portalWelcomeText(brand)}</p>
        <ul className="portal-login-features">
          <li><ClipboardList aria-hidden /><div><strong>Solicitações</strong><span>Abra pedidos de suporte e acompanhe as respostas.</span></div></li>
          <li><ReceiptText aria-hidden /><div><strong>Financeiro</strong><span>{invoices ? "Acompanhe faturas, pagamentos e notas fiscais." : "Consulte cobranças e histórico de pagamentos."}</span></div></li>
          {plans
            ? <li><FileCheck2 aria-hidden /><div><strong>Serviços e contratos</strong><span>Conheça os planos, revise contratos e acompanhe sua vigência.</span></div></li>
            : <li><FileText aria-hidden /><div><strong>Propostas e serviços</strong><span>Veja as propostas recebidas e os serviços vinculados à sua conta.</span></div></li>}

        </ul>
      </div>
    </section>
  </main>;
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
  const cursos = await academyEnabled(org);
  const enabled = (Object.keys(tabs) as Tab[]).filter(tab =>
    ({ cursos, academia: gym, publicacoes, agency, aesthetics: !!aesthetics, petshop: !!pets?.pets.length, barber, clinic, legal, inicio: true, solicitacoes: access.support, financeiro: access.finance, propostas: access.finance, servicos: !!linked || commerce, contratos: commerce, catalogo: commerce && access.manage, notas: fiscal, cadastro: true })[tab]);
  const tab = query.guia ?? "inicio";
  if (!enabled.includes(tab as Tab)) notFound();
  const current = tab as Tab;
  const page = Math.max(1, Math.min(1000, parseInt(query.pagina ?? "1", 10) || 1));
  const CurrentIcon = tabs[current].icon;
  const [sales,bills] = await Promise.all([
    commerce && ["inicio","servicos","contratos","catalogo"].includes(current) ? portalCommerce(member):null,
    commerce && ["inicio","servicos","contratos","financeiro"].includes(current) ? listBills(org,member.contactId):[],
  ]);
  const invoices = bills.map(bill => ({ ...bill, status: bill.providerStatus }));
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
  } else if (current === "inicio") {
    const [requests, finance, proposals, meeting, checklists] = await Promise.all([
      access.support ? portalRequests(org, member.contactId) : [],
      access.finance ? portalFinance(member, false) : null,
      access.finance ? portalProposals(member) : [],
      access.support ? portalNextMeeting(member) : null,
      access.support ? sharedProgress(org,member.contactId) : [],
    ]);
    const waiting = requests.filter(row => row.status === "waiting");
    const due = [...(finance?.entries ?? []),...invoices].filter(row => payable.has(row.status));
    const pending = proposals.filter(row => row.status === "published" && row.validity >= todayInBrazil());
    const highlights = [
      ...(sales ? [{tab:"contratos" as const,label:access.manage?"Contratos para revisar":"Contratos em análise",count:sales.contracts.filter(c=>c.state==="pending").length,icon: FileCheck2}]:[]),
      ...(access.support ? [{ tab: "solicitacoes" as const, label: "Aguardam sua resposta", count: waiting.length, icon: ClipboardList }] : []),
      ...(access.finance ? [
        { tab: "financeiro" as const, label: "Faturas em aberto", count: due.length, icon: ReceiptText },
        { tab: "propostas" as const, label: "Propostas para revisar", count: pending.length, icon: FileText },
      ] : []),
    ];
    content = <div className="portal-stack">
      <section className="portal-overview-highlights" aria-labelledby="portal-pendencias">
        <h2 id="portal-pendencias">Pendências da conta</h2>
        <div className="portal-highlights">
          {highlights.map(({ tab, label, count, icon: Icon }) => <Link key={tab} href={tabUrl(tab)} className="portal-highlight" data-kind={tab}>
            <span className="portal-highlight-icon"><Icon size={20} aria-hidden /></span>
            <span><strong>{count}</strong><small>{label}</small></span>
            <ArrowUpRight size={16} aria-hidden />
          </Link>)}
        </div>
      </section>
      {checklists.length>0&&<Section title="Andamento dos projetos">{checklists.map((row,i)=><div key={i} className="portal-summary-row">
        <span><strong>{row.label}</strong><small>{row.finished?"Concluído":"Em andamento"}{row.total>0?" · "+row.done+" de "+row.total+" etapas concluídas":""}</small></span>
        {row.total>0&&<progress aria-label={row.label} value={row.done} max={row.total} style={{maxWidth:"34%",accentColor:"var(--portal-accent)"}}/>}
      </div>)}</Section>}
      {sales && <ServicesPreview sales={sales} canManage={access.manage} />}
      <div className="portal-overview">
        {access.support && <Section title="Solicitações recentes">
          {requests.length ? requests.slice(0, 4).map(row => <Link key={row.id} className="portal-summary-row" href={requestUrl(row.id)}><CircleHelp aria-hidden /><span>{row.title}</span><span className="portal-badge">{statusLabels[row.status]}</span><ArrowRight aria-hidden /></Link>) : <Empty>Você ainda não abriu nenhuma solicitação.</Empty>}
        </Section>}
        <Section title={access.support ? "Próxima reunião" : "Dados da conta"}>
          {access.support ? meeting ? <p className="portal-meeting"><CalendarDays size={21} aria-hidden /> {dateTime.format(new Date(meeting.date))}</p> : <Empty>Nenhuma reunião agendada.</Empty> : <p>{member.email}</p>}
        </Section>
      </div>
    </div>;
  } else if (current === "solicitacoes") {
    const id = query.solicitacao;
    if (id === "nova") {
      content = <Section title="Nova solicitação">
        <PortalForm action={openRequest} label="Enviar solicitação">
          <label>Assunto<input name="title" required minLength={3} maxLength={140} /></label>
          <label>Como podemos ajudar?<textarea name="body" required rows={5} maxLength={6000} /></label>
          <Attachment />
        </PortalForm>
      </Section>;
    } else if (id) {
      if (!z.uuid().safeParse(id).success) notFound();
      const thread = await portalThread(org, id, member.contactId);
      if (!thread) notFound();
      content = <div className="portal-stack">
        <Link href={tabUrl("solicitacoes")} className="portal-inline"><ArrowLeft size={16} aria-hidden /> Voltar às solicitações</Link>
        <Section title={thread.request.title}>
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
          {requests.map(row => <Link key={row.id} className="portal-summary-row" href={requestUrl(row.id)}><CircleHelp aria-hidden /><span>{row.title}</span><span className="portal-badge">{statusLabels[row.status]}</span><ArrowRight aria-hidden /></Link>)}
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
    const [finance, legacy] = await Promise.all([portalFinance(member), linkedRecords(member, "invoices", page)]);
    const invoiceRow = (row: typeof finance.entries[number]) => <div key={row.id} className="portal-data-row portal-invoice">
      <div><strong>{row.title}</strong><small>Vencimento {formatDate(row.date)}</small></div>
      <b>{money.format(row.amount / 100)}</b><span className="portal-badge" data-overdue={row.status === "OVERDUE" || undefined}>{paymentStates[row.status] ?? "Consulte a equipe"}</span>
      {row.url && <a className="portal-inline" href={row.url} target="_blank" rel="noreferrer">{payable.has(row.status) ? "Pagar fatura" : "Abrir fatura"} <ArrowUpRight size={15} aria-hidden /></a>}
    </div>;
    const entries: typeof finance.entries = [...finance.entries,...invoices].sort((a,b)=>b.date.localeCompare(a.date));
    const open = entries.filter(row => payable.has(row.status));
    const settled = entries.filter(row => paid.has(row.status));
    const others = entries.filter(row => !paid.has(row.status) && !payable.has(row.status));
    content = <div className="portal-stack">
      <Section title="Faturas em aberto">{open.length ? open.map(invoiceRow) : <Empty>Nenhuma fatura em aberto.</Empty>}</Section>
      <Section title="Faturas pagas">{settled.length ? settled.map(invoiceRow) : <Empty>Nenhuma fatura paga registrada.</Empty>}</Section>
      {!!others.length && <Section title="Outras situações">{others.map(invoiceRow)}</Section>}
      <Section title="Assinaturas recorrentes">
        {finance.recurringUnavailable && <Empty>Parte das cobranças recorrentes está indisponível. Tente novamente mais tarde.</Empty>}
        {finance.subscriptions.length ? finance.subscriptions.map(row => {
          const next = open.filter(invoice => invoice.subscriptionId === row.id && invoice.status === "PENDING").at(-1);
          return <div className="portal-data-row" key={row.id}><div><strong>{row.title}</strong>{next && <small>Próxima cobrança em {formatDate(next.date)}</small>}</div><span className="portal-badge">{providerStates[row.state] ?? "Consulte a equipe"}</span></div>;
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
    content = <Section title="Propostas recebidas">{proposals.length ? proposals.map(row => <div className="portal-data-row" key={row.id}>
      <div><strong>{row.title}</strong><small>Validade {formatDate(row.validity)}</small></div>
      <b>{money.format(row.amount / 100)}</b><span className="portal-badge">{row.status === "accepted" ? "Aceita" : row.validity < todayInBrazil() ? "Expirada" : "Disponível para aceite"}</span>
      {row.links && <div className="portal-actions"><a className="portal-inline" href={row.links.url}>Abrir proposta <ArrowUpRight size={15} aria-hidden /></a><a className="portal-inline" href={row.links.pdfUrl}><ArrowDownToLine size={15} aria-hidden /> PDF</a></div>}
    </div>) : <Empty>Nenhuma proposta publicada para este cadastro.</Empty>}</Section>;
  } else if (current === "notas") {
    content = <Fiscal selected={query.contrato} org={org} contactId={member.contactId} />;
  } else if ((current === "catalogo" || current === "contratos") && sales) {
    content = <Commerce sales={sales} bills={bills} tab={current} selected={query.contrato} canManage={access.manage} fiscal={fiscal}/>;
  } else if (current === "servicos") {
    const data = await linkedRecords(member, "orders", page);
    content = <div className="portal-stack">
      {sales && <Commerce sales={sales} bills={bills} tab={current} selected={query.contrato} canManage={access.manage} fiscal={fiscal}/>}
      {data && <Section title={sales?"Outros serviços vinculados":"Serviços contratados"}>
      {data?.state === "unavailable" ? <Empty>O histórico de serviços está indisponível no momento. Tente novamente mais tarde.</Empty> : data?.items.length ? data.items.map(row => <div className="portal-data-row" key={row.id}><div><strong>{row.title}</strong>{row.date && <small>Data de renovação ou encerramento {formatDate(row.date)}</small>}</div><span className="portal-badge">{providerStates[row.status] ?? "Consulte a equipe"}</span></div>) : <Empty>Nenhum serviço encontrado.</Empty>}
      <Pagination tab={current} page={page} pages={data?.pages ?? 0} />
    </Section>}</div>;
  } else {
    const [details, colleagues] = access.manage ? await Promise.all([readContactProfile(org, member.contactId), portalMembers(org, member.contactId)]) : [null, []];
    const labels = { email: "E-mail de contato e faturamento", postalCode: "CEP", address: "Logradouro", addressNumber: "Número", complement: "Complemento", province: "Bairro", city: "Cidade", state: "Estado / UF", country: "País" } as const;
    content = <div className="portal-stack">
      <Section title="Acesso ao portal"><div className="portal-data-row"><strong>{member.email}</strong><span className="portal-badge">{roleLabels[member.role]}</span></div></Section>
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
    </div>;
  }

  return <div className="portal-shell portal-workspace" style={style}>
    <header className="portal-top"><div>
      <Link href="/portal" className="portal-top-brand"><Brand name={brand.name} /><span>Portal do cliente</span></Link>
      <form action={leavePortal}><button className="portal-exit"><LogOut size={17} aria-hidden /> Sair</button></form>
    </div></header>
    <div className="portal-layout">
      <PortalPicker active={tabUrl(current)} options={enabled.map(key=>({label:tabs[key].label,url:tabUrl(key)}))}/>
      <nav className="portal-nav" aria-label="Portal do cliente">
        {enabled.map(key => {
          const Icon = tabs[key].icon;
          return <Link href={tabUrl(key)} key={key} aria-current={current === key ? "page" : undefined}><Icon size={18} aria-hidden /> {tabs[key].label}</Link>;
        })}
      </nav>
      <main id="portal-content" className="portal-main">
        {current !== "cursos" && <header className="portal-banner">
          <div className="portal-banner-copy"><span className="portal-banner-icon"><CurrentIcon size={23} aria-hidden /></span><div><h1>{current === "inicio" ? `Olá, ${member.name}` : tabs[current].label}</h1>{current === "inicio" && <p>Acompanhe seu atendimento e os próximos passos com {brand.name}.</p>}</div></div>
          {current==="servicos" && commerce && access.manage && <Link href={tabUrl("catalogo")} className="portal-button"><ShoppingBag size={17}/>Contratar serviço</Link>}
          {access.support && (current === "inicio" || (current === "solicitacoes" && query.solicitacao !== "nova")) &&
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
    {page > 1 && <Link href={`${tabUrl(tab)}&pagina=${page - 1}`}><ArrowLeft size={15} aria-hidden /> Anterior</Link>}
    <span>{page} de {pages}</span>
    {page < pages && <Link href={`${tabUrl(tab)}&pagina=${page + 1}`}>Próxima <ArrowRight size={15} aria-hidden /></Link>}
  </nav>;
}
